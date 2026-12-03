import type { InvitableRole } from "../workspace/roles.ts";
export type InvitationDraft = { email: string; role: InvitableRole };
let saved: { account: string; draft: InvitationDraft } | null = null;
export function readInvitationDraft(account: string): InvitationDraft | null {
  return saved?.account === account ? saved.draft : null;
}
export function saveInvitationDraft(
  account: string,
  draft: InvitationDraft,
): void {
  saved = { account, draft };
}
export function clearInvitationDraft(
  account?: string,
  expected?: InvitationDraft,
): void {
  if (account !== undefined && saved?.account !== account) return;
  if (expected && saved?.draft !== expected) return;
  saved = null;
}
export function discardInvitationDraftForOtherUser(account: string): void {
  if (saved && saved.account !== account) clearInvitationDraft();
}
