"""Genera src/brand/logotipo.ts: la palabra ALETHEIA en Bodoni Moda convertida en contornos.

El logotipo no depende de que cargue la fuente: el encabezado, los íconos y los correos lo dibujan
con estos trazos. Se toma el mismo WOFF2 que publica el sitio, se fija el peso y el tamaño óptico y
se espacian las letras como en la hoja de marca (0,3 em). Las medidas quedan en unidades donde la
altura de las mayúsculas mide 20, la misma convención del logotipo anterior.

Se corre solo cuando cambia la fuente o el espaciado, con fontTools y brotli de paso:

    uv run --no-project --with fonttools --with brotli python scripts/logotipo.py
"""

from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

RAIZ = Path(__file__).resolve().parents[1]
FUENTE = (
    RAIZ
    / "node_modules/@fontsource-variable/bodoni-moda/files/bodoni-moda-latin-opsz-normal.woff2"
)
DESTINO = RAIZ / "src/brand/logotipo.ts"
PALABRA = "ALETHEIA"
EJES = {"wght": 500, "opsz": 28}
ESPACIADO_EM = 0.3
ALTO = 20


def redondear(texto: str) -> str:
    partes = []
    numero = ""
    for c in texto + " ":
        if c.isdigit() or c in ".-":
            numero += c
            continue
        if numero:
            partes.append(f"{round(float(numero), 1):g}")
            numero = ""
        partes.append(c)
    return "".join(partes).strip()


def main() -> None:
    fuente = instantiateVariableFont(TTFont(FUENTE), EJES)
    upm = fuente["head"].unitsPerEm
    mayuscula = fuente["OS/2"].sCapHeight
    escala = ALTO / mayuscula
    glifos = fuente.getGlyphSet()
    mapa = fuente.getBestCmap()
    metricas = fuente["hmtx"]

    trazos = []
    nombres = [mapa[ord(letra)] for letra in PALABRA]
    # El primer trazo arranca en 0: se descuenta el margen izquierdo de la A.
    inicio = glifos[nombres[0]]

    limites = BoundsPen(glifos)
    inicio.draw(limites)
    x = -limites.bounds[0]
    derecha = 0.0
    for i, nombre in enumerate(nombres):
        pluma = SVGPathPen(glifos)
        # y crece hacia abajo en SVG: se invierte y se sube la línea base a la altura de mayúscula.
        glifos[nombre].draw(
            TransformPen(pluma, (escala, 0, 0, -escala, x * escala, ALTO))
        )
        trazos.append(pluma.getCommands())
        limite = BoundsPen(glifos)
        glifos[nombre].draw(limite)
        derecha = (x + limite.bounds[2]) * escala
        if i < len(nombres) - 1:
            x += metricas[nombre][0] + ESPACIADO_EM * upm
    ancho = round(derecha, 2)
    d = redondear("".join(trazos))
    DESTINO.write_text(
        "// Generado por scripts/logotipo.py a partir de Bodoni Moda; no se edita a mano.\n"
        f"// Peso {EJES['wght']}, tamaño óptico {EJES['opsz']}, espaciado {ESPACIADO_EM} em.\n"
        "// Unidades: la altura de las mayúsculas mide 20; la línea base está en y = 20.\n\n"
        f'export const LOGOTIPO_D =\n  "{d}";\n'
        f"export const LOGOTIPO_ANCHO = {ancho:g};\n",
        encoding="utf-8",
    )
    print(f"{DESTINO.name}: ancho {ancho}, {len(d)} caracteres")


if __name__ == "__main__":
    main()
