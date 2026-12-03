import { expect, it } from "vitest";
import {
  clearPortalInvitation,
  clearPortalUpdate,
  readPortalDraft,
  savePortalDraft,
} from "./portalDraft.ts";

it("limpia solo el contenido confirmado y conserva otras ediciones", () => {
  savePortalDraft("persona", "caso", {
    name: "María",
    email: "maria@example.com",
    body: "Aviso posterior",
  });
  clearPortalInvitation("persona", "caso", "María", "maria@example.com");
  clearPortalUpdate("persona", "caso", "Aviso anterior");
  expect(readPortalDraft("persona", "caso")).toEqual({
    name: "",
    email: "",
    body: "Aviso posterior",
  });
  clearPortalUpdate("otra", "caso", "Aviso posterior");
  expect(readPortalDraft("persona", "caso")?.body).toBe("Aviso posterior");
});
