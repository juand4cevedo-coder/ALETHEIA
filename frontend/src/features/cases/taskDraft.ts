import type { CaseTaskOut } from "../../api/generated";

export type TaskDraft = {
  title: string;
  description: string;
  priority: CaseTaskOut["priority"];
  assignedTo: string;
  dueAt: string;
};

let ownerId: string | null = null;
const drafts = new Map<string, TaskDraft>();

export function readTaskDraft(owner: string, caseId: string): TaskDraft | null {
  return ownerId === owner ? (drafts.get(caseId) ?? null) : null;
}

export function saveTaskDraft(
  owner: string,
  caseId: string,
  draft: TaskDraft,
): void {
  if (ownerId !== owner) {
    drafts.clear();
    ownerId = owner;
  }
  drafts.set(caseId, draft);
}

export function clearTaskDraft(
  owner?: string,
  caseId?: string,
  expected?: TaskDraft,
): void {
  if (owner !== undefined && ownerId !== owner) return;
  if (caseId !== undefined) {
    const current = drafts.get(caseId);
    if (expected && current !== expected) return;
    drafts.delete(caseId);
    return;
  }
  drafts.clear();
  ownerId = null;
}

export function discardTaskDraftForOtherUser(owner: string): void {
  if (ownerId !== owner) clearTaskDraft();
}
