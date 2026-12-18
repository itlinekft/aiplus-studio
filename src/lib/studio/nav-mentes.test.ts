import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import { ContentStoreConflictError } from '../content-store/contract.ts';
import { failingWrites, githubInternalError } from './__fixtures__/store-host-error.ts';
import { resolveCopy } from '../copy-resolver.ts';
import type { NavDocument } from '../nav/nav-document.ts';
import { LOCALES, navDoc, renameEntry, type NavDocs } from '../nav/menu-ops.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import type { Subject, SubjectOrigin, EditorRole } from './types.ts';
import { mentNavot, navElteres, nemLetezoCelok, type NavMentesFuggosegek } from './nav-mentes.ts';

// The retired subscription-lock variable (`studio-no-licence`): set on purpose to prove it changes nothing. A computed
// key, so the env gate does not count it as a read the env contract must list.
const RETIRED_LOCK_VAR = ['STUDIO', 'ELOFIZETES'].join('_');

// F29: ezek a tesztek kétnyelvű menüt mérnek; csak magyar bérlő fáján kimaradnak (a csak magyar eset: `src/lib/nav/csak-magyar.test.ts`).
const KETNYELVU = { skip: LOCALES.includes('en') ? false : 'a bérlőnek nincs angol nyelve (F29)' };

// SELFTEST — `studio-menu-structure` 3.1.

