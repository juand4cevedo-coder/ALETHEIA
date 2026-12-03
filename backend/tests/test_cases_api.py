"""Pruebas de las rutas para abrir un caso y ver su detalle (HU-015, API-022 y API-024)."""

import base64
import datetime
import logging
import uuid
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text, update
from sqlalchemy.orm import Session

from app.adapters.keys import KeyWrapperError, LocalKeyWrapper, WrappedKey
from app.api.cases import (
    EMAIL_NOT_VERIFIED,
    FILING_NUMBER_TAKEN,
    FILING_NUMBER_TAKEN_PROBLEM,
    KEYS_UNAVAILABLE,
)
from app.api.deps import NOT_ALLOWED, get_key_wrapper, get_session
from app.api.organization import NOT_FOUND
from app.db.tenancy import TenantContext, set_tenant
from app.models import Case, CustodyAnchor, CustodyEvent, Organization, User
from app.schemas.cases import INVALID_FILING_NUMBER
from app.services import cases as cases_service
from tests.conftest import NuevoCliente
from tests.organizations import CLAVE, Oficina, crear_miembro, crear_oficina

_CASOS = "/api/v1/cases"
_INGRESO = "/api/v1/auth/login"
_RADICADO = "11001310500320260014300"


class _KmsCaido:
    def wrap(self, plaintext: bytes) -> WrappedKey:
        msg = "KMS no respondió"
        raise KeyWrapperError(msg)

    def unwrap(self, wrapped: WrappedKey) -> bytes:
        msg = "KMS no respondió"
        raise KeyWrapperError(msg)


@pytest.fixture(autouse=True)
def _llave_local(app: FastAPI, local_key_path: Path) -> Iterator[None]:
    llave = LocalKeyWrapper.from_pem_file(local_key_path)
    app.dependency_overrides[get_key_wrapper] = lambda: llave
    yield
    app.dependency_overrides.pop(get_key_wrapper, None)


def _verificar(db: Session, user: User) -> None:
    db.execute(
        update(User)
        .where(User.id == user.id)
        .values(email_verified_at=datetime.datetime.now(datetime.UTC))
    )
    db.flush()


def _sesion(
    dispositivo: NuevoCliente, db: Session, user: User, *, verificado: bool = True
) -> TestClient:
    if verificado:
        _verificar(db, user)
    cliente = dispositivo()
    respuesta = cliente.post(_INGRESO, json={"email": user.email, "password": CLAVE})
    assert respuesta.status_code == 204, respuesta.text
    return cliente


def _datos(**cambios: Any) -> dict[str, Any]:
    return {"title": "Despido de María Pérez"} | cambios


def _como_dueno(dispositivo: NuevoCliente, db: Session) -> tuple[Oficina, TestClient]:
    oficina = crear_oficina(db)
    return oficina, _sesion(dispositivo, db, oficina.owner)


def _contar_casos(db: Session, oficina: Oficina) -> int:
    set_tenant(db, TenantContext(organization_id=oficina.organization_id, user_id=oficina.owner.id))
    return db.scalar(select(func.count()).select_from(Case)) or 0


