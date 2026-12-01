/**
 * THE COMPANY DETAILS, AS THE PAGE SHOWS THEM — `first-run-in-desktop` 3.1, design D4a.
 *
 * `await cegAdatok()` is the one place a theme and the core read the company's contact, seat, area and machine-surface
 * lines from: the content repo's `ceg.json` laid over the build-time values (`cegNezet`). Once per request (React
 * `cache`); the store read goes through the content store's caches, which the push webhook drops.
 *
 * The synchronous constants of `@/lib/ceg` stay as they are: a theme that has not switched yet still builds, and
 * shows the build-time values. A new or patched theme reads only this.
 */
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';

import { routing } from '@/i18n/routing';
import type { Localized } from '@/lib/blocks/types';

import { cegNezet, nyilvanosNezet, type CegAlap, type CegNezet } from '@/lib/oldal/ceg-nezet';
import { demoCegAktiv } from '@/lib/demo-ceg';
import { cegAdat } from '@/lib/oldal/server';
import { berlo } from '@/tenant';
import { berloApp } from '@/tenant/app';

export type { CegNezet } from '@/lib/oldal/ceg-nezet';

/**
 * The build-time values the file is laid over. Async because the default description is a catalogue string
 * (`meta.description`), read through next-intl rather than a static import of the catalogue (that import moves the
 * pages' RSC order, `src/i18n/katalogus/hu.ts`).
 */
export const cegAlap = cache(async (): Promise<CegAlap> => {
  const metaDescription: Record<string, string> = {};
  for (const locale of routing.locales) metaDescription[locale] = (await getTranslations({ locale, namespace: 'meta' }))('description');
  return {
    ...berlo.org,
    ...berlo.geo,
    llmsIntro: berloApp.katalogus.llmsIntro,
    llmsServices: berloApp.katalogus.llmsServices,
    metaDescription: metaDescription as Localized,
  };
});

/**
 * The company view AS IT IS PUBLISHED: a template sample line is absent on a non-demo tenant (`kereshetoseg-skill` D3,
 * `nyilvanosNezet`). Every page, `llms.txt`, the JSON-LD and the public MCP read this.
 */
export const cegAdatok = cache(async (): Promise<CegNezet> => nyilvanosNezet(await cegAdatokNyers(), demoCegAktiv()));

/** The view WITH its sample lines: only for the checks that must name a field still holding one (audit, go-live). */
export const cegAdatokNyers = cache(async (): Promise<CegNezet> => cegNezet(await cegAlap(), await cegAdat()));
