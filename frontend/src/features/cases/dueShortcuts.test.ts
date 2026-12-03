import { describe, expect, it } from "vitest";

import { colombiaDeadline, DUE_SHORTCUTS, dueInDays } from "./dueShortcuts.ts";

describe("plazos rápidos", () => {
  it("vencen a las 5 de la tarde del día que corresponde", () => {
    const now = new Date("2026-11-30T02:30:00Z");
    expect(dueInDays(1, now)).toBe("2026-11-30T17:00");
    expect(dueInDays(3, now)).toBe("2026-12-02T17:00");
    expect(dueInDays(7, now)).toBe("2026-12-06T17:00");
  });

  it("convierte la fecha límite ingresada en hora de Colombia a UTC", () => {
    expect(colombiaDeadline("2026-11-30T17:00")).toBe(
      "2026-11-30T22:00:00.000Z",
    );
    expect(colombiaDeadline("fecha inválida")).toBeNull();
  });

  it("ofrece mañana, tres días y una semana", () => {
    expect(DUE_SHORTCUTS.map((shortcut) => shortcut.days)).toEqual([1, 3, 7]);
  });
});
