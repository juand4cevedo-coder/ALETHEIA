import type { TicketCategory } from "./categories.ts";

type SupportDraft = {
  category: TicketCategory;
  subject: string;
  message: string;
  request: { key: string; content: string } | null;
};

let saved: { owner: string; draft: SupportDraft } | null = null;

export function readSupportDraft(owner: string): SupportDraft | null {
  return saved?.owner === owner ? saved.draft : null;
}

export function discardSupportDraftForOtherUser(owner: string): void {
  if (saved && saved.owner !== owner) saved = null;
}

export function saveSupportDraft(owner: string, draft: SupportDraft): void {
  saved = { owner, draft };
}

export function clearSupportDraft(owner?: string): void {
  if (owner === undefined || saved?.owner === owner) saved = null;
}
