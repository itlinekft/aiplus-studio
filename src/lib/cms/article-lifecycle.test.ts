import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { CIKK_NYELV } from './cikk-nyelv.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { confirm } from '../pages/lifecycle.ts';
import { siteDocKind, validateSiteDocument } from '../studio/site-snapshot.ts';
import { documentLabel } from '../studio/site-snapshot-view.ts';
import {
  lathatosagHiany,
  listArchivedArticles,
  listArchivedArticleRows,
  planArticleArchive,
  planArticleHide,
  planArticlePublish,
  planArticlePublishAndShow,
  planArticleRestore,
  planArticleShow,
} from './article-lifecycle.ts';

// Every temp dir this file makes is removed when its tests end; they used to pile up in /tmp (2026-12-05).
const madeTmpDirs: string[] = [];
const makeTmpDir = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  madeTmpDirs.push(dir);
  return dir;
};
after(() => {
  for (const dir of madeTmpDirs) rmSync(dir, { recursive: true, force: true });
});

// SELFTEST — `article-lifecycle` 2.3: a cikk hat művelete a lap terv-alakjában.
//
// ⚠ AMIT EZ MÉR: a `publishAt` a cikknél ELLENTÉTES irányú (hiány = érvénytelen), tehát az
// Élesítés a mezőt ÁLLÍTJA, nem törli; a terv NEM ír; a draft sosem szivárog az élőbe terv nélkül.

const MOST = new Date('2026-09-27T10:00:00.000Z');
const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array) => JSON.parse(new TextDecoder().decode(b));

const cikk = (slug: string, publishAt: string | null, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ slug, title: `Cím ${slug}`, summary: 'Egy mondat.', body: 'Szöveg.\n', publishAt, updatedAt: null, ...extra });

async function tar(files: Record<string, string>) {
  const store = createFileStore(makeTmpDir('article-lc-'));
  await store.commit(
    Object.entries(files).map(([path, body]) => ({ op: 'put' as const, path, bytes: enc(body) })),
    { message: 'seed' },
  );
  return store;
}
const olvas = async (store: Awaited<ReturnType<typeof tar>>, k: string) => {
  const d = await store.read(k);
  return d === null ? null : dec(d.bytes);
};

test('PUBLIKÁLÁS: a terv nem ír; megerősítve a draft szövege élő, a láthatóság MARAD, draft nem marad', async () => {
  const store = await tar({
    'articles/a.json': cikk('a', null),
    'articles-draft/a.json': cikk('a', '2020-01-01T00:00:00Z', { title: 'Új cím' }),
  });
  const fej = await store.head();
  const p = await planArticlePublish(store, 'a');
  assert.deepEqual(await store.head(), fej, 'a terv nem írhat');
  await confirm(store, p);
  const elo = await olvas(store, 'articles/a.json');
  assert.equal(elo.title, 'Új cím');
  assert.equal(elo.publishAt, null, 'a Publikálás nem élesít — a draft publishAt-je nem számít');
  assert.equal(await store.read('articles-draft/a.json'), null);
});

test('PUBLIKÁLÁS: draft nélkül nevesített hiba', async () => {
  const store = await tar({ 'articles/a.json': cikk('a', null) });
  await assert.rejects(planArticlePublish(store, 'a'), /nincs publikálható draftja/);
});

test('ÉLESÍTÉS: a `publishAt` a pillanatnyi időpont lesz — ÉRVÉNYES dátum, nem törölt mező', async () => {
  const store = await tar({ 'articles/a.json': cikk('a', null) });
  await confirm(store, await planArticleShow(store, 'a', MOST));
  const elo = await olvas(store, 'articles/a.json');
  assert.equal(elo.publishAt, MOST.toISOString());
});

test('ÉLESÍTÉS: az ütemezett cikk is élesíthető (most-ra hozva); az élő nevesített hibát ad', async () => {
  const store = await tar({
    'articles/u.json': cikk('u', '2027-01-01T00:00:00Z'),
    'articles/e.json': cikk('e', '2026-01-01T00:00:00Z'),
  });
  await confirm(store, await planArticleShow(store, 'u', MOST));
  assert.equal((await olvas(store, 'articles/u.json')).publishAt, MOST.toISOString());
  await assert.rejects(planArticleShow(store, 'e', MOST), /már élő/);
});

test('KAPU (D6): üres cím vagy összefoglaló nem élesíthető — a mező megnevezve', async () => {
  const store = await tar({
    'articles/t.json': cikk('t', null, { title: '  ' }),
    'articles/s.json': cikk('s', null, { summary: '' }),
  });
  await assert.rejects(planArticleShow(store, 't', MOST), /nem élesíthető: üres a címe/);
  await assert.rejects(planArticleShow(store, 's', MOST), /nem élesíthető: üres az összefoglalója/);
  assert.equal(lathatosagHiany({ slug: 'x', title: 'a', summary: 'b', body: 'c', publishAt: null, updatedAt: null }), null);
});

