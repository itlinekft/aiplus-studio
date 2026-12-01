import assert from 'node:assert/strict';
import { test } from 'node:test';
import { berlo } from '../../tenant/index.ts';
import type { BerloAdat, BerloBlokkTipus } from '../tenant-szerzodes.ts';
import { validatePage, type PageDocument } from './block-model.ts';
import { allowBovitve, allowForBerlo, berloBlokkTipusok, ellenorizBerloSablonokat, ellenorizBerloTipusokat, osszesBlokkTipus, osszesSablonKulcs } from './berlo-tipusok.ts';
import { bovitmenyek } from '../../tenant/bovitmenyek.ts';
import { normalizal } from '../bovitmenyek.ts';
import type { BerloSablon } from '../tenant-szerzodes.ts';
import { KNOWN_TYPES } from './registry.ts';
import { TEMPLATES, allowFor } from './templates.ts';

const SABLONOK = Object.keys(TEMPLATES);
const GALERIA: BerloBlokkTipus = { tipus: 'berlo-galeria', cimke: 'Galéria', sablonok: ['l1-landing'] };
const ell = (l: BerloBlokkTipus[]) => ellenorizBerloTipusokat(l, KNOWN_TYPES, SABLONOK);

test('BT-01 érvényes deklaráció átmegy; a hibás név, ütközés, kettőzés, üres címke, ismeretlen sablon dob', () => {
  assert.deepEqual(ell([GALERIA]), [GALERIA]);
  assert.throws(() => ell([{ ...GALERIA, tipus: 'galeria' as `berlo-${string}` }]), /berlo-előtagú/);
  assert.throws(() => ell([{ ...GALERIA, tipus: 'berlo-Galeria' }]), /berlo-előtagú/);
  assert.throws(() => ellenorizBerloTipusokat([GALERIA], [...KNOWN_TYPES, 'berlo-galeria'], SABLONOK), /ütközik/);
  assert.throws(() => ell([GALERIA, GALERIA]), /kétszer/);
  assert.throws(() => ell([{ ...GALERIA, cimke: '  ' }]), /üres Studio-címke/);
  assert.throws(() => ell([{ ...GALERIA, sablonok: ['l9-nincs'] }]), /ismeretlen sablon.*l9-nincs/);
});

test('BT-02 az engedélylista csak a megnevezett sablonon bővül, a többi bájtra változatlan', () => {
  const l1 = allowFor('l1-landing');
  assert.deepEqual(allowBovitve(l1, 'l1-landing', [GALERIA]), [...l1, 'berlo-galeria']);
  const l4 = allowFor('l4-content');
  assert.equal(allowBovitve(l4, 'l4-content', [GALERIA]), l4);
});

test('BT-03 a validatePage a bővített készlettel fogadja a bérlő-típust, a magéval nem', () => {
  const lap = {
    path: 'proba',
    locale: 'hu',
    template: 'l1-landing',
    allow: [...allowFor('l1-landing'), 'berlo-galeria'],
    blocks: [{ id: 'g1', type: 'berlo-galeria', props: { kepek: [] } }],
  } as unknown as PageDocument;
  assert.doesNotThrow(() => validatePage(lap, [...KNOWN_TYPES, 'berlo-galeria']));
  assert.throws(() => validatePage(lap), /Ismeretlen blokktípus az ENGEDÉLYLISTÁN: "berlo-galeria"/);
});

// Bérlő-független: a mag tesztjei minden bérlőn futnak (mérve 2026-10-04: egy téma-bérlőn a
// „nincs bérlő-típus" állítás bukott, pedig a bérlő épp jól deklarált).
test('BT-04 a teljes készlet a mag 34 típusa + a bérlő deklarált típusai (téma + manifest), kettőzés nélkül', () => {
  const sajat = [...((berlo as BerloAdat).blokkTipusok ?? []), ...(bovitmenyek.blokkTipusok ?? [])].map((t) => t.tipus);
  assert.deepEqual(osszesBlokkTipus(), [...KNOWN_TYPES, ...sajat]);
  assert.equal(new Set(osszesBlokkTipus()).size, osszesBlokkTipus().length);
});

test('BT-05 design-import-complete 4.1: a kép-minta csak deklarált bérlő-típusra áll, és az út szavakból meg *-ból áll, kep-re végződve', async () => {
  const { ellenorizKepMintakat } = await import('./berlo-tipusok.ts');
  const tipusok: BerloBlokkTipus[] = [{ tipus: 'berlo-galeria', cimke: 'Galéria', sablonok: ['l1-landing'] }];
  assert.deepEqual(ellenorizKepMintakat({ 'berlo-galeria': ['kep', 'items/*/kep'] }, tipusok), { 'berlo-galeria': ['kep', 'items/*/kep'] });
  assert.throws(() => ellenorizKepMintakat({ 'content-section': ['kep'] }, tipusok), /deklarált típusára/);
  assert.throws(() => ellenorizKepMintakat({ 'berlo-masik': ['kep'] }, tipusok), /deklarált típusára/);
  for (const rossz of ['items/*/kep/', 'items/*/cim', '../kep', 'items/0/kep'])
    assert.throws(() => ellenorizKepMintakat({ 'berlo-galeria': [rossz] }, tipusok), /kep-re végződik/, rossz);
});

