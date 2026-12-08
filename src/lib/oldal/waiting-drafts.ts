/**
 * The whole-site go-live's waiting drafts (`golive-waits-for-draft`). A visible page or article with a draft blocks
 * „Élesítem az oldalt” until the person publishes the draft, or says the site goes live without it. The acceptance
 * names the places the person saw, so a draft written since still blocks.
 *
 * ⚠ No imports: the „Indulás” panel is a client component and Node tests load this file.
 */
export const DRAFT_WAITING_FINDING = 'draft_waiting';

/** The blocking findings that remain after the person accepted `accepted` (the finding's own places). */
export function blockersLeft<T extends { readonly kod: string; readonly hol?: readonly string[] }>(
  blockers: readonly T[],
  accepted: readonly string[],
): T[] {
  return blockers.filter((b) => b.kod !== DRAFT_WAITING_FINDING || !(b.hol ?? []).every((place) => accepted.includes(place)));
}

/**
 * Whether the „Indulás” tab reads the checks again after the click. After a refusal too: a draft written from the chat
 * since the tab was drawn must appear with its tick box, or every further click fails with no way out.
 */
export function rereadAfterGoLive(answer: { readonly ok: boolean; readonly hiba?: string }): boolean {
  return answer.ok || answer.hiba === 'blokkolva' || answer.hiba === 'konfliktus';
}
