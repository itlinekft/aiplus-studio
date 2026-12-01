import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import type { AssetStore } from '../content-store/contract.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { TEST_STORE_SKIP, TESZT_TAR } from '../../../tests/fixtures/teszt-tar.ts';
import { linkAuditFuttat, nyilvanosUt, type FuttatKornyezet } from './futtat.ts';
import { auditLinksValasz } from './mcp.ts';
import type { KulsoEredmeny } from './kulso.ts';

// SELFTEST — `port-audits` 1.2, 1.5, 3.2, 3.3: a tár-oldal és az MCP-válasz, fájl-tárral.

const MOST = new Date('2026-10-17T12:00:00Z');
const enc = (s: unknown) => new TextEncoder().encode(JSON.stringify(s));
const ASSET = `${'a'.repeat(64)}.png`;
const KOR: FuttatKornyezet = { nyelvek: ['hu', 'en'], alapNyelv: 'hu', sajatHostok: ['example.com'], kodLapok: new Map([['/mcp', {}]]) };

function assetTar(van: ReadonlySet<string>, hibas = false): AssetStore & { kerdesek: string[] } {
  const kerdesek: string[] = [];
  return {
    kerdesek,
    read: async () => null,
    put: async () => '',
    exists: async (n: string) => {
      kerdesek.push(n);
      if (hibas) throw new Error('tár nem válaszol');
      return van.has(n);
    },
  };
}

const lap = (path: string, blocks: unknown[], extra: Record<string, unknown> = {}) => ({ path, template: 't', blocks, ...extra });
const blokk = (id: string, props: unknown) => ({ id, type: 'x', props });

async function tar(fajlok: Record<string, unknown>) {
  const dir = mkdtempSync(join(tmpdir(), 'link-audit-'));
  const store = createFileStore(dir);
  await store.commit(
    Object.entries(fajlok).map(([path, d]) => ({ op: 'put' as const, path, bytes: enc(d) })),
    { message: 'seed' },
  );
  return { store, takarit: () => rmSync(dir, { recursive: true, force: true }) };
}

const alap = () => ({
  'nav.hu.json': { entries: [{ href: '/a', label: 'A', order: 1 }, { href: '/nincs', label: 'Nincs', order: 2 }] },
  'nav.en.json': { entries: [{ href: '/a', label: 'A', order: 1 }] },
  'pages/landing.hu.json': lap('landing', [blokk('hero', { cta: '/a', kep: `/api/assets/${ASSET}`, kep2: `/api/assets/${ASSET}` })]),
  'pages/landing.en.json': lap('landing', [blokk('hero', { cta: '/a' })]),
  'pages/a.hu.json': lap('a', [blokk('b1', { href: '/rejtett', kulso: 'https://kulso.example/x' })]),
  'pages/a.en.json': lap('a', [blokk('b1', { href: '/rejtett' })]),
  'pages/rejtett.hu.json': lap('rejtett', [blokk('r', { href: '/sehol' })], { publishAt: null }),
  'pages-draft/a.hu.json': lap('a', [blokk('b1', { href: '/draftban-javitott' })]),
  'articles/c.json': { slug: 'c', title: 'C', summary: 's', body: 'Lásd [ezt](/articles/d.html).\n', publishAt: '2026-01-01T00:00:00.000Z', updatedAt: null },
  'articles/d.json': { slug: 'd', title: 'D', summary: 's', body: 'x', publishAt: null, updatedAt: null },
});

test('FUTTAT a teljes látható oldal: menü + látható lapok + publikált cikkek; a rejtett lap linkje nem forrás', async () => {
  const t = await tar(alap());
  try {
    const assets = assetTar(new Set([ASSET]));
    const e = await linkAuditFuttat({ store: t.store, assets }, { most: MOST }, KOR);
    const lat = e.leletek.map((l) => `${l.fajta}:${l.forras}:${l.nyelv}:${l.kod}`).sort();
    assert.deepEqual(lat, [
      'cikk:c:hu:nincs-ilyen-cikk',
      'lap:/a:en:nincs-ilyen-nyelven',
      'lap:/a:hu:rejtett-lap',
      'menu:menu:hu:nincs-ilyen-lap',
    ]);
    assert.deepEqual(e.auditalt.lapok, ['/', '/a'], 'a rejtett lap forrásként kimaradt — a látogató nem találkozik vele');
    assert.deepEqual(assets.kerdesek, [ASSET], 'az asset-tár KÜLÖNBÖZŐ nevenként egyszer kérdezendő');
    assert.deepEqual(e.kulsoUrlok.map((u) => u.url), ['https://kulso.example/x']);
  } finally {
    t.takarit();
  }
});