test('ELREJTÉS: `publishAt` := null; a rejtett nevesített hibát ad', async () => {
  const store = await tar({ 'articles/e.json': cikk('e', '2026-01-01T00:00:00Z') });
  await confirm(store, await planArticleHide(store, 'e'));
  assert.equal((await olvas(store, 'articles/e.json')).publishAt, null);
  await assert.rejects(planArticleHide(store, 'e'), /már rejtett/);
});

test('ARCHIVÁLÁS: élő és draft az archívumba, EGY commitban; az `articles/` üres', async () => {
  const store = await tar({
    'articles/a.json': cikk('a', '2026-01-01T00:00:00Z'),
    'articles-draft/a.json': cikk('a', null, { title: 'Draft' }),
  });
  const p = await planArticleArchive(store, 'a');
  assert.equal(p.writes.length, 4);
  await confirm(store, p);
  assert.equal(await store.read('articles/a.json'), null);
  assert.equal(await store.read('articles-draft/a.json'), null);
  assert.equal((await olvas(store, 'articles-archive/a.json')).slug, 'a');
  assert.equal((await olvas(store, 'articles-archive/a.saved-draft.json')).title, 'Draft');
  assert.deepEqual(await listArchivedArticles(store), ['a']);
});

test('VISSZAÁLLÍTÁS: rejtetten jön vissza, a régi kulcson álló draft nem; foglalt szlug és nem archivált szlug nevesített hiba', async () => {
  const store = await tar({
    'articles-archive/a.json': cikk('a', '2026-01-01T00:00:00Z'),
    'articles-archive/a.draft.json': cikk('a', null),
    'articles-archive/f.json': cikk('f', null),
    'articles/f.json': cikk('f', null),
  });
  await confirm(store, await planArticleRestore(store, 'a'));
  assert.equal((await olvas(store, 'articles/a.json')).publishAt, null);
  assert.equal(await store.read('articles-archive/a.json'), null);
  assert.equal(await store.read('articles-draft/a.json'), null, 'a draft at the old key is not restored');
  await assert.rejects(planArticleRestore(store, 'f'), /már áll cikk/);
  await assert.rejects(planArticleRestore(store, 'nincs'), /nincs archivált cikk/);
});

test('EGYESÍTETT: draft élővé ÉS láthatóvá egy tervvel; draft nélkül az Élesítésre mutat; kapuzott', async () => {
  const store = await tar({
    'articles/a.json': cikk('a', null),
    'articles-draft/a.json': cikk('a', null, { title: 'Kész' }),
    'articles/b.json': cikk('b', null),
    'articles/c.json': cikk('c', null),
    'articles-draft/c.json': cikk('c', null, { summary: ' ' }),
  });
  await confirm(store, await planArticlePublishAndShow(store, 'a', MOST));
  const elo = await olvas(store, 'articles/a.json');
  assert.equal(elo.title, 'Kész');
  assert.equal(elo.publishAt, MOST.toISOString());
  assert.equal(await store.read('articles-draft/a.json'), null);
  await assert.rejects(planArticlePublishAndShow(store, 'b', MOST), /lathatova\(\)/);
  await assert.rejects(planArticlePublishAndShow(store, 'c', MOST), /üres az összefoglalója/);
});

// ── scheduled-publish 2.1: the go-live with a time ──────────────────────────────────────

test('scheduled-publish 2.1 ÉLESÍTÉS időponttal: a publishAt a megadott idő, a cikk addig nem élő; átütemezhető', async () => {
  const store = await tar({ 'articles/a.json': cikk('a', null) });
  const at = '2026-09-28T07:00:00.000Z';
  const p = await planArticleShow(store, 'a', MOST, at);
  assert.match(p.message, /IDŐZÍTVE/);
  await confirm(store, p);
  assert.equal((await olvas(store, 'articles/a.json')).publishAt, at);
  const later = '2026-09-29T07:00:00.000Z';
  await confirm(store, await planArticleShow(store, 'a', MOST, later));
  assert.equal((await olvas(store, 'articles/a.json')).publishAt, later);
});

test('the Archive list names each article’s own language, else the tenant article language, never a fixed `en` (q291)', async () => {
  const store = await tar({
    'articles-archive/hu.json': cikk('hu', null, { lang: 'hu' }),
    'articles-archive/en.json': cikk('en', null, { lang: 'en' }),
    'articles-archive/none.json': cikk('none', null),
    'articles-archive/broken.json': '{',
  });
  assert.deepEqual(await listArchivedArticleRows(store), [
    { lap: 'articles/broken', nyelvek: [CIKK_NYELV] },
    { lap: 'articles/en', nyelvek: ['en'] },
    { lap: 'articles/hu', nyelvek: ['hu'] },
    { lap: 'articles/none', nyelvek: [CIKK_NYELV] },
  ]);
});

// ── the archive never writes over an earlier archive (the page archive's defect, stb-content-screens-s3s4 3) ──

const archiveBodies = async (store: Awaited<ReturnType<typeof tar>>) =>
  Promise.all((await store.list('articles-archive/')).map(async (key) => ({ key, doc: await olvas(store, key) })));

