/**
 * The success sentence of a page's or an article's go-live, immediate or scheduled. The pane shows it and the door's caller
 * reads it. On a site that is still being built the document is live in the Studio's sense only, so the live sentence
 * („visitors can reach it”) would be false: the `…Building` twin of the key and one shared note say so instead. A state
 * that cannot be read is not a live site either.
 */
import type { ContentStore } from '../content-store/contract.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { readOldal } from '../oldal/read.ts';

/** The one read of „does a visitor get the site itself?”. `unknown` (it could not be read) never promises a visitor. */
export type PublicState = 'live' | 'building' | 'unknown';

export async function publicState(store: ContentStore): Promise<PublicState> {
  try {
    const oldal = await readOldal(store);
    return oldal.hiba === 'olvashatatlan' ? 'unknown' : oldal.allapot === 'elo' ? 'live' : 'building';
  } catch (e) {
    console.warn(`[golive-message] the site state could not be read (${e instanceof Error ? e.name : 'unknown'})`);
    return 'unknown';
  }
}

const NOTE: Record<'now' | 'scheduled', Record<Exclude<PublicState, 'live'>, string>> = {
  now: { building: 'studio.save.siteStillBuilding', unknown: 'studio.save.siteStateUnknown' },
  scheduled: { building: 'studio.save.siteStillBuildingScheduled', unknown: 'studio.save.siteStateUnknownScheduled' },
};

export const goLiveMessage = (store: ContentStore, key: string, vars: Record<string, string>, lang?: CopyLang): Promise<string> =>
  stateAwareMessage('now', store, key, vars, lang);

/** The same read for a SCHEDULED go-live: nothing is live yet, so its note speaks of the time to come. */
export const scheduledMessage = (store: ContentStore, key: string, vars: Record<string, string>, lang?: CopyLang): Promise<string> =>
  stateAwareMessage('scheduled', store, key, vars, lang);

/** The note after a go-live of several pages at once: empty on a live site. */
export async function goLiveNote(store: ContentStore, lang?: CopyLang): Promise<string> {
  const state = await publicState(store);
  return state === 'live' ? '' : ` ${resolveCopy(NOTE.now[state], {}, lang)}`;
}

async function stateAwareMessage(when: 'now' | 'scheduled', store: ContentStore, key: string, vars: Record<string, string>, lang?: CopyLang): Promise<string> {
  // ⚠ The write already happened: an unreadable state never fails it.
  const state = await publicState(store);
  if (state === 'live') return resolveCopy(key, vars, lang);
  return `${resolveCopy(`${key}Building`, vars, lang)} ${resolveCopy(NOTE[when][state], {}, lang)}`;
}
