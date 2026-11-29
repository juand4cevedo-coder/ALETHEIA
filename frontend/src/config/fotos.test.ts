import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function cargar() {
  vi.resetModules();
  return import("./fotos.ts");
}

it("las fotografías traen su versión de 2560 px para pantallas retina", async () => {
  vi.stubEnv("VITE_CDN_URL", "");
  const { fotoProps } = await cargar();

  expect(fotoProps("cliente", "50vw").srcSet).toContain(
    "/media/fotos/cliente-2560.webp?v=2 2560w",
  );
});

it("con red de distribución las fotos se piden al subdominio", async () => {
  vi.stubEnv("VITE_CDN_URL", "https://cdn.aletheia.sbs/");
  const { fotoProps } = await cargar();

  expect(fotoProps("firma", "100vw").src).toBe(
    "https://cdn.aletheia.sbs/media/fotos/firma-1280.webp?v=2",
  );
});

it("cada foto lleva su punto focal para que las caras no se corten", async () => {
  const { fotoProps, FOCO } = await cargar();

  expect(fotoProps("equipo-portada", "100vw")["data-foto"]).toBe(
    "equipo-portada",
  );
  // El CSS que aplica el foco dice lo mismo que la tabla, foto por foto.
  const css = readFileSync(
    join(process.cwd(), "src", "styles", "fotos.css"),
    "utf8",
  );
  for (const [foto, foco] of Object.entries(FOCO)) {
    expect(css).toContain(
      `img[data-foto="${foto}"] {
  object-position: ${foco};
}`,
    );
  }
  for (const foco of Object.values(FOCO)) {
    expect(foco).toMatch(/^\d{1,3}% \d{1,3}%$/);
  }
});

it("los fondos de los paneles altos traen además su versión de 3800 px", async () => {
  vi.stubEnv("VITE_CDN_URL", "");
  const { fotoProps } = await cargar();

  expect(fotoProps("reunion", "100vw").srcSet).toContain(
    "/media/fotos/reunion-3800.webp?v=2 3800w",
  );
  expect(fotoProps("abogado-llamada", "100vw").srcSet).toContain("3800w");
  expect(fotoProps("cliente", "100vw").srcSet).not.toContain("3800w");
});
