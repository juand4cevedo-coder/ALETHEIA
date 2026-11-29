"""Coordinación entre transacciones que modifican el segundo factor."""

import threading
import uuid

from sqlalchemy import Engine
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
