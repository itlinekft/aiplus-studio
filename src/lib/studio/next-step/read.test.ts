/**
 * Filling the next step's state from a file store — `studio-computed-next-step` D1, D4. Invented data only.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';

import type { ContentStore } from '../../content-store/contract.ts';
import { createFileStore } from '../../content-store/store-file.ts';
import type { ElesitesKodok } from '../../oldal/elesites.ts';
import { readNextStep, type NextStepSources } from './read.ts';
import type { StepTexts } from './steps.ts';

const roots: string[] = [];
after(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});

const texts: StepTexts = { say: (s) => s.id, url: (p) => p.to };
const page = (publishAt: string | null, text = 'kész szöveg') => JSON.stringify({ publishAt, blocks: [], text });
const PUBLIC = '2026-01-01T00:00:00Z';
const LATER = '2099-01-01T00:00:00Z';

function storeOf(files: Record<string, string>): ContentStore {
  const root = mkdtempSync(join(tmpdir(), 'next-step-'));
  roots.push(root);
  for (const [key, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, key)), { recursive: true });
    writeFileSync(join(root, key), body);
  }
  return createFileStore(root);
}

const passes: ElesitesKodok = { mehet: true, blokkolo: [], tanacs: [] };

function sources(files: Record<string, string>, o: Partial<NextStepSources> = {}): NextStepSources {
  return {
    store: storeOf(files),
    now: new Date('2026-12-09T10:00:00Z'),
    defaultLocale: 'hu',
    locales: ['hu', 'en'],
    ownLine: false,
    siteState: async () => ({ v: 1, allapot: 'epul', hiba: null }),
    goLive: async () => passes,
    measurement: async () => 'on',
    searchConsole: async () => 'kapcsolodva',
    ...o,
  };
}
const live = async () => ({ v: 1 as const, allapot: 'elo' as const, elesitve: '2026-11-01T00:00:00Z', hiba: null });

test('a building fixture: a saved draft waits and the go-live step follows', async () => {
  const r = await readNextStep(sources({ 'pages/landing.hu.json': page(PUBLIC), 'pages-draft/landing.hu.json': page(PUBLIC) }), texts);
  assert.equal(r.site, 'building');
  assert.equal(r.partial, false);
  assert.deepEqual(r.waiting, [{ what: 'page', path: 'landing', locale: 'hu' }]);
  assert.deepEqual(r.steps.map((s) => s.id), ['go_live']);
});

test('a never-published article and a hidden English version of a published page are both waiting', async () => {
  const r = await readNextStep(
    sources({
      'pages/rolunk.hu.json': page(PUBLIC),
      'pages/rolunk.en.json': page(null),
      'articles/uj-cikk.json': JSON.stringify({ title: 'x', publishAt: null }),
    }),
    texts,
  );
  assert.deepEqual(r.waiting, [
    { what: 'hiddenPage', path: 'rolunk', locale: 'en' },
    { what: 'hiddenArticle', path: 'uj-cikk', locale: null },
  ]);
  assert.deepEqual(r.hiddenArticles, ['uj-cikk']);
});

test('a scheduled page is not waiting, but its saved draft is', async () => {
  assert.deepEqual((await readNextStep(sources({ 'pages/akcio.hu.json': page(LATER) }), texts)).waiting, []);
  const r = await readNextStep(sources({ 'pages/akcio.hu.json': page(LATER), 'pages-draft/akcio.hu.json': page(LATER) }), texts);
  assert.deepEqual(r.waiting, [{ what: 'page', path: 'akcio', locale: 'hu' }]);
});

test('more than 10 items: drafts, frame and company come first, hidden ones are counted', async () => {
  const files: Record<string, string> = {
    'oldal-keret-draft.hu.json': '{"v":1}',
    'ceg-javaslat.json': JSON.stringify({ v: 1, id: '0123456789abcdef', letrehozva: '2026-12-01T00:00:00.000Z', mezok: ['telefon'], valtozas: { telefon: '+36 1 000 0000' }, alap: { telefon: null } }),
    'pages-draft/zz.hu.json': page(PUBLIC),
    'pages/zz.hu.json': page(PUBLIC),
    'articles-draft/cikk.json': '{}',
    'articles/cikk.json': JSON.stringify({ publishAt: PUBLIC }),
  };
  for (let i = 0; i < 12; i++) files[`pages/rejtett-${String(i).padStart(2, '0')}.hu.json`] = page(null);
  const r = await readNextStep(sources(files), texts);
  assert.equal(r.waiting!.length, 10);
  assert.equal(r.moreWaiting, 6);
  assert.deepEqual(r.waiting!.slice(0, 4).map((w) => w.what), ['page', 'article', 'frame', 'company']);
  assert.ok(r.waiting!.slice(4).every((w) => w.what === 'hiddenPage'));
});

test('a path outside the pattern is counted without its name', async () => {
  const r = await readNextStep(sources({ 'pages-draft/Rossz Nev.hu.json': page(PUBLIC) }), texts);
  assert.deepEqual(r.waiting, [
    { what: 'page', path: null, locale: 'hu' },
    { what: 'hiddenPage', path: null, locale: 'hu' },
  ]);
});

test('an unreadable company proposal gives waiting null, not empty', async () => {
  const r = await readNextStep(sources({ 'ceg-javaslat.json': 'nem json' }), texts);
  assert.equal(r.waiting, null);
  assert.equal(r.partial, true);
});

test('listing the drafts throws: waiting null, partial, and the go-live step still comes', async () => {
  const s = sources({});
  const broken: ContentStore = {
    ...s.store,
    list: async (prefix: string) => {
      if (prefix === 'pages-draft/') throw new Error('store down');
      return s.store.list(prefix);
    },
    read: (key: string) => s.store.read(key),
  };
  const r = await readNextStep({ ...s, store: broken }, texts);
  assert.equal(r.waiting, null);
  assert.equal(r.partial, true);
  assert.deepEqual(r.steps.map((x) => x.id), ['go_live']);
});

test('the go-live inputs or the site state failing gives no step', async () => {
  const fails = async (): Promise<never> => {
    throw new Error('x');
  };
  for (const o of [{ goLive: fails }, { siteState: fails }, { siteState: async () => ({ v: 1 as const, allapot: 'epul' as const, hiba: 'olvashatatlan' as const }) }]) {
    const r = await readNextStep(sources({}, o), texts);
    assert.deepEqual(r.steps, []);
    assert.equal(r.partial, true);
  }
});

test('a live fixture: the go-live check is not read, measurement and its notice are', async () => {
  const r = await readNextStep(
    sources(
      { 'pages/adatkezeles.hu.json': page(PUBLIC), 'articles/egy.json': JSON.stringify({ publishAt: PUBLIC }) },
      {
        siteState: live,
        measurement: async () => 'off',
        goLive: async () => {
          throw new Error('not on a live site');
        },
      },
    ),
    texts,
  );
  assert.equal(r.site, 'live');
  assert.equal(r.partial, false);
  assert.deepEqual(r.steps.map((s) => s.id), ['measurement']);
});

test('Search Console is not asked while earlier rows already fill step and then', async () => {
  let asked = 0;
  const searchConsole = async () => {
    asked++;
    return 'nincs-hozzaferes';
  };
  const two = { 'articles-draft/a.json': '{}', 'articles-draft/b.json': '{}' };
  await readNextStep(sources(two, { siteState: live, searchConsole }), texts);
  assert.equal(asked, 0);
  const r = await readNextStep(sources({ 'articles-draft/a.json': '{}' }, { siteState: live, searchConsole }), texts);
  assert.equal(asked, 1);
  assert.deepEqual(r.steps.map((s) => s.id), ['publish_article', 'search_console']);
});

test('a Search Console source that hangs counts as unreadable after its limit', async () => {
  const r = await readNextStep(sources({}, { siteState: live, searchConsole: () => new Promise<string>(() => {}), searchConsoleTimeoutMs: 20 }), texts);
  assert.equal(r.partial, true);
  assert.deepEqual(r.steps.map((s) => s.id), ['first_article']);
});

test('the optional sources are absent: no error and not partial', async () => {
  const s = sources({ 'articles/egy.json': JSON.stringify({ publishAt: PUBLIC }) }, { siteState: live });
  const { measurement: _m, searchConsole: _s, ...rest } = s;
  const r = await readNextStep(rest, texts);
  assert.deepEqual(r.steps, []);
  assert.equal(r.partial, false);
});

test('company details that cannot be read give no step, not „fill in the company details”', async () => {
  const s = sources({});
  const broken: ContentStore = {
    ...s.store,
    list: (prefix: string) => s.store.list(prefix),
    read: async (key: string) => {
      if (key === 'ceg.json') throw new Error('store down');
      return s.store.read(key);
    },
  };
  const r = await readNextStep({ ...s, store: broken }, texts);
  assert.deepEqual(r.steps, []);
  assert.equal(r.partial, true);
});

test('an article with no publication time is listed as hidden', async () => {
  const r = await readNextStep(sources({ 'articles/regi.json': '{}' }), texts);
  assert.deepEqual(r.waiting, [{ what: 'hiddenArticle', path: 'regi', locale: null }]);
});

test('site-language: the pages out in the default language without a variant, on a two-language site only', async () => {
  const files = { 'pages/landing.hu.json': page(PUBLIC), 'pages/landing.en.json': page(PUBLIC), 'pages/rolunk.hu.json': page(PUBLIC), 'pages/titkos.hu.json': page(null) };
  assert.deepEqual((await readNextStep(sources(files), texts)).untranslated, [{ locale: 'en', paths: ['rolunk'] }]);
  assert.deepEqual((await readNextStep(sources(files, { locales: ['hu'] }), texts)).untranslated, []);
});
