let ownerId: string | null = null;
const files = new Map<
  string,
  { file: File | null; unconfirmed: boolean; requestKey: string | null }
>();
export const PORTAL_UPLOAD_UNCONFIRMED = "aletheia:portal-upload-unconfirmed";

export function readPortalFileDraft(
  owner: string,
  caseId: string,
): File | null {
  return ownerId === owner ? (files.get(caseId)?.file ?? null) : null;
}
export function portalUploadUnconfirmed(
  owner: string,
  caseId: string,
): boolean {
  return ownerId === owner && (files.get(caseId)?.unconfirmed ?? false);
}
export function markPortalUploadUnconfirmed(
  owner: string,
  caseId: string,
): void {
  const entry = ownerId === owner ? files.get(caseId) : undefined;
  if (ownerId === owner) {
    files.set(caseId, {
      file: entry?.file ?? null,
      unconfirmed: true,
      requestKey: entry?.requestKey ?? null,
    });
    window.dispatchEvent(new Event(PORTAL_UPLOAD_UNCONFIRMED));
  }
}
export function savePortalFileDraft(
  owner: string,
  caseId: string,
  file: File | null,
): void {
  if (ownerId !== owner) {
    files.clear();
    ownerId = owner;
  }
  const previous = files.get(caseId);
  const unconfirmed = previous?.unconfirmed ?? false;
  if (file || unconfirmed)
    files.set(caseId, {
      file,
      unconfirmed,
      requestKey: previous?.file === file ? previous.requestKey : null,
    });
  else files.delete(caseId);
}
export function portalFileRequestKey(
  owner: string,
  caseId: string,
  file: File,
): string {
  if (ownerId !== owner || files.get(caseId)?.file !== file)
    savePortalFileDraft(owner, caseId, file);
  const entry = files.get(caseId)!;
  entry.requestKey ??= crypto.randomUUID();
  return entry.requestKey;
}
export function clearPortalFileDraft(
  owner?: string,
  caseId?: string,
  expected?: File,
): void {
  if (owner !== undefined && ownerId !== owner) return;
  if (caseId !== undefined) {
    if (!expected || files.get(caseId)?.file === expected) files.delete(caseId);
  } else {
    files.clear();
    ownerId = null;
  }
}
export function discardPortalFileDraftForOtherUser(owner: string): void {
  if (ownerId !== owner) clearPortalFileDraft();
}
