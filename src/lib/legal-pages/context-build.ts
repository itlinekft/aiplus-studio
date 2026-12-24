/**
 * THE LEGAL PAGES' COMPANY CONTEXT, FROM WHAT THE CALLER READ — `legal-pages-and-registration-number` D4.
 *
 * Two callers: the app (`context.ts`, which reads the published company view per request) and
 * `npm run site:language -- status` (`site-second-language-guided`, design D7), which reads `ceg.json` from the store
 * it chose. One builder, so the script judges a notice against the same text the Studio would generate.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { berlo } from '../../tenant/index.ts';
import type { CegNezet } from '../oldal/ceg-nezet.ts';
import type { CegAdat } from '../oldal/ceg.ts';
import { iranymutatas } from '../tartalmi-iranymutatas-berlo.ts';
import type { Integraciok } from '../tenant-szerzodes.ts';
import { valodiErtek } from '../valodi-ertek.ts';

import type { LegalContext } from './create.ts';

const present = (s: string | null | undefined): string | undefined => (typeof s === 'string' && s.trim() !== '' ? s : undefined);

export type LegalContextSource = {
  /** The PUBLIC company view (`nyilvanosNezet`): a sample value is already empty. */
  readonly view: Pick<CegNezet, 'LEGAL_NAME' | 'REGISTERED_DETAILS'>;
  /** The store's `ceg.json`, or `null`. */
  readonly ceg: CegAdat | null;
  readonly host: LegalContext['host'];
};

export function buildLegalContext({ view, ceg, host }: LegalContextSource): LegalContext {
  const r = view.REGISTERED_DETAILS;
  const a = berlo.azonossag;
  const demo = berlo.demoCeg !== null;
  // the published view empties a sample (`MINTA:`) only in phone, e-mail and tax number; the name and the seat are
  // filtered here, so a sample never reaches a legal page (a demo company keeps its invented values)
  const real = (s: string | null | undefined) => present(valodiErtek(s, demo));
  // a seat with any sample part is no seat: the imprint would carry half an address with nothing listed as missing
  const seatParts = r.seat ? [r.seat.postalCode, r.seat.locality, r.seat.street] : [];
  const seat = r.seat && seatParts.every((x) => x === undefined || x === null || x === '' || real(x) !== undefined) && real(r.seat.locality) ? { iranyitoszam: real(r.seat.postalCode), telepules: real(r.seat.locality), utca: real(r.seat.street) } : undefined;
  return {
    displayName: a.displayName,
    legalName: real(view.LEGAL_NAME) ?? a.displayName,
    // the descriptor's article belongs to the display name; any other name gets the first-letter rule
    article: (name) => (name === a.displayName ? a.nevelo : /^[aáeéiíoóöőuúüű]/i.test(name) ? 'az' : 'a'),
    company: {
      email: present(r.email),
      telefon: present(r.phone),
      // `ceg.json` `adoszam: ""` is "no tax number", which the view cannot tell from "not given"
      adoszam: ceg?.adoszam === '' ? '' : present(r.taxNumber),
      szekhely: seat,
      registrationNumber: present(r.registrationNumber),
    },
    demo,
    host,
    // widened as `GoogleAnalytics.tsx` does: this tree's literal tenant type may fix the flag to `false`. The generator
    // writes the section only with `host: 'vercel'` (its text names Vercel; the script loads only there)
    countsVisits: (berlo.integraciok as Integraciok).vercelWebAnalytics === true,
    limit: (blockType, field) => iranymutatas(blockType, field, 'l5-explainer')?.maxKarakter,
  };
}
