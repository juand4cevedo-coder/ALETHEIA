import type { PracticeArea } from "./practiceAreas.ts";

export type NewCaseDraft = {
  title: string;
  filing: string;
  practiceArea: PracticeArea | "";
  internalReference: string;
  court: string;
};

let saved: { owner: string; organization: string; draft: NewCaseDraft } | null =
  null;

export function readNewCaseDraft(
  owner: string,
  organization: string,
): NewCaseDraft | null {
  return saved?.owner === owner && saved.organization === organization
    ? saved.draft
    : null;
}

export function saveNewCaseDraft(
  owner: string,
  organization: string,
  draft: NewCaseDraft,
): void {
  saved = { owner, organization, draft };
}

export function clearNewCaseDraft(
  owner?: string,
  organization?: string,
  expected?: NewCaseDraft,
): void {
  if (
    owner !== undefined &&
    (saved?.owner !== owner || saved.organization !== organization)
  )
    return;
  if (expected && saved?.draft !== expected) return;
  saved = null;
}

export function discardNewCaseDraftForOtherUser(
  owner: string,
  organization: string,
): void {
  if (saved && (saved.owner !== owner || saved.organization !== organization))
    clearNewCaseDraft();
}
