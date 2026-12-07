import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { resolveCopy } from '../copy-resolver.ts';
import { articleJsonLdNode } from '../jsonld-tiszta.ts';
import { articleChrome, articleLang } from './article-chrome.ts';
import { CIKK_NYELV } from './cikk-nyelv.ts';
import { articleShareImage } from './article-share-image.ts';

// A Hungarian article was marked and labelled as English, and its own picture was not its share image (q291).
// Explicit languages and invented documents only: this suite also runs in tenant trees.

test('an article without its own `lang` is in the tenant article language, never fixed English', () => {
  assert.equal(articleLang(undefined), CIKK_NYELV);
  assert.equal(articleLang('hu'), 'hu');
  assert.equal(articleLang('en'), 'en');
  assert.equal(articleLang('de'), CIKK_NYELV);
});

test('the page chrome comes from the catalogue of the article language', () => {
  for (const lang of ['hu', 'en'] as const) {
    const c = articleChrome({ lang, duration: '4 min' });
    assert.equal(c.kicker, resolveCopy('article.kicker', {}, lang));
    assert.equal(c.readTime, resolveCopy('article.readTime', { duration: '4 min' }, lang));
    assert.equal(c.writtenBy, resolveCopy('article.writtenBy', {}, lang));
    assert.equal(c.feedback, resolveCopy('article.feedback', {}, lang));
  }
  assert.notEqual(articleChrome({ lang: 'hu' }).kicker, articleChrome({ lang: 'en' }).kicker);
  assert.equal(articleChrome({ lang: 'hu' }).readTime, null);
});

test('the core catalogues hold the English wording the shells had, and Hungarian beside it', () => {
  const cat = (l: string) => (JSON.parse(readFileSync(fileURLToPath(new URL(`../../../messages/mag/${l}.json`, import.meta.url)), 'utf8')) as { article: Record<string, string> }).article;
  assert.deepEqual(
    [cat('en').kicker, cat('en').readTime, cat('en').writtenBy, cat('en').feedback],
    ['Article', '{duration} read', 'Written by', 'Feedback:'],
  );
  assert.deepEqual(
    [cat('hu').kicker, cat('hu').readTime, cat('hu').writtenBy, cat('hu').feedback],
    ['Cikk', '{duration} olvasás', 'Írta:', 'Visszajelzés:'],
  );
});

test('every shipped ArticleShell takes its chrome and its structured data language from the core', () => {
  const root = new URL('../../../', import.meta.url);
  const shell = 'layout/components/article/ArticleShell.tsx';
  const copies = [`preset/${shell}`, ...readdirSync(fileURLToPath(new URL('temak/', root))).map((n) => `temak/${n}/${shell}`)];
  for (const p of copies) {
    let s: string;
    try {
      s = readFileSync(fileURLToPath(new URL(p, root)), 'utf8');
    } catch {
      continue;
    }
    assert.match(s, /articleChrome\(article\)/, p);
    assert.match(s, /lang: article\.lang,/, p);
    assert.match(s, /image: articleShareImage\(article\),/, p);
    assert.doesNotMatch(s, /Article ·|Written by|Feedback:|\} read</, p);
  }
});

const node = (extra: { lang: string; image?: string }) =>
  articleJsonLdNode(
    { title: 'T', description: 'D', date: '2026-12-07', url: 'https://pelda.hu/articles/t.html', author: { nev: 'N', url: 'https://pelda.hu/' }, ...extra },
    { '@type': 'Organization', name: 'P', url: 'https://pelda.hu' },
  );

test('the Article JSON-LD states the article language and carries the image as an absolute URL', () => {
  assert.equal(node({ lang: 'hu' }).inLanguage, 'hu');
  // `jsonLd.ts` reads the tenant through path aliases, so its wiring is read from its source.
  assert.match(readFileSync(fileURLToPath(new URL('../jsonLd.ts', import.meta.url)), 'utf8'), /lang: articleLang\(a\.lang\)/);
  assert.equal(node({ lang: 'hu', image: '/api/assets/a.jpg' }).image, 'https://pelda.hu/api/assets/a.jpg');
  assert.equal('image' in node({ lang: 'hu' }), false);
});

test('the share image is the hero image, else the first picture of the body, else none', () => {
  const body = 'Intro.\n\n<img src="/api/assets/a.jpg" alt="x" width="10" height="10">\n\n![y](/api/assets/b.png)';
  assert.equal(articleShareImage({ heroImage: '/api/assets/h.jpg', body }), '/api/assets/h.jpg');
  assert.equal(articleShareImage({ body }), '/api/assets/a.jpg');
  assert.equal(articleShareImage({ body: 'Intro.\n\n![y](/api/assets/b.png "t")' }), '/api/assets/b.png');
  assert.equal(articleShareImage({ body: 'Intro only.' }), undefined);
  assert.equal(articleShareImage({ body: '<img src="/api/assets/c.jpg">\nA caption.' }), '/api/assets/c.jpg');
  assert.equal(articleShareImage({ body: '<img src="https://">' }), undefined);
  // A code sample, a build marker, a vector figure and an unsafe address are no share picture.
  assert.equal(articleShareImage({ body: '```\n<img src="/api/assets/code.jpg">\n```' }), undefined);
  assert.equal(articleShareImage({ body: '<!-- FIGURE: 1 -->\n\n![a](fig.svg)\n\n![b](//evil.example/x.jpg)\n\n![c](data:image/png;base64,AA)' }), undefined);
});
