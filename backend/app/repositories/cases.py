"""Consultas de los casos: abrir uno, encontrarlo para un miembro, listar los de una persona
con su actividad, su equipo y sus últimos eventos de custodia (DAT-11, DAT-12 y DAT-15).

Todas corren con el contexto de la organización ya fijado: Row-Level Security deja ver solo
sus filas, y los filtros por organización y por miembro de cada consulta son una segunda barrera.
"""

import datetime
import re
import unicodedata
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from sqlalchemy import Select, func, or_, select, true, tuple_
from sqlalchemy.dialects.postgresql import aggregate_order_by
from sqlalchemy.orm import Session, aliased, defer

from app.models import (
    AuditLog,
    Case,
    CaseMember,
    CustodyEvent,
    Evidence,
    Membership,
    Organization,
    User,
)
from app.models.evidence import DECLARED_TYPES


@dataclass(frozen=True, slots=True)
class CreatorState:
    """Lo que decide si una persona puede abrir un caso, además de su rol."""

    email_verified: bool
    organization_status: str | None
    # Independiente o firma: en una firma el responsable no abre casos (ADR-062).
    organization_kind: str | None = None


@dataclass(frozen=True, slots=True)
class CaseMemberView:
    """Un miembro del caso con los datos que muestra el detalle."""

    user_id: uuid.UUID
    full_name: str
    email: str
    role: str
    added_at: datetime.datetime


@dataclass(frozen=True, slots=True)
class CaseCandidateView:
    user_id: uuid.UUID
    full_name: str
    email: str
    role: str


@dataclass(frozen=True, slots=True)
class CustodyEventView:
    """Un evento de la cadena con el nombre de quien lo hizo."""

    seq: int
    action: str
    actor_name: str | None
    occurred_at: datetime.datetime
    event_hash: bytes


def creator_state(session: Session, user_id: uuid.UUID, organization_id: uuid.UUID) -> CreatorState:
    """Si la persona verificó su correo y en qué estado está su organización."""
    verified_at = session.scalar(select(User.email_verified_at).where(User.id == user_id))
    row = session.execute(
        select(Organization.status, Organization.kind).where(Organization.id == organization_id)
    ).one_or_none()
    status, kind = row if row is not None else (None, None)
    return CreatorState(
        email_verified=verified_at is not None, organization_status=status, organization_kind=kind
    )


def creator_role_for_share(
    session: Session, user_id: uuid.UUID, organization_id: uuid.UUID
) -> tuple[str | None, str | None, str | None]:
    """El rol de la persona, el estado y el tipo de la organización, bloqueados en modo compartido.

    Se leen dentro de la transacción que abre el caso: quitar a un miembro o cambiar su rol
    toma FOR UPDATE sobre la membresía, así que espera a que el caso quede abierto o lo ve
    después; lo mismo el cambio de estado de la organización. Sin membresía, el rol es None.
    """
    role = session.scalar(
        select(Membership.role)
        .where(Membership.organization_id == organization_id, Membership.user_id == user_id)
        .with_for_update(read=True)
    )
    row = session.execute(
        select(Organization.status, Organization.kind)
        .where(Organization.id == organization_id)
        .with_for_update(read=True)
    ).one_or_none()
    status, kind = row if row is not None else (None, None)
    return role, status, kind


def add_case(
    session: Session,
    *,
    case: Case,
    member: CaseMember,
    event: CustodyEvent,
    audit: AuditLog,
) -> None:
    """Agrega el caso, la membresía de quien lo abre, su primer evento y la auditoría.

    El caso va primero: el trigger de la cadena lo bloquea y avanza su custody_seq.
    """
    session.add(case)
    session.flush()
    session.add_all([member, event, audit])
    session.flush()


def case_for_member(session: Session, case_id: uuid.UUID, user_id: uuid.UUID) -> Case | None:
    """El caso, si la persona es miembro de él; si no, None, igual que si no existiera."""
    statement = (
        select(Case)
        .join(CaseMember, CaseMember.case_id == Case.id)
        .where(Case.id == case_id, CaseMember.user_id == user_id)
    )
    return session.scalar(statement)


def case_for_member_read_lock(
    session: Session, case_id: uuid.UUID, user_id: uuid.UUID
) -> Case | None:
    """Mantiene estable la secuencia mientras se verifica toda la cadena."""
    return session.scalar(
        select(Case)
        .join(CaseMember, CaseMember.case_id == Case.id)
        .where(Case.id == case_id, CaseMember.user_id == user_id)
        .with_for_update(read=True, of=Case)
        .execution_options(populate_existing=True)
    )


