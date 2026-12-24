/**
 * The site's facts the content-line legal page needs — `legal-pages-and-registration-number` D4. Server only: it reads
 * the published company view (`cegAdatok()`: `ceg.json` over the descriptor, a sample value already empty) and the host,
 * and hands them to `buildLegalContext` (`context-build.ts`), which `npm run site:language -- status` shares.
 */
import { cegAdatok } from '@/lib/ceg-adatok';
import { cegAdat } from '@/lib/oldal/server';

import { buildLegalContext } from './context-build';
import type { LegalContext } from './create';

export async function legalContext(): Promise<LegalContext> {
  return buildLegalContext({
    view: await cegAdatok(),
    ceg: await cegAdat(),
    // Ekertv. § 4 (h): Vercel is named only where the site measurably runs on it
    host: process.env.VERCEL === '1' ? 'vercel' : 'other',
  });
}
