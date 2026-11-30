"""Coordinación entre transacciones que modifican el segundo factor."""

import datetime
import threading
import uuid
from collections.abc import Callable
from types import ModuleType

import pytest
from sqlalchemy import Engine, delete, select, text
from sqlalchemy.orm import Session

from app.core import two_factor as totp
from app.core.config import Settings
from app.db.locks import lock_second_factor
from app.models import Job, TwoFactorRecovery, User, UserTwoFactor
from app.services import rate_limit, two_factor, two_factor_recovery
from app.services.sessions import second_factor_challenge
from tests.organizations import CLAVE, crear_persona


def test_candado_de_segundo_factor_serializa_cada_cuenta(
    app_engine: Engine, migrated_database: None
) -> None:
    usuario = uuid.uuid7()
    iniciado = threading.Event()
    adquirido = threading.Event()
    errores: list[Exception] = []

    def segunda_transaccion() -> None:
        try:
            with Session(app_engine) as session:
                iniciado.set()
                lock_second_factor(session, usuario)
                adquirido.set()
        except Exception as error:
            errores.append(error)
            adquirido.set()

    with Session(app_engine) as primera:
        lock_second_factor(primera, usuario)
        hilo = threading.Thread(target=segunda_transaccion)
        hilo.start()
        try:
            assert iniciado.wait(timeout=5)
            assert not adquirido.wait(timeout=0.5)
            # Una cuenta distinta no necesita esperar a esta transacción.
            with Session(app_engine) as otra:
                lock_second_factor(otra, uuid.uuid7())
            primera.commit()
            assert adquirido.wait(timeout=5)
        finally:
            primera.rollback()
            hilo.join(timeout=5)
        assert not hilo.is_alive()
        assert errores == []


