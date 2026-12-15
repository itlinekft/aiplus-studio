// A VÁLASZTÓ ADATAINAK TESZTJEI — `hosted-tenants` 5.10. A `check:tenant` futtatja.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { ROOT } from './leiro.mjs';
import { TEMAK, temaLista } from './init.mjs';
import { HAMAROSAN, KATALOGUS, katalogus, matchesCatalogue, szoveg, toPosixPath } from './katalogus.mjs';

// `init.test.mjs` runs in parallel and may hold a `zz-*` fixture theme in `temak/` right now: never count it.
const valodi = () => temaLista().filter((t) => !t.id.startsWith('zz-'));

test('KT-01 a bevett katalógus bájtra a témákból generált', () => {
  assert.equal(readFileSync(KATALOGUS, 'utf8').replace(/\r\n/g, '\n'), `${JSON.stringify(katalogus(valodi()), null, 2)}\n`, 'elavult: npm run tenant:catalogue -- --ir');
});

test('KT-02 minden telepíthető téma a katalógusban, létező előnézettel, a leíró adataival', () => {
  const lista = valodi();
  const k = katalogus(lista);
  assert.deepEqual(k.temak.map((t) => t.id), lista.map((t) => t.id));
  for (const id of ['alap', 'asztalos', 'technologia']) assert.ok(k.temak.some((t) => t.id === id), `hiányzik: ${id}`);
  for (const t of k.temak) {
    assert.ok(existsSync(join(ROOT, t.elonezet)), `${t.id}: ${t.elonezet}`);
    for (const m of ['nev', 'agazat', 'leiras']) assert.ok(typeof t[m] === 'string' && t[m].trim(), `${t.id}: ${m}`);
  }
});

test('KT-03 csak a téma választható; a két másik bemenet (Figma nincs) „Hamarosan", nem elérhető', () => {
  const { bemenetek } = katalogus(valodi());
  assert.deepEqual(bemenetek.filter((b) => b.elerheto).map((b) => b.id), ['tema']);
  assert.deepEqual(bemenetek.filter((b) => !b.elerheto).map((b) => b.id), ['meglevo-weboldal', 'claude-design']);
  assert.equal(HAMAROSAN.length, 2);
  for (const b of bemenetek.filter((x) => !x.elerheto)) assert.equal(b.jeloles, 'Hamarosan', b.id);
});

test('KT-04 előnézet nélküli téma: hiba a téma és az út megnevezésével', () => {
  const d = join(TEMAK, 'zz-proba');
  mkdirSync(d, { recursive: true });
  try {
    // written whole, then renamed: a parallel reader never sees a half-written tema.json
    writeFileSync(join(d, 'tema.json.tmp'), JSON.stringify({ id: 'zz-proba', nev: 'P', agazat: 'p', leiras: 'p', elonezet: 'elonezet.png' }));
    renameSync(join(d, 'tema.json.tmp'), join(d, 'tema.json'));
    const sajat = temaLista().filter((t) => t.id === 'zz-proba');
    assert.throws(() => katalogus([...valodi(), ...sajat]), /zz-proba: hiányzik az előnézet: temak\/zz-proba\/elonezet\.png/);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

// Measured on a Windows test machine (the self-install's `site` step): Git for Windows checked the catalogue out with
// CRLF, and `relative()` gave `preset\\elonezet.png`, so the check called a correct catalogue stale.
test('KT-05 a catalogue checked out with CRLF still matches; a content change or a missing file does not', () => {
  const uj = szoveg();
  assert.ok(matchesCatalogue(uj, uj));
  assert.ok(matchesCatalogue(uj.replace(/\n/g, '\r\n'), uj));
  assert.ok(!matchesCatalogue(uj.replace('"schema": 1', '"schema": 2'), uj));
  assert.ok(!matchesCatalogue(null, uj));
});

test('KT-06 a preview path uses forward slashes on every OS', () => {
  assert.equal(toPosixPath('preset\\elonezet.png'), 'preset/elonezet.png');
  for (const t of katalogus(valodi()).temak) assert.ok(!t.elonezet.includes('\\'), t.elonezet);
});
