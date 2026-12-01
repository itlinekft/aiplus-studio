import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizeBody, parseFrontmatter, toArticleDocument } from './import-source.ts';
import { validateArticle, type ArticleDocument } from './article-document.ts';
import { tesztCikkek } from './teszt-cikkek.ts';

/**
 * SELFTEST — a forrás → dokumentum leképezés, `studio-native-articles` 2.1–2.3, 2.7.
 *
 * ⚠ A HÁROM JAVÍTÁS NEVESÍTVE van, és ezt itt mérjük: egy néma `replace` ugyanezt a
 * munkát végezné, és senki nem tudná ellenőrizni, mi történt a cikkel.
 */

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const ARTICLES = join(ROOT, 'content', 'articles');

const MIGRALT = ['egy-cikk', 'masik-cikk'];

function tarolt(): ArticleDocument[] {
  // the tenant's articles, or the seed's sample when it has none (`teszt-cikkek.ts`)
  return tesztCikkek<ArticleDocument>(ROOT).map((d) => validateArticle(d));
}

test('2.1 — a frontmatter és a törzs szétválik', () => {
  const { data, body } = parseFrontmatter(
    '---\ntitle: "A cím"\ndate: 2026-05-25\ntags: ["a", "b"]\nseries_part: 2\n---\nTörzs.\n',
  );
  assert.equal(data.title, 'A cím');
  assert.equal(data.date, '2026-05-25');
  assert.deepEqual(data.tags, ['a', 'b']);
  assert.equal(data.series_part, 2);
  assert.equal(body, 'Törzs.\n');
});

test('⚠ a frontmatter nélküli forrás DOB, nem esik vissza üres metaadatra', () => {
  assert.throws(() => parseFrontmatter('Csak törzs.\n'), /frontmatter/);
});

test('2.3 — `kep-ut`: a relatív ábra-útvonal abszolúttá válik', () => {
  const r = normalizeBody('<img src="figures/x/hero.png" class="hero-image" />\n', MIGRALT);
  assert.match(r.body, /src="\/articles\/figures\/x\/hero\.png"/);
  assert.deepEqual(r.javitasok.map((j) => j.fajta), ['kep-ut']);
});

test('2.3 — `link-abszolut`: a migrált cikkre mutató link abszolúttá válik', () => {
  const r = normalizeBody('Lásd [ezt](egy-cikk.html).\n', MIGRALT);
  assert.match(r.body, /\[ezt\]\(\/articles\/egy-cikk\.html\)/);
  assert.deepEqual(r.javitasok.map((j) => j.fajta), ['link-abszolut']);
});

test('⚠⚠ 2.3 — `halott-link`: a NEM migrált cikkre mutató link SZÖVEGGÉ fokozódik', () => {
  /*
   * Ezt az ORÁKULUM találta meg: az `ai-slop-and-the-amplifier-paradox` kétszer hivatkozik
   * a `local-models-hybrid-strategy.html`-re, ami a korábbi cikk-forrásban létezik, ezen a telepítésen
   * SOHA nem jelent meg — és a ma kiszolgált HTML-ben a link NINCS ott. A forrás hűséges
   * renderelése tehát KÉT ÚJ 404-et tenne egy élő cikkbe.
   */
  const r = normalizeBody('In [Part 3](nincs-ilyen.html), we turn to…\n', MIGRALT);
  assert.equal(r.body, 'In Part 3, we turn to…\n');
  assert.deepEqual(r.javitasok.map((j) => j.fajta), ['halott-link']);
});

test('⚠ a javítás VISSZAFEJTHETŐ — az `elotte`/`utana` pár nem dísz', () => {
  const forras = 'Lásd [ezt](egy-cikk.html) és [azt](nincs.html).\n';
  const r = normalizeBody(forras, MIGRALT);
  let vissza = r.body;
  for (const j of r.javitasok) vissza = vissza.replace(j.utana, j.elotte);
  assert.equal(vissza, forras, 'a javítások nem fejthetők vissza a forrásra');
});

test('2.1 — a dokumentum a frontmatterből áll elő, a mezők leképezésével', () => {
  const { doc } = toArticleDocument(
    '---\ntitle: "C"\ndescription: "D"\ndate: 2026-05-25\nduration: "12 min"\nlang: en\nseries_part: 2\n---\nTörzs.\n',
    'sz',
    MIGRALT,
  );
  assert.equal(doc.slug, 'sz');
  assert.equal(doc.summary, 'D');
  assert.equal(doc.duration, '12 min');
  assert.equal(doc.seriesPart, 2);
  // ⚠ A MEGLÉVŐ cikkek PUBLIKÁLTAK — a migráció nem tesz drafttá élő cikket. Az 5.1
  // (`publishAt: null`) az ÚJ, agent által létrehozott cikkre vonatkozik.
  assert.equal(doc.publishAt, new Date('2026-05-25').toISOString());
  assert.equal(doc.updatedAt, null);
});

test('⚠ a tárolt törzsekben NINCS relatív ábra-út és NINCS halott link', () => {
  for (const d of tarolt()) {
    assert.ok(!/src="figures\//.test(d.body), `${d.slug}: maradt relatív ábra-út`);
    assert.ok(
      !/\]\(local-models-hybrid-strategy\.html\)/.test(d.body),
      `${d.slug}: maradt halott link`,
    );
  }
});