def case_for_member_update(session: Session, case_id: uuid.UUID, user_id: uuid.UUID) -> Case | None:
    """Bloquea el caso: sus cambios de equipo y eventos de custodia quedan en orden."""
    return session.scalar(
        select(Case)
        .join(CaseMember, CaseMember.case_id == Case.id)
        .where(Case.id == case_id, CaseMember.user_id == user_id)
        .with_for_update(of=Case)
    )


def available_case_members(
    session: Session, organization_id: uuid.UUID, case_id: uuid.UUID
) -> list[CaseCandidateView]:
    """Miembros activos del despacho que aún no pertenecen al caso."""
    statement = (
        select(User.id, User.full_name, User.email, Membership.role)
        .join(Membership, Membership.user_id == User.id)
        .where(
            Membership.organization_id == organization_id,
            User.status == "active",
            User.is_platform_admin.is_(False),
            ~select(CaseMember.user_id)
            .where(CaseMember.case_id == case_id, CaseMember.user_id == User.id)
            .exists(),
        )
        .order_by(User.full_name, User.id)
    )
    return [CaseCandidateView(*row) for row in session.execute(statement)]


def user_name(session: Session, user_id: uuid.UUID) -> str:
    """El nombre completo de una persona."""
    return session.scalars(select(User.full_name).where(User.id == user_id)).one()


def case_members(
    session: Session, organization_id: uuid.UUID, case_id: uuid.UUID
) -> list[CaseMemberView]:
    """El equipo del caso en el orden en que llegó, con su rol en la organización."""
    statement = (
        select(User.id, User.full_name, User.email, Membership.role, CaseMember.added_at)
        .select_from(CaseMember)
        .join(User, User.id == CaseMember.user_id)
        .join(
            Membership,
            (Membership.user_id == CaseMember.user_id)
            & (Membership.organization_id == organization_id),
        )
        .where(CaseMember.case_id == case_id, CaseMember.organization_id == organization_id)
        .order_by(CaseMember.added_at, User.id)
    )
    return [CaseMemberView(*row) for row in session.execute(statement)]


@dataclass(frozen=True, slots=True)
class CaseActivityRow:
    """Un caso de la lista con su actividad, tal como sale de member_cases."""

    case: Case
    created_by_name: str
    member_count: int
    # Nombres del equipo en el orden en que llegó.
    member_names: list[str]
    evidence_by_type: dict[str, int]
    last_action: str | None
    last_actor_name: str | None
    last_occurred_at: datetime.datetime | None
    # Las acciones de los últimos eventos, del más antiguo al más reciente.
    recent_actions: list[str]
    last_activity_at: datetime.datetime


@dataclass(frozen=True, slots=True)
class CaseTotalsRow:
    """Los totales de los casos de una persona."""

    open: int
    closed: int
    evidences: int
    pending_stamps: int
    custody_events: int


@dataclass(frozen=True, slots=True)
class ArchiveSummaryRow:
    """Lo que guarda el archivo de casos cerrados de una persona."""

    cases: int
    evidences: int
    stored_bytes: int
    legal_hold: int
    review_due: int
    review_upcoming: int
    by_year: list[tuple[int, int]]
    by_basis: list[tuple[str | None, int]]
    by_practice_area: list[tuple[str | None, int]]


