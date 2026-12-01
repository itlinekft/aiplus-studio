/**
 * THE AI-READINESS INPUTS, ON THE SERVER — `kereshetoseg-mag` D6. The MCP tool `audit_ai_readiness` and the Studio's
 * „Kereshetőség" panel build their `GyujtesOpciok` here, so the panel's score is the tool's score for the same store.
 * Read-only.
 */
import robots from '@/app/robots';
import { routing, type Locale } from '@/i18n/routing';
import { cegAdatok, cegAdatokNyers } from '@/lib/ceg-adatok';
import { demoCegAktiv } from '@/lib/demo-ceg';
import { organizationJsonLd, websiteJsonLd } from '@/lib/jsonLd';
import { SITE_URL } from '@/lib/seo';
import { berlo } from '@/tenant';
import { cegNezetErtekek } from '@/lib/oldal/ceg-nezet';
import { pageMeta } from '@/lib/pageModules';
import { mintaErtek } from '@/lib/valodi-ertek';

import type { ContentStore } from '../content-store/contract.ts';
import type { GyujtesOpciok } from './gyujtes.ts';
import { aiBemenetGyujt } from './gyujtes.ts';
import { aiKeszultseg, type AiEredmeny } from './pontozas.ts';

export async function aiGyujtesOpciok(): Promise<GyujtesOpciok> {
  const ceg = await cegAdatok();
  const r = await robots();
  return {
    nyelvek: routing.locales,
    alapNyelv: routing.defaultLocale,
    // ⚠ A kódlap metaadata a lap SAJÁT `generateMetadata`-ja — ugyanaz, amiből az llms.txt sora épül.
    kodMeta: (ut, nyelv) => pageMeta(ut, nyelv as Locale),
    szervezet: organizationJsonLd(ceg),
    // `kereso-konzol` D9: the same WebSite node the `[locale]` layout emits
    webhely: websiteJsonLd(berlo.azonossag.displayName, SITE_URL),
    robots: { rules: Array.isArray(r.rules) ? r.rules : [r.rules], ...(r.sitemap !== undefined ? { sitemap: r.sitemap } : {}) },
    llmsBevezeto: ceg.llmsIntro.hu ?? null,
    // `kereshetoseg-skill` D3: the PUBLIC view above has the samples blanked; the raw one names their fields
    mintaMezok: demoCegAktiv() ? [] : cegNezetErtekek(await cegAdatokNyers()).filter((x) => mintaErtek(x.ertek)).map((x) => x.hol),
  };
}

/**
 * `kereso-konzol` D9: the site-wide JSON-LD nodes every `[locale]` page carries — the company node and WebSite — for
 * the publish-time structured-data warning (`MentesFuggosegek.jsonLdKornyezet`).
 */
export async function oldalJsonLd(): Promise<readonly { readonly hol: string; readonly node: unknown }[]> {
  const webhely = websiteJsonLd(berlo.azonossag.displayName, SITE_URL);
  return [{ hol: 'oldal', node: organizationJsonLd(await cegAdatok()) }, ...(webhely ? [{ hol: 'oldal', node: webhely }] : [])];
}

/** The score itself, for the Studio panel. */
export async function aiKeszultsegMeres(store: ContentStore): Promise<AiEredmeny> {
  return aiKeszultseg(await aiBemenetGyujt(store, await aiGyujtesOpciok()));
}
