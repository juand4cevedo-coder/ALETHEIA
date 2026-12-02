"""Comprobantes de pago de ALETHEIA en PDF y en el navegador."""

import datetime
import io

import pytest
from pypdf import PdfReader
from reportlab.lib.colors import Color, white
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.adapters import wompi
from app.core.config import Settings
from app.db.tenancy import TenantContext, set_tenant
from app.models import Job, PaymentReceipt
from app.services import checkout, payment_emails, payments, receipt_pdf, receipts
from tests.conftest import NuevoCliente
from tests.organizations import Oficina, crear_miembro, crear_oficina
from tests.pdf_accessibility import array, assert_tagged_pages, dictionary, structure
from tests.test_cases_list import _sesion
from tests.test_payments import (
    _MENSUAL_ESENCIAL_CENTAVOS,
    _consultar_falsa,
    _credenciales,
    _en_prueba,
    _webhook,
)


def _pagar(db: Session, monkeypatch: pytest.MonkeyPatch, office: Oficina, tx: str = "tx-1") -> None:
    reference = checkout.referencia_nueva(office.organization_id, "essential", "monthly")
    transaccion = wompi.Transaccion(
        id=tx,
        status="APPROVED",
        reference=reference,
        amount_in_cents=_MENSUAL_ESENCIAL_CENTAVOS,
        payment_method_type="CARD",
    )
    monkeypatch.setattr(wompi, "consultar_transaccion", _consultar_falsa(transaccion))
    payments.procesar_evento(db, _webhook(tx, "APPROVED"), _credenciales())


def _comprobantes(db: Session, office: Oficina) -> list[PaymentReceipt]:
    set_tenant(db, TenantContext(office.organization_id, office.owner.id))
    return list(db.scalars(select(PaymentReceipt)))


def test_el_pdf_mantiene_contraste_reforzado_en_sus_superficies() -> None:
    def luminance(color: Color) -> float:
        channels = (color.red, color.green, color.blue)
        linear = tuple(
            channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4
            for channel in channels
        )
        return sum(
            value * weight for value, weight in zip(linear, (0.2126, 0.7152, 0.0722), strict=True)
        )

    for text, background in (
        (receipt_pdf.INK, receipt_pdf.WATERMARK),
        (receipt_pdf.BRASS, receipt_pdf.WATERMARK),
        (receipt_pdf.INK_DEEP, white),
        (receipt_pdf.MUTED, white),
        (receipt_pdf.MUTED, receipt_pdf.WATERMARK),
        (receipt_pdf.MUTED, receipt_pdf.TINT),
        (receipt_pdf.OK, receipt_pdf.OK_TINT),
        (receipt_pdf.ON_INK_2, receipt_pdf.INK),
        (white, receipt_pdf.INK),
    ):
        dark, bright = sorted((luminance(text), luminance(background)))
        assert (bright + 0.05) / (dark + 0.05) >= 7


def test_el_pdf_conserva_datos_largos_y_reserva_espacio_para_el_pie() -> None:
    day = datetime.datetime(2026, 11, 30, 12, tzinfo=datetime.UTC)
    name = "W" * 120
    email = f"{'m' * 64}@{'m' * 62}.{'m' * 62}.{'m' * 60}.co"
    plan = "W" * 120
    receipt = PaymentReceipt(
        number="CP-2026-000007",
        issued_at=day,
        period_start=day,
        period_end=day + datetime.timedelta(days=30),
        buyer_name=name,
        buyer_email=email,
        billing_cycle="monthly",
        plan_name=plan,
        amount_cop=59_900,
        extra_users=1,
        extra_users_cop=19_900,
        gateway_transaction_id="0" * 100,
        payment_method="CARD",
    )
    reader = PdfReader(io.BytesIO(receipt_pdf.render(receipt)), strict=True)
    pages = [page.extract_text() for page in reader.pages]
    assert len(pages) == 2
    for index, page in enumerate(pages, start=1):
        assert f"Página {index}" in page
    assert name in pages[0].replace("\n", "")
    assert email in pages[0].replace("\n", "")
    assert plan in pages[0].replace("\n", "")
    assert receipt.gateway_transaction_id in pages[1].replace("\n", "")
    assert "No es una factura electrónica" in pages[1]

    document, parents = structure(reader)
    assert_tagged_pages(reader, parents)
    items = [dictionary(item.get_object()) for item in array(document["/K"])]
    roles = [str(item["/S"]) for item in items]
    assert roles[0] == "/H1"
    assert roles.count("/H2") == 4
    table = items[roles.index("/Table")]
    header, *rows = [dictionary(row.get_object()) for row in array(table["/K"])]
    assert len(rows) == 2
    for cell_ref in array(header["/K"]):
        cell = dictionary(cell_ref.get_object())
        assert str(cell["/S"]) == "/TH"
        assert str(dictionary(cell["/A"])["/Scope"]) == "/Column"
    assert all(len(array(row["/K"])) == 4 for row in rows)

    assert_receipt_links(reader)

    receipt.buyer_name = "Lucía Gómez"
    receipt.buyer_email = "lucia@example.com"
    receipt.plan_name = "Profesional"
    receipt.gateway_transaction_id = "tx-prueba"
    single = PdfReader(io.BytesIO(receipt_pdf.render(receipt)), strict=True)
    assert len(single.pages) == 1
    assert_tagged_pages(single, structure(single)[1])
    assert_receipt_links(single)


