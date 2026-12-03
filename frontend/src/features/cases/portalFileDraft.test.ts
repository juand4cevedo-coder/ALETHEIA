import { expect, it } from "vitest";
import {
  clearPortalFileDraft,
  discardPortalFileDraftForOtherUser,
  markPortalUploadUnconfirmed,
  portalUploadUnconfirmed,
  readPortalFileDraft,
  savePortalFileDraft,
} from "./portalFileDraft.ts";

it("aísla el archivo y no borra una selección posterior ante una respuesta tardía", () => {
  const first = new File(["uno"], "uno.txt");
  const second = new File(["dos"], "dos.txt");
  savePortalFileDraft("persona", "caso", first);
  expect(readPortalFileDraft("persona", "otro")).toBeNull();
  expect(readPortalFileDraft("otra", "caso")).toBeNull();
  savePortalFileDraft("persona", "caso", second);
  markPortalUploadUnconfirmed("persona", "caso");
  expect(portalUploadUnconfirmed("persona", "caso")).toBe(true);
  markPortalUploadUnconfirmed("persona", "caso");
  expect(portalUploadUnconfirmed("persona", "caso")).toBe(true);
  savePortalFileDraft("persona", "caso", null);
  expect(portalUploadUnconfirmed("persona", "caso")).toBe(true);
  savePortalFileDraft("persona", "caso", second);
  expect(portalUploadUnconfirmed("persona", "caso")).toBe(true);
  clearPortalFileDraft("persona", "caso", first);
  expect(readPortalFileDraft("persona", "caso")).toBe(second);
  discardPortalFileDraftForOtherUser("otra");
  expect(readPortalFileDraft("persona", "caso")).toBeNull();
});