def test_verificacion_de_custodia_detecta_evento_alterado(
    app: FastAPI, dispositivo: NuevoCliente, owner_db: Session
) -> None:
    # El dueño del esquema puede omitir el trigger de solo inserción; la API debe detectar
    # ese cambio al recalcular el hash sin confiar en el trigger.
    app.dependency_overrides[get_session] = lambda: owner_db
    oficina = crear_oficina(owner_db)
    cliente = _sesion(dispositivo, owner_db, oficina.owner)
    creado = cliente.post(_CASOS, json=_datos())
    assert creado.status_code == 201, creado.text
    path = f"{_CASOS}/{creado.json()['id']}/custody-verification"

    intacta = cliente.get(path)
    assert intacta.status_code == 200, intacta.text
    assert intacta.headers["Cache-Control"] == "no-store"
    assert intacta.json()["intact"] is True
    assert intacta.json()["events_checked"] == 1
    assert intacta.json()["broken_at"] is None
    assert len(intacta.json()["head_hash"]) == 64
    assert intacta.json()["latest_anchor"] is None

    case_id = uuid.UUID(creado.json()["id"])
    head = owner_db.scalar(
        select(CustodyEvent.event_hash).where(
            CustodyEvent.case_id == case_id, CustodyEvent.seq == 1
        )
    )
    assert head is not None
    anchor_time = datetime.datetime(2026, 11, 21, 12, 30, tzinfo=datetime.UTC)
    owner_db.add(
        CustodyAnchor(
            organization_id=oficina.organization_id,
            case_id=case_id,
            seq=1,
            head_hash=head,
            tsa_token=b"token-privado",
            tsa_time=anchor_time,
        )
    )
    owner_db.flush()
    anclada = cliente.get(path)
    assert anclada.status_code == 200, anclada.text
    assert anclada.json()["latest_anchor"] == {
        "seq": 1,
        "head_hash": head.hex(),
        "tsa_time": "2026-11-21T12:30:00Z",
    }
    assert "token" not in anclada.text
    assert cliente.get(f"{_CASOS}/{uuid.uuid7()}/custody-verification").status_code == 404

    owner_db.execute(text("ALTER TABLE custody_events DISABLE TRIGGER custody_events_append_only"))
    owner_db.execute(
        text("UPDATE custody_events SET details = '{\"editado\": true}' WHERE case_id = :id"),
        {"id": creado.json()["id"]},
    )
    alterada = cliente.get(path)
    assert alterada.status_code == 200, alterada.text
    assert alterada.json() == {
        "intact": False,
        "events_checked": 0,
        "broken_at": 1,
        "reason": "event_hash",
        "head_hash": "0" * 64,
        "latest_anchor": {
            "seq": 1,
            "head_hash": head.hex(),
            "tsa_time": "2026-11-21T12:30:00Z",
        },
    }
    owner_db.execute(
        text("DELETE FROM custody_events WHERE case_id = :id"), {"id": creado.json()["id"]}
    )
    truncada = cliente.get(path)
    assert truncada.status_code == 200, truncada.text
    assert truncada.json()["intact"] is False
    assert truncada.json()["broken_at"] == 1
    assert truncada.json()["reason"] == "sequence"


def test_un_abogado_abre_un_caso(dispositivo: NuevoCliente, db: Session) -> None:
    oficina = crear_oficina(db)
    abogado = crear_miembro(db, oficina, "abogada@example.com", "lawyer")
    cliente = _sesion(dispositivo, db, abogado)

    respuesta = cliente.post(
        _CASOS,
        json=_datos(
            title="  Despido de María Pérez  ",
            filing_number=_RADICADO,
            court="Juzgado 3 Laboral de Bogotá",
            practice_area="labor",
            internal_reference="EXP-2026-14",
        ),
    )

    assert respuesta.status_code == 201, respuesta.text
    cuerpo = respuesta.json()
    assert respuesta.headers["Location"] == f"/api/v1/cases/{cuerpo['id']}"
    assert cuerpo == {
        "id": cuerpo["id"],
        "title": "Despido de María Pérez",
        "filing_number": _RADICADO,
        "court": "Juzgado 3 Laboral de Bogotá",
        "practice_area": "labor",
        "internal_reference": "EXP-2026-14",
        "status": "open",
        "created_at": cuerpo["created_at"],
        "closed_at": None,
        "retention_until": None,
        "retention_basis": None,
        "legal_hold": False,
        "created_by_name": abogado.full_name,
        "member_count": 1,
    }
    uuid.UUID(cuerpo["id"])


@pytest.mark.parametrize(
    "pegado", ["11001-31-05-003-2026-00143-00", "11001 31 05 003 2026 00143 00"]
)
def test_el_radicado_con_separadores_se_normaliza(
    dispositivo: NuevoCliente, db: Session, pegado: str
) -> None:
    _, cliente = _como_dueno(dispositivo, db)

    respuesta = cliente.post(_CASOS, json=_datos(filing_number=pegado))

    assert respuesta.status_code == 201, respuesta.text
    assert respuesta.json()["filing_number"] == _RADICADO


@pytest.mark.parametrize("radicado", ["1100131050032026001430A", "1" * 22, "1" * 24])
def test_un_radicado_invalido_responde_422_con_su_mensaje(
    dispositivo: NuevoCliente, db: Session, radicado: str
) -> None:
    _, cliente = _como_dueno(dispositivo, db)

    respuesta = cliente.post(_CASOS, json=_datos(filing_number=radicado))

    assert respuesta.status_code == 422
    assert INVALID_FILING_NUMBER in respuesta.text


@pytest.mark.parametrize(
    "titulo", ["", "    ", "x" * 161, "Caso\x00uno", "Caso\nuno", "Caso\u2066uno"]
)
def test_un_titulo_en_blanco_responde_422(
    dispositivo: NuevoCliente, db: Session, titulo: str
) -> None:
    oficina, cliente = _como_dueno(dispositivo, db)

    respuesta = cliente.post(_CASOS, json={"title": titulo})

    assert respuesta.status_code == 422
    assert _contar_casos(db, oficina) == 0


