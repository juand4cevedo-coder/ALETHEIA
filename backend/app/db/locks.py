"""Candados transaccionales para coordinar cambios de seguridad."""

import hashlib
import uuid

from sqlalchemy import text
from sqlalchemy.orm import Session

# El espacio de dos enteros de PostgreSQL es independiente del de bigint, usado por los
# límites de intentos. Una colisión entre usuarios solo hace esperar a una petición ajena.
_SECOND_FACTOR_NAMESPACE = 0x414D4641
_LOCK_SECOND_FACTOR = text("SELECT pg_advisory_xact_lock(:namespace, :user_key)")


def lock_second_factor(session: Session, user_id: uuid.UUID) -> None:
    """Serializa la activación y la comprobación del segundo factor de una cuenta."""
    digest = hashlib.sha256(user_id.bytes).digest()
    user_key = int.from_bytes(digest[:4], "big", signed=True)
    session.execute(
        _LOCK_SECOND_FACTOR, {"namespace": _SECOND_FACTOR_NAMESPACE, "user_key": user_key}
    )