test('FUTTAT path + draft: a lap DRAFTJA a forrás, a célt a publikált oldalhoz mérjük', async () => {
  const t = await tar(alap());
  try {
    const e = await linkAuditFuttat({ store: t.store, assets: assetTar(new Set()) }, { path: 'a', draft: true, locale: 'hu', most: MOST }, KOR);
    assert.deepEqual(e.leletek.map((l) => [l.reteg, l.ertek, l.kod]), [['draft', '/draftban-javitott', 'nincs-ilyen-lap']]);
    const pub = await linkAuditFuttat({ store: t.store, assets: assetTar(new Set()) }, { path: '/a', most: MOST }, KOR);
    assert.deepEqual(pub.leletek.map((l) => [l.nyelv, l.reteg, l.kod]), [['hu', 'publikalt', 'rejtett-lap'], ['en', 'publikalt', 'nincs-ilyen-nyelven']]);
  } finally {
    t.takarit();
  }
});

test('FUTTAT path egy rejtett lapra is fut (bármely állapot), frame csak a menü, slug csak a cikk', async () => {
  const t = await tar(alap());
  try {
    const a = { store: t.store, assets: assetTar(new Set()) };
    const r = await linkAuditFuttat(a, { path: 'rejtett', most: MOST }, KOR);
    assert.deepEqual(r.leletek.map((l) => l.kod), ['nincs-ilyen-lap']);
    const f = await linkAuditFuttat(a, { frame: true, most: MOST }, KOR);
    assert.ok(f.leletek.every((l) => l.fajta === 'menu') && f.leletek.length === 1);
    const s = await linkAuditFuttat(a, { slug: 'c', most: MOST }, KOR);
    assert.deepEqual(s.leletek.map((l) => `${l.fajta}:${l.kod}`), ['cikk:nincs-ilyen-cikk']);
  } finally {
    t.takarit();
  }
});

test('⚠ FUTTAT a hibás asset-tár nem-ellenorizheto, NEM nincs-ilyen-fajl', async () => {
  const t = await tar(alap());
  try {
    const e = await linkAuditFuttat({ store: t.store, assets: assetTar(new Set(), true) }, { path: 'landing', locale: 'hu', most: MOST }, KOR);
    assert.deepEqual(e.leletek.map((l) => l.kod), ['nem-ellenorizheto', 'nem-ellenorizheto']);
  } finally {
    t.takarit();
  }
});

test('⚠⚠ CSAK OLVAS: a futás után a tár feje változatlan (3.3)', async () => {
  const t = await tar(alap());
  try {
    const elotte = await t.store.head();
    await linkAuditFuttat({ store: t.store, assets: assetTar(new Set([ASSET])) }, { most: MOST }, KOR);
    await auditLinksValasz({ store: t.store, assets: assetTar(new Set()) }, { path: 'a', kulso: true }, KOR, async () => [], MOST);
    assert.deepEqual(await t.store.head(), elotte);
  } finally {
    t.takarit();
  }
});

test('MCP invalid_scope: két hatókör, kulso hatókör nélkül, draft path/slug nélkül — kiúttal, kimenő kérés NÉLKÜL', async () => {
  const t = await tar(alap());
  try {
    let hivas = 0;
    const kulso = async () => {
      hivas++;
      return [];
    };
    const a = { store: t.store, assets: assetTar(new Set()) };
    for (const be of [{ path: 'a', slug: 'c' }, { kulso: true }, { draft: true }]) {
      const v = await auditLinksValasz(a, be, KOR, kulso, MOST);
      assert.equal(v.ok, false);
      assert.equal(v.error, 'invalid_scope');
      assert.ok(typeof v.nextStep === 'string' && (v.nextStep as string).length > 0);
    }
    assert.equal(hivas, 0, 'kimenő kérés indult hatókör nélkül');
    const nincs = await auditLinksValasz(a, { path: 'nincs-ilyen' }, KOR, kulso, MOST);
    assert.equal(nincs.error, 'unknown_page');
    assert.equal(JSON.stringify(nincs).includes('nincs-ilyen'), false, 'az elutasítás visszhangozta a kérést (6. elv)');
    assert.equal((await auditLinksValasz(a, { slug: 'zz' }, KOR, kulso, MOST)).error, 'unknown_article');
    assert.equal((await auditLinksValasz(a, { locale: 'de' }, KOR, kulso, MOST)).error, 'bad_request');
  } finally {
    t.takarit();
  }
});