def test_campos_extra_responden_422(dispositivo: NuevoCliente, db: Session) -> None:
    _, cliente = _como_dueno(dispositivo, db)

    respuesta = cliente.post(_CASOS, json=_datos(status="closed"))

    assert respuesta.status_code == 422


def test_el_propietario_actualiza_la_conservacion_de_un_caso_archivado(
    dispositivo: NuevoCliente, db: Session
) -> None:
    _, cliente = _como_dueno(dispositivo, db)
    creado = cliente.post(_CASOS, json=_datos())
    caso_id = creado.json()["id"]
    assert cliente.post(f"{_CASOS}/{caso_id}/close").status_code == 200

    respuesta = cliente.patch(
        f"{_CASOS}/{caso_id}/retention",
        json={"legal_hold": True, "retention_basis": "litigation_hold"},
    )

    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.headers["Cache-Control"] == "no-store"
    assert respuesta.json()["legal_hold"] is True
    assert respuesta.json()["retention_basis"] == "litigation_hold"
    incoherente = cliente.patch(
        f"{_CASOS}/{caso_id}/retention",
        json={"legal_hold": False, "retention_basis": "litigation_hold"},
    )
    assert incoherente.status_code == 422


def test_el_asistente_recibe_403(dispositivo: NuevoCliente, db: Session) -> None:
    oficina = crear_oficina(db)
    asistente = crear_miembro(db, oficina, "asistente@example.com", "assistant")

    respuesta = _sesion(dispositivo, db, asistente).post(_CASOS, json=_datos())

    assert respuesta.status_code == 403
    assert respuesta.json()["detail"] == NOT_ALLOWED


def test_el_responsable_de_una_firma_no_abre_casos_y_sus_abogados_si(
    dispositivo: NuevoCliente, db: Session
) -> None:
    # En una firma, quien dirige el despacho arma el equipo y no abre casos (ADR-062).
    oficina = crear_oficina(db, kind="firm")
    abogada = crear_miembro(db, oficina, "abogada.firma@example.com", "lawyer")

    del_responsable = _sesion(dispositivo, db, oficina.owner)
    respuesta = del_responsable.post(_CASOS, json=_datos())
    permisos = del_responsable.get("/api/v1/me").json()

    assert respuesta.status_code == 403
    assert respuesta.json()["detail"] == NOT_ALLOWED
    assert "cases.create" not in permisos["permissions"]
    assert permisos["organization"]["kind"] == "firm"
    assert _sesion(dispositivo, db, abogada).post(_CASOS, json=_datos()).status_code == 201


def test_correo_sin_verificar_recibe_403(dispositivo: NuevoCliente, db: Session) -> None:
    oficina = crear_oficina(db)
    cliente = _sesion(dispositivo, db, oficina.owner, verificado=False)

    respuesta = cliente.post(_CASOS, json=_datos())

    assert respuesta.status_code == 403
    assert respuesta.json()["detail"] == EMAIL_NOT_VERIFIED


def test_solo_lectura_recibe_409(dispositivo: NuevoCliente, db: Session) -> None:
    oficina, cliente = _como_dueno(dispositivo, db)
    set_tenant(db, TenantContext(organization_id=oficina.organization_id, user_id=oficina.owner.id))
    db.execute(
        update(Organization)
        .where(Organization.id == oficina.organization_id)
        .values(status="read_only")
    )
    db.flush()

    respuesta = cliente.post(_CASOS, json=_datos())

    assert respuesta.status_code == 409
    assert "solo lectura" in respuesta.json()["detail"]
    assert respuesta.json()["type"] == "about:blank"


def test_radicado_repetido_recibe_409(dispositivo: NuevoCliente, db: Session) -> None:
    oficina, cliente = _como_dueno(dispositivo, db)
    assert cliente.post(_CASOS, json=_datos(filing_number=_RADICADO)).status_code == 201

    respuesta = cliente.post(_CASOS, json=_datos(title="Otro", filing_number=_RADICADO))

    assert respuesta.status_code == 409
    assert respuesta.json()["detail"] == FILING_NUMBER_TAKEN
    # Su propio tipo: la interfaz lo distingue del 409 de solo lectura sin comparar textos.
    assert respuesta.json()["type"] == FILING_NUMBER_TAKEN_PROBLEM
    assert respuesta.headers["Cache-Control"] == "no-store"
    assert _contar_casos(db, oficina) == 1


def test_kms_caido_responde_503(app: FastAPI, dispositivo: NuevoCliente, db: Session) -> None:
    oficina, cliente = _como_dueno(dispositivo, db)
    app.dependency_overrides[get_key_wrapper] = _KmsCaido

    respuesta = cliente.post(_CASOS, json=_datos())

    assert respuesta.status_code == 503
    assert respuesta.json()["detail"] == KEYS_UNAVAILABLE
    assert _contar_casos(db, oficina) == 0


