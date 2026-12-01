import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { resetContentStoreForTests } from '../content-store/server.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { nyilvanosLapok } from '../page-membership.ts';
import { TEST_STORE_SKIP, TESZT_TAR } from '../../../tests/fixtures/teszt-tar.ts';
import { aiBemenetGyujt, type GyujtesOpciok } from './gyujtes.ts';
import { aiReadinessValasz } from './mcp.ts';
import { azonossag } from '../../tenant/identity.ts';

// ⚠ The MÉRT test measures the core's own test store against the core preset's site settings (languages, site map).
// It also runs in every tenant's tree, where those settings are the tenant's, so its exact numbers cannot hold there
// (measured 2026-11-06: red in all 8 tenant trees). It runs where the tree is the core preset (`pelda`) and says why
// it is skipped elsewhere.
const MAG_FA = (azonossag.id as string) === 'pelda';

// SELFTEST — `port-audits` 2.2, 2.4, 3.3: a pillanatkép a tárból, és a mért eredmény a teszt-tárán.

const MOST = new Date('2026-10-17T12:00:00Z');
const enc = (s: unknown) => new TextEncoder().encode(JSON.stringify(s));
const OPC: GyujtesOpciok = {
  nyelvek: ['hu', 'en'],
  alapNyelv: 'hu',
  most: MOST,
  kodMeta: async () => ({ title: 'T', description: 'D' }),
  szervezet: { '@context': 'https://schema.org', '@type': 'Organization', name: 'Minta Kft.', url: 'https://example.com', logo: 'https://example.com/logo-512.png', email: 'a@example.com' },
  robots: { rules: [{ userAgent: '*', disallow: ['/demo/', '/api/'] }], sitemap: 'https://example.com/sitemap.xml' },
  llmsBevezeto: 'Egy mondat.',
};

test('⚠⚠ GYUJT a tagság UGYANAZ, amit a sitemap és az llms.txt hirdet (nyilvanosLapok) — a teszt-tárán', { skip: TEST_STORE_SKIP }, async () => {
  process.env.STUDIO_CONTENT_BACKEND = 'file';
  process.env.STUDIO_CONTENT_DIR = TESZT_TAR;
  resetContentStoreForTests();
  const sitemap = (await nyilvanosLapok('hu')).map((l) => `${l.path}:${l.locales.join(',')}:${l.tarbeli}`);
  const be = await aiBemenetGyujt(createFileStore(TESZT_TAR), { ...OPC, most: new Date() });
  assert.deepEqual(be.tagsag.map((t) => `${t.ut}:${t.nyelvek.join(',')}:${t.tarbeli}`), sitemap);
  assert.ok(sitemap.length > 0, 'üres tagságon ez semmit nem bizonyítana');
});

test('MÉRT a teszt-tárán: 81 pont (kereso-konzol: + a zöld jsonld-ervenyes) — a /slop menüpont (hu, en) nincs a sitemapben, és a sameAs üres', { skip: TEST_STORE_SKIP || (MAG_FA ? false : 'a bérlő fájában a lapok és a nyelvek a bérlőé — ez a mérés a mag-előbeállításé') }, async () => {
  const store = createFileStore(TESZT_TAR);
  const elotte = await store.head();
  const v = (await aiReadinessValasz(store, OPC)) as {
    score: number;
    checks: { code: string; passed: boolean; applicable: boolean }[];
    findings: { check: string; hol: Record<string, string> }[];
    measured: { lapNyelv: number; publikaltCikk: number };
  };
  assert.equal(v.score, 81);
  assert.deepEqual(v.checks.filter((c) => !c.passed).map((c) => c.code), ['sitemap', 'jsonld-sameas']);
  assert.deepEqual(v.findings.filter((f) => f.check === 'sitemap').map((f) => `${f.hol.nyelv}:${f.hol.href}`), ['hu:/slop', 'en:/slop']);
  assert.equal(v.measured.lapNyelv, 56);
  assert.equal(v.measured.publikaltCikk, 6);
  assert.deepEqual(await store.head(), elotte, 'az audit írt a tárba');
});

test('GYUJT a rejtett lap nem látható lap; a SEO nélküli látható lap seo-meta + llms-txt lelet a tárból', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ai-gyujt-'));
  try {
    const store = createFileStore(dir);
    const lap = (path: string, extra: Record<string, unknown> = {}) => ({
      path,
      template: 't',
      header: { title: 'Fejléc-cím' },
      seo: { title: 'C', description: 'L' },
      blocks: [{ id: 'b', type: 'x', props: { text: 'Ez egy elég hosszú első bekezdés a vázlathoz. Második mondat.' } }],
      ...extra,
    });
    await store.commit(
      [
        { op: 'put', path: 'nav.hu.json', bytes: enc({ entries: [{ href: '/a', label: 'A', order: 1 }] }) },
        { op: 'put', path: 'nav.en.json', bytes: enc({ entries: [] }) },
        { op: 'put', path: 'pages/a.hu.json', bytes: enc(lap('a', { seo: { title: 'C' } })) },
        { op: 'put', path: 'pages/a.en.json', bytes: enc(lap('a')) },
        { op: 'put', path: 'pages/b.hu.json', bytes: enc(lap('b', { publishAt: null })) },
      ],
      { message: 'seed' },
    );
    const be = await aiBemenetGyujt(store, OPC);
    assert.deepEqual(be.lapok.map((p) => `${p.ut}:${p.nyelv}`), ['/a:en', '/a:hu']);
    assert.equal(be.lapok[1].elsoSzoveg, 'Ez egy elég hosszú első bekezdés a vázlathoz. Második mondat.');
    const v = (await aiReadinessValasz(store, OPC)) as { findings: { check: string; javitas: { uj: unknown } }[] };
    const seo = v.findings.find((f) => f.check === 'seo-meta')!;
    assert.deepEqual(seo.javitas.uj, { description: 'Ez egy elég hosszú első bekezdés a vázlathoz.', forras: 'vázlat a lap saját fejlécéből és első bekezdéséből — a szerkesztő hagyja jóvá' });
    assert.ok(v.findings.some((f) => f.check === 'llms-txt'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('GYUJT a dobó kódlap-meta null lesz (WARNING), nem dönti el a futást — és az llms-txt bukik rajta', async () => {
  // Tár-dokumentum nélkül a főoldal KÓDLAP (a `siteMap` `/` csomópontja) — a metaadata a kódból jönne.
  const dir = mkdtempSync(join(tmpdir(), 'ai-kodlap-'));
  try {
    const store = createFileStore(dir);
    await store.commit([{ op: 'put', path: 'nav.hu.json', bytes: enc({ entries: [] }) }], { message: 'seed' });
    const opc = { ...OPC, kodMeta: async () => Promise.reject(new Error('x')) };
    const be = await aiBemenetGyujt(store, opc);
    assert.ok(be.kodMeta.length > 0, 'nincs kódlap — az állítás vákuumban volna igaz');
    assert.ok(be.kodMeta.every((k) => k.meta === null));
    const v = (await aiReadinessValasz(store, opc)) as { findings: { check: string; javitas: { muvelet: string } }[] };
    assert.match(v.findings.find((f) => f.check === 'llms-txt')!.javitas.muvelet, /kódlap/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
