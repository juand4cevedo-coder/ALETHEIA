"""Comprobante de pago de ALETHEIA en PDF, en formato A4.

Lleva el formato de una factura profesional (quién emite, quién paga, detalle, totales y datos
del pago), pero se llama comprobante de pago: el vendedor es persona natural no responsable de
IVA y no expide factura electrónica, así que llamarlo factura sería inexacto.

El diseño sigue la identidad esmeralda y oro (ADR-064): Schibsted Grotesk para el texto, Bodoni
Moda para el logotipo, el título y el total, Geist Mono para números y referencias, y el oro solo
donde hay sello. La lechuza y los anillos del sello de fondo se dibujan con trazos vectoriales a
partir de la misma geometría del sitio (frontend/src/brand/geometria.ts), sin imágenes, para que
el archivo sea liviano y nítido a cualquier escala. Las fuentes salen de app/assets/fonts (ver
scripts/fuentes_pdf.py).
"""

import datetime
import io
import math
from collections.abc import Iterable
from html import escape
from pathlib import Path
from typing import Final, cast
from zoneinfo import ZoneInfo

from reportlab.lib.colors import Color, HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from app.models import PaymentReceipt
from app.services.pdf_structure import PDFStructure
from app.services.receipts import CYCLES, NOT_AN_INVOICE, cop, method_label

_BOGOTA: Final = ZoneInfo("America/Bogota")
_FONTS_DIR: Final = Path(__file__).resolve().parents[1] / "assets" / "fonts"

SANS: Final = "AletheiaSchibsted"
SANS_MEDIUM: Final = "AletheiaSchibstedMedium"
SANS_BOLD: Final = "AletheiaSchibstedSemiBold"
SERIF: Final = "AletheiaBodoni"
SERIF_ITALIC: Final = "AletheiaBodoniItalic"
MONO: Final = "AletheiaGeistMono"
_FONT_FILES: Final = {
    SANS: "SchibstedGrotesk-Regular.ttf",
    SANS_MEDIUM: "SchibstedGrotesk-Medium.ttf",
    SANS_BOLD: "SchibstedGrotesk-SemiBold.ttf",
    SERIF: "BodoniModa-Display.ttf",
    SERIF_ITALIC: "BodoniModa-Italic.ttf",
    MONO: "GeistMono-Regular.ttf",
}

# Quien vende: los mismos datos de los términos y condiciones (frontend/src/config/legal.ts).
SELLER_NAME: Final = "Juan Diego Acevedo Calderón"
SELLER_ID: Final = "NIT 1214744661-9"
SELLER_TAX: Final = "Persona natural no responsable de IVA"
SELLER_ADDRESS: Final = "Avenida 40 # 62-56, Bello, Antioquia, Colombia"
SELLER_EMAIL: Final = "contacto@aletheia.sbs"
SELLER_SITE: Final = "aletheia.sbs"
TERMS_URL: Final = f"https://{SELLER_SITE}/legal/terminos"
CONSUMER_AUTHORITY_URL: Final = "https://www.sic.gov.co/"

# Colores del comprobante. El texto usa al menos 7:1 sobre el fondo en el que se imprime.
INK: Final = HexColor("#07573e")
INK_DEEP: Final = HexColor("#074a35")
TEXT: Final = HexColor("#13201b")
MUTED: Final = HexColor("#43514a")
HAIRLINE: Final = HexColor("#dde4dc")
TINT: Final = HexColor("#f2f6f0")
WATERMARK: Final = HexColor("#e6f0ea")
BRASS: Final = HexColor("#624609")
BRASS_LIGHT: Final = HexColor("#c8962e")
OK: Final = HexColor("#18593d")
OK_TINT: Final = HexColor("#e8f3ed")
ON_INK_2: Final = HexColor("#eafaf2")

PAGE_W, PAGE_H = A4
MARGIN: Final = 52
CONTENT_W: Final = PAGE_W - 2 * MARGIN