class _KmsQueNiega:
    """Recibe la llave en claro, la anota y falla como falla KMS: con su código de error."""

    def __init__(self) -> None:
        self.recibida: bytes | None = None

    def wrap(self, plaintext: bytes) -> WrappedKey:
        self.recibida = plaintext
        msg = "AWS KMS no envolvió la llave (AccessDeniedException)."
        raise KeyWrapperError(msg)

    def unwrap(self, wrapped: WrappedKey) -> bytes:  # pragma: no cover - no se usa
        raise NotImplementedError


def test_el_fallo_de_kms_queda_en_los_registros_sin_la_llave(
    app: FastAPI, dispositivo: NuevoCliente, db: Session, caplog: pytest.LogCaptureFixture
) -> None:
    _, cliente = _como_dueno(dispositivo, db)
    kms = _KmsQueNiega()
    app.dependency_overrides[get_key_wrapper] = lambda: kms

    with caplog.at_level(logging.ERROR, logger="app.api.cases"):
        respuesta = cliente.post(_CASOS, json=_datos())

    assert respuesta.status_code == 503
    (registro,) = [r for r in caplog.records if r.name == "app.api.cases"]
    assert registro.levelno == logging.ERROR
    assert "AccessDeniedException" in registro.getMessage()
    assert kms.recibida is not None
    texto = caplog.text
    for forma in (kms.recibida.hex(), repr(kms.recibida), base64.b64encode(kms.recibida).decode()):
        assert forma not in texto


def test_si_el_caso_recien_abierto_no_se_lee_responde_500(
    dispositivo: NuevoCliente,
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    _, cliente = _como_dueno(dispositivo, db)

    def _no_lo_encuentra(*_: object) -> None:
        raise cases_service.CaseNotFoundError

    monkeypatch.setattr(cases_service, "get_case", _no_lo_encuentra)

    with caplog.at_level(logging.ERROR, logger="app.api.cases"):
        respuesta = cliente.post(_CASOS, json=_datos())

    assert respuesta.status_code == 500
    assert respuesta.headers["Cache-Control"] == "no-store"
    assert [r.levelno for r in caplog.records if r.name == "app.api.cases"] == [logging.ERROR]


def test_sin_cabecera_propia_responde_403(dispositivo: NuevoCliente, db: Session) -> None:
    _, cliente = _como_dueno(dispositivo, db)
    cliente.headers.clear()

    respuesta = cliente.post(_CASOS, json=_datos())

    assert respuesta.status_code == 403


def test_el_detalle_de_un_caso_propio_trae_equipo_y_cadena(
    dispositivo: NuevoCliente, db: Session
) -> None:
    oficina, cliente = _como_dueno(dispositivo, db)
    creado = cliente.post(_CASOS, json=_datos(filing_number=_RADICADO)).json()

    respuesta = cliente.get(f"{_CASOS}/{creado['id']}")

    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert {k: cuerpo[k] for k in creado} == creado
    assert cuerpo["created_by"] == str(oficina.owner.id)
    assert [m["user_id"] for m in cuerpo["members"]] == [str(oficina.owner.id)]
    assert cuerpo["members"][0]["role"] == "owner"
    assert cuerpo["evidence_count"] == 0
    [evento] = cuerpo["recent_events"]
    assert evento["seq"] == 1
    assert evento["action"] == "case_created"
    assert len(evento["event_hash"]) == 64
    int(evento["event_hash"], 16)


def test_el_detalle_de_un_caso_ajeno_responde_404_con_msg_011(
    dispositivo: NuevoCliente, db: Session
) -> None:
    _, cliente = _como_dueno(dispositivo, db)
    creado = cliente.post(_CASOS, json=_datos()).json()
    otra = crear_oficina(db, nombre="Otra")
    ajeno = _sesion(dispositivo, db, otra.owner)

    for destino in (creado["id"], str(uuid.uuid7())):
        respuesta = ajeno.get(f"{_CASOS}/{destino}")
        assert respuesta.status_code == 404
        assert respuesta.json()["detail"] == NOT_FOUND


def test_las_respuestas_no_se_guardan(dispositivo: NuevoCliente, db: Session) -> None:
    _, cliente = _como_dueno(dispositivo, db)

    creacion = cliente.post(_CASOS, json=_datos())
    detalle = cliente.get(f"{_CASOS}/{creacion.json()['id']}")
    ajeno = cliente.get(f"{_CASOS}/{uuid.uuid7()}")

    for respuesta in (creacion, detalle, ajeno):
        assert respuesta.headers["Cache-Control"] == "no-store"