def archive_summary(
    session: Session,
    organization_id: uuid.UUID,
    user_id: uuid.UUID,
    *,
    review_at: datetime.datetime,
    search: str | None = None,
    closed_from: datetime.datetime | None = None,
    closed_to: datetime.datetime | None = None,
    retention_basis: str | None = None,
    legal_hold: bool | None = None,
    retention_review: str | None = None,
    practice_area: str | None = None,
) -> ArchiveSummaryRow:
    """Cifras de los casos cerrados donde la persona es miembro, con los mismos filtros que la
    lista, para que el panel y los resultados siempre cuenten lo mismo."""
    mine = (
        _member_cases(
            organization_id,
            user_id,
            ("closed",),
            search=search,
            closed_from=closed_from,
            closed_to=closed_to,
            retention_basis=retention_basis,
            legal_hold=legal_hold,
            retention_review=retention_review,
            review_at=review_at,
            practice_area=practice_area,
        )
        .with_only_columns(
            Case.id,
            Case.closed_at,
            Case.retention_basis,
            Case.retention_until,
            Case.legal_hold,
            Case.practice_area,
        )
        .cte("archive_mine")
    )
    totals = session.execute(
        select(
            func.count().label("cases"),
            func.count().filter(mine.c.legal_hold.is_(True)).label("legal_hold"),
            func.count().filter(mine.c.retention_until <= review_at).label("review_due"),
            func.count().filter(mine.c.retention_until > review_at).label("review_upcoming"),
        ).select_from(mine)
    ).one()
    stored = session.execute(
        select(func.count(), func.coalesce(func.sum(Evidence.size_bytes), 0))
        .join(mine, mine.c.id == Evidence.case_id)
        .where(Evidence.organization_id == organization_id)
    ).one()
    year = func.extract("year", func.timezone("America/Bogota", mine.c.closed_at))
    by_year = session.execute(
        select(year.label("year"), func.count()).group_by(year).order_by(year.desc())
    ).all()

    def grouped(column: Any) -> list[tuple[str | None, int]]:
        rows = session.execute(
            select(column, func.count())
            .select_from(mine)
            .group_by(column)
            .order_by(func.count().desc(), column)
        ).all()
        return [(row[0], row[1]) for row in rows]

    return ArchiveSummaryRow(
        cases=totals.cases,
        evidences=stored[0],
        stored_bytes=int(stored[1]),
        legal_hold=totals.legal_hold,
        review_due=totals.review_due,
        review_upcoming=totals.review_upcoming,
        by_year=[(int(row[0]), row[1]) for row in by_year if row[0] is not None],
        by_basis=grouped(mine.c.retention_basis),
        by_practice_area=grouped(mine.c.practice_area),
    )


_HEX_PREFIX = re.compile(r"[0-9a-f]{8,64}")


def _fold_search(value: str) -> str:
    return "".join(
        character
        for character in unicodedata.normalize("NFD", value.casefold())
        if unicodedata.category(character) != "Mn"
    ).strip()


def _member_cases(
    organization_id: uuid.UUID,
    user_id: uuid.UUID,
    statuses: Sequence[str],
    *,
    search: str | None = None,
    closed_from: datetime.datetime | None = None,
    closed_to: datetime.datetime | None = None,
    retention_basis: str | None = None,
    legal_hold: bool | None = None,
    retention_review: str | None = None,
    review_at: datetime.datetime | None = None,
    practice_area: str | None = None,
) -> Select[Case]:
    # Los casos de la organización donde la persona es miembro, en los estados pedidos.
    query = (
        select(Case)
        .join(
            CaseMember,
            (CaseMember.case_id == Case.id)
            & (CaseMember.organization_id == Case.organization_id)
            & (CaseMember.user_id == user_id),
        )
        .where(Case.organization_id == organization_id, Case.status.in_(statuses))
    )
    if closed_from is not None:
        query = query.where(Case.closed_at >= closed_from)
    if closed_to is not None:
        query = query.where(Case.closed_at < closed_to)
    if retention_basis is not None:
        query = query.where(Case.retention_basis == retention_basis)
    if legal_hold is not None:
        query = query.where(Case.legal_hold.is_(legal_hold))
    if practice_area is not None:
        query = query.where(Case.practice_area == practice_area)
    if retention_review is not None and review_at is not None:
        query = query.where(
            Case.retention_until <= review_at
            if retention_review == "due"
            else Case.retention_until > review_at
        )
    folded = _fold_search(search or "")
    if not folded:
        return query
    # PostgreSQL compara la versión normalizada de los campos para que «sucesion» encuentre
    # «Sucesión». El radicado se compara solo por sus dígitos, sin exigir separadores.
    normalized_fields = (
        func.translate(func.lower(column), "áéíóúüñ", "aeiouun").contains(folded, autoescape=True)
        for column in (Case.title, Case.court, Case.internal_reference)
    )
    predicates = list(normalized_fields)
    digits = re.sub(r"\D", "", search or "")
    if digits:
        predicates.append(Case.filing_number.contains(digits))
    # También por lo que el caso guarda: el nombre de sus archivos o el comienzo de una huella
    # SHA-256 (8 a 64 caracteres hexadecimales), para encontrar un caso desde su evidencia.
    evidence_match = [
        func.translate(func.lower(Evidence.original_filename), "áéíóúüñ", "aeiouun").contains(
            folded, autoescape=True
        )
    ]
    if _HEX_PREFIX.fullmatch(folded):
        evidence_match.append(func.encode(Evidence.sha256, "hex").startswith(folded))
    predicates.append(
        select(1)
        .where(
            Evidence.case_id == Case.id,
            Evidence.organization_id == Case.organization_id,
            or_(*evidence_match),
        )
        .exists()
    )
    return query.where(or_(*predicates))


