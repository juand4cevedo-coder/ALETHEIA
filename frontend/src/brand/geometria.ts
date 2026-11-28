// Geometría de la marca (ADR-064). Todo se calcula con números exactos para que el símbolo, el
// sello y el logotipo sean los mismos en el sitio, en los íconos y en los correos. La usan los
// componentes de React y el script que genera los archivos de public/brand (scripts/marca.mjs).
//
// El símbolo es la lechuza de Atenea, que presidió el primer juicio con jurado del mito griego, en
// el Areópago. Cada parte cuenta algo del producto:
// - La ceja en V termina en dos penachos y baja hasta el pico: la mirada atenta de quien revisa.
// - Los ojos son dos anillos perfectos, como sellos estampados en un documento.
// - Una sola pupila es de oro, el color del sello: el ojo que ve lo que estaba oculto. Rompe la
//   simetría a propósito, y es lo que la distingue de cualquier otra lechuza.
// - El sello rodea la lechuza con 64 marcas, los 64 caracteres de una huella SHA-256, en ocho
//   grupos de ocho, como la aplicación muestra cada huella.
// - El logotipo es la palabra ALETHEIA en Bodoni Moda, convertida en contornos (logotipo.ts).

import { LOGOTIPO_ANCHO, LOGOTIPO_D } from "./logotipo.ts";

const redondear = (n: number) => Math.round(n * 100) / 100;

/** Las piezas de la lechuza en su retícula de 64 unidades, centrada en (32, 32). */
export const LECHUZA = {
  ceja: "M3 8.5L32 26L61 8.5L58.2 17.1L32 33L5.8 17.1Z",
  pico: "M32 38.5L35 45.5L32 55.5L29 45.5Z",
  ojos: [
    { cx: 19, cy: 35.5 },
    { cx: 45, cy: 35.5 },
  ],
  radioOjo: 12.5,
  grosor: 4.5,
  radioPupila: 5,
} as const;

/** La lechuza como elementos SVG, sin la etiqueta <svg>: `tinta` para la ceja, los ojos y el
 * pico, `laton` para la pupila de la derecha, en oro. */
export function lechuza(tinta: string, laton: string): string {
  const { ceja, pico, ojos, radioOjo, grosor, radioPupila } = LECHUZA;
  const [izquierdo, derecho] = ojos;
  return [
    `<path d="${ceja}" fill="${tinta}"/>`,
    ...ojos.map(
      (o) =>
        `<circle cx="${o.cx}" cy="${o.cy}" r="${radioOjo}" fill="none" stroke="${tinta}" stroke-width="${grosor}"/>`,
    ),
    `<circle cx="${izquierdo.cx}" cy="${izquierdo.cy}" r="${radioPupila}" fill="${tinta}"/>`,
    `<circle cx="${derecho.cx}" cy="${derecho.cy}" r="${radioPupila}" fill="${laton}"/>`,
    `<path d="${pico}" fill="${tinta}"/>`,
  ].join("");
}

/** Las 64 marcas de la huella: una larga cada ocho. */
export function marcas(
  cx: number,
  cy: number,
  exterior: number,
  corta: number,
  larga: number,
): { d: string; larga: boolean }[] {
  return Array.from({ length: 64 }, (_, i) => {
    const angulo = (i / 64) * Math.PI * 2 - Math.PI / 2;
    const esLarga = i % 8 === 0;
    const interior = exterior - (esLarga ? larga : corta);
    const [c, s] = [Math.cos(angulo), Math.sin(angulo)];
    return {
      d: `M${redondear(cx + interior * c)} ${redondear(cy + interior * s)}L${redondear(cx + exterior * c)} ${redondear(cy + exterior * s)}`,
      larga: esLarga,
    };
  });
}

/** Una curva de guilloché: un círculo modulado por una onda de `ondas` crestas. Dos curvas
 * desfasadas media onda forman el tejido del grabado de fondo. */
export function guilloche(
  cx: number,
  cy: number,
  radio: number,
  amplitud: number,
  ondas: number,
  fase: number,
  puntos = 720,
): string {
  const partes: string[] = [];
  for (let i = 0; i <= puntos; i += 1) {
    const t = (i / puntos) * Math.PI * 2;
    const r = radio + amplitud * Math.sin(ondas * t + fase);
    const x = cx + r * Math.cos(t);
    const y = cy + r * Math.sin(t);
    partes.push(`${i === 0 ? "M" : "L"}${redondear(x)} ${redondear(y)}`);
  }
  return partes.join("") + "Z";
}

/** Un arco para escribir texto a lo largo del sello. `arriba` lo recorre de izquierda a derecha
 * por la parte superior; si no, por la inferior, también de izquierda a derecha. */
export function arco(
  cx: number,
  cy: number,
  r: number,
  arriba: boolean,
): string {
  return arriba
    ? `M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy}`
    : `M${cx - r} ${cy} A${r} ${r} 0 0 0 ${cx + r} ${cy}`;
}

