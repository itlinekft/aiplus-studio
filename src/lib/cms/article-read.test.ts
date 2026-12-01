import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { resetContentStoreForTests } from '../content-store/server.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { readArticle, readPublishedArticle, readPublishedArticles } from './article-read.ts';

// SELFTEST — a draft cikk NEM kerül ki a nyilvános felületre.
//
// ⚠ AMIT EZ MÉR: a `cikk_letrehoz` mindig draftot ír (`publishAt: null`). Előtte a
// nyilvános lista (cikk-route, sitemap, `llms.txt`) csak a VÉGÉRE rendezte a draftot, és a
// következő build kitette. A Studio-olvasó (`readArticle`) a draftot továbbra is látja.

const NOW = new Date('2026-09-25T12:00:00Z');
const enc = (s: string) => new TextEncoder().encode(s);

const cikk = (slug: string, publishAt: string | null) =>
  JSON.stringify({ slug, title: `Cím ${slug}`, summary: 'Egy mondat.', body: 'Szöveg.\n', publishAt, updatedAt: null });

async function storeWith(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'article-read-'));
  process.env.STUDIO_CONTENT_BACKEND = 'file';
  process.env.STUDIO_CONTENT_DIR = dir;
  resetContentStoreForTests();
  await createFileStore(dir).commit(
    Object.entries(files).map(([path, body]) => ({ op: 'put' as const, path, bytes: enc(body) })),
    { message: 'seed' },
  );
}

test('PUB a draft és az ütemezett cikk NINCS a nyilvános listában; a publikáltak legújabb elöl', async () => {
  await storeWith({
    'articles/regi.json': cikk('regi', '2026-05-01T00:00:00Z'),
    'articles/uj.json': cikk('uj', '2026-09-01T00:00:00Z'),
    'articles/draft.json': cikk('draft', null),
    'articles/utemezett.json': cikk('utemezett', '2026-12-01T00:00:00Z'),
  });
  assert.deepEqual(
    (await readPublishedArticles(NOW)).map((a) => a.slug),
    ['uj', 'regi'],
  );
});

test('PUB a draft cikk a nyilvános olvasón `null`, a Studio-olvasón megvan', async () => {
  await storeWith({ 'articles/draft.json': cikk('draft', null) });
  assert.equal(await readPublishedArticle('draft', NOW), null);
  assert.equal((await readArticle('draft'))?.slug, 'draft');
});

// ── article-lifecycle D3: a draft és az archív előtag a nyilvános olvasón KIESIK ──
test('DRAFT/ARCHÍV (AC-2): a nyilvános olvasó csak az `articles/`-t látja — draft és archív nem kerül ki', async () => {
  const { readArticleSlugs } = await import('./article-read.ts');
  await storeWith({
    'articles/elo.json': cikk('elo', '2026-05-01T00:00:00Z'),
    // ⚠ Ugyanaz a szlug a draftban MÁS szöveggel — a nyilvános olvasónak az élőt kell adnia.
    'articles-draft/elo.json': JSON.stringify({ ...JSON.parse(cikk('elo', '2026-05-01T00:00:00Z')), title: 'DRAFT-CÍM' }),
    'articles-draft/csak-draft.json': cikk('csak-draft', '2026-05-01T00:00:00Z'),
    'articles-archive/archivalt.json': cikk('archivalt', '2026-05-01T00:00:00Z'),
  });
  assert.deepEqual(await readArticleSlugs(), ['elo']);
  assert.deepEqual((await readPublishedArticles(NOW)).map((a) => a.slug), ['elo']);
  assert.equal((await readPublishedArticle('elo', NOW))?.title, 'Cím elo', 'a nyilvános olvasó a DRAFTOT adta');
  assert.equal(await readPublishedArticle('archivalt', NOW), null);
});