test('ARCH archive, restore, archive again with two drafts: both drafts are kept and the restore brings the draft back', async () => {
  const store = await tar({
    'articles/a.json': cikk('a', '2020-01-01T00:00:00Z'),
    'articles-draft/a.json': cikk('a', null, { title: 'first draft' }),
  });
  await confirm(store, await planArticleArchive(store, 'a'));
  await confirm(store, await planArticleRestore(store, 'a'));
  assert.equal((await olvas(store, 'articles-draft/a.json'))?.title, 'first draft', 'the restore did not bring the draft back');

  await store.commit([{ op: 'put', path: 'articles-draft/a.json', bytes: enc(cikk('a', null, { title: 'second draft' })) }], { message: 'edit' });
  await confirm(store, await planArticleArchive(store, 'a'));
  await confirm(store, await planArticleRestore(store, 'a'));
  assert.equal((await olvas(store, 'articles-draft/a.json'))?.title, 'second draft');
});

test('ARCH a draft an earlier code left at the old key is never written over and never restored', async () => {
  const store = await tar({
    'articles/a.json': cikk('a', null),
    'articles-draft/a.json': cikk('a', null, { title: 'newer draft' }),
    'articles-archive/a.draft.json': cikk('a', null, { title: 'old draft' }),
  });
  await confirm(store, await planArticleArchive(store, 'a'));
  await confirm(store, await planArticleRestore(store, 'a'));
  assert.equal((await olvas(store, 'articles-draft/a.json'))?.title, 'newer draft');
  assert.equal((await olvas(store, 'articles-archive/a.draft.json'))?.title, 'old draft');
});

test('ARCH a second archiving of a NEW article on a once-archived slug keeps the earlier article and draft', async () => {
  const store = await tar({
    'articles/a.json': cikk('a', null, { title: 'first article' }),
    'articles-draft/a.json': cikk('a', null, { title: 'first draft' }),
  });
  await confirm(store, await planArticleArchive(store, 'a'));
  await store.commit(
    [
      { op: 'put', path: 'articles/a.json', bytes: enc(cikk('a', null, { title: 'second article' })) },
      { op: 'put', path: 'articles-draft/a.json', bytes: enc(cikk('a', null, { title: 'second draft' })) },
    ],
    { message: 'new article on the same slug' },
  );
  await confirm(store, await planArticleArchive(store, 'a'));

  const kept = await archiveBodies(store);
  assert.deepEqual(kept.map((k) => k.doc.title).sort(), ['first article', 'first draft', 'second article', 'second draft']);
  assert.equal((await olvas(store, 'articles-archive/a.json')).title, 'second article', 'a restore brings back the last one');
  assert.deepEqual(await listArchivedArticles(store), ['a'], 'a kept copy must not list as an article');
  for (const { key, doc } of kept) {
    assert.equal(siteDocKind(key), 'article', `${key} is outside the snapshot's scope`);
    validateSiteDocument(key, enc(JSON.stringify(doc)));
    assert.deepEqual(documentLabel({ key, kind: 'article' }, true).vars, { slug: 'a' }, `${key} is not named by its article`);
  }
});

test('ARCH a new article with no draft on a once-archived slug: the older draft is not restored over it', async () => {
  const store = await tar({
    'articles/a.json': cikk('a', null, { title: 'first article' }),
    'articles-draft/a.json': cikk('a', null, { title: 'first draft' }),
  });
  await confirm(store, await planArticleArchive(store, 'a'));
  await store.commit([{ op: 'put', path: 'articles/a.json', bytes: enc(cikk('a', null, { title: 'second article' })) }], { message: 'new' });
  await confirm(store, await planArticleArchive(store, 'a'));
  await confirm(store, await planArticleRestore(store, 'a'));
  assert.equal(await store.read('articles-draft/a.json'), null);
  assert.ok((await archiveBodies(store)).some((k) => k.doc.title === 'first draft'), 'the older draft must stay kept');
});

test('ARCH an unreadable saved draft stays in the archive, the article still comes back', async () => {
  const store = await tar({ 'articles-archive/a.json': cikk('a', null), 'articles-archive/a.saved-draft.json': '{"slug":"a"}' });
  await confirm(store, await planArticleRestore(store, 'a'));
  assert.equal((await olvas(store, 'articles/a.json')).slug, 'a');
  assert.equal(await store.read('articles-draft/a.json'), null);
  assert.notEqual(await store.read('articles-archive/a.saved-draft.json'), null);
});

test('ARCH a restore never writes over a draft already waiting on the slug', async () => {
  const store = await tar({
    'articles-archive/a.json': cikk('a', null),
    'articles-archive/a.saved-draft.json': cikk('a', null, { title: 'archived draft' }),
    'articles-draft/a.json': cikk('a', null, { title: 'waiting draft' }),
  });
  await assert.rejects(planArticleRestore(store, 'a'), /már áll piszkozat/);
});
