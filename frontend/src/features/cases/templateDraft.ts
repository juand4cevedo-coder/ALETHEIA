export type TemplateDraft = {
  name: string;
  items: { title: string; priority: string; dueDays: string }[];
};
let scope = "";
const drafts = new Map<string, TemplateDraft>();

export function readTemplateDraft(
  account: string,
  key: string,
): TemplateDraft | null {
  return scope === account ? (drafts.get(key) ?? null) : null;
}
export function saveTemplateDraft(
  account: string,
  key: string,
  draft: TemplateDraft,
): void {
  if (scope !== account) {
    drafts.clear();
    scope = account;
  }
  drafts.set(key, draft);
}
export function clearTemplateDraft(
  account?: string,
  key?: string,
  expected?: TemplateDraft,
): void {
  if (account !== undefined && scope !== account) return;
  if (key !== undefined) {
    if (!expected || drafts.get(key) === expected) drafts.delete(key);
  } else {
    drafts.clear();
    scope = "";
  }
}
export function discardTemplateDraftForOtherUser(account: string): void {
  if (scope !== account) clearTemplateDraft();
}
