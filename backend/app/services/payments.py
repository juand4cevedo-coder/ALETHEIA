"""Procesa las notificaciones de Wompi y activa la suscripción (HU-027, DAT-10).

Un webhook solo avisa que algo cambió; nunca se usan sus datos para decidir qué activar.
Wompi firma `transaction.id`, `transaction.status` y `transaction.amount_in_cents` (las
propiedades que la propia notificación declara en signature.properties), pero no firma
`reference`: alguien con una notificación válida ya entregada podría reenviarla con la
referencia cambiada para activar el plan de otra organización. Por eso, una vez que la firma
verifica, se vuelve a pedir la transacción completa con GET /transactions/{id} (firmado con
la llave privada, no con nada que llegó en la petición pública) y solo esa respuesta decide
la referencia, el estado y el monto que se aplican.

Cada notificación con firma válida se guarda una sola vez (índice único en gateway +
gateway_event_id, por transacción y estado): un reintento de Wompi por no haber recibido 200
no activa nada dos veces. Una notificación con firma inválida se guarda aparte, con una clave
que nunca choca con la de una válida futura para la misma transacción: si chocara, cualquiera
que mandara una firma inválida primero podría bloquear para siempre la activación real
(RN-018).

Quien manda notificaciones falsas no gasta nada: por eso las inválidas tienen tope por IP
(rate_limit.WEBHOOK_INVALID_IP). Pasado el tope se responden igual con 200, pero ya no se
guardan, y nunca cuentan como eventos pendientes en la consola de la plataforma.
"""

import datetime
import uuid
from typing import Any, Final

from dateutil.relativedelta import relativedelta
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.adapters import wompi
from app.db.tenancy import TenantContext, set_tenant
from app.models import AuditLog, Organization, PaymentEvent, Plan, Subscription
from app.services import (
    payment_emails,
    pricing,
    rate_limit,
    receipts,
    subscription_expiration,
)
from app.services.checkout import Referencia, leer_referencia

_DURACION: Final = {"monthly": relativedelta(months=1), "annual": relativedelta(years=1)}
# Solo los estados finales de una transacción generan un evento que procesamos; PENDING no
# se notifica por webhook según la guía de Payment Methods.
_ESTADOS_FINALES: Final = frozenset({"APPROVED", "DECLINED", "VOIDED", "ERROR"})
# Lo que cabe del identificador anunciado en la clave de una notificación inválida, para que
# la clave completa no pase de los 100 caracteres de gateway_event_id: 40 + ":" + estado (8)
# + ":invalida:" (10) + UUID (36) = 95. Un identificador real de Wompi es mucho más corto.
_ID_INVALIDA_MAX: Final = 40


def procesar_evento(
    session: Session,
    payload: dict[str, Any],
    creds: wompi.Credenciales,
    *,
    client_ip: str | None = None,
) -> None:
    datos = payload.get("data")
    transaccion_webhook = datos.get("transaction") if isinstance(datos, dict) else None
    if not isinstance(transaccion_webhook, dict):
        return  # otro tipo de evento (p. ej. nequi_token.updated): no lo procesamos todavía
    transaction_id = str(transaccion_webhook.get("id", ""))
    estado_anunciado = str(transaccion_webhook.get("status", ""))
    if not transaction_id or estado_anunciado not in _ESTADOS_FINALES:
        return
    valida = wompi.firma_de_webhook_es_valida(payload, creds.events_secret)

    if not valida:
        if client_ip is not None:
            try:
                rate_limit.hit(session, rate_limit.WEBHOOK_INVALID_IP, client_ip)
            except rate_limit.RateLimitExceededError:
                return
        # Clave única propia, para que nunca reserve la que usará la notificación real.
        session.execute(
            insert(PaymentEvent).values(
                gateway="wompi",
                gateway_event_id=(
                    f"{transaction_id[:_ID_INVALIDA_MAX]}:{estado_anunciado}:invalida:"
                    f"{uuid.uuid7()}"
                ),
                event_type=str(payload.get("event", "transaction.updated"))[:60],
                signature_valid=False,
                payload={"status": estado_anunciado},
            )
        )
        return

    # A partir de aquí nada del payload público decide nada: se vuelve a pedir la transacción
    # con la llave privada y solo esa respuesta se usa.
    transaccion = wompi.consultar_transaccion(creds, transaction_id)
    if transaccion.status not in _ESTADOS_FINALES:
        return
    _registrar_y_aplicar(session, transaccion, str(payload.get("event", "transaction.updated")))


def reconciliar(session: Session, creds: wompi.Credenciales, transaction_id: str) -> None:
    """Red de seguridad para un webhook que nunca llegó (EVT-007): vuelve a pedir la misma
    transacción y la aplica por el mismo camino que un webhook válido, con la misma clave de
    deduplicación. Si el webhook sí llegó, esto encuentra la fila que ya existe y no hace nada;
    si no llegó, activa o rechaza el plan con la respuesta de Wompi, nunca con una suposición."""
    transaccion = wompi.consultar_transaccion(creds, transaction_id)
    if transaccion.status not in _ESTADOS_FINALES:
        return  # sigue pendiente: el checkout todavía puede recibir el webhook más tarde
    _registrar_y_aplicar(session, transaccion, "reconcile")


