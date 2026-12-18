import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { resetContentStoreForTests } from './content-store/server.ts';
import { createFileStore } from './content-store/store-file.ts';
import { nyilvanosLapok } from './page-membership.ts';
import { TEST_STORE_SKIP } from '../../tests/fixtures/teszt-tar.ts';

// SELFTEST — `store-page-catch-all` 5.1–5.3: a gépi kimenetek tagsága a TÁRBÓL (AC-7, AC-11, AC-12).

const enc = (s: string) => new TextEncoder().encode(s);
// Read lazily: without the fixture store the tests skip instead of the file failing on import.
const minta = () => JSON.parse(readFileSync('tests/fixtures/tar/pages/oktatas.hu.json', 'utf8'));

async function tar(lapok: Record<string, object>) {
  const dir = mkdtempSync(join(tmpdir(), 'tagsag-'));
  process.env.STUDIO_CONTENT_BACKEND = 'file';
  process.env.STUDIO_CONTENT_DIR = dir;
  resetContentStoreForTests();
  const irasok = [
    ...['hu', 'en'].map((l) => ({ op: 'put' as const, path: `nav.${l}.json`, bytes: enc(readFileSync(`tests/fixtures/tar/nav.${l}.json`, 'utf8')) })),
    ...Object.entries(lapok).map(([k, d]) => ({ op: 'put' as const, path: `pages/${k}.json`, bytes: enc(JSON.stringify(d)) })),
  ];
  await createFileStore(dir).commit(irasok, { message: 'seed' });
}
const lap = (path: string, extra: object = {}) => ({ ...minta(), path, ...extra });

test('⚠ az új, kódban NEM ismert tárbeli lap kódváltozás nélkül bekerül, csak a publikált nyelvén', { skip: TEST_STORE_SKIP }, async () => {
  await tar({ 'uj-lap.hu': lap('uj-lap'), 'uj-lap.en': lap('uj-lap', { publishAt: null }) });
  const uj = (await nyilvanosLapok()).find((l) => l.path === '/uj-lap');
  assert.ok(uj, 'az új tárbeli lap kimaradt');
  assert.deepEqual(uj.locales, ['hu']);
  assert.equal(uj.tarbeli, true);
});

test('⚠ a visszavont (mindkét nyelven nem publikált) tárbeli lap kiesik', { skip: TEST_STORE_SKIP }, async () => {
  await tar({ 'oktatas.hu': lap('oktatas', { publishAt: null }), 'oktatas.en': lap('oktatas', { publishAt: null }) });
  assert.equal((await nyilvanosLapok()).some((l) => l.path === '/oktatas'), false);
});

// `live-block-types` 2.2 (D5): the page stays a member with a tenant block the running build does not have.
test('a published store page with an unknown tenant block stays in the sitemap membership', { skip: TEST_STORE_SKIP }, async () => {
  const withUnknown = lap('uj-lap');
  withUnknown.blocks = [...withUnknown.blocks, { id: 'made-up-block', type: 'tenant-not-built-here', props: {} }];
  await tar({ 'uj-lap.hu': withUnknown });
  const lines: string[] = [];
  const real = console.warn;
  console.warn = (...args: unknown[]) => void lines.push(args.map(String).join(' '));
  try {
    const uj = (await nyilvanosLapok()).find((l) => l.path === '/uj-lap');
    assert.ok(uj, 'the page dropped out of the membership');
    assert.deepEqual(uj.locales, ['hu']);
  } finally {
    console.warn = real;
  }
  assert.ok(lines.some((l) => l.includes('unknown-tenant-block-skipped') && l.includes('path=uj-lap ')));
});


test('MEMBERSHIP-MCP a store with no mcp document lists no /mcp; withdrawn, it is out; published, it is in', async () => {
  const { tagsagBol } = await import('./page-membership.ts');
  const nav = { entries: [] };
  const run = (tar: string[], hu: string[], archivalt: string[] = []) =>
    tagsagBol({ tar: new Set(tar), publikalt: new Map([['hu', new Set(hu)], ['en', new Set<string>()]]) as never, archivalt: new Set(archivalt), nav });
  const has = (r: ReturnType<typeof run>) => r.some((l) => l.path === '/mcp');
  assert.equal(has(run(['/'], ['/'])), false, 'no document: /mcp must not fall back to a code page');
  assert.equal(has(run(['/', '/mcp'], ['/'])), false, 'withdrawn: out');
  assert.equal(has(run(['/'], ['/'], ['/mcp'])), false, 'archived: out');
  const live = run(['/', '/mcp'], ['/', '/mcp']).find((l) => l.path === '/mcp');
  assert.deepEqual(live?.locales, ['hu'], 'published in hu: in, on that language only');
  assert.equal(live?.tarbeli, true);
});