/** Trazos del logotipo ALETHEIA y su ancho, en unidades donde la mayúscula mide 20. */
export function logotipo(): { d: string; ancho: number } {
  return { d: LOGOTIPO_D, ancho: LOGOTIPO_ANCHO };
}

/** Colores fijos de la marca para los archivos estáticos (íconos, correos, imagen social). En la
 * interfaz se usan los tokens de tokens.css. */
export const COLORES_MARCA = {
  esmeralda: "#0b6e4f",
  esmeraldaProfundo: "#074a35",
  /** La lechuza sobre fondos oscuros: el verde menta del texto de marca en el modo oscuro. */
  menta: "#6edbb0",
  oro: "#c8962e",
  oroClaro: "#ebc46a",
  oroOscuro: "#86610f",
  marfil: "#f7f6f0",
  papel: "#ffffff",
  tinta: "#13201b",
  noche: "#13241e",
} as const;

/** La lechuza sola, sin fondo, en su retícula de 64. */
export function simboloSvg(tinta: string, laton: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" data-brand="aletheia-lechuza">${lechuza(tinta, laton)}</svg>`;
}

/** El ícono: la lechuza marfil sobre un cuadrado esmeralda. `margen` es el aire alrededor de la
 * lechuza, en unidades de 64; `radio`, el de las esquinas (0 cuando el sistema las redondea). */
export function iconoSvg({
  fondo = COLORES_MARCA.esmeralda,
  tinta = COLORES_MARCA.marfil,
  laton = COLORES_MARCA.oroClaro,
  margen = 9,
  radio = 14,
}: {
  fondo?: string;
  tinta?: string;
  laton?: string;
  margen?: number;
  radio?: number;
} = {}): string {
  const escala = redondear((64 - 2 * margen) / 64);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" data-brand="aletheia-icono">`,
    `<rect width="64" height="64" rx="${radio}" fill="${fondo}"/>`,
    `<g transform="translate(${margen} ${margen}) scale(${escala})">${lechuza(tinta, laton)}</g>`,
    "</svg>",
  ].join("");
}

/** El sello completo en 240 unidades: anillos, las 64 marcas de la huella, la leyenda y la
 * lechuza al centro. Para constancias, certificados y piezas grandes. */
export function selloSvg(tinta: string, laton: string, leyenda = true): string {
  const c = 120;
  const ticks = marcas(c, c, 95, 5, 10)
    .map((m) => `<path d="${m.d}" stroke-width="${m.larga ? 1.8 : 1}"/>`)
    .join("");
  const texto = leyenda
    ? [
        `<defs><path id="sello-arriba" d="${arco(c, c, 106, true)}"/><path id="sello-abajo" d="${arco(c, c, 110, false)}"/></defs>`,
        `<g fill="${tinta}" font-family="Schibsted Grotesk, Arial, sans-serif" font-size="8.4" font-weight="600" letter-spacing="2.7">`,
        `<text><textPath href="#sello-arriba" startOffset="50%" text-anchor="middle">ALETHEIA</textPath></text>`,
        `<text><textPath href="#sello-abajo" startOffset="50%" text-anchor="middle">HUELLA, SELLO Y CUSTODIA</textPath></text>`,
        `</g>`,
      ].join("")
    : "";
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" data-brand="aletheia-sello">`,
    texto,
    `<g fill="none" stroke="${tinta}" stroke-linecap="round">`,
    `<circle cx="${c}" cy="${c}" r="117" stroke-width="1.6"/>`,
    `<circle cx="${c}" cy="${c}" r="99" stroke-width="1"/>`,
    ticks,
    `<circle cx="${c}" cy="${c}" r="80" stroke-width="1"/>`,
    `</g>`,
    `<g transform="translate(70 70) scale(1.5625)">${lechuza(tinta, laton)}</g>`,
    `</svg>`,
  ].join("");
}

/** El logotipo como SVG: la mayúscula mide 20 y hay 3 unidades de aire arriba y abajo. */
export function logotipoSvg(color: string): string {
  const { d, ancho } = logotipo();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -3 ${ancho} 26" data-brand="aletheia-logotipo"><path d="${d}" fill="${color}"/></svg>`;
}

/** El grabado de fondo: anillos de guilloché concéntricos, como el fondo de seguridad de un
 * certificado. Se usa como máscara, así que toma el color del tema. */
export function grabadoSvg(): string {
  const c = 600;
  const anillos: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const radio = 170 + i * 62;
    for (let k = 0; k < 2; k += 1) {
      anillos.push(
        `<path d="${guilloche(c, c, radio, 10 + i, 36 + i * 6, k * Math.PI, 420).replace(/(\d+\.\d)\d/g, "$1")}" stroke-width="0.8"/>`,
      );
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" fill="none" stroke="#000">${anillos.join("")}</svg>`;
}
