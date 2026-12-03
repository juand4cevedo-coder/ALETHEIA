"""Informe legible del paquete de preservación, basado en el manifiesto exacto."""

import hashlib
import io
import json
from contextlib import nullcontext
from html import escape
from importlib.resources import files
from pathlib import Path
from typing import Any

from reportlab.lib.colors import Color, HexColor, black
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from app.services.export_manifest import FORMAT, FORMAT_VERSION, SCOPE, BuiltManifest
from app.services.pdf_structure import PDFStructure

FONT = "AletheiaVera"
FONT_BOLD = "AletheiaVeraBold"
FONT_MONO = "AletheiaReportMono"
INK = HexColor("#074a35")
HASH_BACKGROUND = HexColor("#eef2ea")
# El comprobador público y la guía del sello viven en el sitio de producción: quien recibe el
# paquete no tiene por qué conocer otro entorno.
VERIFIER_URL = "https://aletheia.sbs/verificador"
STAMP_GUIDE_URL = "https://aletheia.sbs/docs/revisar-un-sello-de-tiempo"
SCOPE_TEXT = (
    "Este paquete permite comparar el SHA-256 de cada archivo con el manifiesto.",
    "Una coincidencia no autentica el archivo ni el manifiesto y no demuestra su procedencia.",
    "ALETHEIA no certifica el contenido ni determina admisibilidad o valor probatorio.",
)
NO_ANCHOR = (
    "Sin anclaje externo, la cadena no protege frente a una reescritura completa "
    "por quien controle la base de datos."
)
VERIFY_COMMAND = (
    "openssl ts -verify -data files/<id> -in timestamps/<id>.tsr -CAfile <certificados raíz>"
)


def _register_fonts() -> None:
    root = files("reportlab").joinpath("fonts")
    if FONT not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont(FONT, str(root.joinpath("Vera.ttf"))))
        pdfmetrics.registerFont(TTFont(FONT_BOLD, str(root.joinpath("VeraBd.ttf"))))
    if FONT_MONO not in pdfmetrics.getRegisteredFontNames():
        fonts = Path(__file__).resolve().parents[1] / "assets" / "fonts"
        pdfmetrics.registerFont(TTFont(FONT_MONO, str(fonts / "GeistMono-Regular.ttf")))


def _report_rows(
    manifest: BuiltManifest,
) -> tuple[list[tuple[str, str]], list[tuple[str, str]], bool]:
    if hashlib.sha256(manifest.content).digest() != manifest.sha256:
        raise ValueError("La huella del manifiesto no coincide con sus bytes.")
    document: dict[str, Any] = json.loads(manifest.content)
    if (
        document.get("format") != FORMAT
        or document.get("format_version") != FORMAT_VERSION
        or document.get("scope") != SCOPE
    ):
        raise ValueError("Formato de manifiesto desconocido.")
    evidences: list[dict[str, Any]] = document["evidences"]
    statuses = [row["tsa_status"] for row in evidences]
    anchor = document["custody"]["anchor_token_path"] is not None
    identity = [
        ("Paquete", str(document["export_id"])),
        ("Caso", str(document["case_id"])),
        ("Generado (UTC)", str(document["generated_at"])),
    ]
    integrity = [
        ("Evidencias incluidas", str(len(evidences))),
        ("Sellos obtenidos", str(statuses.count("stamped"))),
        ("Sellos pendientes", str(statuses.count("pending"))),
        ("Sellos fallidos", str(statuses.count("failed"))),
        ("Cadena de custodia", f"{document['custody']['head_seq']} eventos verificados"),
        ("Anclaje externo de la cabeza", "incluido" if anchor else "no disponible"),
    ]
    return identity, integrity, anchor


