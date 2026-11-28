// Genera las imágenes para compartir (1200 x 630) de las páginas que tienen una propia, en
// public/og/. No corre en el build: se ejecuta a mano cuando se agrega un artículo o cambia
// un título, y las imágenes se versionan. Usa un navegador real con Playwright:
//
//   node scripts/imagenes-sociales.mjs scripts/imagenes-sociales.json
//
// La ruta de playwright-core se puede indicar con PLAYWRIGHT_CORE; por omisión se busca la
// instalación global de @playwright/cli. Una prueba (src/seo/imagenes.test.ts) exige que cada
// página que declara una imagen la tenga en public/og/. La marca sale de public/brand, que
// genera scripts/marca.mjs.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);
const ruta =
  process.env.PLAYWRIGHT_CORE ??
  join(
    process.env.APPDATA ?? "",
    "npm/node_modules/@playwright/cli/node_modules/playwright-core",
  );
const { chromium } = require(ruta);

const raiz = resolve(import.meta.dirname, "..");
const lista = JSON.parse(readFileSync(process.argv[2], "utf8"));

// Las fuentes van dentro de la página: una página sin origen no puede leer archivos locales.
const fuente = (archivo) =>
  "data:font/woff2;base64," +
  readFileSync(
    join(raiz, "node_modules/@fontsource-variable", archivo),
  ).toString("base64");
const SCHIBSTED = fuente(
  "schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2",
);
const BODONI = fuente("bodoni-moda/files/bodoni-moda-latin-opsz-normal.woff2");
const marca = (archivo) =>
  readFileSync(join(raiz, "public/brand", archivo), "utf8");
const SIMBOLO = marca("symbol-dark-mode.svg");
const LOGOTIPO = marca("logotipo-blanco.svg");
const EMBLEMA = marca("emblema-oscuro.svg");

function escapar(texto) {
  return texto
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

const ESTILO = `
@font-face { font-family: Schibsted; src: url("${SCHIBSTED}") format("woff2-variations"); font-weight: 400 900; }
@font-face { font-family: Bodoni; src: url("${BODONI}") format("woff2-variations"); font-weight: 400 900; }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; background: linear-gradient(120deg, transparent 45%, rgb(224 192 112 / 16%) 100%), linear-gradient(160deg, #0c2a20 0%, #13241e 55%, #0f1d18 100%); color: #f1f7f3; font-family: Schibsted, sans-serif; overflow: hidden; }
.lienzo { position: relative; display: grid; grid-template-rows: auto 1fr auto; height: 100%; padding: 68px 80px 60px; }
.emblema { position: absolute; right: -130px; top: 44%; width: 500px; height: 500px; transform: translateY(-50%); opacity: 0.32; }
.emblema svg { width: 100%; height: 100%; }
.marca { position: relative; display: flex; align-items: center; gap: 18px; }
.marca > svg:first-child { width: 52px; height: 52px; }
.marca > svg:last-child { height: 26px; width: auto; }
.texto { position: relative; align-self: center; display: grid; gap: 20px; max-width: 820px; }
.etiqueta { color: #e0c070; font-size: 22px; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; }
h1 { font-family: Bodoni, serif; font-weight: 500; line-height: 1.05; letter-spacing: -0.015em; text-wrap: balance; font-variation-settings: "opsz" 72; }
.pie { position: relative; display: flex; justify-content: space-between; color: #cfe0d8; font-size: 22px; border-top: 1px solid #33493f; padding-top: 22px; }
`;

function pagina({ etiqueta, titulo }) {
  const tamano = titulo.length > 60 ? 56 : 66;
  return [
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>${ESTILO}</style></head><body>`,
    `<div class="lienzo">`,
    `<div class="emblema">${EMBLEMA}</div>`,
    `<div class="marca">${SIMBOLO}${LOGOTIPO}</div>`,
    `<div class="texto"><p class="etiqueta">${escapar(etiqueta)}</p><h1 style="font-size:${tamano}px">${escapar(titulo)}</h1></div>`,
    `<div class="pie"><span>Casos y evidencia digital para abogados en Colombia</span><span>aletheia.sbs</span></div>`,
    `</div></body></html>`,
  ].join("");
}

const navegador = await chromium.launch({ channel: "msedge" });
const contexto = await navegador.newContext({
  viewport: { width: 1200, height: 630 },
  deviceScaleFactor: 1,
});
const hoja = await contexto.newPage();
for (const item of lista) {
  await hoja.setContent(pagina(item), { waitUntil: "load" });
  await hoja.evaluate(() => document.fonts.ready);
  const archivo = join(raiz, "public", item.imagen);
  await hoja.screenshot({ path: archivo, type: "png" });
  console.log(archivo);
}
await navegador.close();
