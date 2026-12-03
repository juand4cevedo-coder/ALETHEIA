import { createRequire } from "node:module";
import { join } from "node:path";
import axe from "axe-core";

const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PLAYWRIGHT_CORE ??
    join(
      process.env.APPDATA ?? "",
      "npm/node_modules/@playwright/cli/node_modules/playwright-core",
    ),
);
const origin = new URL(process.env.AUDIT_ORIGIN ?? "http://127.0.0.1:4173");
if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1") {
  throw new Error("Use una vista previa local en http://127.0.0.1.");
}

const paths = process.argv.slice(2);
if (paths.length === 0) {
  paths.push(
    "/",
    "/precios",
    "/ingresar",
    "/registro",
    "/verificador",
    "/ayuda",
    "/docs/introduccion",
    "/legal/privacidad",
  );
}
const urls = paths.map((path) => new URL(path, origin));
if (urls.some((url) => url.origin !== origin.origin)) {
  throw new Error("Cada ruta debe pertenecer a la vista previa local.");
}

const tags = [
  "wcag2a",
  "wcag2aa",
  "wcag2aaa",
  "wcag21a",
  "wcag21aa",
  "wcag21aaa",
  "wcag22aa",
  "wcag22aaa",
];
const browser = await chromium.launch({
  channel: process.env.AUDIT_BROWSER ?? "msedge",
});
const result = [];
try {
  for (const colorScheme of ["light", "dark"]) {
    for (const width of [320, 390, 834, 1440]) {
      const context = await browser.newContext({
        colorScheme,
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
      });
      try {
        await context.route("**/*", (route) =>
          new URL(route.request().url()).origin === origin.origin
            ? route.continue()
            : route.abort(),
        );
        const page = await context.newPage();
        for (const url of urls) {
          const response = await page.goto(url.href);
          if (!response?.ok())
            throw new Error(`La vista previa no pudo abrir ${url.pathname}.`);
          await page
            .locator("head [data-estatica]")
            .first()
            .waitFor({ state: "detached" });
          await page.locator("h1").first().waitFor();
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          await page.evaluate(() => {
            document
              .querySelectorAll("[data-visible='false']")
              .forEach((element) =>
                element.setAttribute("data-visible", "true"),
              );
            document.querySelectorAll("details").forEach((element) => {
              element.open = true;
            });
          });
          await page.addScriptTag({ content: axe.source });
          const report = await page.evaluate(async (values) => {
            const findings = await window.axe.run({
              runOnly: { type: "tag", values },
            });
            const summarize = ({ id, nodes }) => ({
              id,
              targets: nodes.map(({ target }) => target),
            });
            const smallTargets = Array.from(
              document.querySelectorAll(
                'a, button, input, select, textarea, summary, [role="button"], [role="link"]',
              ),
            )
              .map((element) => {
                const input =
                  element instanceof HTMLInputElement &&
                  ["radio", "checkbox"].includes(element.type)
                    ? element
                    : null;
                const target = input?.closest("label") ?? element;
                const bounds = target.getBoundingClientRect();
                const style = getComputedStyle(target);
                const textContainer = element.closest("p, li, dd, label");
                const containerText = textContainer?.textContent?.trim() ?? "";
                const linkText = element.textContent?.trim() ?? "";
                const inlineLink =
                  element instanceof HTMLAnchorElement &&
                  style.display === "inline" &&
                  containerText.replace(linkText, "").trim().length > 0;
                return {
                  target,
                  width: bounds.width,
                  height: bounds.height,
                  display: style.display,
                  visibility: style.visibility,
                  inlineLink,
                  label:
                    element.getAttribute("aria-label") ??
                    element.innerText.trim().replace(/\s+/g, " ").slice(0, 80),
                };
              })
              .filter(
                ({ target, width, height, display, visibility, inlineLink }) =>
                  width > 0 &&
                  height > 0 &&
                  (width < 44 || height < 44) &&
                  display !== "none" &&
                  visibility === "visible" &&
                  !inlineLink &&
                  target.getAttribute("aria-hidden") !== "true",
              )
              .map(({ target, width, height, label }) => ({
                target: target.tagName.toLowerCase(),
                label,
                width: Number(width.toFixed(1)),
                height: Number(height.toFixed(1)),
              }));
            return {
              violations: findings.violations.map(summarize),
              incomplete: findings.incomplete.map(summarize),
              overflow: document.documentElement.scrollWidth > innerWidth,
              smallTargets,
            };
          }, tags);
          result.push({ path: url.pathname, colorScheme, width, ...report });
        }
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}

console.log(JSON.stringify(result, null, 2));
if (
  result.some(
    ({ violations, overflow, smallTargets }) =>
      violations.length || overflow || smallTargets.length,
  )
)
  process.exitCode = 1;
