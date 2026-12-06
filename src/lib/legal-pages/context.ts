/**
 * The site's facts the content-line legal page needs — `legal-pages-and-registration-number` D4. Server only: it reads
 * the published company view (`cegAdatok()`: `ceg.json` over the descriptor, a sample value already empty), the
 * tenant's identity, demo flag and integrations, the host and the field limits.
 */
import { cegAdatok } from '@/lib/ceg-adatok';
import { cegAdat } from '@/lib/oldal/server';
import { valodiErtek } from '@/lib/valodi-ertek';
import { iranymutatas } from '@/lib/tartalmi-iranymutatas-berlo';
import { berlo } from '@/tenant';
import type { Integraciok } from '@/lib/tenant-szerzodes';

import type { LegalContext } from './create';

const present = (s: string | null | undefined): string | undefined => (typeof s === 'string' && s.trim() !== '' ? s : undefined);

export async function legalContext(): Promise<LegalContext> {
  const c = await cegAdatok();
  const r = c.REGISTERED_DETAILS;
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
    legalName: real(c.LEGAL_NAME) ?? a.displayName,
    // the descriptor's article belongs to the display name; any other name gets the first-letter rule
    article: (name) => (name === a.displayName ? a.nevelo : /^[aáeéiíoóöőuúüű]/i.test(name) ? 'az' : 'a'),
    company: {
      email: present(r.email),
      telefon: present(r.phone),
      // `ceg.json` `adoszam: ""` is "no tax number", which the view cannot tell from "not given"
      adoszam: (await cegAdat())?.adoszam === '' ? '' : present(r.taxNumber),
      szekhely: seat,
      registrationNumber: present(r.registrationNumber),
    },
    demo,
    // Ekertv. § 4 (h): Vercel is named only where the site measurably runs on it
    host: process.env.VERCEL === '1' ? 'vercel' : 'other',
    // widened as `GoogleAnalytics.tsx` does: this tree's literal tenant type may fix the flag to `false`. The generator
    // writes the section only with `host: 'vercel'` (its text names Vercel; the script loads only there)
    countsVisits: (berlo.integraciok as Integraciok).vercelWebAnalytics === true,
    limit: (blockType, field) => iranymutatas(blockType, field, 'l5-explainer')?.maxKarakter,
  };
}
