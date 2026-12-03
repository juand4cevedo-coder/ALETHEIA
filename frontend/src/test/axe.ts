import axe from "axe-core";

// Errores graves según axe: los que impiden o dificultan mucho usar la página. Son los que
// cuenta el criterio "sin errores graves en la revisión de accesibilidad" (RNF-013).
const SERIOUS_IMPACTS = new Set(["serious", "critical"]);

async function axeViolations(
  element: Element,
  allImpacts: boolean,
): Promise<string[]> {
  const results = await axe.run(element, {
    rules: {
      // jsdom no calcula colores ni tamaños; el contraste ya se validó en el documento de
      // Diseño (sección 12.3) y se revisa en el navegador.
      "color-contrast": { enabled: false },
    },
  });
  return results.violations
    .filter(
      (violation) => allImpacts || SERIOUS_IMPACTS.has(violation.impact ?? ""),
    )
    .map(
      (violation) =>
        `${violation.id}: ${violation.help} (${violation.nodes.length} elementos)`,
    );
}

/** Ejecuta axe sobre el elemento y devuelve las fallas graves, en texto legible. */
export function seriousAxeViolations(element: Element): Promise<string[]> {
  return axeViolations(element, false);
}

/** Auditoría estricta: conserva todos los fallos que axe puede detectar en jsdom. */
export function allAxeViolations(element: Element): Promise<string[]> {
  return axeViolations(element, true);
}
