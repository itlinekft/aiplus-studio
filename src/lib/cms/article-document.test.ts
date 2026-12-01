import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ARTICLE_TYPE,
  articleBlocks,
  isArticlePublished,
  isArticleScheduled,
  validateArticle,
  type ArticleDocument,
  articleLastModified,
} from './article-document.ts';

/** Egy érvényes minimum — a tesztek ebből térnek el EGY mezőben. */
const ALAP: ArticleDocument = {
  slug: 'pelda-cikk',
  title: 'Példa cikk',
  summary: 'Egy mondat a cikkről.',
  body: '## Cím\n\nEgy bekezdés.\n',
  publishAt: null,
  updatedAt: null,
};

test('1.1 — a kötelező mezők hiánya HANGOSAN bukik, nem csendben', () => {
  for (const mezo of ['slug', 'title', 'summary', 'body'] as const) {
    const csonka = { ...ALAP, [mezo]: undefined } as unknown as ArticleDocument;
    assert.throws(() => validateArticle(csonka), new RegExp(mezo), `${mezo}: nem bukott`);
  }
});

test('⚠⚠ 1.1 — a HIÁNYZÓ publishAt BUKIK, nem esik vissza „publikált"-ra', () => {
  /*
   * ⚠ A lap-modellben (`blocks/block-model.ts`) a HIÁNYZÓ `publishAt` PUBLIKÁLT-at jelent.
   * Ha ugyanaz a konvenció állna itt, egy elfelejtett mező PUBLIKÁLNÁ a cikket — és a
   * draft-fegyelem (5.1) pont az ellenkezőjét követeli. A két modell szándékosan tér el,
   * és a bukás az, ami ezt az eltérést géppé teszi.
   */
  const { publishAt: _elhagyva, ...nelkule } = ALAP;
  assert.throws(() => validateArticle(nelkule as ArticleDocument), /publishAt/);

  // A KIMONDOTT null viszont érvényes — az a draft.
  assert.equal(validateArticle({ ...ALAP, publishAt: null }).publishAt, null);
});

test('1.1 — az értelmezhetetlen dátum bukik', () => {
  assert.throws(() => validateArticle({ ...ALAP, publishAt: 'tegnap' }), /publishAt/);
  assert.throws(() => validateArticle({ ...ALAP, updatedAt: '2026-13-45' }), /updatedAt/);
});

test('1.1 — ismeretlen dokumentum-típus bukik', () => {
  const rossz = { ...ALAP, type: 'page' } as unknown as ArticleDocument;
  assert.throws(() => validateArticle(rossz), /type/);
  assert.equal(validateArticle({ ...ALAP, type: ARTICLE_TYPE }).type, 'article');
});

test('⚠ az ÜRES törzs érvényes dokumentum — a frissen született draft pont ilyen', () => {
  // A „publikálható-e" MÁS kérdés, és az audit felel rá (3.x). Egy itteni bukás a
  // létrehozást tenné lehetetlenné.
  assert.doesNotThrow(() => validateArticle({ ...ALAP, body: '' }));
});

test('5.1/5.2 előfeltétele — draft, ütemezett és publikált SZÉTVÁLIK', () => {
  const most = new Date('2026-09-24T12:00:00Z');
  const draft = { ...ALAP, publishAt: null };
  const utemezett = { ...ALAP, publishAt: '2026-12-01T00:00:00Z' };
  const publikalt = { ...ALAP, publishAt: '2026-05-25T00:00:00Z' };

  assert.equal(isArticlePublished(draft, most), false);
  assert.equal(isArticleScheduled(draft, most), false);

  assert.equal(isArticlePublished(utemezett, most), false);
  assert.equal(isArticleScheduled(utemezett, most), true);

  assert.equal(isArticlePublished(publikalt, most), true);
  assert.equal(isArticleScheduled(publikalt, most), false);
});

test('a blokkok a TÖRZSBŐL származnak, nem tárolt mezőből', () => {
  const b = articleBlocks(ALAP);
  assert.deepEqual(
    b.map((x) => x.id),
    ['cim', 'p2'],
  );
});

// ── 6.4 — A SITEMAP DÁTUMA ──────────────────────────────────────────────────

test('⚠⚠ 6.4 — a `lastmod` az `updatedAt`-ot ELŐBB veszi, mint a `publishAt`-ot', () => {
  /*
   * A megjelenés dátuma nem mozdul, amikor a cikket JAVÍTJÁK. Egy `publishAt`-ra épülő
   * sitemap tehát egy átírt cikket VÁLTOZATLANNAK mutatna a keresőnek — némán: a lap jól
   * renderel, a sitemap érvényes, csak épp nem kéri az újraindexelést.
   *
   * ⚠ Ez a migrációval vált éles kérdéssé: a `updatedAt` addig MINDIG `null` volt, a
   * Studio írása óta viszont valódi értéket kap (`cikk-mentes.ts`).
   */
  const publikalt = { ...ALAP, publishAt: '2026-05-25T00:00:00Z', updatedAt: null };
  assert.equal(articleLastModified(publikalt), '2026-05-25');

  const javitott = { ...publikalt, updatedAt: '2026-09-25T10:00:00.000Z' };
  assert.equal(articleLastModified(javitott), '2026-09-25', 'a javítás nem mozdítja a lastmodot');
});

test('⚠ dátum nélküli (draft) cikk ÜRES lastmodot ad — a hívó elhagyja a mezőt', () => {
  // Egy kitalált „ma" dátum minden futásnál mozdulna, és a sitemap minden deploynál azt
  // állítaná, hogy MINDEN cikk megváltozott.
  assert.equal(articleLastModified({ ...ALAP, publishAt: null, updatedAt: null }), '');
});
