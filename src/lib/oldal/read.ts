/**
 * READING THE SITE'S STATE from the content store — `first-run-in-desktop` 1.1, design D1.
 *
 * The store is a parameter, so the unit test measures on a throwaway file store and the gates run the same code.
 *
 * ⚠ FAIL CLOSED (principle 2): a missing, unparsable or invalid `oldal.json` reads as `epul`. Showing an unfinished
 * site is the failure; hiding a finished one only costs availability. Each such read logs a WARNING that names the fix.
 */
import type { ContentStore } from '../content-store/contract.ts';

import { OLDAL_JAVITAS, OLDAL_KULCS, oldalHibai, type OldalAllapot } from './allapot.ts';
import { CEG_KULCS, cegHibai, type CegAdat } from './ceg.ts';
import {
  ContentTokenRejectedError,
  isTokenRejection,
  noteTokenOk,
  noteTokenRejected,
} from '../content-store/token-state.ts';

const TAG = '[oldal]';

export type OldalOlvasas = OldalAllapot & {
  /** `null` when the file was read and valid; otherwise why the protected reading (`epul`) was used. */
  readonly hiba: 'hianyzik' | 'olvashatatlan' | 'ervenytelen' | null;
};

export async function readOldal(store: ContentStore): Promise<OldalOlvasas> {
  const vedett = (hiba: NonNullable<OldalOlvasas['hiba']>, ok: string): OldalOlvasas => {
    console.warn(`${TAG} WARNING ${OLDAL_KULCS} ${ok} — az oldal „épül" állapotúnak számít. Javítás: ${OLDAL_JAVITAS}`);
    return { v: 1, allapot: 'epul', hiba };
  };
  let found;
  try {
    found = await store.read(OLDAL_KULCS);
    noteTokenOk();
  } catch (err) {
    // A lapsed content token is not an unfinished site: fail the read, so the last good render stays.
    if (isTokenRejection(err)) {
      noteTokenRejected();
      console.error(`${TAG} content_token_rejected — a tartalom-token elutasítva; az utolsó jó oldal marad`);
      throw new ContentTokenRejectedError();
    }
    return vedett('olvashatatlan', `nem olvasható (${(err as Error).name})`);
  }
  if (found === null) return vedett('hianyzik', 'nincs a tárban');
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(found.bytes));
  } catch {
    return vedett('olvashatatlan', 'nem értelmezhető JSON');
  }
  const hibak = oldalHibai(raw);
  if (hibak.length > 0) return vedett('ervenytelen', `érvénytelen (${hibak.join('; ')})`);
  return { ...(raw as OldalAllapot), hiba: null };
}

/**
 * The company details (`ceg.json`, D4). Missing → `null`. Unparsable or invalid → `null` with a WARNING naming the
 * faulty fields: a contact line that does not validate is not shown (the construction page then shows none).
 */
export async function readCeg(store: ContentStore): Promise<CegAdat | null> {
  let found;
  try {
    found = await store.read(CEG_KULCS);
    noteTokenOk();
  } catch (err) {
    if (isTokenRejection(err)) noteTokenRejected();
    console.warn(`${TAG} WARNING ${CEG_KULCS} nem olvasható (${(err as Error).name}) — cégadat nélkül renderelünk`);
    return null;
  }
  if (found === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(found.bytes));
  } catch {
    console.warn(`${TAG} WARNING ${CEG_KULCS} nem értelmezhető JSON — cégadat nélkül renderelünk. Javítás: set_company_details`);
    return null;
  }
  const h = cegHibai(raw);
  if (h.length > 0) {
    console.warn(`${TAG} WARNING ${CEG_KULCS} érvénytelen (${h.map((x) => x.mezo).join(', ')}) — cégadat nélkül renderelünk. Javítás: set_company_details`);
    return null;
  }
  return raw as CegAdat;
}
