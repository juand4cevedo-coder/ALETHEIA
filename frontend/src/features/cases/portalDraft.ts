export type PortalDraft = { name: string; email: string; body: string };

let ownerId: string | null = null;
const drafts = new Map<string, PortalDraft>();

export function readPortalDraft(
  owner: string,
  caseId: string,
): PortalDraft | null {
  return ownerId === owner ? (drafts.get(caseId) ?? null) : null;
}

export function savePortalDraft(
  owner: string,
  caseId: string,
  draft: PortalDraft,
): void {
  if (ownerId !== owner) {
    drafts.clear();
    ownerId = owner;
  }
  drafts.set(caseId, draft);
}

export function clearPortalDraft(): void {
  drafts.clear();
  ownerId = null;
}

export function clearPortalInvitation(
  owner: string,
  caseId: string,
  name: string,
  email: string,
): void {
  const draft = readPortalDraft(owner, caseId);
  if (draft && draft.name.trim() === name && draft.email.trim() === email) {
    drafts.set(caseId, { ...draft, name: "", email: "" });
  }
}

export function clearPortalUpdate(
  owner: string,
  caseId: string,
  body: string,
): void {
  const draft = readPortalDraft(owner, caseId);
  if (draft && draft.body.trim() === body)
    drafts.set(caseId, { ...draft, body: "" });
}

export function discardPortalDraftForOtherUser(owner: string): void {
  if (ownerId !== owner) clearPortalDraft();
}
