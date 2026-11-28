// Genera los archivos de la marca en public/ a partir de src/brand/geometria.ts: el símbolo en
// sus tres variantes, el sello, el logotipo, los íconos PNG y el favicon.ico. Se corre a mano
// cuando cambia la geometría y los archivos se versionan:
//
//   node scripts/marca.mjs
//
// Para los PNG usa Playwright, como scripts/imagenes-sociales.mjs.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

import {
  COLORES_MARCA as C,
  grabadoSvg,
  iconoSvg,
  logotipoSvg,
  selloSvg,
  simboloSvg,
} from "../src/brand/geometria.ts";

const raiz = resolve(import.meta.dirname, "..");
const publico = join(raiz, "public");
mkdirSync(join(publico, "brand"), { recursive: true });

const archivos = {
  // La lechuza en burdeos con la pupila de latón, para el encabezado en el modo claro.
  "brand/symbol-dark.svg": simboloSvg(C.burdeos, C.laton),
  // Modo oscuro: la lechuza en marfil y el latón un tono más claro.
  "brand/symbol-dark-mode.svg": simboloSvg(C.marfilOscuro, C.latonClaro),
  // Sobre fotos o fondos de color: marfil, como en el oscuro.
  "brand/symbol-white.svg": simboloSvg(C.marfil, C.latonClaro),
  "brand/emblema.svg": selloSvg(C.burdeos, C.laton),
  "brand/emblema-oscuro.svg": selloSvg(C.marfilOscuro, C.latonClaro),
  "brand/logotipo.svg": logotipoSvg(C.tinta),
  "brand/logotipo-blanco.svg": logotipoSvg(C.marfil),
  "brand/grabado.svg": grabadoSvg(),
  // La pestaña: el ícono con poco margen, para que la lechuza ocupe lo más posible a 16 px.
  "favicon.svg": iconoSvg({ margen: 4, radio: 12 }),
};
for (const [ruta, contenido] of Object.entries(archivos)) {
  writeFileSync(join(publico, ruta), contenido + "\n");
}

const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PLAYWRIGHT_CORE ??
    join(
      process.env.APPDATA ?? "",
      "npm/node_modules/@playwright/cli/node_modules/playwright-core",
    ),
);
const navegador = await chromium.launch({ channel: "msedge" });
const hoja = await (
  await navegador.newContext({ deviceScaleFactor: 1 })
).newPage();

async function png(svg, tam, ruta, margen = 0) {
  await hoja.setViewportSize({ width: tam, height: tam });
  await hoja.setContent(
    `<html><body style="margin:0;background:transparent"><div style="width:${tam}px;height:${tam}px;padding:${margen}px;box-sizing:border-box">${svg.replace("<svg ", '<svg width="100%" height="100%" ')}</div></body></html>`,
  );
  return hoja.screenshot({
    path: ruta ? join(publico, ruta) : undefined,
    omitBackground: true,
  });
}

// La pestaña usa el ícono con poco margen; los íconos instalables, con el aire de un ícono de
// aplicación. El de 512 es «maskable»: Android lo recorta en círculo, así que la lechuza queda dentro
// del 80 % central.
const simbolo = archivos["favicon.svg"];
const instalable = iconoSvg({ radio: 0 });
await png(simbolo, 32, "favicon.png");
await png(iconoSvg(), 192, "icon-192.png");
await png(iconoSvg({ margen: 13, radio: 0 }), 512, "icon-512.png");
// El ícono de iOS no admite transparencia ni esquinas propias: iOS las redondea.
await png(instalable, 180, "apple-touch-icon.png");

// favicon.ico con tres tamaños en PNG, el formato que aceptan todos los navegadores actuales.
const tamanos = [16, 32, 48];
const imagenes = [];
for (const t of tamanos) imagenes.push(await png(simbolo, t));
const cabecera = Buffer.alloc(6 + 16 * tamanos.length);
cabecera.writeUInt16LE(0, 0);
cabecera.writeUInt16LE(1, 2);
cabecera.writeUInt16LE(tamanos.length, 4);
let desplazamiento = cabecera.length;
tamanos.forEach((t, i) => {
  const o = 6 + 16 * i;
  cabecera.writeUInt8(t, o);
  cabecera.writeUInt8(t, o + 1);
  cabecera.writeUInt16LE(1, o + 4);
  cabecera.writeUInt16LE(32, o + 6);
  cabecera.writeUInt32LE(imagenes[i].length, o + 8);
  cabecera.writeUInt32LE(desplazamiento, o + 12);
  desplazamiento += imagenes[i].length;
});
writeFileSync(
  join(publico, "favicon.ico"),
  Buffer.concat([cabecera, ...imagenes]),
);

// Símbolo para los correos, cuadrado de 128 px: el texto del correo ya lleva el nombre.
await png(iconoSvg(), 128, "email/logo-claro.png");

await navegador.close();
console.log("Marca generada:", Object.keys(archivos).length, "SVG y los PNG");
