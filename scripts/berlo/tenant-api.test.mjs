/**
 * The tenant API's name table and surface (english-public-names, tasks 1.1–1.4):
 * every exported name of `src/lib/tenant-api` is English, every v1 name has a row, `surface.json` matches the
 * exports, and the v0.14 compatibility files are exactly what the table generates and export exactly the v1 list.
 * Run: `node --test scripts/berlo/tenant-api.test.mjs`.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { generate } from './compat-api.mjs';
import { FELULET, FELULET_V1, ROOT, exportNevek, feluletMost, feluletRogzitett, feluletValtozas } from './bovitmenyek.mjs';

const json = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const table = json('scripts/berlo/english-names.json');
const v1 = json(FELULET_V1);
const surface = json(FELULET);
const rows = { ...table.apiNames.values, ...table.apiNames.types };
const bare = (n) => n.replace(/^type:/, '');

/** Words of a name: camelCase and UPPER_SNAKE split, lower-cased, two letters or more. */
const words = (n) => bare(n).replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[\s_]+/).map((w) => w.toLowerCase()).filter((w) => w.length > 2);

test('TAT-01 the table has the groups of design D2, one object each', () => {
  for (const g of ['paths', 'manifest', 'itemFields', 'itemTypes', 'reader', 'prefix', 'api', 'apiNames', 'ownership', 'npmScripts']) assert.ok(table[g], g);
  assert.deepEqual(Object.keys(table.manifest.keys), ['blokkTipusok', 'sablonok', 'lapok', 'vegpontok', 'kapuk', 'skillek', 'segedek', 'integraciok', 'hosztok']);
  assert.deepEqual(table.ownership.nested.m3Kivetelek, { fajl: 'file', tartalmaz: 'contains', indok: 'reason', db: 'count' });
  assert.equal(table.apiNames.types.LlmsLap, 'LlmsPage');
  assert.equal(table.api.entries['kapu-tipusok.ts'], 'gate-types.ts');
  assert.equal(table.api.version.new, '2.0.0');
});

test('TAT-02 every v1 name has a row, or stays the same name and is still in the new surface', () => {
  const nowNames = new Set(Object.values(surface.entries).flat());
  const v1Names = new Set(Object.values(v1.belepok).flat());
  for (const [oldFile, names] of Object.entries(v1.belepok)) {
    const komp = oldFile.startsWith('komponens/');
    const neuFile = komp ? `components/${table.api.components[oldFile.slice(10, -3)]}.ts` : table.api.entries[oldFile];
    assert.ok(surface.entries[neuFile], `${oldFile} → ${neuFile}: no such entry in surface.json`);
    for (const n of names) {
      const mapped = n.startsWith('type:') ? `type:${rows[bare(n)] ?? bare(n)}` : (rows[n] ?? n);
      assert.ok(surface.entries[neuFile].includes(mapped), `${oldFile}:${n} → ${mapped} is not exported by ${neuFile}`);
    }
  }
  // Every row names a v1 export (a row for nothing is a typo).
  for (const old of Object.keys(rows)) assert.ok(v1Names.has(old) || v1Names.has(`type:${old}`), `row ${old} is not a v1 name`);
  assert.ok(nowNames.size > 0);
});

test('TAT-03 every exported name of tenant-api is English: no old name, no Hungarian word of the old column', () => {
  const oldNames = new Set(Object.keys(rows));
  const newWords = new Set(Object.values(rows).flatMap(words));
  for (const f of Object.values(surface.entries).flat()) newWords.add(...words(f));
  const hungarian = new Set(Object.keys(rows).flatMap(words).filter((w) => !newWords.has(w)));
  assert.ok(hungarian.has('urlap') && hungarian.has('kapu') && hungarian.has('berlo'), 'the Hungarian word set is built');
  const all = [...Object.values(surface.entries).flat(), ...Object.values(exportNames('gate-types.ts'))];
  for (const n of all) {
    assert.ok(!oldNames.has(bare(n)) || rows[bare(n)] === bare(n), `${n} is an old name`);
    for (const w of words(n)) assert.ok(!hungarian.has(w), `${n}: "${w}" is a Hungarian word of the table's old column`);
  }
  assert.ok(!JSON.stringify(surface).includes('BERLO'));
});

function exportNames(file) {
  return exportNevek(readFileSync(join(ROOT, 'src/lib/tenant-api', file), 'utf8'));
}

test('TAT-04 surface.json matches the exports of src/lib/tenant-api, and the version is 2.2.0 (the v2 major, + NewsletterSignup, + the section planner and routing types)', () => {
  assert.deepEqual(feluletMost(ROOT), surface);
  // `studio-newsletter` D7: an added name is a MINOR step on the table's v2 major
  assert.equal(surface.version.split('.')[0], table.api.version.new.split('.')[0]);
  assert.equal(surface.version, '2.2.0');
  assert.deepEqual(Object.keys(surface), ['version', 'entries']);
  assert.deepEqual(Object.keys(surface.entries), ['index.ts', 'shared.ts', 'gate.ts', ...readdirSync(join(ROOT, 'src/lib/tenant-api/components')).filter((f) => f.endsWith('.ts')).sort().map((f) => `components/${f}`)]);
  assert.match(readFileSync(join(ROOT, 'src/lib/tenant-api/index.ts'), 'utf8'), /TENANT_API_VERSION = '2\.2\.0'/);
});

test('TAT-05 the v1 → v2 step is a major bump: BV8 accepts it from the v1 list, and refuses a removal on the same major', () => {
  const recorded = { version: v1.verzio, entries: v1.belepok };
  const v = feluletValtozas(recorded, surface);
  assert.deepEqual(v.hibak, []);
  assert.ok(v.eltunt.length > 0 && v.uj.length > 0);
  assert.match(feluletValtozas(recorded, { ...surface, version: '1.1.0' }).hibak[0], /^ERROR BV8 a breaking change to the tenant API/);
  assert.equal(feluletRogzitett(ROOT).surface.version, '2.2.0');
});

test('TAT-06 the compatibility files are what the table generates, export exactly the v1 list and carry the removal header', () => {
  for (const [rel, content] of Object.entries(generate(ROOT))) {
    const actual = readFileSync(join(ROOT, 'src/lib/berlo-api', rel), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(actual, content, `${rel} differs from the table: node scripts/berlo/compat-api.mjs --write`);
    assert.match(actual, /removed in v0\.15\. GENERATED/);
    if (rel !== 'kapu-tipusok.ts') assert.deepEqual(exportNevek(actual), v1.belepok[rel], `${rel} exports another list than felulet.json`);
  }
});
