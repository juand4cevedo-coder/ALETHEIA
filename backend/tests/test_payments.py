"""Procesa las notificaciones de Wompi una sola vez, sin fiarse de lo que venga en ellas."""

import datetime
import hashlib
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import Secret
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.adapters import wompi
from app.api.deps import get_session
from app.core.config import Settings
from app.db.tenancy import TenantContext, set_tenant
from app.main import create_app
from app.models import AuditLog, Job, PaymentEvent, Subscription
from app.services import checkout, payment_emails, payments, platform_insights, rate_limit
from tests.organizations import Oficina, crear_oficina

_SECRETO = "test_events_x"
_MENSUAL_ESENCIAL_CENTAVOS = 29_900 * 100


def _credenciales() -> wompi.Credenciales:
    return wompi.Credenciales(
        public_key="pub_test_x",
        private_key="prv_test_x",
        integrity_secret="test_integrity_x",  # noqa: S106
        events_secret=_SECRETO,
        base_url="https://sandbox.wompi.co/v1",
    )


def _webhook(transaction_id: str, status: str, *, checksum_valido: bool = True) -> dict[str, Any]:
    """Un webhook real solo confirma id y estado; nunca lleva la referencia ni el monto que
    este servicio usa para decidir algo (ver el docstring de payments.py)."""
    propiedades = ["transaction.id", "transaction.status"]
    timestamp = 1700000000
    cadena = f"{transaction_id}{status}{timestamp}{_SECRETO}"
    checksum = hashlib.sha256(cadena.encode()).hexdigest() if checksum_valido else "0" * 64
    return {
        "event": "transaction.updated",
        "data": {"transaction": {"id": transaction_id, "status": status}},
        "signature": {"properties": propiedades, "checksum": checksum},
        "timestamp": timestamp,
    }


@pytest.mark.parametrize("checksum", ["á" * 64, "0" * 63, "g" * 64])
def test_checksum_malformado_se_rechaza(checksum: str) -> None:
    evento = _webhook("tx-1", "APPROVED")
    evento["signature"]["checksum"] = checksum
    assert not wompi.firma_de_webhook_es_valida(evento, _SECRETO)


@pytest.mark.parametrize("payload", [[], None, "texto", 42])
def test_webhook_ignora_json_que_no_es_objeto(settings: Settings, payload: object) -> None:
    with TestClient(create_app(settings)) as client:
        response = client.post("/api/v1/webhooks/wompi", json=payload)
    assert response.status_code == 200


def _en_prueba(db: Session, office: Oficina) -> Subscription:
    set_tenant(db, TenantContext(office.organization_id, office.owner.id))
    subscription = db.scalars(
        select(Subscription).where(Subscription.organization_id == office.organization_id)
    ).one()
    subscription.status = "trial"
    subscription.billing_cycle = "none"
    subscription.trial_ends_at = datetime.datetime.now(datetime.UTC) + datetime.timedelta(days=7)
    db.flush()
    return subscription


def _consultar_falsa(transaccion: wompi.Transaccion) -> object:
    def consultar(_creds: wompi.Credenciales, _transaction_id: str) -> wompi.Transaccion:
        return transaccion

    return consultar


