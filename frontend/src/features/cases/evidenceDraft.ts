export type EvidenceDraft = {
  type: string;
  origin: string;
  file: File | null;
  unconfirmed?: boolean;
  request?: { key: string; type: string; origin: string; file: File } | null;
};
let ownerId: string | null = null;
const drafts = new Map<string, EvidenceDraft>();
export const EVIDENCE_UPLOAD_UNCONFIRMED =
  "aletheia:evidence-upload-unconfirmed";

export function readEvidenceDraft(
  owner: string,
  caseId: string,
): EvidenceDraft | null {
  return ownerId === owner ? (drafts.get(caseId) ?? null) : null;
}
export function saveEvidenceDraft(
  owner: string,
  caseId: string,
  draft: EvidenceDraft,
): void {
  if (ownerId !== owner) {
    drafts.clear();
    ownerId = owner;
  }
  drafts.set(caseId, draft);
}
export function clearEvidenceDraft(
  owner?: string,
  caseId?: string,
  expected?: EvidenceDraft,
): void {
  if (owner !== undefined && ownerId !== owner) return;
  if (caseId !== undefined) {
    if (!expected || drafts.get(caseId) === expected) drafts.delete(caseId);
  } else {
    drafts.clear();
    ownerId = null;
  }
}
export function markEvidenceUploadUnconfirmed(
  owner: string,
  caseId: string,
  expected: EvidenceDraft,
): void {
  const current = ownerId === owner ? drafts.get(caseId) : undefined;
  if (current && expected.file) {
    current.unconfirmed = true;
    window.dispatchEvent(new Event(EVIDENCE_UPLOAD_UNCONFIRMED));
  }
}
export function discardEvidenceDraftForOtherUser(owner: string): void {
  if (ownerId !== owner) clearEvidenceDraft();
}