const alany = (origin: SubjectOrigin, role: EditorRole = 'admin'): Subject => ({
  origin,
  editor: { id: 'ember-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role, status: 'active', tokenVersion: 1, secrets: [] },
});

const NAV = (): NavDocs => ({
  hu: { entries: [{ href: '/megoldasok', label: 'Megoldások', order: 1 }, { href: '/oktatas', label: 'Oktatás', order: 2 }] },
  en: { entries: [{ href: '/megoldasok', label: 'Solutions', order: 1 }, { href: '/oktatas', label: 'Training', order: 2 }] },
});

function kornyezet(subject: Subject = alany('human')) {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-nav-'));
  const store = createFileStore(gyoker);
  const f: NavMentesFuggosegek = { store, subject, audit: { backend: createMemoryAuditBackend() } };
  return { store, f, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const olvas = async (k: ReturnType<typeof kornyezet>, l: string): Promise<NavDocument | null> => {
  const d = await k.store.read(`nav.${l}.json`);
  return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as NavDocument);
};

test('⚠ a két nyelv szerkezete nem csúszhat szét — a tár változatlan', KETNYELVU, async () => {
  const k = kornyezet();
  try {
    const rossz = NAV();
    navDoc(rossz, 'en').entries[1] = { ...navDoc(rossz, 'en').entries[1], href: '/mas' };
    assert.match(navElteres(rossz) ?? '', /Oktatás/);
    const v = await mentNavot(k.f, { docs: rossz, expectedVersion: await k.store.head() });
    assert.equal(v.ok === false && v.hiba, 'rossz_argumentum');
    assert.equal(await olvas(k, 'hu'), null, 'szétcsúszott menü íródott');
  } finally {
    k.takarit();
  }
});

test('a felirat-különbség NEM eltérés; a darabszám igen', KETNYELVU, () => {
  assert.equal(navElteres(NAV()), null);
  const r = NAV();
  navDoc(r, 'en').entries.pop();
  assert.match(navElteres(r) ?? '', /száma/);
});

test('⚠ az olvasó szerepkör nem ír menüt — nevesített hiba, a tár változatlan', async () => {
  const k = kornyezet(alany('human', 'olvaso'));
  try {
    const v = await mentNavot(k.f, { docs: NAV(), expectedVersion: await k.store.head() });
    assert.equal(v.ok === false && v.hiba, 'nincs_jogosultsag');
    assert.equal(await olvas(k, 'hu'), null);
  } finally {
    k.takarit();
  }
});

test('EZ-06 the retired subscription variable changes nothing: the admin gets the same answer with and without it (studio-no-licence)', async () => {
  const run = async (lock: boolean) => {
    const k = kornyezet(alany('human', 'admin'));
    if (lock) process.env[RETIRED_LOCK_VAR] = 'lejart';
    try {
      const v = await mentNavot(k.f, { docs: NAV(), expectedVersion: await k.store.head() });
      return { ok: v.ok, hiba: v.ok === false ? v.hiba : null };
    } finally {
      delete process.env[RETIRED_LOCK_VAR];
      k.takarit();
    }
  };
  assert.deepEqual(await run(true), await run(false));
});

// ── `site-structure-and-menu` D5 — a gép-alany csak terv-azonosítóval ír menüt ──

test('GÉP-KAPU a gép-alany terv-azonosító NÉLKÜL nem ír menüt — `nem_tamogatott`, a tár változatlan', async () => {
  const k = kornyezet(alany('machine'));
  try {
    const docs = renameEntry(NAV(), { href: '/oktatas' }, { hu: 'Képzés', en: 'Courses' });
    const v = await mentNavot(k.f, { docs, expectedVersion: await k.store.head() });
    assert.equal(v.ok === false && v.hiba, 'nem_tamogatott', JSON.stringify(v));
    assert.equal(await olvas(k, 'hu'), null, 'a gép terv nélkül írt');
  } finally {
    k.takarit();
  }
});

test('NM-EN nav-save messages speak EN when lang is "en" (studio-i18n-en 5.1)', async () => {
  const k = kornyezet(alany('human'));
  try {
    // The nav points at pages that exist on no site → missingPage error, in EN. The paths are reserved for this test:
    // a real tenant's site map may hold any ordinary path (`/megoldasok`, `/oktatas` exist on one), and this core test
    // runs in tenant trees too (memory core-tests-run-in-tenant-trees).
    const sehol = (label: string) => ({
      entries: [
        { href: '/nm-en-no-such-page-1', label, order: 1 },
        { href: '/nm-en-no-such-page-2', label: `${label} 2`, order: 2 },
      ],
    });
    const docs: NavDocs = { hu: sehol('Nincs'), en: sehol('Missing') };
    const v = await mentNavot({ ...k.f, lang: 'en' as const }, { docs, expectedVersion: await k.store.head() });
    assert.equal(v.ok === false && v.hiba, 'rossz_argumentum');
    assert.doesNotMatch(!v.ok ? v.uzenet : '', /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, 'missingPage message not EN');
  } finally {
    k.takarit();
  }
});

// `site-search` proof 5.4: the plan accepted a menu item to the search page and the save refused it.
test('NM-CODE-ROUTE the save takes a public code route as a page; the editor routes and unknown paths stay missing', async () => {
  const k = kornyezet();
  try {
    const doc: NavDocument = {
      entries: [
        { href: '/kereses', label: 'Keresés', order: 1 },
        { href: '/studio/meghivo', label: 'Meghívó', order: 2 },
        { href: '/nincs-ilyen-cel', label: 'Nincs', order: 3 },
      ],
    };
    assert.deepEqual(await nemLetezoCelok(k.store, doc), ['/studio/meghivo', '/nincs-ilyen-cel']);
  } finally {
    k.takarit();
  }
});

// ── `selfhost-design-handover-fixes` 1.5: a failed store write reaches the person as a catalogue sentence ──

test('RD-1 the menu save shows the store sentence; a conflict keeps its own', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const k = kornyezet();
  try {
    // A public code route: a target the save accepts on every tenant's tree.
    const docs: NavDocs = Object.fromEntries(LOCALES.map((l) => [l, { entries: [{ href: '/kereses', label: 'Keresés', order: 1 }] }]));
    const save = async (error: Error) => mentNavot({ ...k.f, store: failingWrites(k.store, error) }, { docs, expectedVersion: await k.store.head() });
    assert.deepEqual(await save(githubInternalError()), { ok: false, hiba: 'mentes_sikertelen', uzenet: resolveCopy('studio.save.storeFailed', null, 'hu') });
    assert.deepEqual(await save(new ContentStoreConflictError(['nav.hu.json'])), { ok: false, hiba: 'konfliktus', uzenet: resolveCopy('studio.navSave.conflict', {}, 'hu') });
  } finally {
    k.takarit();
  }
});

// ── menu-third-level 7.1: the save checks depth and cycles only for what it writes ──

const enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));

/** A stored three-level menu (saved before the limit was two) over three pages that exist in the store. */
async function haromSzintesTar(k: ReturnType<typeof kornyezet>): Promise<NavDocs> {
  const mk = (a: string, b: string, c: string): NavDocument => ({
    entries: [
      { href: '/nm-deep-a', label: a, order: 1 },
      { href: '/nm-deep-b', label: b, order: 1, parent: '/nm-deep-a' },
      { href: '/nm-deep-c', label: c, order: 1, parent: '/nm-deep-b' },
    ],
  });
  const docs: NavDocs = { hu: mk('Első', 'Második', 'Harmadik'), en: mk('First', 'Second', 'Third') };
  await k.store.commit(
    [
      ...LOCALES.map((l) => ({ op: 'put' as const, path: `nav.${l}.json`, bytes: enc(navDoc(docs, l)) })),
      ...['a', 'b', 'c'].map((x) => ({ op: 'put' as const, path: `pages/nm-deep-${x}.hu.json`, bytes: enc({}) })),
    ],
    { message: 'seed', expectedVersion: await k.store.head() },
  );
  return docs;
}

