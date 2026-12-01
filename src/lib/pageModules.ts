import type { Metadata } from 'next';

import { storePageMetadata } from '@/lib/blocks/store-page';
import type { Locale } from '@/i18n/routing';

// Path → the module that owns that page's metadata (seo-geo-visibility D2).
//
// WHY A MAP. llms.txt lists every indexable page with its own description. The
// descriptions live in three kinds of source (data modules, messages/*.json,
// kamara.ts), and the only place they all converge is each page's
// `generateMetadata`. Calling it keeps llms.txt from ever holding a second copy
// of a description — a copy is exactly the thing that drifts.
//
// ⚠ The keys MUST equal `indexableStaticNodes` in src/lib/site-map.ts.
// `npm run check:seo` fails on a missing or extra key, so a new page cannot
// silently fall out of llms.txt. The home page's metadata is the home PAGE's own
// (`kereshetoseg-skill` D4): it reads the published landing's `seo`, the same title and
// description the home `<head>` carries. Until 2026-11-01 it pointed at the layout, whose
// defaults are the tenant catalogue's `meta` — a template sample on a fresh tenant, so
// `llms.txt` listed „MINTA: <site> kezdőlap" while the live title was right.

type MetaModule = {
  generateMetadata: (props: { params: Promise<{ locale: Locale }> }) => Promise<Metadata>;
};

// ⚠ A TÁRBELI LAPOK NINCSENEK ITT (`store-page-catch-all` D6). Egy route rendereli őket
// (`[locale]/[...rest]`), és a metaadatuk a `storePageMetadata(path, locale)` — a `pageMeta` azt
// hívja, ha az útnak nincs modulja. A találkozási pont így továbbra is EGY: a lap saját
// metaadat-függvénye, nem a dokumentum közvetlen olvasása. A `check:seo` a kulcsokat a kódban
// élő indexelhető lapokhoz (a tárbeliek NÉLKÜL) méri.
export const pageModules: Record<string, () => Promise<MetaModule>> = {
  '/': () => import('@/app/[locale]/page'),
  // A gépi csatlakozó-lap (`studio-mcp-surface` 6.5). ⚠ Ettől kerül az llms.txt
  // lap-listájába is — a két gépi felület így nem csak egymásra hivatkozik, hanem
  // ugyanazt az oldal-halmazt is hirdeti.
  '/mcp': () => import('@/app/[locale]/mcp/page'),
};

/** A page's own title and description, as its <head> carries them. */
export async function pageMeta(path: string, locale: Locale): Promise<{ title: string; description: string } | null> {
  const load = pageModules[path];
  const meta = load
    ? await (await load()).generateMetadata({ params: Promise.resolve({ locale }) })
    : await storePageMetadata(path.replace(/^\//, ''), locale);
  if (!meta) return null;
  const title = typeof meta.title === 'string' ? meta.title : '';
  const description = meta.description ?? '';
  return title && description ? { title, description } : null;
}
