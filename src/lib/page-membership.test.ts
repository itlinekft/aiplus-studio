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