// ── tenant-extension-points 3.3: tenant templates (`berlo-*`) next to tenant block types ──────────────────────
const CSALAD: BerloSablon = { kulcs: 'berlo-l6-csalad', cimke: 'Termékcsalád', allow: ['content-section', 'berlo-galeria'] };
const sabl = (l: BerloSablon[], tipusok = ['berlo-galeria']) => ellenorizBerloSablonokat(l, KNOWN_TYPES, tipusok, SABLONOK);

test('BT-06 tenant template: a valid one passes; prefix, core collision, duplicate, empty label, empty/unknown/duplicate allow throw', () => {
  assert.deepEqual(sabl([CSALAD]), [CSALAD]);
  assert.throws(() => sabl([{ ...CSALAD, kulcs: 'l6-csalad' as `berlo-${string}` }]), /berlo- prefixed kebab/);
  assert.throws(() => ellenorizBerloSablonokat([CSALAD], KNOWN_TYPES, ['berlo-galeria'], [...SABLONOK, 'berlo-l6-csalad']), /collides with a core template/);
  assert.throws(() => sabl([CSALAD, CSALAD]), /declared twice/);
  assert.throws(() => sabl([{ ...CSALAD, cimke: ' ' }]), /empty Studio label/);
  assert.throws(() => sabl([{ ...CSALAD, allow: [] }]), /empty allow list/);
  assert.throws(() => sabl([CSALAD], []), /unknown block type.*berlo-galeria/);
  assert.throws(() => sabl([{ ...CSALAD, allow: ['content-section', 'content-section'] }]), /allowed twice: content-section/);
});

test('BT-07 a tenant type may target a tenant template: the type check knows the tenant template keys', () => {
  const t: BerloBlokkTipus = { tipus: 'berlo-galeria', cimke: 'Galéria', sablonok: ['berlo-l6-csalad'] };
  assert.throws(() => ell([t]), /ismeretlen sablon.*berlo-l6-csalad/);
  assert.deepEqual(ellenorizBerloTipusokat([t], KNOWN_TYPES, [...SABLONOK, 'berlo-l6-csalad']), [t]);
  assert.deepEqual(allowBovitve(CSALAD.allow, CSALAD.kulcs, [{ ...t, tipus: 'berlo-masik' }]), [...CSALAD.allow, 'berlo-masik']);
});

test('BT-08 the installed tenant: template keys are the core + the manifest templates; an unknown berlo- key throws by name', () => {
  assert.deepEqual(osszesSablonKulcs(), [...SABLONOK, ...(bovitmenyek.sablonok ?? []).map((x: BerloSablon) => x.kulcs)]);
  assert.throws(() => allowForBerlo('berlo-nincs-ilyen'), /unknown tenant template: "berlo-nincs-ilyen"/);
  assert.deepEqual(allowForBerlo('l4-content'), allowBovitve(allowFor('l4-content'), 'l4-content', berloBlokkTipusok()));
});

test('BT-09 the manifest reader: theme types first, manifest types after; the same type in both throws by name; a missing list is empty', () => {
  const ref = { integraciok: bovitmenyek.integraciok, hosztok: bovitmenyek.hosztok };
  const masik: BerloBlokkTipus = { tipus: 'berlo-masik', cimke: 'Másik', sablonok: ['l4-content'] };
  const n = normalizal({ ...ref, blokkTipusok: [masik] }, [GALERIA]);
  assert.deepEqual(n.blokkTipusok.map((t) => t.tipus), ['berlo-galeria', 'berlo-masik']);
  assert.deepEqual([n.sablonok, n.lapok, n.vegpontok, n.kapuk, n.skillek, n.segedek], [[], [], [], [], [], []]);
  assert.throws(() => normalizal({ ...ref, blokkTipusok: [GALERIA] }, [GALERIA]), /berlo-galeria: declared by the theme .* AND by the manifest/);
});

// ── BT-10: the REAL read path with a declared manifest (the installed sample tenant's is empty) ──────────
// A child process with `mock.module`: a manifest shaped like an imported store replaces the tenant entry point,
// and `validateStoredDocument` (the shared path of reading and draft writing) runs on it.
test('BT-10 a berlo- template and a berlo- type allowed on a core template: read, allow, Studio labels end to end; not allowed and unknown throw by name', async () => {
  const { execFileSync } = await import('node:child_process');
  const gyerek = new URL('./__fixtures__/berlo-sablon-olvasas.ts', import.meta.url).pathname;
  const ki = execFileSync(process.execPath, ['--experimental-strip-types', '--experimental-test-module-mocks', '--no-warnings', gyerek], { encoding: 'utf8' });
  const e = JSON.parse(ki.trim().split('\n').at(-1)!);
  assert.ok(e.sablonok.includes('berlo-l6-family'), 'the tenant template is among the template keys');
  assert.deepEqual(e.sablonCimkek, { 'berlo-l6-family': 'Termékcsalád' });
  assert.equal(e.tipusCimkek['berlo-landing-family'], 'Termékcsalád (főoldal)');
  assert.equal(e.csalad.ok, true, JSON.stringify(e.csalad));
  assert.deepEqual(e.csalad.allow, ['berlo-family-intro', 'solution-faq', 'berlo-landing-family']);
  assert.equal(e.fooldal.ok, true, JSON.stringify(e.fooldal));
  assert.equal(e.fooldal.allow.at(-1), 'berlo-landing-family');
  assert.match(e.nemEngedett.hiba, /Fölös: content-section/);
  assert.match(e.ismeretlenSablon.hiba, /unknown tenant template: "berlo-l4-training"/);
});
