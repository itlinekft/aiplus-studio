/**
 * The Menu panel's two go-live flows (`golive-waits-for-draft`): „Mentés és élesítés” and the campaign page without a
 * menu entry. Both ask BEFORE anything is written; a page that is live already is only saved.
 *
 * ⚠ Types only from the server: the panel is a client component and Node tests load this file.
 */
import type { MentesValasz } from './lap-mentes.ts';

/** The draft check's answer: refused, or allowed and whether the page is visible already. */
export type DraftCheckAnswer = MentesValasz & { readonly live?: boolean };

export type MenuGoLiveSteps = {
  readonly draftCheck: () => Promise<DraftCheckAnswer>;
  readonly goLive: () => Promise<MentesValasz>;
};

export type MenuGoLiveResult = {
  /** `refused` and `saveFailed`: nothing was written. `liveFailed`: saved, the page stayed hidden. */
  readonly step: 'refused' | 'saveFailed' | 'liveFailed' | 'saved' | 'live';
  readonly message: string;
};

const messageOf = (v: MentesValasz): string => v.uzenet ?? '';

async function afterWrite(
  written: MentesValasz,
  alreadyLive: boolean,
  goLive: MenuGoLiveSteps['goLive'],
  savedMessage: string,
): Promise<MenuGoLiveResult> {
  if (!written.ok) return { step: 'saveFailed', message: messageOf(written) };
  if (alreadyLive) return { step: 'saved', message: savedMessage };
  const shown = await goLive();
  return { step: shown.ok ? 'live' : 'liveFailed', message: messageOf(shown) };
}

/** The menu save; `targetInMenu`: the saved menu holds the targeted page, so the save also puts it live. */
export async function saveMenuAndGoLive(
  steps: MenuGoLiveSteps & { readonly save: () => Promise<MentesValasz> },
  targetInMenu: boolean,
): Promise<MenuGoLiveResult> {
  let live = false;
  if (targetInMenu) {
    const check = await steps.draftCheck();
    if (!check.ok) return { step: 'refused', message: messageOf(check) };
    live = check.live === true;
  }
  const saved = await steps.save();
  return afterWrite(saved, !targetInMenu || live, steps.goLive, messageOf(saved));
}

/** „Menü nélkül élesítem”: the recorded exception, then the go-live. */
export async function campaignGoLive(
  steps: MenuGoLiveSteps & { readonly recordException: () => Promise<MentesValasz> },
): Promise<MenuGoLiveResult> {
  const check = await steps.draftCheck();
  if (!check.ok) return { step: 'refused', message: messageOf(check) };
  return afterWrite(await steps.recordException(), check.live === true, steps.goLive, '');
}
