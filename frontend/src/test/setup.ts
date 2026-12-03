import "@testing-library/jest-dom/vitest";

import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

import { client } from "../api/generated/client.gen.ts";
import { clearSupportDraft } from "../features/support/draft.ts";
import { clearNoteDraft } from "../features/cases/noteDraft.ts";
import { clearNewCaseDraft } from "../features/cases/newCaseDraft.ts";
import { clearTaskDraft } from "../features/cases/taskDraft.ts";
import { clearPortalDraft } from "../features/cases/portalDraft.ts";
import { clearPortalFileDraft } from "../features/cases/portalFileDraft.ts";
import { clearTemplateDraft } from "../features/cases/templateDraft.ts";
import { clearEvidenceDraft } from "../features/cases/evidenceDraft.ts";
import { clearInvitationDraft } from "../features/members/invitationDraft.ts";

// Las pantallas llegan en archivos aparte (React.lazy): la primera vez que una prueba abre una,
// transformarla puede tomar más del segundo que espera findBy por omisión.
configure({ asyncUtilTimeout: 3000 });

// En el navegador las rutas relativas como /api/v1/plans se resuelven contra el sitio; en
// Node, Request exige una URL completa. Se usa el origen de jsdom.
client.setConfig({ baseUrl: window.location.origin });

// jsdom no desplaza la página; ScrollRestoration de React Router llama a scrollTo al navegar.
window.scrollTo = () => {};

// Desmonta lo que cada prueba renderizó, para que la siguiente empiece con la página vacía.
afterEach(() => {
  cleanup();
  clearSupportDraft();
  clearNoteDraft();
  clearNewCaseDraft();
  clearTaskDraft();
  clearPortalDraft();
  clearPortalFileDraft();
  clearTemplateDraft();
  clearEvidenceDraft();
  clearInvitationDraft();
  // Cada prueba empieza como una primera visita, sin elección de cookies guardada.
  window.localStorage.clear();
});

// jsdom aún no implementa showModal ni close de <dialog>. Este reemplazo mínimo abre y cierra
// el diálogo y emite el evento close, que es lo que usa el menú móvil.
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(
    this: HTMLDialogElement,
  ) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
}

// La verificación de persona resuelve un reto real en el navegador. En las pruebas de las
// pantallas se reemplaza por una solución fija; su cálculo se prueba en features/captcha.
vi.mock("../features/captcha/captcha.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../features/captcha/captcha.ts")>()),
  solveCaptcha: () => Promise.resolve("solucion-de-prueba"),
}));