def aplicar_consultada(session: Session, transaccion: wompi.Transaccion) -> None:
    """Igual que `reconciliar`, con una transacción que el servidor ya consultó a Wompi."""
    if transaccion.status in _ESTADOS_FINALES:
        _registrar_y_aplicar(session, transaccion, "reconcile")


def _registrar_y_aplicar(session: Session, transaccion: wompi.Transaccion, event_type: str) -> None:
    resultado = session.execute(
        insert(PaymentEvent)
        .values(
            gateway="wompi",
            gateway_event_id=f"{transaccion.id}:{transaccion.status}"[:100],
            event_type=event_type[:60],
            signature_valid=True,
            payload={
                "status": transaccion.status,
                "reference": transaccion.reference,
                "amount_in_cents": transaccion.amount_in_cents,
            },
        )
        .on_conflict_do_nothing(index_elements=["gateway", "gateway_event_id"])
        .returning(PaymentEvent.id)
    )
    event_id = resultado.scalar_one_or_none()
    if event_id is None:
        return  # ya se procesó esta transacción con este estado
    referencia = leer_referencia(transaccion.reference)
    if referencia is None:
        return
    _aplicar(session, referencia, transaccion, event_id)


def _aplicar(
    session: Session, referencia: Referencia, transaccion: wompi.Transaccion, event_id: Any
) -> None:
    set_tenant(session, TenantContext(organization_id=referencia.organization_id))
    organization = session.scalar(
        select(Organization).where(Organization.id == referencia.organization_id).with_for_update()
    )
    subscription = session.scalar(
        select(Subscription)
        .where(Subscription.organization_id == referencia.organization_id)
        .with_for_update()
    )
    plan = session.scalar(select(Plan).where(Plan.code == referencia.plan_code))
    if organization is None or subscription is None or plan is None:
        return
    now = datetime.datetime.now(datetime.UTC)
    event = session.get(PaymentEvent, event_id)
    if event is not None:
        event.processed_at = now
    # Esta transacción ya llegó a un estado final: deja de bloquear un cobro nuevo. Si para
    # entonces ya hay otra referencia pendiente (un cobro posterior), esa no se toca.
    if subscription.pending_checkout_reference == transaccion.reference:
        subscription.pending_checkout_reference = None

    # El plan más los usuarios adicionales que se cobraron, según la referencia.
    esperado = pricing.quote(plan, referencia.billing_cycle, referencia.extra_users)
    if transaccion.status == "APPROVED" and (
        esperado is None or transaccion.amount_in_cents != esperado.total_cop * 100
    ):
        # El monto que de verdad cobró Wompi no es el que pide la referencia (el plan y sus
        # usuarios adicionales): no se activa nada con un cobro que no corresponde (RN-032).
        action = "payment_declined"
    elif transaccion.status == "APPROVED" and esperado is not None:
        # Renovar el mismo plan antes de que venza suma el periodo al que ya estaba pagado; un
        # plan distinto, o un acceso que no era de pago, empieza hoy.
        renews = (
            subscription.status == "active"
            and subscription.access_source == "payment"
            and subscription.plan_id == plan.id
            and subscription.current_period_end is not None
            and subscription.current_period_end > now
        )
        starts = (
            subscription.current_period_end if renews and subscription.current_period_end else now
        )
        subscription.plan_id = plan.id
        subscription.status = "active"
        subscription.billing_cycle = referencia.billing_cycle
        subscription.access_source = "payment"
        subscription.current_period_end = starts + _DURACION[referencia.billing_cycle]
        subscription.read_only_until = None
        if organization.status == "read_only":
            organization.status = "active"
        subscription_expiration.schedule(
            session, referencia.organization_id, subscription.current_period_end
        )
        receipts.issue(
            session,
            organization_id=referencia.organization_id,
            organization_name=organization.name,
            payment_event_id=event_id,
            transaction_id=transaccion.id,
            payment_method=transaccion.payment_method_type,
            amount_cop=transaccion.amount_in_cents // 100,
            extra_users=esperado.extra_users,
            extra_users_cop=esperado.extra_users_cop,
            plan_name=plan.name,
            billing_cycle=referencia.billing_cycle,
            period_start=starts,
            period_end=subscription.current_period_end,
            issued_at=now,
        )
        from app.services import renewals

        renewals.schedule_if_linked(
            session, referencia.organization_id, subscription.current_period_end
        )
        payment_emails.schedule_for_owners(
            session,
            referencia.organization_id,
            plan_code=referencia.plan_code,
            cycle=referencia.billing_cycle,
            period_end=subscription.current_period_end,
            event_id=event_id,
        )
        action = "payment_approved"
    else:
        action = "payment_declined"
    session.add(
        AuditLog(
            organization_id=referencia.organization_id,
            actor_user_id=None,
            action=action,
            target_id=subscription.id,
            ip=None,
            user_agent=None,
            created_at=now,
        )
    )
