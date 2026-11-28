"""Carreras entre la renovación de una sesión y su revocación.

Cada prueba usa dos conexiones reales: la renovación se detiene justo después de bloquear su
token, la revocación arranca en la otra conexión y después la renovación termina. El token que
la renovación emite en ese intervalo no puede quedar vivo.
"""

import datetime
import threading
import uuid
from collections.abc import Callable, Iterator
from contextlib import suppress

import pytest
from sqlalchemy import Engine, delete, func, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.legal import LEGAL_VERSION
from app.models import RefreshToken, User
from app.repositories import sessions as sessions_repository
from app.services import sessions


def _usuario_con_sesion(engine: Engine) -> tuple[uuid.UUID, uuid.UUID, str]:
    """Una persona activa con una sesión viva. Devuelve su id, la familia y el token."""
    token = f"carrera-{uuid.uuid4()}"
    familia = uuid.uuid7()
    ahora = datetime.datetime.now(datetime.UTC)
    with Session(engine) as session:
        usuario = User(
            email=f"carrera-{uuid.uuid4()}@example.test",
            full_name="Persona de prueba",
            terms_version=LEGAL_VERSION,
            privacy_version=LEGAL_VERSION,
            consented_at=ahora,
        )
        session.add(usuario)
        session.flush()
        session.add(
            RefreshToken(
                user_id=usuario.id,
                family_id=familia,
                token_hash=sessions.refresh_token_hash(token),
                expires_at=ahora + datetime.timedelta(hours=1),
            )
        )
        session.commit()
        return usuario.id, familia, token


@pytest.fixture
def persona(
    owner_engine: Engine, migrated_database: None
) -> Iterator[tuple[uuid.UUID, uuid.UUID, str]]:
    datos = _usuario_con_sesion(owner_engine)
    yield datos
    with Session(owner_engine) as session:
        session.execute(delete(RefreshToken).where(RefreshToken.user_id == datos[0]))
        session.execute(delete(User).where(User.id == datos[0]))
        session.commit()


def _tokens_vivos(engine: Engine, usuario: uuid.UUID) -> int:
    with Session(engine) as session:
        return (
            session.scalar(
                select(func.count())
                .select_from(RefreshToken)
                .where(RefreshToken.user_id == usuario, RefreshToken.revoked_at.is_(None))
            )
            or 0
        )


def _renovar_mientras_se_revoca(
    app_engine: Engine,
    settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
    token: str,
    revocar: Callable[[Session], None],
) -> None:
    """Renueva el token y, con su fila ya bloqueada, lanza la revocación en otra conexión."""
    bloqueado = threading.Event()
    errores: list[Exception] = []
    original = sessions_repository.refresh_token_for_update

    def bloquear_y_esperar(session: Session, token_hash: bytes) -> RefreshToken | None:
        actual = original(session, token_hash)
        bloqueado.set()
        # La revocación ya arrancó en la otra conexión y espera a esta transacción.
        hilo_revocacion_iniciado.wait(timeout=5)
        threading.Event().wait(0.4)
        return actual

    hilo_revocacion_iniciado = threading.Event()

    def revocacion() -> None:
        try:
            bloqueado.wait(timeout=5)
            with Session(app_engine) as session:
                hilo_revocacion_iniciado.set()
                revocar(session)
                session.commit()
        except Exception as error:
            errores.append(error)
            hilo_revocacion_iniciado.set()

    monkeypatch.setattr(sessions_repository, "refresh_token_for_update", bloquear_y_esperar)
    hilo = threading.Thread(target=revocacion)
    hilo.start()
    try:
        # Si la revocación gana, la renovación se rechaza: también es un resultado correcto.
        with Session(app_engine) as session, suppress(sessions.RefreshRejectedError):
            sessions.rotate(session, settings, token, client_ip="127.0.0.1", user_agent=None)
    finally:
        hilo.join(timeout=10)
    assert not hilo.is_alive()
    assert errores == []


def test_cerrar_todas_las_sesiones_alcanza_el_token_que_se_renueva_al_mismo_tiempo(
    app_engine: Engine,
    settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
    persona: tuple[uuid.UUID, uuid.UUID, str],
) -> None:
    usuario, _, token = persona
    ahora = datetime.datetime.now(datetime.UTC)

    _renovar_mientras_se_revoca(
        app_engine,
        settings,
        monkeypatch,
        token,
        lambda session: sessions_repository.revoke_user_sessions(session, usuario, ahora),
    )

    assert _tokens_vivos(app_engine, usuario) == 0


def test_cerrar_la_sesion_alcanza_el_token_que_se_renueva_al_mismo_tiempo(
    app_engine: Engine,
    settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
    persona: tuple[uuid.UUID, uuid.UUID, str],
) -> None:
    usuario, familia, token = persona
    ahora = datetime.datetime.now(datetime.UTC)

    _renovar_mientras_se_revoca(
        app_engine,
        settings,
        monkeypatch,
        token,
        lambda session: sessions_repository.revoke_family(session, familia, ahora),
    )

    assert _tokens_vivos(app_engine, usuario) == 0
