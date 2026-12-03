import { expect, it } from "vitest";
import {
  clearTaskDraft,
  discardTaskDraftForOtherUser,
  readTaskDraft,
  saveTaskDraft,
} from "./taskDraft.ts";

it("aísla los borradores por caso y los elimina al cambiar de cuenta", () => {
  const draft = {
    title: "Tarea privada",
    description: "",
    priority: "normal" as const,
    assignedTo: "persona",
    dueAt: "",
  };
  saveTaskDraft("persona", "caso-1", draft);
  saveTaskDraft("persona", "caso-2", { ...draft, title: "Otra tarea" });
  clearTaskDraft("persona", "caso-1");
  expect(readTaskDraft("persona", "caso-1")).toBeNull();
  expect(readTaskDraft("persona", "caso-2")?.title).toBe("Otra tarea");
  discardTaskDraftForOtherUser("otra persona");
  expect(readTaskDraft("persona", "caso-2")).toBeNull();
});

it("una confirmación tardía no borra un borrador más reciente", () => {
  const sent = {
    title: "Primera tarea",
    description: "",
    priority: "normal" as const,
    assignedTo: "persona",
    dueAt: "",
  };
  saveTaskDraft("persona", "caso", sent);
  saveTaskDraft("persona", "caso", { ...sent, title: "Segunda tarea" });
  clearTaskDraft("persona", "caso", sent);
  expect(readTaskDraft("persona", "caso")?.title).toBe("Segunda tarea");
});