test('MCP kulso: a hatókör külső URL-jei mennek az ellenőrzőre, a bukó a használati hellyel jön vissza', async () => {
  const t = await tar(alap());
  try {
    let kapott: readonly string[] = [];
    const kulso = async (urlok: readonly string[]): Promise<KulsoEredmeny[]> => {
      kapott = urlok;
      return urlok.map((url) => ({ url, allapot: 'hiba', status: 404, vegsoUrl: url, atiranyitasok: [], modszer: 'HEAD', ellenorizve: MOST.toISOString() }));
    };
    const v = (await auditLinksValasz({ store: t.store, assets: assetTar(new Set()) }, { path: 'a', kulso: true }, KOR, kulso, MOST)) as {
      kulso: { checked: number; failing: { url: string; usedAt: { forras: string }[] }[] };
    };
    assert.deepEqual(kapott, ['https://kulso.example/x']);
    assert.equal(v.kulso.checked, 1);
    assert.equal(v.kulso.failing[0].usedAt[0].forras, '/a');
  } finally {
    t.takarit();
  }
});

test('MÉRT a mag teszt-tárán (tests/fixtures/tar): 2 lelet — a /slop menüpont mindkét nyelven, a lap-táblában nincs ilyen lap', { skip: TEST_STORE_SKIP }, async () => {
  const store = createFileStore(TESZT_TAR);
  const elotte = await store.head();
  const e = await linkAuditFuttat(
    { store, assets: assetTar(new Set()) },
    { most: MOST },
    { nyelvek: ['hu', 'en'], alapNyelv: 'hu', sajatHostok: ['example.com'] },
  );
  assert.deepEqual(e.leletek.map((l) => `${l.fajta}:${l.nyelv}:${l.ertek}:${l.kod}`), ['menu:hu:/slop:nincs-ilyen-lap', 'menu:en:/slop:nincs-ilyen-lap']);
  assert.equal(e.nemItelt.elotagosBlokkLink, 1, 'az angol főoldal /en/materials értéke — ahogy írva van ítélve');
  assert.deepEqual(await store.head(), elotte);
});

test('nyilvanosUt: landing → /, perjelek le', () => {
  assert.equal(nyilvanosUt('landing'), '/');
  assert.equal(nyilvanosUt('/a/b/'), '/a/b');
  assert.equal(nyilvanosUt('/'), '/');
});

// `link-target-edit` 2.2 — the targeted environment: only the given targets, judged by `linkAudit` as before.
test('linkKornyezetCelokra: visible, hidden, draft-only, archived, missing, article, asset, code page', { skip: TEST_STORE_SKIP }, async () => {
  const { linkKornyezetCelokra, celUt } = await import('./futtat.ts');
  const { linkAudit } = await import('./audit.ts');
  const t = await tar({
    ...alap(),
    'pages-draft/uj.hu.json': lap('uj', []),
    'pages-archive/regi.hu.json': lap('regi', []),
  });
  try {
    const celok = ['/a', '/rejtett', '/uj', '/regi', '/sehol', '/articles/c', '/articles/nincs', `/api/assets/${ASSET}`, `/api/assets/${'b'.repeat(64)}.png`, '/kereses', '/mcp'];
    const assets = assetTar(new Set([ASSET]));
    const k = await linkKornyezetCelokra({ store: t.store, assets }, celok, { ...KOR, most: MOST });
    assert.equal(k.lapok.hu.get('/a'), 'lathato');
    assert.equal(k.lapok.hu.get('/rejtett'), 'rejtett');
    assert.ok(k.csakDraft.has('/uj'));
    assert.ok(k.archivalt.has('/regi'));
    assert.ok(k.cikkek.has('c'));
    assert.ok(k.kodLapok.has('/kereses'), 'the static route list counts as code pages');
    assert.deepEqual(assets.kerdesek.sort(), [ASSET, `${'b'.repeat(64)}.png`].sort());
    const forrasok = celok.map((ertek, i) => ({ fajta: 'lap' as const, forras: '/x', nyelv: 'hu', reteg: 'draft' as const, hely: { blockId: `b${i}`, mezo: 'href' }, ertek, csatorna: 'lap' as const }));
    const kodok = Object.fromEntries(linkAudit(forrasok, k).leletek.map((l) => [l.ertek, l.kod]));
    assert.deepEqual(kodok, {
      '/rejtett': 'rejtett-lap',
      '/uj': 'rejtett-lap',
      '/regi': 'archivalt-lap',
      '/sehol': 'nincs-ilyen-lap',
      '/articles/nincs': 'nincs-ilyen-cikk',
      [`/api/assets/${'b'.repeat(64)}.png`]: 'nincs-ilyen-fajl',
    });
    assert.equal(celUt('/x/?a=1#b'), '/x');
    assert.equal(celUt('/'), '/');
  } finally {
    t.takarit();
  }
});
