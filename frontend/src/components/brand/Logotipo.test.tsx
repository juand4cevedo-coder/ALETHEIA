/// <reference types="node" />
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { logotipoSvg, COLORES_MARCA } from "../../brand/geometria.ts";
import { LOGOTIPO_ANCHO } from "../../brand/logotipo.ts";
import { Logotipo } from "./Logotipo.tsx";

describe("Logotipo", () => {
  it("el archivo publicado es el que dibuja la geometría de la marca", () => {
    const publicado = readFileSync(
      join(import.meta.dirname, "../../../public/brand/logotipo.svg"),
      "utf8",
    );
    expect(publicado.trim()).toBe(logotipoSvg(COLORES_MARCA.tinta));
  });

  it("conserva la proporción del logotipo y es decorativo", () => {
    const { container } = render(<Logotipo alto={26} />);
    const marca = container.firstElementChild as HTMLElement;
    expect(marca).toHaveAttribute("aria-hidden", "true");
    expect(marca.style.height).toBe("26px");
    expect(marca.style.width).toBe(`${LOGOTIPO_ANCHO}px`);
  });
});