def assert_receipt_links(reader: PdfReader) -> None:
    document, parents = structure(reader)
    annotations = reader.pages[-1].annotations
    assert annotations is not None
    links = [
        node
        for node in array(document["/K"])
        if str(dictionary(node.get_object())["/S"]) == "/Link"
    ]
    expected = [
        ("Términos y condiciones de ALETHEIA", receipt_pdf.TERMS_URL),
        ("Superintendencia de Industria y Comercio", receipt_pdf.CONSUMER_AUTHORITY_URL),
    ]
    for ref, link_ref, (label, url) in zip(annotations, links, expected, strict=True):
        annotation = dictionary(ref.get_object())
        element = dictionary(link_ref.get_object())
        assert str(annotation["/Contents"]) == label == str(element["/Alt"])
        assert str(dictionary(annotation["/A"])["/URI"]) == url
        assert parents[annotation["/StructParent"]] == link_ref
        assert dictionary(array(element["/K"])[1]).raw_get("/Obj") == ref


def test_un_pago_aprobado_emite_un_comprobante_con_su_numero(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    office = crear_oficina(db)
    _en_prueba(db, office)

    _pagar(db, monkeypatch, office)

    (comprobante,) = _comprobantes(db, office)
    anio = datetime.datetime.now(receipts._BOGOTA).year
    assert comprobante.number.startswith(f"CP-{anio}-")
    assert comprobante.amount_cop == 29_900
    assert comprobante.billing_cycle == "monthly"
    assert comprobante.payment_method == "CARD"
    assert comprobante.gateway_transaction_id == "tx-1"
    assert comprobante.period_end > comprobante.period_start
    assert comprobante.buyer_email == office.owner.email


def test_el_mismo_pago_repetido_no_emite_otro_comprobante(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    office = crear_oficina(db)
    _en_prueba(db, office)
    _pagar(db, monkeypatch, office)
    _pagar(db, monkeypatch, office)  # el mismo evento llega otra vez

    assert len(_comprobantes(db, office)) == 1


def test_dos_pagos_distintos_numeran_en_orden(db: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    office = crear_oficina(db)
    _en_prueba(db, office)
    _pagar(db, monkeypatch, office, "tx-1")
    _pagar(db, monkeypatch, office, "tx-2")

    primero, segundo = sorted(_comprobantes(db, office), key=lambda c: c.number)
    assert int(segundo.number.rsplit("-", 1)[1]) == int(primero.number.rsplit("-", 1)[1]) + 1


def test_el_correo_del_pago_nombra_el_comprobante(
    db: Session, monkeypatch: pytest.MonkeyPatch, settings: Settings
) -> None:
    office = crear_oficina(db)
    _en_prueba(db, office)
    _pagar(db, monkeypatch, office)
    (comprobante,) = _comprobantes(db, office)
    job = db.scalars(select(Job).where(Job.kind == "email_send")).first()
    assert job is not None

    correo = payment_emails.receipt_email(db, job.payload, settings)

    assert correo is not None
    assert comprobante.number in correo.text
    assert "/app/facturacion" in correo.text


def test_el_pdf_trae_el_numero_el_valor_y_aclara_que_no_es_factura(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    office = crear_oficina(db)
    _en_prueba(db, office)
    _pagar(db, monkeypatch, office)
    (comprobante,) = _comprobantes(db, office)

    pdf = receipt_pdf.render(comprobante)

    assert pdf.startswith(b"%PDF")
    lector = PdfReader(io.BytesIO(pdf))
    assert str(lector.root_object["/Lang"]) == "es-CO"
    (pagina,) = lector.pages
    texto = pagina.extract_text()
    for esperado in (
        "Comprobante de pago",
        comprobante.number,
        "ALETHEIA",
        "EMITIDO POR",
        "RECIBIDO DE",
        "NIT 1214744661-9",
        "Total pagado",
        "No aplica",
        "No es una factura electrónica",
        "PAGADO",
    ):
        assert esperado in texto, esperado
    assert receipts.cop(comprobante.amount_cop) in texto


def test_lo_cobrado_en_el_ano_suma_los_comprobantes(
    owner_db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    db = owner_db
    office = crear_oficina(db)
    _en_prueba(db, office)
    _pagar(db, monkeypatch, office, "tx-1")
    _pagar(db, monkeypatch, office, "tx-2")
    anio = datetime.datetime.now(receipts._BOGOTA).year

    resultado = receipts.collected_in(db, anio)

    assert resultado.receipts >= 2
    assert resultado.collected_cop >= 2 * 29_900
    assert receipts.collected_in(db, anio - 5).receipts == 0


def test_el_responsable_lista_y_descarga_sus_comprobantes_y_los_demas_roles_no(
    dispositivo: NuevoCliente, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    office = crear_oficina(db)
    _en_prueba(db, office)
    _pagar(db, monkeypatch, office)
    (comprobante,) = _comprobantes(db, office)
    numero, comprobante_id = comprobante.number, comprobante.id
    cliente = _sesion(dispositivo, office.owner)

    lista = cliente.get("/api/v1/billing/receipts")
    assert lista.status_code == 200, lista.text
    assert [fila["number"] for fila in lista.json()] == [numero]
    assert lista.headers["cache-control"] == "no-store"

    pdf = cliente.get(f"/api/v1/billing/receipts/{comprobante_id}/pdf")
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert numero in pdf.headers["content-disposition"]
    assert pdf.content.startswith(b"%PDF")

    html_url = f"/api/v1/billing/receipts/{comprobante_id}/html"
    html = cliente.get(html_url)
    assert html.status_code == 200
    assert html.headers["content-type"] == "text/html; charset=utf-8"
    assert html.headers["cache-control"] == "no-store"
    assert html.headers["referrer-policy"] == "no-referrer"
    assert '<html lang="es-CO">' in html.text
    assert "<h1>Comprobante de pago</h1>" in html.text
    assert numero in html.text
    assert "<dt>Total pagado</dt><dd>$29.900 COP</dd>" in html.text
    assert f"/api/v1/billing/receipts/{comprobante_id}/pdf" in html.text
    assert dispositivo().get(html_url).status_code == 401
    abogado = crear_miembro(db, office, "abogado-recibos@example.test", "lawyer")
    assert _sesion(dispositivo, abogado).get(html_url).status_code == 403

    inexistente = cliente.get("/api/v1/billing/receipts/00000000-0000-0000-0000-000000000000/pdf")
    assert inexistente.status_code == 404
    assert dispositivo().get("/api/v1/billing/receipts").status_code == 401


def test_el_comprobante_de_un_despacho_no_se_ve_desde_otro(
    dispositivo: NuevoCliente, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    uno = crear_oficina(db)
    otro = crear_oficina(db)
    _en_prueba(db, uno)
    _pagar(db, monkeypatch, uno)
    (comprobante,) = _comprobantes(db, uno)
    comprobante_id = comprobante.id
    cliente_otro = _sesion(dispositivo, otro.owner)

    assert cliente_otro.get("/api/v1/billing/receipts").json() == []
    assert cliente_otro.get(f"/api/v1/billing/receipts/{comprobante_id}/pdf").status_code == 404
    assert cliente_otro.get(f"/api/v1/billing/receipts/{comprobante_id}/html").status_code == 404