def test_un_pago_aprobado_activa_la_suscripcion_y_audita(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    office = crear_oficina(db)
    subscription = _en_prueba(db, office)
    reference = checkout.referencia_nueva(office.organization_id, "essential", "monthly")
    transaccion = wompi.Transaccion(
        id="tx-1",
        status="APPROVED",
        reference=reference,
        amount_in_cents=_MENSUAL_ESENCIAL_CENTAVOS,
    )
    consultar = _consultar_falsa(transaccion)
    monkeypatch.setattr(wompi, "consultar_transaccion", consultar)

    payments.procesar_evento(db, _webhook("tx-1", "APPROVED"), _credenciales())

    db.refresh(subscription)
    assert subscription.status == "active"
    assert subscription.billing_cycle == "monthly"
    assert subscription.access_source == "payment"
    assert subscription.current_period_end is not None
    assert subscription.pending_checkout_reference is None
    assert (
        db.scalar(
            select(func.count()).select_from(AuditLog).where(AuditLog.action == "payment_approved")
        )
        == 1
    )


def test_un_pago_rechazado_no_activa_nada(db: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    office = crear_oficina(db)
    subscription = _en_prueba(db, office)
    reference = checkout.referencia_nueva(office.organization_id, "essential", "monthly")
    transaccion = wompi.Transaccion(
        id="tx-1",
        status="DECLINED",
        reference=reference,
        amount_in_cents=_MENSUAL_ESENCIAL_CENTAVOS,
    )
    consultar = _consultar_falsa(transaccion)
    monkeypatch.setattr(wompi, "consultar_transaccion", consultar)

    payments.procesar_evento(db, _webhook("tx-1", "DECLINED"), _credenciales())

    db.refresh(subscription)
    assert subscription.status == "trial"
    assert (
        db.scalar(
            select(func.count()).select_from(AuditLog).where(AuditLog.action == "payment_declined")
        )
        == 1
    )


def test_un_monto_distinto_al_del_plan_no_activa_nada(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    office = crear_oficina(db)
    subscription = _en_prueba(db, office)
    reference = checkout.referencia_nueva(office.organization_id, "essential", "monthly")
    # Wompi dice APPROVED, pero por un centavo menos del precio del plan: no se activa.
    transaccion = wompi.Transaccion(
        id="tx-1",
        status="APPROVED",
        reference=reference,
        amount_in_cents=_MENSUAL_ESENCIAL_CENTAVOS - 1,
    )
    consultar = _consultar_falsa(transaccion)
    monkeypatch.setattr(wompi, "consultar_transaccion", consultar)

    payments.procesar_evento(db, _webhook("tx-1", "APPROVED"), _credenciales())

    db.refresh(subscription)
    assert subscription.status == "trial"
    assert (
        db.scalar(
            select(func.count()).select_from(AuditLog).where(AuditLog.action == "payment_declined")
        )
        == 1
    )


def test_una_firma_invalida_no_consulta_a_wompi_ni_activa_nada(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    office = crear_oficina(db)
    subscription = _en_prueba(db, office)

    def no_deberia_llamarse(_creds: wompi.Credenciales, _transaction_id: str) -> wompi.Transaccion:
        pytest.fail("Una notificación con firma inválida no debe consultar la transacción.")

    monkeypatch.setattr(wompi, "consultar_transaccion", no_deberia_llamarse)

    payments.procesar_evento(
        db, _webhook("tx-1", "APPROVED", checksum_valido=False), _credenciales()
    )

    db.refresh(subscription)
    assert subscription.status == "trial"
    guardado = db.scalars(select(PaymentEvent).where(PaymentEvent.gateway == "wompi")).one()
    assert guardado.signature_valid is False


def test_una_firma_invalida_nunca_bloquea_la_clave_de_la_real(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """La reserva P1: una notificación falsa no puede impedir que la real, llegada después,
    sí active el plan."""
    office = crear_oficina(db)
    subscription = _en_prueba(db, office)
    reference = checkout.referencia_nueva(office.organization_id, "essential", "monthly")
    transaccion = wompi.Transaccion(
        id="tx-1",
        status="APPROVED",
        reference=reference,
        amount_in_cents=_MENSUAL_ESENCIAL_CENTAVOS,
    )
    consultar = _consultar_falsa(transaccion)
    monkeypatch.setattr(wompi, "consultar_transaccion", lambda *a: None)
    payments.procesar_evento(
        db, _webhook("tx-1", "APPROVED", checksum_valido=False), _credenciales()
    )
    monkeypatch.setattr(wompi, "consultar_transaccion", consultar)

    payments.procesar_evento(db, _webhook("tx-1", "APPROVED"), _credenciales())

    db.refresh(subscription)
    assert subscription.status == "active"
    assert (
        db.scalar(
            select(func.count()).select_from(PaymentEvent).where(PaymentEvent.gateway == "wompi")
        )
        == 2
    )


def test_el_mismo_evento_repetido_no_se_procesa_dos_veces(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    office = crear_oficina(db)
    subscription = _en_prueba(db, office)
    reference = checkout.referencia_nueva(office.organization_id, "essential", "monthly")
    transaccion = wompi.Transaccion(
        id="tx-1",
        status="APPROVED",
        reference=reference,
        amount_in_cents=_MENSUAL_ESENCIAL_CENTAVOS,
    )
    consultar = _consultar_falsa(transaccion)
    monkeypatch.setattr(wompi, "consultar_transaccion", consultar)
    evento = _webhook("tx-1", "APPROVED")

    payments.procesar_evento(db, evento, _credenciales())
    db.refresh(subscription)
    subscription.status = "canceled"  # si se reprocesa, esto se vería sobrescrito
    db.flush()

    payments.procesar_evento(db, evento, _credenciales())

    db.refresh(subscription)
    assert subscription.status == "canceled"
    assert (
        db.scalar(
            select(func.count()).select_from(PaymentEvent).where(PaymentEvent.gateway == "wompi")
        )
        == 1
    )


def test_una_referencia_que_no_es_nuestra_se_ignora(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    transaccion = wompi.Transaccion(
        id="tx-1",
        status="APPROVED",
        reference="otra-integracion-cualquiera",
        amount_in_cents=1,
    )
    consultar = _consultar_falsa(transaccion)
    monkeypatch.setattr(wompi, "consultar_transaccion", consultar)

    payments.procesar_evento(db, _webhook("tx-1", "APPROVED"), _credenciales())

    # No debe lanzar ni dejar nada activado; solo queda el PaymentEvent guardado.
    guardado = db.scalars(select(PaymentEvent).where(PaymentEvent.gateway == "wompi")).one()
    assert guardado.signature_valid is True


def test_reconciliar_activa_un_cobro_cuyo_webhook_nunca_llego(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    office = crear_oficina(db)
    subscription = _en_prueba(db, office)
    reference = checkout.referencia_nueva(office.organization_id, "essential", "monthly")
    subscription.pending_checkout_reference = reference
    db.flush()
    transaccion = wompi.Transaccion(
        id="tx-1",
        status="APPROVED",
        reference=reference,
        amount_in_cents=_MENSUAL_ESENCIAL_CENTAVOS,
    )
    monkeypatch.setattr(wompi, "consultar_transaccion", _consultar_falsa(transaccion))

    payments.reconciliar(db, _credenciales(), "tx-1")

    db.refresh(subscription)
    assert subscription.status == "active"
    assert subscription.pending_checkout_reference is None


def test_reconciliar_no_duplica_un_cobro_que_el_webhook_ya_activo(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    office = crear_oficina(db)
    subscription = _en_prueba(db, office)
    reference = checkout.referencia_nueva(office.organization_id, "essential", "monthly")
    transaccion = wompi.Transaccion(
        id="tx-1",
        status="APPROVED",
        reference=reference,
        amount_in_cents=_MENSUAL_ESENCIAL_CENTAVOS,
    )
    monkeypatch.setattr(wompi, "consultar_transaccion", _consultar_falsa(transaccion))
    payments.procesar_evento(db, _webhook("tx-1", "APPROVED"), _credenciales())
    db.refresh(subscription)
    subscription.status = "canceled"  # si reconciliar lo reaplica, esto se vería sobrescrito
    db.flush()

    payments.reconciliar(db, _credenciales(), "tx-1")

    db.refresh(subscription)
    assert subscription.status == "canceled"
    assert (
        db.scalar(
            select(func.count()).select_from(PaymentEvent).where(PaymentEvent.gateway == "wompi")
        )
        == 1
    )


def test_reconciliar_no_hace_nada_si_wompi_sigue_sin_resolver(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    office = crear_oficina(db)
    subscription = _en_prueba(db, office)
    transaccion = wompi.Transaccion(
        id="tx-1", status="PENDING", reference="otra", amount_in_cents=1
    )
    monkeypatch.setattr(wompi, "consultar_transaccion", _consultar_falsa(transaccion))

    payments.reconciliar(db, _credenciales(), "tx-1")

    db.refresh(subscription)
    assert subscription.status == "trial"
    assert db.scalar(select(func.count()).select_from(PaymentEvent)) == 0


def test_un_estado_pendiente_no_genera_evento_ni_consulta_a_wompi(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    def no_deberia_llamarse(_creds: wompi.Credenciales, _transaction_id: str) -> wompi.Transaccion:
        pytest.fail("Un estado PENDING no se consulta: Wompi no lo notifica por webhook.")

    monkeypatch.setattr(wompi, "consultar_transaccion", no_deberia_llamarse)

    payments.procesar_evento(db, _webhook("tx-1", "PENDING"), _credenciales())

    assert db.scalar(select(func.count()).select_from(PaymentEvent)) == 0


def test_un_pago_aprobado_manda_el_comprobante_y_programa_el_aviso_de_renovacion(
    db: Session, monkeypatch: pytest.MonkeyPatch, settings: Settings
) -> None:
    office = crear_oficina(db)
    subscription = _en_prueba(db, office)
    reference = checkout.referencia_nueva(office.organization_id, "essential", "monthly")
    transaccion = wompi.Transaccion(
        id="tx-9",
        status="APPROVED",
        reference=reference,
        amount_in_cents=_MENSUAL_ESENCIAL_CENTAVOS,
    )
    monkeypatch.setattr(wompi, "consultar_transaccion", _consultar_falsa(transaccion))

    payments.procesar_evento(db, _webhook("tx-9", "APPROVED"), _credenciales())

    queued = {
        job.payload["template"]: job
        for job in db.scalars(select(Job).where(Job.kind == "email_send"))
        if str(job.payload.get("template", "")).startswith(("payment_", "subscription_"))
    }
    assert set(queued) == {
        payment_emails.APPROVED_TEMPLATE,
        payment_emails.REMINDER_TEMPLATE,
    }
    assert queued[payment_emails.APPROVED_TEMPLATE].payload["user_id"] == str(office.owner.id)
    # El aviso sale siete días antes de que venza el plan, no ahora.
    reminder = queued[payment_emails.REMINDER_TEMPLATE]
    assert subscription.current_period_end is not None
    assert reminder.run_after > datetime.datetime.now(datetime.UTC) + datetime.timedelta(days=20)

    receipt = payment_emails.receipt_email(
        db, dict(queued[payment_emails.APPROVED_TEMPLATE].payload), settings
    )
    assert receipt is not None
    assert receipt.to == office.owner.email
    assert "Recibimos el pago" in receipt.subject
    assert "$" in receipt.text
    notice = payment_emails.reminder_email(db, dict(reminder.payload), settings)
    assert notice is not None
    assert "vence" in notice.subject

    # Si el plan se renueva antes del aviso, ya no hay nada que recordar.
    subscription.current_period_end = subscription.current_period_end + datetime.timedelta(days=30)
    db.flush()
    assert payment_emails.reminder_email(db, dict(reminder.payload), settings) is None


def test_una_firma_invalida_con_un_identificador_enorme_se_guarda_sin_error(db: Session) -> None:
    """El identificador lo escribe quien manda la notificación: la clave guardada nunca pasa
    de los 100 caracteres de gateway_event_id, así que una falsa no termina en un 500."""
    payments.procesar_evento(
        db, _webhook("x" * 500, "APPROVED", checksum_valido=False), _credenciales()
    )

    guardado = db.scalars(select(PaymentEvent).where(PaymentEvent.gateway == "wompi")).one()
    assert guardado.signature_valid is False
    assert len(guardado.gateway_event_id) <= 100


def test_las_firmas_invalidas_tienen_tope_por_ip(db: Session) -> None:
    """Pasado el tope, una IP que manda notificaciones falsas ya no agrega filas; otra IP sí."""
    for numero in range(rate_limit.WEBHOOK_INVALID_IP.max_attempts + 5):
        payments.procesar_evento(
            db,
            _webhook(f"tx-{numero}", "APPROVED", checksum_valido=False),
            _credenciales(),
            client_ip="203.0.113.7",
        )
    payments.procesar_evento(
        db,
        _webhook("tx-otra", "APPROVED", checksum_valido=False),
        _credenciales(),
        client_ip="198.51.100.2",
    )

    guardados = db.scalar(
        select(func.count()).select_from(PaymentEvent).where(PaymentEvent.gateway == "wompi")
    )
    assert guardados == rate_limit.WEBHOOK_INVALID_IP.max_attempts + 1


def test_una_firma_invalida_no_cuenta_como_pago_pendiente(db: Session) -> None:
    """El resumen de la plataforma muestra lo que exige acción: una notificación falsa no lo es."""
    payments.procesar_evento(
        db, _webhook("tx-1", "APPROVED", checksum_valido=False), _credenciales()
    )

    assert platform_insights.overview(db).payment_events_pending == 0


def test_la_ruta_del_webhook_aplica_el_tope_por_ip(settings: Settings, db: Session) -> None:
    """La ruta pública pasa la IP de quien llama: pasado el tope, Wompi (o quien se haga pasar
    por Wompi) recibe 200 igual, pero la base deja de crecer."""
    con_wompi = settings.model_copy(
        update={
            "wompi_public_key": "pub_test_x",
            "wompi_private_key": Secret("prv_test_x"),
            "wompi_integrity_secret": Secret("test_integrity_x"),
            "wompi_events_secret": Secret(_SECRETO),
        }
    )
    app = create_app(con_wompi)
    app.dependency_overrides[get_session] = lambda: db
    intentos = rate_limit.WEBHOOK_INVALID_IP.max_attempts + 3
    with TestClient(app) as client:
        respuestas = [
            client.post(
                "/api/v1/webhooks/wompi",
                json=_webhook(f"tx-{numero}", "APPROVED", checksum_valido=False),
            ).status_code
            for numero in range(intentos)
        ]

    assert respuestas == [200] * intentos
    guardados = db.scalar(
        select(func.count()).select_from(PaymentEvent).where(PaymentEvent.gateway == "wompi")
    )
    assert guardados == rate_limit.WEBHOOK_INVALID_IP.max_attempts
