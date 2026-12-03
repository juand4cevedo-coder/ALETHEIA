let ownerId: string | null = null;
const drafts = new Map<string, string>();

export function readNoteDraft(owner: string, caseId: string): string {
  return ownerId === owner ? (drafts.get(caseId) ?? "") : "";
}

export function saveNoteDraft(
  owner: string,
  caseId: string,
  body: string,
): void {
  if (ownerId !== owner) {
    drafts.clear();
    ownerId = owner;
  }
  if (body) drafts.set(caseId, body);
  else drafts.delete(caseId);
}

export function clearNoteDraft(
  owner?: string,
  caseId?: string,
  body?: string,
): void {
  if (owner !== undefined && ownerId !== owner) return;
  if (caseId !== undefined) {
    if (body === undefined || drafts.get(caseId) === body)
      drafts.delete(caseId);
    return;
  }
  drafts.clear();
  ownerId = null;
}

export function discardNoteDraftForOtherUser(owner: string): void {
  if (ownerId !== owner) clearNoteDraft();
}
