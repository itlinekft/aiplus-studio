import assert from 'node:assert/strict';
import { test } from 'node:test';

import { KNOWN_TYPES } from '../blocks/registry.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { blokkCimke, type CimkeKereso, missingLabelLocales, mezoCimke, szovegMezoFajta, tipusCimke, vanCimke, vanTipusCimke } from './mezo-cimkek.ts';

// SELFTEST — `studio-editor-fields` 1.3, 1.4.

type Cimkek = { studio: { fieldLabel: Record<string, string>; blockType: Record<string, string> } };
const katalogus = (lang: 'hu' | 'en'): Cimkek =>
  JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', '..', 'messages', 'mag', `${lang}.json`), 'utf8')) as Cimkek;
const HU = katalogus('hu');
const EN = katalogus('en');
/** The editor's lookup (`lap-szerkeszto.tsx` `cimkeKeresoA`) over the Hungarian catalogue. */
const huKereso: CimkeKereso = (fajta, kulcs) => (fajta === 'field' ? HU.studio.fieldLabel : HU.studio.blockType)[kulcs];

test('ismert kulcs: magyar felirat, nem a kulcs', () => {
  assert.equal(mezoCimke('q', huKereso), 'Kérdés');
  assert.equal(mezoCimke('a', huKereso), 'Válasz');
});

test('ismeretlen kulcs: camelCase-bontás, nem üres, nem dob', () => {
  assert.equal(mezoCimke('fooBarBaz'), 'Foo bar baz');
  assert.equal(mezoCimke('x'), 'X');
  assert.equal(mezoCimke(''), '');
});

test('minden regisztrált típusnak van felirata', () => {
  for (const t of KNOWN_TYPES) assert.ok(vanTipusCimke(t), t);
  assert.equal(tipusCimke('solution-faq', undefined, huKereso), 'Gyakori kérdések');
  assert.equal(tipusCimke('ismeretlen-tipus'), 'ismeretlen-tipus');
});

test('blokk-címke: a név elsőbbsége, üres név = típus-felirat', () => {
  assert.equal(blokkCimke({ nev: 'Saját név', tipus: 'solution-faq' }, undefined, huKereso), 'Saját név');
  assert.equal(blokkCimke({ nev: '  ', tipus: 'solution-faq' }, undefined, huKereso), 'Gyakori kérdések');
  assert.equal(blokkCimke({ tipus: 'solution-definition' }, undefined, huKereso), 'Meghatározás');
});

test('input vagy textarea: kulcs és sortörés dönt', () => {
  assert.equal(szovegMezoFajta('label', 'Rövid'), 'input');
  assert.equal(szovegMezoFajta('a', 'Rövid válasz'), 'textarea');
  assert.equal(szovegMezoFajta('title', 'Első sor\nmásodik'), 'textarea');
});

test('studio-i18n-en: a catalogue lookup wins for a known key, and an unknown key keeps the fallback', async () => {
  const { mezoCimke, tipusCimke, blokkCimke } = await import('./mezo-cimkek.ts');
  // Like the editor's lookup (`cimkeKeresoA`): `undefined` for a key the catalogue lacks (tenant-extension-gaps D7:
  // every key is looked up, so the lookup decides).
  const kereso = (fajta: 'field' | 'type', kulcs: string) => (kulcs === 'unknownKey' ? undefined : fajta === 'field' ? `F:${kulcs}` : `T:${kulcs}`);
  assert.equal(mezoCimke('title', kereso), 'F:title');
  assert.equal(tipusCimke('solution-faq', undefined, kereso), 'T:solution-faq');
  assert.equal(blokkCimke({ tipus: 'solution-faq' }, undefined, kereso), 'T:solution-faq');
  assert.equal(blokkCimke({ nev: 'Own name', tipus: 'solution-faq' }, undefined, kereso), 'Own name');
  assert.equal(mezoCimke('unknownKey', kereso), 'Unknown key');
  assert.equal(tipusCimke('tenant-type', { 'tenant-type': 'Tenant label' }, kereso), 'Tenant label');
});