def test_ingreso_y_recuperacion_esperan_antes_de_bloquear_filas(
    app_engine: Engine,
    owner_engine: Engine,
    migrated_database: None,
    settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
    request: pytest.FixtureRequest,
) -> None:
    """Ambos caminos llegan al candado compartido antes de bloquear las filas mutables.

    Una transacción distinta conserva ese candado mientras se comprueba con NOWAIT que las
    filas siguen libres; luego cada operación termina de verdad en PostgreSQL.
    """
    now = datetime.datetime.now(datetime.UTC)
    secret = totp.new_secret()
    with Session(app_engine) as seed:
        ingreso = crear_persona(seed, f"ingreso-candado-{uuid.uuid4().hex}@example.com")
        recuperacion = crear_persona(seed, f"recuperacion-candado-{uuid.uuid4().hex}@example.com")
        confirmacion = crear_persona(seed, f"confirmacion-candado-{uuid.uuid4().hex}@example.com")
        confirm_token = two_factor_recovery.confirm_link(settings, confirmacion, now).split(
            "#t=", 1
        )[1]
        for user in (ingreso, recuperacion, confirmacion):
            seed.add(
                UserTwoFactor(
                    user_id=user.id,
                    secret_encrypted=totp.encrypt_secret(settings.signing_key(), secret),
                    enabled_at=now,
                )
            )
            seed.add(
                TwoFactorRecovery(
                    user_id=user.id,
                    created_at=now - datetime.timedelta(hours=25),
                    available_at=now - datetime.timedelta(hours=1),
                    expires_at=now + datetime.timedelta(days=1),
                )
            )
        ingreso_id = ingreso.id
        recuperacion_id = recuperacion.id
        confirmacion_id = confirmacion.id
        user_ids = (ingreso_id, recuperacion_id, confirmacion_id)

        def limpiar() -> None:
            with Session(owner_engine) as cleanup:
                cleanup.execute(
                    delete(Job).where(
                        Job.kind == "email_send",
                        Job.payload["user_id"].as_string().in_([str(uid) for uid in user_ids]),
                    )
                )
                rate_limit.clear(cleanup, rate_limit.TWO_FACTOR_RECOVERY_IP, "198.51.100.13")
                cleanup.execute(delete(User).where(User.id.in_(user_ids)))
                cleanup.commit()

        request.addfinalizer(limpiar)
        seed.commit()
        challenge = second_factor_challenge(settings, ingreso)
        recuperacion_email = recuperacion.email

    def comprobar_espera(
        user_id: uuid.UUID, action: Callable[[Session], object], module: ModuleType
    ) -> None:
        llego = threading.Event()
        termino = threading.Event()
        errores: list[Exception] = []
        original: Callable[[Session, uuid.UUID], None] = module.lock_second_factor

        def anunciado(session: Session, target_id: uuid.UUID) -> None:
            llego.set()
            original(session, target_id)

        monkeypatch.setattr(module, "lock_second_factor", anunciado)

        def ejecutar() -> None:
            try:
                with Session(app_engine) as session:
                    action(session)
            except Exception as error:
                errores.append(error)
            finally:
                termino.set()

        with Session(app_engine) as first:
            lock_second_factor(first, user_id)
            worker = threading.Thread(target=ejecutar)
            worker.start()
            try:
                assert llego.wait(timeout=10)
                assert not termino.wait(timeout=0.2)
                with Session(app_engine) as probe:
                    assert (
                        probe.scalar(
                            select(User.id).where(User.id == user_id).with_for_update(nowait=True)
                        )
                        == user_id
                    )
                    assert (
                        probe.scalar(
                            select(UserTwoFactor.user_id)
                            .where(UserTwoFactor.user_id == user_id)
                            .with_for_update(nowait=True)
                        )
                        == user_id
                    )
                    assert (
                        probe.scalar(
                            select(TwoFactorRecovery.user_id)
                            .where(TwoFactorRecovery.user_id == user_id)
                            .with_for_update(nowait=True)
                        )
                        == user_id
                    )
                first.commit()
                assert termino.wait(timeout=15)
            finally:
                first.rollback()
                worker.join(timeout=15)
                monkeypatch.setattr(module, "lock_second_factor", original)
            assert not worker.is_alive()
            assert errores == []

    comprobar_espera(
        ingreso_id,
        lambda session: two_factor.complete_sign_in(
            session,
            settings,
            challenge,
            totp.code_for(secret, totp.current_step()),
            client_ip="198.51.100.11",
            user_agent=None,
        ),
        two_factor,
    )
    comprobar_espera(
        recuperacion_id,
        lambda session: two_factor_recovery.complete(
            session,
            recuperacion_email,
            CLAVE,
            client_ip="198.51.100.12",
            user_agent=None,
        ),
        two_factor_recovery,
    )
    comprobar_espera(
        confirmacion_id,
        lambda session: two_factor_recovery.confirm(
            session,
            settings,
            confirm_token,
            CLAVE,
            client_ip="198.51.100.13",
            user_agent=None,
        ),
        two_factor_recovery,
    )
    with Session(app_engine) as comprobacion:
        ingreso_pendiente = comprobacion.scalar(
            select(TwoFactorRecovery).where(TwoFactorRecovery.user_id == ingreso_id)
        )
        assert ingreso_pendiente is not None
        assert ingreso_pendiente.canceled_at is not None
        assert comprobacion.get(UserTwoFactor, ingreso_id) is not None
        recuperacion_terminada = comprobacion.scalar(
            select(TwoFactorRecovery).where(TwoFactorRecovery.user_id == recuperacion_id)
        )
        assert recuperacion_terminada is not None
        assert recuperacion_terminada.completed_at is not None
        assert comprobacion.get(UserTwoFactor, recuperacion_id) is None


def test_las_funciones_security_definer_buscan_en_pg_temp_al_final(
    app_engine: Engine, migrated_database: None
) -> None:
    """Una función que corre con los permisos del dueño fija su ruta de búsqueda y deja pg_temp
    de último: si no lo nombra, PostgreSQL busca las tablas primero en el esquema temporal de
    quien llama, y una tabla temporal con el mismo nombre suplantaría a la real."""
    with Session(app_engine) as session:
        rutas = session.execute(
            text(
                "SELECT p.proname, p.proconfig FROM pg_proc p "
                "JOIN pg_namespace n ON n.oid = p.pronamespace "
                "WHERE n.nspname = 'public' AND p.prosecdef"
            )
        ).all()

    assert rutas
    for nombre, config in rutas:
        ruta = next((c for c in config or [] if c.startswith("search_path=")), None)
        assert ruta is not None, nombre
        assert ruta.replace(" ", "").endswith(",pg_temp"), (nombre, ruta)


def test_la_aplicacion_no_puede_crear_tablas_temporales(
    app_engine: Engine, migrated_database: None
) -> None:
    """Segunda barrera de lo anterior: aletheia_app no tiene el permiso TEMP en la base."""
    with Session(app_engine) as session:
        puede = session.scalar(
            text("SELECT has_database_privilege(current_user, current_database(), 'TEMP')")
        )

    assert puede is False