test('MEMBERSHIP-HUONLY a Hungarian-only code page has no other locale; one without the flag keeps all', async () => {
  const { tagsagBol } = await import('./page-membership.ts');
  const { routing } = await import('../i18n/routing.ts');
  const out = tagsagBol({
    tar: new Set<string>(),
    publikalt: new Map(),
    archivalt: new Set<string>(),
    nav: { entries: [] },
    codeNodes: [
      { path: '/only-hu', role: 'deep', index: true, huOnly: true },
      { path: '/both', role: 'deep', index: true },
    ],
  });
  assert.deepEqual(out.find((l) => l.path === '/only-hu')?.locales, ['hu']);
  assert.deepEqual(out.find((l) => l.path === '/both')?.locales, [...routing.locales]);
});

test('MEMBERSHIP-NODELOCALES the rule on its own, independent of the tenant locales', async () => {
  const { nodeLocales } = await import('./site-map.ts');
  const node = { path: '/x', role: 'deep' as const, index: true };
  assert.deepEqual(nodeLocales({ ...node, huOnly: true }, ['hu', 'en']), ['hu']);
  assert.deepEqual(nodeLocales(node, ['hu', 'en']), ['hu', 'en']);
  assert.deepEqual(nodeLocales(undefined, ['hu', 'en']), ['hu', 'en']);
});

test('MEMBERSHIP-HUONLY-SWITCH the language switch leaves a huOnly page, unless the other language has it', async () => {
  const { huOnlyPaths } = await import('./site-map.ts');
  const node = { role: 'deep' as const, index: true };
  const nodes = [{ ...node, path: '/only-hu', huOnly: true }, { ...node, path: '/has-en', huOnly: true }, { ...node, path: '/both' }];
  assert.deepEqual(huOnlyPaths(new Set(['/has-en']), nodes), ['/only-hu']);
});

test('MEMBERSHIP-HUONLY-DYNAMIC the language switch leaves a dynamic huOnly node\'s concrete pages', async () => {
  const { huOnlyPaths, isSingleLanguage } = await import('./site-map.ts');
  const node = { role: 'deep' as const, index: true };
  const nodes = [
    { ...node, path: '/event/[slug]', huOnly: true, dynamic: true },
    { ...node, path: '/event/both' },
    { ...node, path: '/docs/[...rest]', huOnly: true, dynamic: true },
    { ...node, path: '/help/[[...rest]]', huOnly: true, dynamic: true },
    { ...node, path: '/article/[slug]', dynamic: true },
  ];
  const singles = huOnlyPaths(new Set(), nodes);
  const is = (path: string) => isSingleLanguage(path, singles, nodes);
  assert.equal(is('/event/town-2026-06-09'), true);
  assert.equal(is('/event'), false);
  assert.equal(is('/event/a/b'), false);
  assert.equal(is('/event/both'), false); // a node of its own decides
  assert.equal(is('/docs/a/b'), true);
  assert.equal(is('/docs'), false);
  assert.equal(is('/help'), true);
  assert.equal(is('/help/a'), true);
  assert.equal(is('/article/x'), false);
  assert.equal(is('/eventful/x'), false);
});

test('MEMBERSHIP-HUONLY-HREFLANG a concrete page of a dynamic huOnly node is Hungarian only', async () => {
  const { pathLocales } = await import('./site-map.ts');
  const node = { role: 'deep' as const, index: true };
  const nodes = [
    { ...node, path: '/event/[slug]', huOnly: true, dynamic: true },
    { ...node, path: '/event/both' },
    { ...node, path: '/only-hu', huOnly: true },
  ];
  const of = (path: string) => pathLocales(path, ['hu', 'en'], nodes);
  assert.deepEqual(of('/event/town-2026-06-09'), ['hu']);
  assert.deepEqual(of('/only-hu'), ['hu']);
  assert.deepEqual(of('/event/both'), ['hu', 'en']);
  assert.deepEqual(of('/other'), ['hu', 'en']);
});

test('MEMBERSHIP-HREFLANG-ONE-SOURCE the locale middleware sends no hreflang Link header', async () => {
  const { routing } = await import('../i18n/routing.ts');
  assert.equal(routing.alternateLinks, false);
});
