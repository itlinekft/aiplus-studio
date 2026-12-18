import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { berlo } from '../../tenant/index.ts';
import type { BerloAdat, TenantBlockType } from '../tenant-szerzodes.ts';
import { validatePage, type PageDocument } from './block-model.ts';
import { allowBovitve, allowForBerlo, berloBlokkTipusok, ellenorizBerloSablonokat, ellenorizBerloTipusokat, osszesBlokkTipus, osszesSablonKulcs } from './berlo-tipusok.ts';
import { extensions } from '../../tenant/extensions.ts';
import { normalizeExtensions } from '../tenant-extensions.ts';
import type { TenantTemplate } from '../tenant-szerzodes.ts';
import { KNOWN_TYPES } from './registry.ts';
import { TEMPLATES, allowFor } from './templates.ts';

const SABLONOK = Object.keys(TEMPLATES);
const GALERIA: TenantBlockType = { type: 'tenant-galeria', label: 'Galéria', templates: ['l1-landing'] };
const ell = (l: TenantBlockType[]) => ellenorizBerloTipusokat(l, KNOWN_TYPES, SABLONOK);

test('BT-01 érvényes deklaráció átmegy; a hibás név, ütközés, kettőzés, üres címke, ismeretlen sablon dob', () => {
  assert.deepEqual(ell([GALERIA]), [GALERIA]);
  assert.throws(() => ell([{ ...GALERIA, type: 'galeria' as `tenant-${string}` }]), /tenant-előtagú/);
  assert.throws(() => ell([{ ...GALERIA, type: 'tenant-Galeria' }]), /tenant-előtagú/);
  assert.throws(() => ellenorizBerloTipusokat([GALERIA], [...KNOWN_TYPES, 'tenant-galeria'], SABLONOK), /ütközik/);
  assert.throws(() => ell([GALERIA, GALERIA]), /kétszer/);
  assert.throws(() => ell([{ ...GALERIA, label: '  ' }]), /üres Studio-címke/);
  assert.throws(() => ell([{ ...GALERIA, templates: ['l9-nincs'] }]), /ismeretlen sablon.*l9-nincs/);
});

test('BT-02 az engedélylista csak a megnevezett sablonon bővül, a többi bájtra változatlan', () => {
  const l1 = allowFor('l1-landing');
  assert.deepEqual(allowBovitve(l1, 'l1-landing', [GALERIA]), [...l1, 'tenant-galeria']);
  const l4 = allowFor('l4-content');
  assert.equal(allowBovitve(l4, 'l4-content', [GALERIA]), l4);
});

test('BT-03 a validatePage a bővített készlettel fogadja a bérlő-típust, a magéval nem', () => {
  const lap = {
    path: 'proba',
    locale: 'hu',
    template: 'l1-landing',
    allow: [...allowFor('l1-landing'), 'tenant-galeria'],
    blocks: [{ id: 'g1', type: 'tenant-galeria', props: { kepek: [] } }],
  } as unknown as PageDocument;
  assert.doesNotThrow(() => validatePage(lap, [...KNOWN_TYPES, 'tenant-galeria']));
  assert.throws(() => validatePage(lap), /Ismeretlen blokktípus az ENGEDÉLYLISTÁN: "tenant-galeria"/);
});

// Bérlő-független: a mag tesztjei minden bérlőn futnak (mérve 2026-10-04: egy téma-bérlőn a
// „nincs bérlő-típus" állítás bukott, pedig a bérlő épp jól deklarált).
test('BT-04 a teljes készlet a mag 34 típusa + a bérlő deklarált típusai (téma + manifest), kettőzés nélkül', () => {
  const sajat = [...((berlo as BerloAdat).blockTypes ?? []), ...(extensions.blockTypes ?? [])].map((t) => t.type);
  assert.deepEqual(osszesBlokkTipus(), [...KNOWN_TYPES, ...sajat]);
  assert.equal(new Set(osszesBlokkTipus()).size, osszesBlokkTipus().length);
});