def member_cases(
    session: Session,
    organization_id: uuid.UUID,
    user_id: uuid.UUID,
    *,
    statuses: Sequence[str],
    after: tuple[datetime.datetime, uuid.UUID] | None,
    limit: int,
    recent_actions: int,
    search: str | None = None,
    closed_from: datetime.datetime | None = None,
    closed_to: datetime.datetime | None = None,
    retention_basis: str | None = None,
    legal_hold: bool | None = None,
    retention_review: str | None = None,
    review_at: datetime.datetime | None = None,
    practice_area: str | None = None,
) -> list[CaseActivityRow]:
    """Una página de los casos de la persona, de la actividad más reciente a la más antigua.

    Es una sola consulta para toda la página: cada dato por caso sale de una subconsulta
    lateral que usa los índices del caso (evidencias por caso, la cadena por (case_id, seq) y
    el equipo por case_id), así que el número de consultas no crece con el de casos. Una
    subconsulta interna elige primero los casos de la página por su último evento; los
    conteos solo se calculan para ellos.
    `after` es la (última actividad, id) del último caso de la página anterior.
    """
    creator = aliased(User)
    actor = aliased(User)
    member_user = aliased(User)
    team = aliased(CaseMember)

    last_event = (
        select(
            CustodyEvent.action,
            CustodyEvent.occurred_at,
            actor.full_name.label("actor_name"),
        )
        .outerjoin(actor, actor.id == CustodyEvent.actor_user_id)
        .where(CustodyEvent.case_id == Case.id)
        .order_by(CustodyEvent.seq.desc())
        .limit(1)
        .lateral("last_event")
    )
    # custody_seq es el número del último evento (lo avanza el trigger de la cadena): los
    # últimos n son los que tienen un número mayor que custody_seq - n.
    recent = (
        select(
            func.array_agg(aggregate_order_by(CustodyEvent.action, CustodyEvent.seq)).label(
                "actions"
            )
        )
        .where(
            CustodyEvent.case_id == Case.id,
            CustodyEvent.seq > Case.custody_seq - recent_actions,
        )
        .lateral("recent")
    )
    evidences = (
        select(
            *(
                func.count().filter(Evidence.declared_type == declared_type).label(declared_type)
                for declared_type in DECLARED_TYPES
            )
        )
        .where(Evidence.case_id == Case.id, Evidence.organization_id == Case.organization_id)
        .lateral("evidences")
    )
    members = (
        select(
            func.count().label("count"),
            func.array_agg(
                aggregate_order_by(member_user.full_name, team.added_at, member_user.id)
            ).label("names"),
        )
        .select_from(team)
        .join(member_user, member_user.id == team.user_id)
        # Como en case_members: quien ya no pertenece a la organización no cuenta en el equipo.
        .join(
            Membership,
            (Membership.user_id == team.user_id)
            & (Membership.organization_id == team.organization_id),
        )
        .where(team.case_id == Case.id, team.organization_id == Case.organization_id)
        .lateral("members")
    )
    # Un caso sin eventos no debería existir; si existe, cuenta desde su apertura.
    last_activity_at = func.coalesce(last_event.c.occurred_at, Case.created_at)

    # Primero la página: ordenar exige la última actividad de todos los casos de la persona,
    # pero solo los de la página pagan los conteos de evidencias, equipo y acciones.
    page_ids = (
        _member_cases(
            organization_id,
            user_id,
            statuses,
            search=search,
            closed_from=closed_from,
            closed_to=closed_to,
            retention_basis=retention_basis,
            legal_hold=legal_hold,
            retention_review=retention_review,
            review_at=review_at,
            practice_area=practice_area,
        )
        .with_only_columns(
            Case.id,
            last_event.c.action.label("last_action"),
            last_event.c.actor_name.label("last_actor_name"),
            last_event.c.occurred_at.label("last_occurred_at"),
            last_activity_at.label("last_activity_at"),
        )
        .outerjoin(last_event, true())
        .order_by(last_activity_at.desc(), Case.id.desc())
        .limit(limit)
    )
    if after is not None:
        page_ids = page_ids.where(tuple_(last_activity_at, Case.id) < tuple_(*after))
    page = page_ids.subquery("page")

    statement = (
        select(
            Case,
            creator.full_name.label("created_by_name"),
            members.c.count.label("member_count"),
            members.c.names.label("member_names"),
            *(
                evidences.c[declared_type].label(f"type_{declared_type}")
                for declared_type in DECLARED_TYPES
            ),
            page.c.last_action,
            page.c.last_actor_name,
            page.c.last_occurred_at,
            recent.c.actions.label("recent_actions"),
            page.c.last_activity_at,
        )
        .select_from(page)
        .join(Case, (Case.id == page.c.id) & (Case.organization_id == organization_id))
        .join(creator, creator.id == Case.created_by)
        .join(recent, true())
        .join(evidences, true())
        .join(members, true())
        .order_by(page.c.last_activity_at.desc(), page.c.id.desc())
        # La lista nunca necesita la llave envuelta: ni se lee ni se puede leer por error.
        .options(defer(Case.wrapped_key, raiseload=True))
    )

    rows: list[CaseActivityRow] = []
    for row in session.execute(statement):
        values = row._mapping
        by_type = {
            declared_type: values[f"type_{declared_type}"] for declared_type in DECLARED_TYPES
        }
        rows.append(
            CaseActivityRow(
                case=values[Case],
                created_by_name=values["created_by_name"],
                member_count=values["member_count"],
                member_names=list(values["member_names"] or []),
                evidence_by_type={kind: count for kind, count in by_type.items() if count},
                last_action=values["last_action"],
                last_actor_name=values["last_actor_name"],
                last_occurred_at=values["last_occurred_at"],
                recent_actions=list(values["recent_actions"] or []),
                last_activity_at=values["last_activity_at"],
            )
        )
    return rows


