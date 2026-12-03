import { expect, it } from "vitest";

import {
  clearNoteDraft,
  discardNoteDraftForOtherUser,
  readNoteDraft,
  saveNoteDraft,
} from "./noteDraft.ts";

it("no borra una edición posterior al confirmar una nota anterior", () => {
  saveNoteDraft("persona", "caso", "Versión anterior");
  saveNoteDraft("persona", "caso", "Versión nueva");
  clearNoteDraft("persona", "caso", "Versión anterior");
  expect(readNoteDraft("persona", "caso")).toBe("Versión nueva");
});

it("descarta los borradores al cambiar de cuenta", () => {
  saveNoteDraft("persona", "caso", "Nota privada");
  discardNoteDraftForOtherUser("otra persona");
  expect(readNoteDraft("persona", "caso")).toBe("");
  expect(readNoteDraft("otra persona", "caso")).toBe("");
});
