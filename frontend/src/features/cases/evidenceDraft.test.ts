import { expect, it } from "vitest";
import {
  clearEvidenceDraft,
  discardEvidenceDraftForOtherUser,
  markEvidenceUploadUnconfirmed,
  readEvidenceDraft,
  saveEvidenceDraft,
} from "./evidenceDraft.ts";

it("aísla el archivo por cuenta y caso y protege un borrador posterior", () => {
  const file = new File(["dato"], "prueba.txt");
  const first = { type: "document", origin: "Cliente", file };
  const later = { ...first, origin: "Otra fuente" };
  saveEvidenceDraft("persona", "caso", first);
  expect(readEvidenceDraft("persona", "otro caso")).toBeNull();
  expect(readEvidenceDraft("otra", "caso")).toBeNull();
  saveEvidenceDraft("persona", "caso", later);
  markEvidenceUploadUnconfirmed("persona", "caso", first);
  expect(readEvidenceDraft("persona", "caso")?.unconfirmed).toBe(true);
  clearEvidenceDraft("persona", "caso", first);
  expect(readEvidenceDraft("persona", "caso")).toBe(later);
  discardEvidenceDraftForOtherUser("otra");
  expect(readEvidenceDraft("persona", "caso")).toBeNull();
});