def render_report(manifest: BuiltManifest) -> bytes:
    """Genera un PDF de una página con el alcance y las limitaciones de la comparación."""
    identity, integrity, anchor = _report_rows(manifest)
    _register_fonts()

    buffer = io.BytesIO()
    pdf = canvas.Canvas(
        buffer, pagesize=A4, invariant=1, pageCompression=0, pdfVersion=(1, 7), lang="es-CO"
    )
    structure = PDFStructure(pdf)
    pdf.setTitle("Informe de preservación ALETHEIA")
    pdf.setViewerPreference("DisplayDocTitle", "true")
    pdf.setAuthor("ALETHEIA")
    width, height = A4
    x = 48
    y = height - 56

    def line(
        text: str,
        *,
        font: str = FONT,
        size: int = 10,
        gap: int = 16,
        tag: str | None = "P",
        indent: int = 0,
        color: Color = black,
    ) -> None:
        nonlocal y
        pdf.setFont(font, size)
        pdf.setFillColor(INK if tag in {"H1", "H2"} else color)
        with structure.text(tag) if tag else nullcontext():
            for segment in simpleSplit(text, font, size, width - 2 * x - indent):
                pdf.drawString(x + indent, y, segment)
                y -= gap

    def link(url: str, label: str) -> None:
        indent = 16
        baseline = y
        left = x + indent
        text_width = pdfmetrics.stringWidth(url, FONT, 10)
        color = HexColor("#084a3b")
        pdf.setStrokeColor(color)
        with structure.link(url, label, (left, baseline - 3, left + text_width, baseline + 10)):
            line(url, tag=None, indent=indent, color=color)
        with structure.artifact():
            pdf.line(left, baseline - 2, left + text_width, baseline - 2)

    with structure.artifact():
        pdf.setFillColor(INK)
        pdf.rect(0, height - 6, width, 6, stroke=0, fill=1)
        line("ALETHEIA", font=FONT_BOLD, size=12, gap=24, tag=None, color=INK)
    line("Informe de preservación", font=FONT_BOLD, size=18, gap=30, tag="H1")
    for label, value in identity:
        line(f"{label}: {value}")
    y -= 12
    line("Integridad del paquete", font=FONT_BOLD, size=12, gap=22, tag="H2")
    for label, value in integrity:
        line(f"{label}: {value}")
    y -= 12
    line("Huella SHA-256 de manifest.json", font=FONT_BOLD, size=12, gap=25, tag="H2")
    with structure.artifact():
        pdf.setFillColor(HASH_BACKGROUND)
        pdf.roundRect(x, y - 10, width - 2 * x, 24, 4, stroke=0, fill=1)
    with structure.group("P"):
        line(manifest.sha256.hex(), font=FONT_MONO, gap=19, tag="Code", indent=10, color=INK)
    y -= 12
    line("Declaración de alcance", font=FONT_BOLD, size=12, gap=22, tag="H2")
    for paragraph in SCOPE_TEXT:
        line(paragraph)
    if not anchor:
        line(NO_ANCHOR)
    y -= 12
    line("Cómo comprobarlo sin ALETHEIA", font=FONT_BOLD, size=12, gap=22, tag="H2")
    with structure.group("L"):
        with structure.group("LI"):
            line("1.", tag="Lbl", gap=0)
            with structure.group("LBody"):
                line(
                    "En el comprobador de archivos, elija manifest.json y el archivo de files/ "
                    "que quiere revisar. La huella se calcula en el navegador y el archivo no se "
                    "envía a ninguna parte.",
                    indent=16,
                )
                link(VERIFIER_URL, "Abrir el comprobador de archivos de ALETHEIA")
        with structure.group("LI"):
            line("2.", tag="Lbl", gap=0)
            with structure.group("LBody"):
                line(
                    "Para revisar el sello de tiempo de un archivo con OpenSSL, use su .tsr de "
                    "timestamps/, que lleva el mismo identificador:",
                    indent=16,
                )
                with structure.group("P"):
                    line(VERIFY_COMMAND, font=FONT_MONO, size=8, tag="Code", indent=16)
                line("Guía para revisar un sello de tiempo:", indent=16)
                link(STAMP_GUIDE_URL, "Abrir la guía para revisar un sello de tiempo")
    pdf.showPage()
    structure.finish()
    pdf.save()
    return buffer.getvalue()


def render_report_html(manifest: BuiltManifest) -> bytes:
    """Genera una versión del informe que se puede leer en el navegador sin conexión."""
    identity, integrity, anchor = _report_rows(manifest)

    def definitions(rows: list[tuple[str, str]]) -> str:
        return (
            "<dl>"
            + "".join(f"<dt>{escape(label)}</dt><dd>{escape(value)}</dd>" for label, value in rows)
            + "</dl>"
        )

    paragraphs = SCOPE_TEXT if anchor else (*SCOPE_TEXT, NO_ANCHOR)
    scope = "".join(f"<p>{escape(paragraph)}</p>" for paragraph in paragraphs)
    return f"""<!doctype html>
<html lang="es-CO">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Informe de preservación | ALETHEIA</title>
<style>
  html {{ background: #fff; color: #14241d; }}
  a {{ color: #084a3b; text-underline-offset: 0.2em; }}
  a:focus-visible {{ outline: 2px solid currentColor; outline-offset: 3px; }}
  body {{ margin: 2rem auto; padding: 0 1rem; max-width: 68ch;
          font: 1rem/1.65 system-ui, sans-serif; overflow-wrap: anywhere; }}
  dt {{ font-weight: bold; }}
  dd {{ margin: 0 0 0.75rem; }}
  pre {{ white-space: pre-wrap; }}
  @media (prefers-color-scheme: dark) {{
    html {{ background: #14241d; color: #f1f7f3; }}
    a {{ color: #a6eccf; }}
  }}
</style>
</head>
<body>
<main>
<h1>Informe de preservación ALETHEIA</h1>
{definitions(identity)}
<h2>Integridad del paquete</h2>
{definitions(integrity)}
<h2>Huella SHA-256 de manifest.json</h2>
<p><code translate="no">{manifest.sha256.hex()}</code></p>
<h2>Declaración de alcance</h2>
{scope}
<h2>Cómo comprobarlo sin ALETHEIA</h2>
<ol>
<li>Abra el <a href="{VERIFIER_URL}">comprobador de archivos</a>, elija
<code>manifest.json</code> y el archivo de <code>files/</code> que quiere revisar.
La huella se calcula en el navegador y el archivo no se envía a ninguna parte.</li>
<li>Para revisar el sello de tiempo con OpenSSL, use su archivo <code>.tsr</code> de
<code>timestamps/</code>, que lleva el mismo identificador.
<pre><code translate="no">{escape(VERIFY_COMMAND)}</code></pre>
Consulte la <a href="{STAMP_GUIDE_URL}">guía para revisar un sello de tiempo</a>.</li>
</ol>
</main>
</body>
</html>
""".encode()
