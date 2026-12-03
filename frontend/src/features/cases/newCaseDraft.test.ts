import { expect, it } from "vitest";
import {
  clearNewCaseDraft,
  discardNewCaseDraftForOtherUser,
  readNewCaseDraft,
  saveNewCaseDraft,
} from "./newCaseDraft.ts";

it("descarta el borrador al cambiar de organización", () => {
  saveNewCaseDraft("persona", "primera", {
    title: "Caso reservado",
    filing: "",
    practiceArea: "",
    internalReference: "",
    court: "",
  });
  expect(readNewCaseDraft("persona", "otra")).toBeNull();
  discardNewCaseDraftForOtherUser("persona", "otra");
  expect(readNewCaseDraft("persona", "primera")).toBeNull();
});

it("una confirmación tardía conserva un borrador posterior o de otra cuenta", () => {
  const sent = {
    title: "Primer caso",
    filing: "",
    practiceArea: "" as const,
    internalReference: "",
    court: "",
  };
  saveNewCaseDraft("persona", "organización", {
    ...sent,
    title: "Segundo caso",
  });
  clearNewCaseDraft("persona", "organización", sent);
  expect(readNewCaseDraft("persona", "organización")?.title).toBe(
    "Segundo caso",
  );
  saveNewCaseDraft("otra", "organización", sent);
  clearNewCaseDraft("persona", "organización", sent);
  expect(readNewCaseDraft("otra", "organización")?.title).toBe("Primer caso");
});