test('BT-05 design-import-complete 4.1: a kép-minta csak deklarált bérlő-típusra áll, és az út szavakból meg *-ból áll, kep-re végződve', async () => {
  const { ellenorizKepMintakat } = await import('./berlo-tipusok.ts');
  const tipusok: TenantBlockType[] = [{ type: 'tenant-galeria', label: 'Galéria', templates: ['l1-landing'] }];
  assert.deepEqual(ellenorizKepMintakat({ 'tenant-galeria': ['kep', 'items/*/kep'] }, tipusok), { 'tenant-galeria': ['kep', 'items/*/kep'] });
  // self-install image slot: a core type is allowed too (the theme draws it: the preset's `landing-contact`); an undeclared tenant type is not.
  assert.deepEqual(ellenorizKepMintakat({ 'landing-contact': ['kep'] }, tipusok), { 'landing-contact': ['kep'] });
  assert.throws(() => ellenorizKepMintakat({ 'tenant-masik': ['kep'] }, tipusok), /declared tenant type/);
  assert.throws(() => ellenorizKepMintakat({ 'no-such-type': ['kep'] }, tipusok), /declared tenant type/);
  for (const rossz of ['items/*/kep/', 'items/*/cim', '../kep', 'items/0/kep'])
    assert.throws(() => ellenorizKepMintakat({ 'tenant-galeria': [rossz] }, tipusok), /kep-re végződik/, rossz);
});

// ── tenant-extension-points 3.3: tenant templates (`tenant-*`) next to tenant block types ──────────────────────
const CSALAD: TenantTemplate = { key: 'tenant-l6-csalad', label: 'Termékcsalád', allow: ['content-section', 'tenant-galeria'] };
const sabl = (l: TenantTemplate[], tipusok = ['tenant-galeria']) => ellenorizBerloSablonokat(l, KNOWN_TYPES, tipusok, SABLONOK);

test('BT-06 tenant template: a valid one passes; prefix, core collision, duplicate, empty label, empty/unknown/duplicate allow throw', () => {
  assert.deepEqual(sabl([CSALAD]), [CSALAD]);
  assert.throws(() => sabl([{ ...CSALAD, key: 'l6-csalad' as `tenant-${string}` }]), /tenant- prefixed kebab/);
  assert.throws(() => ellenorizBerloSablonokat([CSALAD], KNOWN_TYPES, ['tenant-galeria'], [...SABLONOK, 'tenant-l6-csalad']), /collides with a core template/);
  assert.throws(() => sabl([CSALAD, CSALAD]), /declared twice/);
  assert.throws(() => sabl([{ ...CSALAD, label: ' ' }]), /empty Studio label/);
  assert.throws(() => sabl([{ ...CSALAD, allow: [] }]), /empty allow list/);
  assert.throws(() => sabl([CSALAD], []), /unknown block type.*tenant-galeria/);
  assert.throws(() => sabl([{ ...CSALAD, allow: ['content-section', 'content-section'] }]), /allowed twice: content-section/);
});

test('BT-07 a tenant type may target a tenant template: the type check knows the tenant template keys', () => {
  const t: TenantBlockType = { type: 'tenant-galeria', label: 'Galéria', templates: ['tenant-l6-csalad'] };
  assert.throws(() => ell([t]), /ismeretlen sablon.*tenant-l6-csalad/);
  assert.deepEqual(ellenorizBerloTipusokat([t], KNOWN_TYPES, [...SABLONOK, 'tenant-l6-csalad']), [t]);
  assert.deepEqual(allowBovitve(CSALAD.allow, CSALAD.key, [{ ...t, type: 'tenant-masik' }]), [...CSALAD.allow, 'tenant-masik']);
});

test('BT-08 the installed tenant: template keys are the core + the manifest templates; an unknown tenant- key throws by name', () => {
  assert.deepEqual(osszesSablonKulcs(), [...SABLONOK, ...(extensions.templates ?? []).map((x: TenantTemplate) => x.key)]);
  assert.throws(() => allowForBerlo('tenant-nincs-ilyen'), /unknown tenant template: "tenant-nincs-ilyen"/);
  assert.deepEqual(allowForBerlo('l4-content'), allowBovitve(allowFor('l4-content'), 'l4-content', berloBlokkTipusok()));
});