# La lechuza de la marca en su retícula de 64 (geometria.ts, LECHUZA).
_BROW: Final = ((3, 8.5), (32, 26), (61, 8.5), (58.2, 17.1), (32, 33), (5.8, 17.1))
_BEAK: Final = ((32, 38.5), (35, 45.5), (32, 55.5), (29, 45.5))
_EYES: Final = ((19, 35.5), (45, 35.5))


def _register_fonts() -> None:
    registered = set(pdfmetrics.getRegisteredFontNames())
    for name, file in _FONT_FILES.items():
        if name not in registered:
            pdfmetrics.registerFont(TTFont(name, str(_FONTS_DIR / file)))


def _day(value: datetime.datetime) -> str:
    return value.astimezone(_BOGOTA).strftime("%d/%m/%Y")


_MONTHS: Final = (
    *("enero", "febrero", "marzo", "abril", "mayo", "junio"),
    *("julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"),
)


def _long_day(value: datetime.datetime) -> str:
    local = value.astimezone(_BOGOTA)
    return f"{local.day} de {_MONTHS[local.month - 1]} de {local.year}"


# Dibujo de la marca ---------------------------------------------------------------------------


def _polygon(pdf: canvas.Canvas, points: list[tuple[float, float]]) -> None:
    path = pdf.beginPath()
    path.moveTo(*points[0])
    for point in points[1:]:
        path.lineTo(*point)
    path.close()
    pdf.drawPath(path, stroke=0, fill=1)


def _owl(
    pdf: canvas.Canvas,
    left: float,
    top: float,
    size: float,
    ink: Color,
    gold: Color,
) -> None:
    """La lechuza (geometria.ts, LECHUZA): ceja en V con penachos, dos ojos en anillo, el pico y
    una sola pupila de oro. `left` y `top` son la esquina superior izquierda de su cuadro."""
    s = size / 64

    def point(x: float, y: float) -> tuple[float, float]:
        return left + x * s, top - y * s

    pdf.saveState()
    pdf.setFillColor(ink)
    pdf.setStrokeColor(ink)
    _polygon(pdf, [point(x, y) for x, y in _BROW])
    _polygon(pdf, [point(x, y) for x, y in _BEAK])
    pdf.setLineWidth(4.5 * s)
    for x, y in _EYES:
        pdf.circle(*point(x, y), 12.5 * s, stroke=1, fill=0)
    pdf.circle(*point(*_EYES[0]), 5 * s, stroke=0, fill=1)
    pdf.setFillColor(gold)
    pdf.circle(*point(*_EYES[1]), 5 * s, stroke=0, fill=1)
    pdf.restoreState()


def _symbol(pdf: canvas.Canvas, left: float, top: float, size: float) -> None:
    """El símbolo del encabezado: la lechuza esmeralda con la pupila de oro."""
    _owl(pdf, left, top, size, INK, BRASS_LIGHT)


def _logotype(pdf: canvas.Canvas, left: float, baseline: float, height: float) -> float:
    """ALETHEIA en Bodoni Moda con el espaciado del logotipo (0,3 em), con las mayúsculas a la
    altura pedida. Devuelve el ancho dibujado."""
    fuente = cast(TTFont, pdfmetrics.getFont(SERIF))
    cap = float(fuente.face.capHeight) / 1000
    size = height / cap
    word = "ALETHEIA"
    spacing = 0.3 * size
    pdf.saveState()
    pdf.setFillColor(TEXT)
    pdf.setFont(SERIF, size)
    text = pdf.beginText(left, baseline)
    text.setCharSpace(spacing)
    text.textOut(word)
    pdf.drawText(text)
    pdf.restoreState()
    return float(pdfmetrics.stringWidth(word, SERIF, size)) + spacing * (len(word) - 1)