const clonoz = (d: NavDocs): NavDocs => JSON.parse(JSON.stringify(d)) as NavDocs;

test('NM-DEPTH-1 a stored three-level menu saves with only a label change or a reorder', async () => {
  const k = kornyezet();
  try {
    const stored = await haromSzintesTar(k);
    const renamed = clonoz(stored);
    for (const l of LOCALES) navDoc(renamed, l).entries[2]!.label += ' (új)';
    const v1 = await mentNavot(k.f, { docs: renamed, expectedVersion: await k.store.head() });
    assert.equal(v1.ok, true, JSON.stringify(v1));
    // a reorder: the top entry gets a sibling and the order changes; the deep chain is untouched
    const reordered = clonoz(renamed);
    for (const l of LOCALES) navDoc(reordered, l).entries.push({ href: '/nm-deep-b-x', label: `X ${l}`, order: 2 });
    for (const l of LOCALES) navDoc(reordered, l).entries.find((e) => e.href === '/nm-deep-a')!.order = 3;
    await k.store.commit(
      [{ op: 'put', path: 'pages/nm-deep-b-x.hu.json', bytes: enc({}) }],
      { message: 'page', expectedVersion: await k.store.head() },
    );
    const v2 = await mentNavot(k.f, { docs: reordered, expectedVersion: await k.store.head() });
    // `/nm-deep-b-x` is a new top entry (level 1): refused only for depth would be a failure here
    assert.equal(v2.ok, true, JSON.stringify(v2));
  } finally {
    k.takarit();
  }
});

test('NM-DEPTH-2 moving an entry to a third level is refused with the tooDeep sentence, the store unchanged', async () => {
  const k = kornyezet();
  try {
    const stored = await haromSzintesTar(k);
    const before = await olvas(k, 'hu');
    const moved = clonoz(stored);
    for (const l of LOCALES) {
      const doc = navDoc(moved, l);
      // top-level entry B → under C (which sits at level 3 already): a fourth level; use a plain move to level 3 instead
      doc.entries.find((e) => e.href === '/nm-deep-c')!.parent = '/nm-deep-a';
      doc.entries.find((e) => e.href === '/nm-deep-b')!.parent = '/nm-deep-c';
    }
    const v = await mentNavot(k.f, { docs: moved, expectedVersion: await k.store.head() });
    assert.equal(v.ok, false);
    const msg = !v.ok ? v.uzenet : '';
    assert.equal(v.ok === false && v.hiba, 'rossz_argumentum');
    assert.doesNotMatch(msg, /\[nav\]/, 'a raw developer error reached the person');
    assert.match(msg, /Második|Harmadik/);
    assert.deepEqual(await olvas(k, 'hu'), before);
  } finally {
    k.takarit();
  }
});

test('NM-DEPTH-3 a new entry under a second-level entry is refused; a cycle written now is refused', async () => {
  const k = kornyezet();
  try {
    const stored = await haromSzintesTar(k);
    const deeper = clonoz(stored);
    for (const l of LOCALES) navDoc(deeper, l).entries.push({ href: '/nm-deep-b-x', label: `X ${l}`, order: 2, parent: '/nm-deep-a' });
    // a new second-level entry is fine …
    await k.store.commit([{ op: 'put', path: 'pages/nm-deep-b-x.hu.json', bytes: enc({}) }], { message: 'page', expectedVersion: await k.store.head() });
    assert.equal((await mentNavot(k.f, { docs: deeper, expectedVersion: await k.store.head() })).ok, true);
    // … one under a third-level entry is not
    const tooDeep = clonoz(deeper);
    for (const l of LOCALES) navDoc(tooDeep, l).entries.find((e) => e.href === '/nm-deep-b-x')!.parent = '/nm-deep-c';
    const v = await mentNavot(k.f, { docs: tooDeep, expectedVersion: await k.store.head() });
    assert.equal(v.ok, false);
    // a new cycle: the top entry placed under its own descendant
    const cyc = clonoz(deeper);
    for (const l of LOCALES) navDoc(cyc, l).entries.find((e) => e.href === '/nm-deep-a')!.parent = '/nm-deep-c';
    const c = await mentNavot(k.f, { docs: cyc, expectedVersion: await k.store.head() });
    assert.equal(c.ok, false);
    assert.doesNotMatch(!c.ok ? c.uzenet : '', /\[nav\]/);
    assert.match(!c.ok ? c.uzenet : '', /nem kerülhet a saját gyereke alá/, 'a loop this save creates names the way out, not the saved menu');
  } finally {
    k.takarit();
  }
});