def member_case_totals(
    session: Session,
    organization_id: uuid.UUID,
    user_id: uuid.UUID,
    *,
    statuses: Sequence[str],
) -> CaseTotalsRow:
    """Casos por estado, evidencias, sellos pendientes y eventos de los casos de la persona.

    Una sola consulta. Los eventos se cuentan con custody_seq, que es el número del último
    evento de cada caso: no hace falta recorrer la cadena.
    """
    mine = (
        _member_cases(organization_id, user_id, statuses)
        .with_only_columns(Case.id, Case.status, Case.custody_seq)
        .cte("mine")
    )
    cases_part = select(
        func.count().filter(mine.c.status == "open").label("open"),
        func.count().filter(mine.c.status == "closed").label("closed"),
        func.coalesce(func.sum(mine.c.custody_seq), 0).label("custody_events"),
    ).subquery("cases_part")
    evidences_part = (
        select(
            func.count().label("evidences"),
            func.count().filter(Evidence.tsa_status == "pending").label("pending_stamps"),
        )
        .join(mine, mine.c.id == Evidence.case_id)
        .where(Evidence.organization_id == organization_id)
        .subquery("evidences_part")
    )
    row = session.execute(
        select(
            cases_part.c.open,
            cases_part.c.closed,
            evidences_part.c.evidences,
            evidences_part.c.pending_stamps,
            cases_part.c.custody_events,
        ).select_from(cases_part.join(evidences_part, true()))
    ).one()
    return CaseTotalsRow(
        open=row.open,
        closed=row.closed,
        evidences=row.evidences,
        pending_stamps=row.pending_stamps,
        custody_events=int(row.custody_events),
    )


def evidence_count(session: Session, organization_id: uuid.UUID, case_id: uuid.UUID) -> int:
    """Cuántas evidencias conserva el caso."""
    return (
        session.scalar(
            select(func.count())
            .select_from(Evidence)
            .where(Evidence.organization_id == organization_id, Evidence.case_id == case_id)
        )
        or 0
    )


def recent_events(session: Session, case_id: uuid.UUID, limit: int) -> list[CustodyEventView]:
    """Los últimos eventos de la cadena del caso, del más reciente al más antiguo (IDX-008)."""
    statement = (
        select(
            CustodyEvent.seq,
            CustodyEvent.action,
            User.full_name,
            CustodyEvent.occurred_at,
            CustodyEvent.event_hash,
        )
        .outerjoin(User, User.id == CustodyEvent.actor_user_id)
        .where(CustodyEvent.case_id == case_id)
        .order_by(CustodyEvent.seq.desc())
        .limit(limit)
    )
    return [CustodyEventView(*row) for row in session.execute(statement)]
