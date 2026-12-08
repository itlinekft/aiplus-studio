import type { Metadata } from 'next';
import EpulLap, { epulMetadata } from '@/components/EpulLap';
import { oldalKapu } from '@/lib/oldal/server';
import { ogKep, ogLocale, pageMetadata } from '@/lib/seo';
import { CIKK_NYELV } from '@/lib/cms/cikk-nyelv';
import { articleLang } from '@/lib/cms/article-chrome';
import { articleShareImage } from '@/lib/cms/article-share-image';
import { routing, type Locale } from '@/i18n/routing';
import { notFound } from 'next/navigation';
import { readArticleSlugs, readPublishedArticle } from '@/lib/cms/article-read';
import { renderMarkdown } from '@/lib/cms/markdown';
import { articleTagNode, tagLinkLocale } from '@/lib/cms/article-tags';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ArticleFrame } from 'studio-article-frame';
import { loadFigures } from '@/lib/cms/figures';
import { azonossag } from '@/tenant/identity';
import ArticleShell from '@/tenant/layout/ArticleShell';

// The `[slug]` param carries the literal `.html` extension so the route owns the
// exact indexed URL (e.g. /articles/spec-to-merged-anatomy.html). Next serves a
// dotted last segment without appending a trailing slash and 308-redirects the
// slashed form back — verified empirically. dynamicParams is off: only the six
// known articles resolve, everything else 404s (design D4 / task 6.6).
// ⚠ `dynamicParams` NINCS kikapcsolva (`store-page-catch-all` 3.2): a build UTÁN publikált cikk
// futásidőben renderel, deploy nélkül.

/*
 * ⚠ A LISTA A TÁRBÓL JÖN — `studio-native-articles` 2.4. A `generateStaticParams`
 * emiatt `async`; a Next ezt engedi, és a hívás BUILD-időben fut le.
 *
 * ⚠⚠ A `.html` VÉGZŐDÉS VÁLTOZATLAN (2.7): a route maga birtokolja az indexelt URL-t
 * (`/articles/<slug>.html`). A migráció a TÖRZS forrását cserélte, nem a címeket — egy
 * megosztott vagy indexelt link nem törhet el tőle.
 */
export async function generateStaticParams() {
  // ⚠ Csak a PUBLIKÁLT cikkek: a draft (`cikk_letrehoz`) nem kerülhet ki egy builddel.
  const slugs = await readArticleSlugs();
  const published = await Promise.all(slugs.map(async (s) => ((await readPublishedArticle(s)) ? s : null)));
  return published.filter((s): s is string => s !== null).map((slug) => ({ slug: `${slug}.html` }));
}

const slugFromParam = (param: string) => param.replace(/\.html$/, '');

/**
 * The construction page's language on an article URL: the article language when the tenant has it, else the tenant's
 * default. `CIKK_NYELV` is a core language (hu | en); a Hungarian-only tenant's `Locale` is just `hu`, so passing it
 * straight failed the tenant build (v0.7.0 rollout, a test tenant, 2026-10-30).
 */
const epulNyelv = (): Locale => ((routing.locales as readonly string[]).includes(CIKK_NYELV) ? (CIKK_NYELV as Locale) : routing.defaultLocale);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug: param } = await params;
  const slug = slugFromParam(param);
  if (await oldalKapu()) return epulMetadata(epulNyelv());
  const doc = await readPublishedArticle(slug);
  if (doc === null) return {};
  const meta = { title: doc.title, description: doc.summary, date: (doc.publishAt ?? '').slice(0, 10) };
  const canonical = `/articles/${slug}.html`;
  // The article's own picture (hero, else the body's first); none leaves the site's share image.
  const hero = articleShareImage(doc);
  const lang = articleLang(doc.lang);
  // Articles live outside the [locale] tree at a flat .html URL, so the path is
  // passed through as-is rather than locale-prefixed. Production emitted no
  // metadata at all for these; everything here is an addition.
  return {
    ...pageMetadata({
      locale: lang,
      path: '/',
      title: `${meta.title} — ${azonossag.legalName}`,
      description: meta.description,
      type: 'article',
      image: hero,
      availableIn: [lang],
      publishedTime: meta.date,
    }),
    alternates: { canonical },
    openGraph: {
      type: 'article',
      title: meta.title,
      description: meta.description,
      url: canonical,
      locale: ogLocale(lang),
      publishedTime: meta.date,
      // No picture → the article language's site share image (scripts/og-image.mjs), never none.
      images: [{ url: hero ?? ogKep(lang) }],
    },
  };
}

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug: param } = await params;
  const slug = slugFromParam(param);
  // outside the [locale] tree: the site frame's header reads the request locale
  setRequestLocale(epulNyelv());
  // first-run-in-desktop D2: an article is public content too
  if (await oldalKapu()) return <EpulLap locale={epulNyelv()} sajatStilus />;
  const doc = await readPublishedArticle(slug);
  if (doc === null) notFound();

  /*
   * ⚠ AZ ÁBRÁK A REPÓBÓL, BEÁGYAZVA. A `<!-- FIGURE: N -->` jelölő a törzsben marad (a
   * blokk-modell kép-blokként védi), a feloldás itt történik — mert az SVG
   * `currentColor`-ral rajzol, tehát a lap szövegszínét kell örökölnie.
   */
  const nodes = renderMarkdown(doc.body, {
    slug,
    heroImage: doc.heroImage,
    figures: loadFigures(slug),
  });
  // `article-tags` D3: the tag row is one more body node, so every tenant's generic ArticleBody renders it.
  const linkLocale = tagLinkLocale(doc.lang ?? CIKK_NYELV, routing.locales, routing.defaultLocale) as Locale;
  const t = await getTranslations({ locale: linkLocale, namespace: 'article' });
  const tagRow = articleTagNode(doc.tags, linkLocale, t('tagsLabel'));
  return (
    <ArticleFrame locale={epulNyelv()}>
      <ArticleShell article={doc} nodes={tagRow ? [...nodes, tagRow] : nodes} />
    </ArticleFrame>
  );
}