test('BT-09 the manifest reader: theme types first, manifest types after; the same type in both throws by name; a missing list is empty', () => {
  const ref = { integrations: extensions.integrations, hosts: extensions.hosts };
  const masik: TenantBlockType = { type: 'tenant-masik', label: 'Másik', templates: ['l4-content'] };
  const n = normalizeExtensions({ ...ref, blockTypes: [masik] }, [GALERIA]);
  assert.deepEqual(n.blockTypes.map((t) => t.type), ['tenant-galeria', 'tenant-masik']);
  assert.deepEqual([n.templates, n.pages, n.endpoints, n.gates, n.skills, n.helpers], [[], [], [], [], [], []]);
  assert.throws(() => normalizeExtensions({ ...ref, blockTypes: [GALERIA] }, [GALERIA]), /tenant-galeria: declared by the theme .* AND by the manifest/);
});

// ── BT-10: the REAL read path with a declared manifest (the installed sample tenant's is empty) ──────────
// A child process with `mock.module`: a manifest shaped like an imported store replaces the tenant entry point,
// and `validateStoredDocument` (the shared path of reading and draft writing) runs on it.
test('BT-10 a tenant- template and a tenant- type allowed on a core template: read, allow, Studio labels end to end; not allowed and unknown throw by name', async () => {
  const { execFileSync } = await import('node:child_process');
  const gyerek = fileURLToPath(new URL('./__fixtures__/berlo-sablon-olvasas.ts', import.meta.url));
  const ki = execFileSync(process.execPath, ['--experimental-strip-types', '--experimental-test-module-mocks', '--no-warnings', gyerek], { encoding: 'utf8' });
  const e = JSON.parse(ki.trim().split('\n').at(-1)!);
  assert.ok(e.sablonok.includes('tenant-l6-family'), 'the tenant template is among the template keys');
  assert.deepEqual(e.sablonCimkek, { 'tenant-l6-family': 'Termékcsalád' });
  assert.equal(e.tipusCimkek['tenant-landing-family'], 'Termékcsalád (főoldal)');
  assert.equal(e.csalad.ok, true, JSON.stringify(e.csalad));
  assert.deepEqual(e.csalad.allow, ['tenant-family-intro', 'solution-faq', 'tenant-landing-family']);
  assert.equal(e.fooldal.ok, true, JSON.stringify(e.fooldal));
  assert.equal(e.fooldal.allow.at(-1), 'tenant-landing-family');
  assert.match(e.nemEngedett.hiba, /Fölös: content-section/);
  assert.match(e.ismeretlenSablon.hiba, /unknown tenant template: "tenant-l4-training"/);
});

test('BT-S1 a declared sample must be a plain object per language and pass validatePage (live-block-types D6)', () => {
  const ok: TenantBlockType = { ...GALERIA, samples: { hu: { title: 'Galéria', items: [] } } };
  assert.deepEqual(ell([ok]), [ok]);
  assert.throws(() => ell([{ ...GALERIA, samples: { hu: [] as unknown as Record<string, unknown> } }]), /tenant-galeria.*not a plain JSON object/);
  assert.throws(() => ell([{ ...GALERIA, samples: { hu: 'text' as unknown as Record<string, unknown> } }]), /tenant-galeria/);
  assert.throws(() => ell([{ ...GALERIA, samples: { fr: { title: 'x' } } as unknown as TenantBlockType['samples'] }]), /tenant-galeria.*"fr"/);
  assert.throws(() => ell([{ ...GALERIA, samples: [] as unknown as TenantBlockType['samples'] }]), /tenant-galeria/);
  assert.throws(() => ell([{ ...GALERIA, samples: { hu: { title: () => 'x' } } }]), /tenant-galeria.*plain JSON object/);
});
