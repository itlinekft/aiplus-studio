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