def _emblem_watermark(pdf: canvas.Canvas, cx: float, cy: float, radius: float) -> None:
    """Los anillos del sello, grandes y en un verde casi blanco, como el fondo de seguridad de un
    certificado: el anillo de 64 marcas de la huella SHA-256. Sin la lechuza: asomaría junto a
    la tarjeta del total."""
    s = radius / 117
    pdf.saveState()
    pdf.setStrokeColor(WATERMARK)
    pdf.setLineCap(1)
    pdf.setLineWidth(1.6 * s)
    pdf.circle(cx, cy, 117 * s, stroke=1, fill=0)
    pdf.setLineWidth(1 * s)
    for r in (99, 80):
        pdf.circle(cx, cy, r * s, stroke=1, fill=0)
    for i in range(64):
        angle = i / 64 * math.tau + math.pi / 2
        long = i % 8 == 0
        inner = 95 - (10 if long else 5)
        pdf.setLineWidth((1.8 if long else 1) * s)
        c, si = math.cos(angle), math.sin(angle)
        pdf.line(cx + inner * s * c, cy + inner * s * si, cx + 95 * s * c, cy + 95 * s * si)
    pdf.restoreState()


# Texto ----------------------------------------------------------------------------------------


def _lines(value: str, font: str, size: float, width: float) -> list[str]:
    lines: list[str] = []
    for line in simpleSplit(value, font, size, width):
        start = 0
        used = 0.0
        for index, character in enumerate(line):
            advance = pdfmetrics.stringWidth(character, font, size)
            if used + advance > width and index > start:
                lines.append(line[start:index])
                start = index
                used = 0.0
            used += advance
        lines.append(line[start:])
    return lines


def _label(
    pdf: canvas.Canvas,
    x: float,
    y: float,
    text: str,
    *,
    color: Color = MUTED,
    right: bool = False,
) -> None:
    """Rótulo de sección: versalitas pequeñas, con un poco de aire entre letras."""
    value = text.upper()
    pdf.setFont(SANS_BOLD, 7)
    pdf.setFillColor(color)
    if right:
        x -= pdfmetrics.stringWidth(value, SANS_BOLD, 7) + 0.6 * (len(value) - 1)
    text_object = pdf.beginText(x, y)
    text_object.setCharSpace(0.6)
    text_object.textOut(value)
    # El espaciado entre letras es parte del estado de texto del PDF y sobrevive al bloque:
    # se devuelve a cero para que no se cuele en el resto del documento.
    text_object.setCharSpace(0)
    pdf.drawText(text_object)


def _text(
    pdf: canvas.Canvas,
    x: float,
    y: float,
    value: str,
    *,
    size: float = 9.5,
    font: str = SANS,
    color: Color = TEXT,
    width: float = 230,
    leading: float = 13.5,
) -> float:
    """Escribe un texto que puede ocupar varias líneas y devuelve dónde queda la siguiente."""
    pdf.setFont(font, size)
    pdf.setFillColor(color)
    for segment in _lines(value, font, size, width):
        pdf.drawString(x, y, segment)
        y -= leading
    return y


def _right(
    pdf: canvas.Canvas, x: float, y: float, value: str, *, font: str, size: float, color: Color
) -> None:
    pdf.setFont(font, size)
    pdf.setFillColor(color)
    pdf.drawRightString(x, y, value)


def _hairline(
    pdf: canvas.Canvas,
    y: float,
    x0: float = MARGIN,
    x1: float = PAGE_W - MARGIN,
    *,
    color: Color = HAIRLINE,
    width: float = 0.7,
) -> None:
    pdf.setStrokeColor(color)
    pdf.setLineWidth(width)
    pdf.line(x0, y, x1, y)


# Documento ------------------------------------------------------------------------------------


def _line_items(receipt: PaymentReceipt) -> Iterable[tuple[str, str, str, str, str]]:
    """Las filas del detalle: descripción, nota, cantidad, valor unitario y valor."""
    period = "al mes" if receipt.billing_cycle == "monthly" else "al año"
    plan_value = receipt.amount_cop - receipt.extra_users_cop
    yield (
        f"Plan {receipt.plan_name} de ALETHEIA",
        f"Suscripción {CYCLES[receipt.billing_cycle].lower()}",
        "1",
        cop(plan_value),
        cop(plan_value),
    )
    if receipt.extra_users > 0:
        people = "usuario adicional" if receipt.extra_users == 1 else "usuarios adicionales"
        unit = receipt.extra_users_cop // receipt.extra_users
        yield (
            f"{receipt.extra_users} {people}",
            f"{cop(unit)} cada uno, {period}",
            str(receipt.extra_users),
            cop(unit),
            cop(receipt.extra_users_cop),
        )


