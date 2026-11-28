"""Consultas de las sesiones: tokens de renovación y sus familias (DAT-03)."""

import datetime
import uuid

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.models import RefreshToken, User


def add_refresh_token(session: Session, token: RefreshToken) -> None:
    """Guarda un token de renovación; de él solo se conoce su hash."""
    session.add(token)
    session.flush()


def refresh_token_for_update(session: Session, token_hash: bytes) -> RefreshToken | None:
    """El token de renovación con ese hash, bloqueado hasta el commit, o None.

    El bloqueo pone en fila dos renovaciones simultáneas con el mismo token: la segunda espera
    a que la primera lo marque como usado y, al verlo usado, lo trata como reutilización.
    """
    statement = select(RefreshToken).where(RefreshToken.token_hash == token_hash).with_for_update()
    return session.scalar(statement)


def lock_user_sessions(session: Session, user_id: uuid.UUID) -> None:
    """Bloquea hasta el commit la fila de la persona para coordinar sus sesiones.

    Toda renovación y toda revocación toman este bloqueo antes de tocar los tokens. Sin él, una
    revocación que corre mientras se renueva la sesión ve la lista de tokens de antes de la
    renovación y deja vivo el token recién emitido. FOR NO KEY UPDATE no frena las filas de
    otras tablas que apuntan a la persona.
    """
    session.execute(select(User.id).where(User.id == user_id).with_for_update(key_share=True))


def refresh_token_owner(session: Session, token_hash: bytes) -> uuid.UUID | None:
    """La persona dueña de un token de renovación, sin bloquearlo, o None."""
    return session.scalar(select(RefreshToken.user_id).where(RefreshToken.token_hash == token_hash))


def revoke_family(session: Session, family_id: uuid.UUID, now: datetime.datetime) -> None:
    """Revoca los tokens todavía vivos de una familia, con la persona bloqueada antes."""
    owner = session.scalar(
        select(RefreshToken.user_id).where(RefreshToken.family_id == family_id).limit(1)
    )
    if owner is not None:
        lock_user_sessions(session, owner)
    statement = (
        update(RefreshToken)
        .where(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    session.execute(statement)


def revoke_user_sessions(
    session: Session,
    user_id: uuid.UUID,
    now: datetime.datetime,
    *,
    keep_family: uuid.UUID | None = None,
) -> None:
    """Revoca todos los tokens vivos de una persona, en todas sus familias (RF-011).

    Con keep_family conserva esa sesión: al cambiar la contraseña se cierran las demás, no la
    de quien la cambió. Usa el índice de refresh_tokens.user_id.
    """
    lock_user_sessions(session, user_id)
    conditions = [RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None)]
    if keep_family is not None:
        conditions.append(RefreshToken.family_id != keep_family)
    session.execute(update(RefreshToken).where(*conditions).values(revoked_at=now))


def accepted_legal_version(
    session: Session, user_id: uuid.UUID, family_id: uuid.UUID
) -> str | None:
    """Versión de los textos legales que aceptó la persona, si sigue activa y su familia de
    sesión no se revocó ni venció; None si no.

    Es la comprobación de cada petición autenticada: una sola consulta que usa los índices de
    users.id y refresh_tokens.family_id y que, de paso, trae lo que hace falta para exigir los
    textos vigentes (RN-029).
    """
    live_family = (
        select(RefreshToken.id)
        .where(
            RefreshToken.family_id == family_id,
            RefreshToken.user_id == user_id,
            RefreshToken.revoked_at.is_(None),
            RefreshToken.expires_at > func.now(),
        )
        .exists()
    )
    # Los dos textos se aceptan juntos; si alguna vez difieren, cuenta el más antiguo.
    statement = select(func.least(User.terms_version, User.privacy_version)).where(
        User.id == user_id, User.status == "active", live_family
    )
    return session.scalar(statement)
