import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ellenorizBekuldest } from './ellenoriz.ts';
import type { UrlapMezo } from './mezok.ts';

const VISSZAHIVAS: UrlapMezo[] = [
  { fajta: 'nev', cimke: 'Név', kotelezo: true },
  { fajta: 'ceg', cimke: 'Cég' },
  { fajta: 'telefon', cimke: 'Telefon', kotelezo: true },
  { fajta: 'email', cimke: 'E-mail' },
  { fajta: 'valasztas', cimke: 'Telephely', opciok: ['Budapest', 'Szeged'] },
  { fajta: 'uzenet', cimke: 'Üzenet' },
];
const JO = { nev: '  Minta Anna ', telefon: '+36 (1) 234-5678', valasztas: 'Szeged', uzenet: 'Első sor\r\nmásodik sor' };

test('UE-01 a valid enquiry is accepted; values are trimmed, labels come from the block', () => {
  const e = ellenorizBekuldest(VISSZAHIVAS, JO);
  assert.equal(e.ok, true);
  if (!e.ok) return;
  assert.deepEqual(e.mezok.map((m) => [m.kulcs, m.cimke, m.ertek]), [
    ['nev', 'Név', 'Minta Anna'],
    ['telefon', 'Telefon', '+36 (1) 234-5678'],
    ['valasztas', 'Telephely', 'Szeged'],
    ['uzenet', 'Üzenet', 'Első sor\nmásodik sor'],
  ]);
});

test('UE-02 a required field left empty → hibas_mezo, naming the field', () => {
  assert.deepEqual(ellenorizBekuldest(VISSZAHIVAS, { ...JO, telefon: '  ' }), { ok: false, kod: 'hibas_mezo', mezo: 'telefon' });
});

test('UE-03 a value over its limit → tul_hosszu', () => {
  assert.deepEqual(ellenorizBekuldest(VISSZAHIVAS, { ...JO, uzenet: 'x'.repeat(4001) }), { ok: false, kod: 'tul_hosszu', mezo: 'uzenet' });
});

test('UE-04 a malformed email or phone → hibas_mezo', () => {
  assert.deepEqual(ellenorizBekuldest(VISSZAHIVAS, { ...JO, email: 'nem-cim' }), { ok: false, kod: 'hibas_mezo', mezo: 'email' });
  assert.deepEqual(ellenorizBekuldest(VISSZAHIVAS, { ...JO, telefon: '12345' }), { ok: false, kod: 'hibas_mezo', mezo: 'telefon' });
  assert.deepEqual(ellenorizBekuldest(VISSZAHIVAS, { ...JO, telefon: 'hívj fel' }), { ok: false, kod: 'hibas_mezo', mezo: 'telefon' });
});

test('UE-05 an option not on the list → hibas_mezo', () => {
  assert.deepEqual(ellenorizBekuldest(VISSZAHIVAS, { ...JO, valasztas: 'Debrecen' }), { ok: false, kod: 'hibas_mezo', mezo: 'valasztas' });
});

test('UE-06 an undeclared field is refused without naming it', () => {
  assert.deepEqual(ellenorizBekuldest(VISSZAHIVAS, { ...JO, cimzett: 'x@y.hu' }), { ok: false, kod: 'hibas_mezo' });
});

test('UE-07 a non-object body or a non-string value → hibas_mezo', () => {
  assert.equal(ellenorizBekuldest(VISSZAHIVAS, null).ok, false);
  assert.equal(ellenorizBekuldest(VISSZAHIVAS, [JO]).ok, false);
  assert.deepEqual(ellenorizBekuldest(VISSZAHIVAS, { ...JO, nev: ['a'] }), { ok: false, kod: 'hibas_mezo', mezo: 'nev' });
});

test('UE-08 a one-line field cannot carry a line break into the mail', () => {
  const e = ellenorizBekuldest(VISSZAHIVAS, { ...JO, nev: 'Anna\nBcc: x@y.hu' });
  assert.equal(e.ok && e.mezok[0]!.ertek, 'Anna Bcc: x@y.hu');
});

// `form-field-types` 2.1 — the four new kinds, on invented values.
test('the new kinds: short text, radio, checkbox, date', async () => {
  const { ellenorizBekuldest, valosNap } = await import('./ellenoriz.ts');
  const { urlapHibak } = await import('./mezok.ts');
  const mezok = [
    { key: 'a', fajta: 'szoveg', cimke: 'Település' },
    { key: 'b', fajta: 'radio', cimke: 'Mikor hívjunk?', opciok: ['Reggel', 'Délután'], kotelezo: true },
    { key: 'c', fajta: 'jelolo', cimke: 'Kérek hírlevelet' },
    { key: 'd', fajta: 'datum', cimke: 'Mikorra?', kotelezo: true },
    { key: 'e', fajta: 'jelolo', cimke: 'Elfogadom a feltételeket', kotelezo: true },
  ] as const;
  assert.deepEqual(urlapHibak({ mezok }), []);
  // The submission names a field by its kind (`mezoKulcsok`): the second checkbox is `jelolo-2`.
  const jo = ellenorizBekuldest(mezok, { szoveg: 'Kecskemét', radio: 'Reggel', datum: '2026-12-24', 'jelolo-2': 'igen' });
  assert.equal(jo.ok, true, JSON.stringify(jo));
  for (const [rossz, mezo] of [
    [{ radio: 'Este', datum: '2026-12-24', 'jelolo-2': 'igen' }, 'radio'],
    [{ radio: 'Reggel', datum: '2026-02-30', 'jelolo-2': 'igen' }, 'datum'],
    [{ radio: 'Reggel', datum: 'holnap', 'jelolo-2': 'igen' }, 'datum'],
    [{ radio: 'Reggel', datum: '2026-12-24' }, 'jelolo-2'],
    [{ radio: 'Reggel', datum: '2026-12-24', 'jelolo-2': 'yes' }, 'jelolo-2'],
  ] as const) {
    const v = ellenorizBekuldest(mezok, rossz);
    assert.equal(v.ok, false, JSON.stringify(rossz));
    if (!v.ok) assert.equal(v.mezo, mezo);
  }
  assert.equal(valosNap('2028-02-29'), true);
  assert.equal(valosNap('2027-02-29'), false);
});

test('the shape check: options only on choice kinds, a placeholder only on text-like kinds', async () => {
  const { urlapHibak } = await import('./mezok.ts');
  assert.match(urlapHibak({ mezok: [{ fajta: 'radio', cimke: 'X' }] }).join(' '), /1–20 opciót/);
  assert.match(urlapHibak({ mezok: [{ fajta: 'datum', placeholder: 'éééé-hh-nn' }] }).join(' '), /szöveges fajták/);
  assert.match(urlapHibak({ mezok: [{ fajta: 'jelolo', opciok: ['a'] }] }).join(' '), /„valasztas", a „radio" és a „multiselect"/);
  assert.deepEqual(urlapHibak({ mezok: [{ fajta: 'email', placeholder: 'pelda@ceg.hu' }] }), []);
  assert.match(urlapHibak({ mezok: [{ fajta: 'email', placeholder: 'a\nb' }] }).join(' '), /egysoros/);
});
