import { describe, expect, it } from "vitest";

import { DUE_SHORTCUTS, dueInDays } from "./dueShortcuts.ts";

describe("plazos rápidos", () => {
  it("vencen a las 5 de la tarde del día que corresponde", () => {
    const now = new Date(2026, 10, 29, 9, 30);
    expect(dueInDays(1, now)).toBe("2026-11-30T17:00");
    expect(dueInDays(3, now)).toBe("2026-12-02T17:00");
    expect(dueInDays(7, now)).toBe("2026-12-06T17:00");
  });

  it("ofrece mañana, tres días y una semana", () => {
    expect(DUE_SHORTCUTS.map((shortcut) => shortcut.days)).toEqual([1, 3, 7]);
  });
});
