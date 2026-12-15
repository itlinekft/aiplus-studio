import type { Metadata } from 'next';

import EpulLap, { epulMetadata } from '@/components/EpulLap';
import SiteFrame from '@/tenant/layout/SiteFrame';
import { oldalKapu } from '@/lib/oldal/server';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import type { Locale } from '@/i18n/routing';
import { Link } from '@/i18n/navigation';
import { readPublishedDocument } from '@/lib/blocks/read';
import { storePathOf } from '@/lib/blocks/document-key';
import { readPublishedArticles } from '@/lib/cms/article-read';
import { CIKK_NYELV } from '@/lib/cms/cikk-nyelv';
import { pageMeta } from '@/lib/pageModules';
import { nyilvanosLapok } from '@/lib/page-membership';
import { SITE_URL } from '@/lib/seo';
import { urlFor } from '@/lib/site-map';
import { MAX_QUERY, searchSite, textOf, type SearchEntry } from '@/lib/site-search/search';
import { articlesWithTag, tagParam } from '@/lib/cms/article-tags';

// THE VISITOR'S SITE SEARCH — `site-search` 2.2, design D1–D5. Server-rendered, a GET form, no client JavaScript;
// `noindex`; not in the site map, so not in the sitemap. The query is never logged: one line per search with the
// answer code and the count (principle 8).
//
// ⚠ Must stay `force-dynamic`: during an initial `epul` build, `oldalKapu()` returns `<EpulLap />` before `searchParams`
// is awaited; without this export Next.js statically prerenders `/kereses/` as the construction page and keeps serving
// it stale for `?q=` and `?cimke=` even after go-live (measured 2026-12-15).
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ q?: string | string[]; cimke?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (await oldalKapu()) return epulMetadata(locale); // first-run-in-desktop D2, as every public route
  const t = await getTranslations({ locale, namespace: 'search' });
  return { title: t('metaTitle'), robots: { index: false, follow: true } };
}

const articleEntry = (a: { slug: string; title: string; summary: string; body: string }): SearchEntry => ({
  url: `/articles/${a.slug}.html`,
  title: a.title,
  description: a.summary,
  text: a.body.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*_>`]/g, ' '),
});

/** The visible pages and, in their own language, the published articles (design D2). */
async function entries(locale: Locale): Promise<SearchEntry[]> {
  const out: SearchEntry[] = [];
  for (const lap of await nyilvanosLapok(locale)) {
    if (!lap.locales.includes(locale)) continue;
    const meta = await pageMeta(lap.path, locale);
    const doc = lap.tarbeli ? await readPublishedDocument(storePathOf(lap.path), locale) : null;
    const text = doc ? textOf(doc.blocks.map((b) => (b as { props?: unknown }).props), locale).join(' ') : '';
    if (!meta && !text) continue;
    out.push({ url: urlFor(lap.path, locale), title: meta?.title ?? lap.path, description: meta?.description ?? '', text });
  }
  // An article's language is its own `lang`, else the tenant's article language (`CIKK_NYELV`): `readPublishedArticles` takes no locale (plan review).
  for (const a of await readPublishedArticles()) {
    if ((a.lang ?? CIKK_NYELV) !== locale) continue;
    out.push(articleEntry(a));
  }
  return out;
}

export default async function SearchPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await oldalKapu()) return <EpulLap locale={locale} />; // first-run-in-desktop D2
  const t = await getTranslations('search');
  const sp = await searchParams;
  const q = sp.q;
  const query = (Array.isArray(q) ? q[0] : q) ?? '';
  // `article-tags` D4: `cimke` lists one tag's published articles; with `q` too, the query searches only those.
  const tag = tagParam(sp.cimke);
  const tagged = tag === null ? null : articlesWithTag(await readPublishedArticles(), tag, locale, CIKK_NYELV);
  const answer =
    query.trim() === '' ? searchSite([], '') : searchSite(tagged !== null ? tagged.map(articleEntry) : await entries(locale), query);
  const tagList = tagged !== null && query.trim() === '' ? tagged : null;
  console.log(
    `[kereses] ${tagList !== null ? 'tag_list' : answer.code} hits=${tagList !== null ? tagList.length : 'hits' in answer ? answer.hits.length : 0} tagFilter=${tag !== null} host=${new URL(SITE_URL).host}`,
  );
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'Europe/Budapest' });

  // `site-search` 5.3: inside the site's own header, menu and footer (the tenant entry point `SiteFrame`).
  return (
    <SiteFrame locale={locale}>
    <div className="mx-auto max-w-3xl px-6 py-16 space-y-8">
      <h1 className="text-3xl font-bold text-text-primary">
        {tagList !== null && tag !== null
          ? t('tagHeading', { tag })
          : answer.code === 'hits' || answer.code === 'too_many' || answer.code === 'none'
            ? t('heading', { query: answer.query })
            : t('title')}
      </h1>
      <form id="search-form" action={urlFor('/kereses', locale)} method="get" role="search" className="flex gap-2">
        <label htmlFor="kereses-q" className="sr-only">
          {t('label')}
        </label>
        <input
          id="kereses-q"
          name="q"
          type="search"
          defaultValue={query}
          maxLength={MAX_QUERY}
          placeholder={t('placeholder')}
          className="flex-1 rounded-lg border border-text-secondary/40 bg-transparent px-4 py-2 text-text-primary"
        />
        <button type="submit" className="rounded-lg bg-accent px-5 py-2 font-semibold text-bg-primary hover:bg-accent-hover">
          {t('button')}
        </button>
      </form>
      {tag !== null && (
        <input type="hidden" form="search-form" name="cimke" value={tag} />
      )}
      {tagList !== null && tagList.length === 0 && (
        <p className="text-text-secondary">
          {t('tagNone')}{' '}
          <Link href="/" className="text-accent hover:underline">
            {t('home')}
          </Link>
        </p>
      )}
      {tagList !== null && tagList.length > 0 && (
        <ol className="space-y-6" data-tag-list="">
          {tagList.map((a) => (
            <li key={a.slug}>
              <a href={`/articles/${a.slug}.html`} className="text-lg font-semibold text-accent hover:underline">
                {a.title}
              </a>
              {a.publishAt && <p className="text-sm text-text-secondary">{dateFormat.format(new Date(a.publishAt))}</p>}
              <p className="text-text-secondary">{a.summary}</p>
            </li>
          ))}
        </ol>
      )}
      {answer.code === 'too_short' && <p className="text-text-secondary">{t('tooShort')}</p>}
      {answer.code === 'none' && (
        <p className="text-text-secondary">
          {t('none')}{' '}
          <Link href="/" className="text-accent hover:underline">
            {t('home')}
          </Link>
        </p>
      )}
      {answer.code === 'too_many' && <p className="text-text-secondary">{t('tooMany', { max: answer.hits.length })}</p>}
      {(answer.code === 'hits' || answer.code === 'too_many') && (
        <ol className="space-y-6">
          {answer.hits.map((h) => (
            <li key={h.url}>
              <a href={h.url} className="text-lg font-semibold text-accent hover:underline">
                {h.title}
              </a>
              <p className="text-text-secondary">{h.excerpt}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
    </SiteFrame>
  );
}