def render(receipt: PaymentReceipt) -> bytes:
    """Genera el comprobante y añade páginas cuando los datos requieren más espacio."""
    _register_fonts()
    buffer = io.BytesIO()
    pdf = canvas.Canvas(
        buffer, pagesize=A4, invariant=1, pageCompression=1, pdfVersion=(1, 7), lang="es-CO"
    )
    structure = PDFStructure(pdf)
    pdf.setTitle(f"Comprobante de pago {receipt.number}")
    pdf.setViewerPreference("DisplayDocTitle", "true")
    pdf.setAuthor("ALETHEIA")
    pdf.setSubject(f"Pago del plan {receipt.plan_name}")
    pdf.setCreator("ALETHEIA")
    right = PAGE_W - MARGIN
    page_number = 1
    top = PAGE_H - 50
    y = top
    foot = MARGIN + 6

    def footer() -> None:
        with structure.artifact():
            _text(
                pdf,
                MARGIN,
                foot + 30,
                "Gracias por confiar en ALETHEIA para custodiar su evidencia.",
                font=SERIF_ITALIC,
                size=10,
                color=INK_DEEP,
                width=CONTENT_W,
            )
            _hairline(pdf, foot + 18)
            pdf.setFont(SANS, 7.5)
            pdf.setFillColor(MUTED)
            pdf.drawString(MARGIN, foot + 4, f"ALETHEIA     {SELLER_SITE}     {SELLER_EMAIL}")
            pdf.setFont(MONO, 7.5)
            pdf.drawRightString(right, foot + 4, f"{receipt.number}     Página {page_number}")

    def reserve(height: float) -> None:
        nonlocal y, page_number
        if y - height >= foot + 40:
            return
        footer()
        pdf.showPage()
        page_number += 1
        with structure.artifact():
            y = _text(pdf, MARGIN, top, f"Comprobante de pago {receipt.number}", font=SANS_BOLD)
        y -= 20

    # Fondo: el emblema como marca de agua, cortado por el borde derecho, y la franja de tinta
    # con su filete de latón en el borde superior.
    with structure.artifact():
        _emblem_watermark(pdf, PAGE_W - 30, PAGE_H - 150, 150)
        pdf.setFillColor(INK)
        pdf.rect(0, PAGE_H - 6, PAGE_W, 6, stroke=0, fill=1)
        pdf.setFillColor(BRASS_LIGHT)
        pdf.rect(0, PAGE_H - 7.2, PAGE_W, 1.2, stroke=0, fill=1)
        _symbol(pdf, MARGIN, top + 2, 34)
        _logotype(pdf, MARGIN + 42, top - 19.5, 11)
        pdf.setFont(SANS, 7.5)
        pdf.setFillColor(MUTED)
        pdf.drawString(MARGIN + 42, top - 30, "Preservación de evidencia digital")
        _label(pdf, right, top - 4, "Documento de pago", color=BRASS, right=True)

    with structure.text("H1"):
        _right(pdf, right, top - 28, "Comprobante de pago", font=SERIF, size=23, color=TEXT)
    with structure.text("P"):
        _right(pdf, right, top - 44, f"N.º {receipt.number}", font=MONO, size=9.5, color=INK)

    # Resumen: lo que la persona busca primero, en una franja con tinte.
    y = top - 78
    band_h = 66
    with structure.artifact():
        pdf.setFillColor(TINT)
        pdf.setStrokeColor(HAIRLINE)
        pdf.setLineWidth(0.7)
        pdf.roundRect(MARGIN, y - band_h, CONTENT_W, band_h, 10, stroke=1, fill=1)
    cells = (MARGIN + 18, MARGIN + 210, MARGIN + 322)
    label_y = y - 20
    value_y = y - 46
    with structure.text("P"):
        _label(pdf, cells[0], label_y, "Total pagado")
        _text(pdf, cells[0], value_y, cop(receipt.amount_cop), font=SERIF, size=19, color=INK_DEEP)
    with structure.text("P"):
        _label(pdf, cells[1], label_y, "Fecha del pago")
        _text(pdf, cells[1], value_y + 2, _day(receipt.issued_at), font=MONO, size=9.5)
    with structure.text("P"):
        _label(pdf, cells[2], label_y, "Periodo")
        _text(
            pdf,
            cells[2],
            value_y + 2,
            f"{_day(receipt.period_start)} al {_day(receipt.period_end)}",
            font=MONO,
            size=9.5,
            width=160,
        )
    # El estado, como una ficha en la esquina: el verde queda para lo que el sistema comprobó,
    # y Wompi confirmó este pago.
    chip_w, chip_h = 62, 18
    chip_x, chip_y = right - 14 - chip_w, y - 14 - chip_h
    with structure.artifact():
        pdf.setFillColor(OK_TINT)
        pdf.roundRect(chip_x, chip_y, chip_w, chip_h, chip_h / 2, stroke=0, fill=1)
        pdf.setFillColor(OK)
        pdf.circle(chip_x + 11, chip_y + chip_h / 2, 2.4, stroke=0, fill=1)
    pdf.setFont(SANS_BOLD, 7.5)
    with structure.text("P"):
        pdf.drawString(chip_x + 19, chip_y + 6.2, "PAGADO")

    # Partes: quien emite y quien paga, en dos columnas con un filete de latón.
    y -= band_h + 28
    column = CONTENT_W / 2
    with structure.artifact():
        for x in (MARGIN, MARGIN + column):
            pdf.setFillColor(BRASS_LIGHT)
            pdf.rect(x, y + 10, 14, 1.4, stroke=0, fill=1)
    with structure.text("H2"):
        _label(pdf, MARGIN, y, "Emitido por")
    with structure.text("P"):
        y_left = _text(pdf, MARGIN, y - 17, SELLER_NAME, font=SANS_BOLD, size=10.5)
    for value in (SELLER_ID, SELLER_TAX, SELLER_ADDRESS, SELLER_EMAIL):
        with structure.text("P"):
            y_left = _text(pdf, MARGIN, y_left, value, color=MUTED, size=9)
    with structure.text("H2"):
        _label(pdf, MARGIN + column, y, "Recibido de")
    with structure.text("P"):
        y_right = _text(
            pdf, MARGIN + column, y - 17, receipt.buyer_name, font=SANS_BOLD, size=10.5, width=230
        )
    if receipt.buyer_email:
        with structure.text("P"):
            y_right = _text(pdf, MARGIN + column, y_right, receipt.buyer_email, color=MUTED, size=9)
    with structure.text("P"):
        y_right = _text(
            pdf,
            MARGIN + column,
            y_right,
            f"Emitido el {_long_day(receipt.issued_at)}",
            color=MUTED,
            size=9,
        )
    y = min(y_left, y_right) - 18

    # Detalle: encabezado con filete de tinta y una fila por concepto.
    columns = {
        "description": MARGIN,
        "quantity": MARGIN + 300,
        "unit": MARGIN + 400,
        "value": right,
    }
    items = list(_line_items(receipt))
    detail_height = 9 + sum(
        20
        + 13.5
        * (len(_lines(description, SANS_MEDIUM, 10, 280)) + len(_lines(note, SANS, 8.5, 280)))
        for description, note, _, _, _ in items
    )
    reserve(detail_height + 16)
    with structure.text("H2"):
        _text(pdf, MARGIN, y, "Detalle del pago", font=SANS_BOLD, size=11, color=INK_DEEP)
    y -= 16
    with structure.group("Table"):
        with structure.group("TR"):
            for key, label in (
                ("description", "Descripción"),
                ("quantity", "Cantidad"),
                ("unit", "Valor unitario"),
                ("value", "Valor"),
            ):
                with structure.text("TH", scope="Column"):
                    _label(pdf, columns[key], y, label, right=key != "description")
        y -= 9
        with structure.artifact():
            _hairline(pdf, y, color=INK, width=1)
        for description, note, quantity, unit, value in items:
            y -= 20
            with structure.group("TR"):
                with structure.text("TD"):
                    following = _text(
                        pdf,
                        columns["description"],
                        y,
                        description,
                        font=SANS_MEDIUM,
                        size=10,
                        width=280,
                    )
                    following = _text(
                        pdf,
                        columns["description"],
                        following,
                        note,
                        color=MUTED,
                        size=8.5,
                        width=280,
                    )
                for key, text, color in (
                    ("quantity", quantity, TEXT),
                    ("unit", unit, MUTED),
                    ("value", value, TEXT),
                ):
                    with structure.text("TD"):
                        _right(pdf, columns[key], y, text, font=MONO, size=9.5, color=color)
            y = following
            with structure.artifact():
                _hairline(pdf, y + 4)

    # Totales, alineados a la derecha como en una factura; el total va sobre tinta.
    reserve(116)
    y -= 14
    labels_x = right - 236

    def total_row(label: str, value: str) -> None:
        nonlocal y
        with structure.text("P"):
            _text(pdf, labels_x, y, label, color=MUTED, size=9.5)
            _right(pdf, right, y, value, font=MONO, size=9.5, color=TEXT)
        y -= 19

    total_row("Subtotal", cop(receipt.amount_cop))
    total_row("IVA", "No aplica")
    total_h = 38
    y -= total_h - 12
    with structure.artifact():
        pdf.setFillColor(INK)
        pdf.roundRect(labels_x - 14, y, right - labels_x + 14, total_h, 8, stroke=0, fill=1)
    with structure.text("P"):
        _text(pdf, labels_x, y + 15, "Total pagado", font=SANS_BOLD, size=10, color=white)
        _right(pdf, right - 14, y + 13, cop(receipt.amount_cop), font=SERIF, size=16, color=white)
        pdf.setFont(SANS, 7)
        pdf.setFillColor(ON_INK_2)
        pdf.drawString(labels_x, y + 5, "Pesos colombianos")
    y -= 34

    # El pago: medio, transacción y fecha, con un filete de latón a la izquierda.
    facts = (
        ("Medio de pago", method_label(receipt.payment_method), SANS),
        ("Transacción en Wompi", receipt.gateway_transaction_id, MONO),
        ("Fecha del pago", _long_day(receipt.issued_at), SANS),
        ("Referencia", receipt.number, MONO),
    )
    value_width = CONTENT_W - 190
    rows = [
        (label, value, font, len(_lines(value, font, 9, value_width)))
        for label, value, font in facts
    ]
    box_h = 34 + 16 * sum(max(1, line_count) for _, _, _, line_count in rows)
    reserve(box_h)
    with structure.artifact():
        pdf.setFillColor(white)
        pdf.setStrokeColor(HAIRLINE)
        pdf.setLineWidth(0.7)
        pdf.roundRect(MARGIN, y - box_h, CONTENT_W, box_h, 10, stroke=1, fill=1)
        pdf.setFillColor(BRASS_LIGHT)
        pdf.rect(MARGIN, y - box_h + 12, 2.4, box_h - 24, stroke=0, fill=1)
    inner = y - 22
    with structure.text("H2"):
        _label(pdf, MARGIN + 20, inner, "Datos del pago")
    row = inner - 19
    for label, value, font, line_count in rows:
        with structure.text("P"):
            _text(pdf, MARGIN + 20, row, label, color=MUTED, size=9)
            _text(pdf, MARGIN + 170, row, value, font=font, size=9, width=value_width)
        row -= 16 * max(1, line_count)
    y -= box_h + 22

    # Nota legal y contacto.
    consumer_notice = "Conserve este comprobante. Consulte sus derechos como consumidor."
    consumer_links = (
        ("Términos y condiciones de ALETHEIA", TERMS_URL),
        ("Superintendencia de Industria y Comercio", CONSUMER_AUTHORITY_URL),
    )
    reserve(
        5
        + 11.5
        * (
            1
            + sum(
                len(_lines(text, SANS, 8, CONTENT_W)) for text in (NOT_AN_INVOICE, consumer_notice)
            )
        )
    )
    with structure.text("P"):
        y = _text(
            pdf, MARGIN, y, NOT_AN_INVOICE, color=MUTED, size=8, width=CONTENT_W, leading=11.5
        )
    with structure.text("P"):
        y = _text(
            pdf, MARGIN, y - 5, consumer_notice, color=MUTED, size=8, width=CONTENT_W, leading=11.5
        )
    x = MARGIN
    for label, url in consumer_links:
        width = pdfmetrics.stringWidth(label, SANS, 8)
        with structure.link(url, label, (x, y - 2, x + width, y + 8)):
            _text(pdf, x, y, label, color=INK_DEEP, size=8)
        with structure.artifact():
            pdf.setStrokeColor(INK_DEEP)
            pdf.setLineWidth(0.6)
            pdf.line(x, y - 1.5, x + width, y - 1.5)
        x += width + 16

    footer()
    pdf.showPage()
    structure.finish()
    pdf.save()
    return buffer.getvalue()