test('studio-i18n-en 5.3: every labelled field key and every block type has a label in both catalogues', () => {
  const kulcsok = [...new Set([...Object.keys(HU.studio.fieldLabel), ...Object.keys(EN.studio.fieldLabel)])];
  for (const k of kulcsok) assert.ok(vanCimke(k), `catalogue label for a key mezo-cimkek does not list: ${k}`);
  for (const lang of [HU, EN]) {
    for (const t of KNOWN_TYPES) assert.equal(typeof lang.studio.blockType[t], 'string', `blockType.${t}`);
  }
  // each listed key resolves to a catalogue label, never to the split-key fallback
  const src = readFileSync(join(import.meta.dirname, 'mezo-cimkek.ts'), 'utf8');
  const lista = src.slice(src.indexOf('const CIMKEK'), src.indexOf(']);', src.indexOf('const CIMKEK')));
  const listazott = [...lista.matchAll(/^\s+'([A-Za-z0-9_]+)',$/gm)].map((m) => m[1]);
  assert.ok(listazott.length > 200, `parsed ${listazott.length} keys`);
  for (const k of listazott) {
    assert.equal(typeof HU.studio.fieldLabel[k], 'string', `hu fieldLabel.${k}`);
    assert.equal(typeof EN.studio.fieldLabel[k], 'string', `en fieldLabel.${k}`);
  }
});

test('studio-i18n-en 5.3: without a lookup a known key shows its split key and a type its id (no Hungarian in the module)', () => {
  assert.equal(mezoCimke('statusLabel'), 'Status label');
  assert.equal(tipusCimke('solution-faq'), 'solution-faq');
  assert.equal(mezoCimke('q', () => undefined), 'Q');
});

test('studio-i18n-en 5.3: the badge label names the site owner through the catalogue variable', async () => {
  const { azonossag } = await import('../../tenant/identity.ts');
  const kereso: CimkeKereso = (fajta, kulcs, vars) =>
    fajta === 'field' ? HU.studio.fieldLabel[kulcs]?.replace('{nev}', vars?.nev ?? '') : undefined;
  assert.equal(mezoCimke('sajatJelveny', kereso), `${azonossag.legalName}-jelvény`);
});

// `tenant-extension-gaps` D7: a tenant labels its own blocks' fields in its catalogue.
test('a tenant-only key takes its label from the merged catalogue', () => {
  const merged: Record<string, string> = { ...HU.studio.fieldLabel, tierNote: 'Csomag megjegyzés' };
  const kereso: CimkeKereso = (fajta, kulcs) => (fajta === 'field' ? merged[kulcs] : undefined);
  assert.equal(vanCimke('tierNote'), false, 'the core does not list it');
  assert.equal(mezoCimke('tierNote', kereso), 'Csomag megjegyzés');
  assert.equal(mezoCimke('otherKey', kereso), 'Other key', 'an unlabelled key keeps the split-key fallback');
});

test('missingLabelLocales: core keys need nothing; a tenant key needs a non-empty label in every language', () => {
  const tenant = (label?: unknown) => ({ studio: { fieldLabel: label === undefined ? {} : { tierNote: label } } });
  assert.deepEqual(missingLabelLocales('title', { hu: {}, en: {} }), []);
  assert.deepEqual(missingLabelLocales('tierNote', { hu: tenant('Megjegyzés'), en: tenant('Note') }), []);
  assert.deepEqual(missingLabelLocales('tierNote', { hu: tenant('Megjegyzés'), en: tenant() }), ['en']);
  assert.deepEqual(missingLabelLocales('tierNote', { hu: tenant(' '), en: tenant(3) }), ['hu', 'en']);
  assert.deepEqual(missingLabelLocales('tierNote', { hu: {}, en: { studio: {} } }), ['hu', 'en']);
});
