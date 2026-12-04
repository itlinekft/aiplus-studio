/**
 * F29 (2026-10-24) — egy CSAK MAGYAR bérlő menüje. Egy tesztbérlő Studio-kezdőlapja a hiányzó
 * `nav.en.json`-on dobott, mert a menü-modell beégetett `hu` + `en` párral dolgozott. A nyelvek azóta a
 * bérlőéi (`src/tenant/nyelvek.ts`, a `tenant:init` rendereli).
 *
 * A `LOCALES` a modul betöltésekor olvasódik, ezért a csak magyar eset egy GYERMEK-folyamatban fut,
 * ahol a nyelv-modul `["hu"]`-ra van cserélve (`mock.module`). A mag saját nyelvei (hu + en) közben
 * a többi tesztben változatlanok.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const gyoker = fileURLToPath(new URL('../../', import.meta.url));
const url = (ut: string) => pathToFileURL(`${gyoker}${ut}`).href;

const SZKRIPT = `
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
mock.module(${JSON.stringify(url('tenant/nyelvek.ts'))}, { namedExports: { locales: ['hu'], defaultLocale: 'hu' } });
const m = await import(${JSON.stringify(url('lib/nav/menu-ops.ts'))});
const { mentNavot } = await import(${JSON.stringify(url('lib/studio/nav-mentes.ts'))});
const { createFileStore } = await import(${JSON.stringify(url('lib/content-store/store-file.ts'))});
const { createMemoryAuditBackend } = await import(${JSON.stringify(url('lib/studio/audit/index.ts'))});

assert.deepEqual([...m.LOCALES], ['hu']);
const docs = { hu: { entries: [{ href: '/megoldasok', label: 'Megoldások', order: 1 }, { href: '/oktatas', label: 'Oktatás', order: 2 }] } };

// beszúrás magyar felirattal, angol nélkül; mozgatás, átnevezés, törlés: egyik sem kér angol dokumentumot
let d = m.insertEntry(docs, { labels: { hu: 'Tervezett' }, planned: true });
assert.deepEqual(Object.keys(d), ['hu']);
d = m.moveEntry(d, { href: '/oktatas' }, { position: 0 });
assert.equal(d.hu.entries.find((e) => e.href === '/oktatas').order, 1);
d = m.renameEntry(d, { href: '/oktatas' }, { hu: 'Képzés' });
d = m.removeEntry(d, { labels: { hu: 'Tervezett' } });
assert.deepEqual([...d.hu.entries].sort((a, b) => a.order - b.order).map((e) => e.label), ['Képzés', 'Megoldások']);
// magyar felirat nélkül a beszúrás elutasít
assert.throws(() => m.insertEntry(docs, { labels: { en: 'Only English' }, planned: true }), /hiányzik a\\(z\\) hu felirat/);

// a mentés csak a nav.hu.json-t írja; egy kéretlen angol dokumentum nem íródik ki
const hely = mkdtempSync(join(tmpdir(), 'itstudio-f29-'));
try {
  const store = createFileStore(hely);
  mkdirSync(join(hely, 'pages'));
  for (const lap of ['megoldasok', 'oktatas']) writeFileSync(join(hely, 'pages', lap + '.hu.json'), '{}');
  const subject = { origin: 'human', editor: { id: 'e1', kind: 'human', email: 'a@pelda.hu', displayName: 'P', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] } };
  const v = await mentNavot({ store, subject, audit: { backend: createMemoryAuditBackend() } }, { docs: { ...d, en: { entries: [] } }, expectedVersion: await store.head() });
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.deepEqual(v.nyelvek, ['hu']);
  assert.notEqual(await store.read('nav.hu.json'), null);
  assert.equal(await store.read('nav.en.json'), null);
} finally {
  rmSync(hely, { recursive: true, force: true });
}
console.log('F29-OK');
`;

test('F29 csak magyar bérlő: a menü-műveletek és a mentés angol dokumentum nélkül mennek, és csak nav.hu.json íródik', () => {
  const r = spawnSync(process.execPath, ['--experimental-test-module-mocks', '--no-warnings', '--input-type=module', '-e', SZKRIPT], {
    encoding: 'utf8',
    timeout: 60_000,
  });
  assert.equal(r.status, 0, `a gyermek-folyamat bukott:\n${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /F29-OK/);
});
