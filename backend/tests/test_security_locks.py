"""Coordinación entre transacciones que modifican el segundo factor."""

import threading
import uuid

from sqlalchemy import Engine, text
from sqlalchemy.orm import Session

from app.db.locks import lock_second_factor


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