def render_html(receipt: PaymentReceipt) -> str:
    """Presenta el comprobante con encabezados y etiquetas de lectura en el navegador."""

    def definitions(rows: Iterable[tuple[str, str]]) -> str:
        return (
            "<dl>"
            + "".join(f"<dt>{escape(label)}</dt><dd>{escape(value)}</dd>" for label, value in rows)
            + "</dl>"
        )

    total = cop(receipt.amount_cop)
    payment_date = _long_day(receipt.issued_at)
    summary = definitions(
        (
            ("Número", receipt.number),
            ("Estado", "Pagado"),
            ("Total pagado", total),
            ("Fecha del pago", payment_date),
            ("Periodo", f"{_day(receipt.period_start)} al {_day(receipt.period_end)}"),
        )
    )
    seller = "".join(
        f"<p>{escape(value)}</p>"
        for value in (SELLER_NAME, SELLER_ID, SELLER_TAX, SELLER_ADDRESS, SELLER_EMAIL)
    )
    buyer = f"<p>{escape(receipt.buyer_name)}</p>"
    if receipt.buyer_email:
        buyer += f"<p>{escape(receipt.buyer_email)}</p>"
    items = []
    for description, note, quantity, unit, value in _line_items(receipt):
        values = definitions((("Cantidad", quantity), ("Valor unitario", unit), ("Valor", value)))
        items.append(
            f"<li><strong>{escape(description)}</strong><p>{escape(note)}</p>{values}</li>"
        )
    detail = "".join(items)
    totals = definitions((("Subtotal", total), ("IVA", "No aplica")))
    facts = definitions(
        (
            ("Medio de pago", method_label(receipt.payment_method)),
            ("Transacción en Wompi", receipt.gateway_transaction_id),
            ("Fecha del pago", payment_date),
            ("Referencia", receipt.number),
        )
    )
    return f"""<!doctype html>
<html lang="es-CO">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Comprobante de pago {escape(receipt.number)} | ALETHEIA</title>
<link rel="stylesheet" href="/documento.css">
</head>
<body>
<main>
<h1>Comprobante de pago</h1>
{summary}
<h2>Emitido por</h2>
{seller}
<h2>Recibido de</h2>
{buyer}
<p>Emitido el {escape(payment_date)}</p>
<h2>Detalle del pago</h2>
<ul>{detail}</ul>
{totals}
<h2>Datos del pago</h2>
{facts}
<p>{escape(NOT_AN_INVOICE)}</p>
<p>Conserve este comprobante. Consulte sus derechos como consumidor en los
<a href="/legal/terminos">términos y condiciones de ALETHEIA</a> y ante la
<a href="{CONSUMER_AUTHORITY_URL}">Superintendencia de Industria y Comercio</a>.</p>
<nav aria-label="Acciones del comprobante">
<a href="/api/v1/billing/receipts/{receipt.id}/pdf">Descargar este comprobante en PDF</a>
<a href="/app/facturacion">Volver a facturación</a>
</nav>
</main>
</body>
</html>
"""
