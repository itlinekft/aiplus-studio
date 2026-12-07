import { createElement } from 'react';

import type { ArticleDocument } from '@/lib/cms/article-document';
import type { MdNode } from '@/lib/cms/markdown';
import { articleJsonLd, jsonLdScript } from '@/lib/jsonLd';
import { articleChrome } from '@/lib/cms/article-chrome';
import { articleShareImage } from '@/lib/cms/article-share-image';
import { SITE_URL } from '@/lib/seo';
import ArticleBody from './ArticleBody';
import FigureZoom from './FigureZoom';
import { cikkKeret as k } from '@/tenant/cikk-keret';
import { wordmark } from '@/tenant/szomarka';
import { articleFrameParts } from '@/lib/oldal/article-frame-parts';

// Shared article layout (task 6.2), structurally faithful to the standalone
// pandoc pages: the tenant's top-nav, masthead built from frontmatter, the published
// <main> body injected verbatim, colophon footer. The dead "Hungarian
// translation not available" lang-switch is intentionally dropped (task 6.10).
/*
 * ⚠⚠ A TÖRZS MÁR NEM INJEKTÁLT HTML — `studio-native-articles` 2.5.
 *
 * Eddig itt egy MÁSIK repóban (a marketing-tárban) pandoc-kal generált HTML-törzs ment
 * `dangerouslySetInnerHTML`-lel a `<main>`-be: a bizalmi határ a pandoc-láncon át futott.
 * Most a törzs csomópont-fa (`lib/cms/markdown.ts`), amit az `ArticleBody` képez le.
 *
 * ⚠ A dátum MEGJELENÍTÉSE változatlan alakú (`YYYY-MM-DD`), de a forrása a dokumentum
 * `publishAt`-je, nem a frontmatter nyers `date` mezője — a kettő ugyanaz a nap.
 */
export default function ArticleShell({
  article,
  nodes,
}: {
  article: ArticleDocument;
  nodes: readonly MdNode[];
}) {
  const meta = {
    slug: article.slug,
    title: article.title,
    description: article.summary,
    date: (article.publishAt ?? '').slice(0, 10),
    duration: article.duration ?? '',
  };
  const url = `${SITE_URL}/articles/${meta.slug}.html`;
  const schema = articleJsonLd({
    title: meta.title,
    description: meta.description,
    date: meta.date,
    url,
    image: articleShareImage(article),
    lang: article.lang,
    author: k.kolofon.szerzo,
  });
  const frame = articleFrameParts(k);
  const chrome = articleChrome(article);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(schema) }} />
      <nav className="cikk-topnav">
        <div className="cikk-topnav-inner">
          <a className="cikk-brand" href="/">
            <span className="cikk-brand-mark">{wordmark.accent}</span>
            <span className="cikk-brand-mark cikk-brand-mark-accent">{wordmark.rest}</span>
          </a>
          {/* ⚠ Szórt gyerekekként (`createElement(…, ...linkek)`), NEM tömbként: az eredeti két
              statikus <a> kulcs NÉLKÜL szerepelt az RSC-folyamban, egy `.map()` kulcsot kérne, és
              a kulcs a folyamba íródik (mérve 2026-09-28: minden cikk-lap eltért). */}
          {createElement(
            'div',
            { className: 'cikk-nav-links' },
            ...k.felsoLinkek.map((l) => createElement('a', { href: l.href }, l.cimke)),
          )}
        </div>
      </nav>
      <div className="wrap">
        <header className="masthead">
          <p className="brand">
            {chrome.kicker} ·{' '}
            <a href={k.fejlecMarka.url} rel="noopener">
              {k.fejlecMarka.nev}
            </a>
          </p>
          {/* An unpublished article has no date yet and may have no duration: no empty pill, no lone „· read”. */}
          {meta.date || meta.duration ? (
            <p className="meta">
              {meta.date ? <span className="pill">{meta.date}</span> : null}
              {meta.date && meta.duration ? <> &nbsp; · &nbsp; </> : null}
              {chrome.readTime}
            </p>
          ) : null}
          <h1>{meta.title}</h1>
          <p
            className="lead-summary"
            style={{
              color: 'var(--fg-soft)',
              fontFamily: 'var(--sans)',
              fontSize: '0.98rem',
              margin: '1rem 0 0',
            }}
          >
            {meta.description}
          </p>
        </header>

        <main>
          <ArticleBody nodes={nodes} />
        </main>

        {/* No links: the tenant has no related box yet (studio-self-host-setup D5), so none is rendered. */}
        {frame.showRelated && (
          <nav className="related" aria-labelledby="related-heading">
            <h2 id="related-heading">{k.kapcsolodo.cim}</h2>
            <ul>
              {k.kapcsolodo.linkek.map((r) => (
                <li key={r.href}>
                  <a href={r.href}>{r.cimke}</a>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <footer className="colophon">
          <p>
            {chrome.writtenBy}{' '}
            <a href={k.kolofon.szerzo.url}>{k.kolofon.szerzo.nev}</a> ·{' '}
            {/* ⚠ EGY szöveg-csomópont, mint az eredeti JSX-szövegben: kettő között a React
                SSR `<!-- -->`-t szúrna, és a lap bájtra más lenne. */}
            <a href={k.kolofon.ceg.url}>{k.kolofon.ceg.nev}</a>{frame.companySuffix}
          </p>
          <p>
            {chrome.feedback} <a href={`mailto:${k.kolofon.visszajelzes}`}>{k.kolofon.visszajelzes}</a>
          </p>
        </footer>
      </div>
      <FigureZoom />
    </>
  );
}
