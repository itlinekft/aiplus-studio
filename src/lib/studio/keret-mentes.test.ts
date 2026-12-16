import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { KERET_PUBLIKALAS_SZEMELYE, discardFrameDraft, frameRedirectsShadowed, keretKozzetesz, keretMezoMentes, keretOlvas, publishedPagePaths } from './keret-mentes.ts';
import { defaultLocale } from '../../tenant/nyelvek.ts';
import type { Subject } from './types.ts';

// SELFTEST — `design-import-complete` 2.2: saving and publishing the site frame.

const alany = (origin: Subject['origin'], role: Subject['editor']['role']): Subject => ({
  origin,
  editor: {
    id: origin === 'human' ? 'ember-1' : 'claude-1',
    kind: origin === 'human' ? 'human' : 'machine',
    email: 'e@pelda.hu',
    displayName: 'Teszt',
    role,
    status: 'active',
    tokenVersion: 1,
    secrets: [],
  },
});

function kornyezet(origin: Subject['origin'] = 'human', role: Subject['editor']['role'] = 'publikalo') {
  const gyoker = mkdtempSync(join(tmpdir(), 'keret-mentes-'));
  const store = createFileStore(gyoker);
  const backend = createMemoryAuditBackend();
  const f = { store, subject: alany(origin, role), audit: { backend } };
  const fajl = (nev: string) => (existsSync(join(gyoker, nev)) ? JSON.parse(readFileSync(join(gyoker, nev), 'utf8')) : null);
  return { f, store, backend, gyoker, fajl, done: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const csendben = async <T>(fn: () => Promise<T>) => {
  const [i, w, e] = [console.info, console.warn, console.error];
  console.info = console.warn = console.error = () => {};
  try {
    return await fn();
  } finally {
    [console.info, console.warn, console.error] = [i, w, e];
  }
};

test('KM-01 a save writes only the draft; the published layer stays empty', async () => {
  const k = kornyezet();
  try {
    const r = await csendben(async () => keretMezoMentes(k.f, { locale: 'hu', ut: 'savbar.szoveg', ertek: 'Független oldal.', expectedVersion: await k.store.head() }));
    assert.equal(r.ok, true);
    assert.deepEqual(k.fajl('oldal-keret-draft.hu.json'), { v: 1, savbar: { szoveg: 'Független oldal.' } });
    assert.equal(k.fajl('oldal-keret.hu.json'), null);
    assert.ok(k.backend.entries.length > 0 && k.backend.entries.every((e) => e.action === 'keret.mentes'), 'the save is audited');
  } finally {
    k.done();
  }
});

test('KM-02 a second save builds on the draft (draft-first), not on the published frame', async () => {
  const k = kornyezet();
  try {
    writeFileSync(join(k.gyoker, 'oldal-keret.hu.json'), JSON.stringify({ v: 1, lablec: { szoveg: 'Régi lábléc.' } }));
    await csendben(async () => keretMezoMentes(k.f, { locale: 'hu', ut: 'savbar.szoveg', ertek: 'Sáv.', expectedVersion: await k.store.head() }));
    await csendben(async () => keretMezoMentes(k.f, { locale: 'hu', ut: 'kapcsolat.bevezeto', ertek: 'Bevezető.', expectedVersion: await k.store.head() }));
    assert.deepEqual(k.fajl('oldal-keret-draft.hu.json'), { v: 1, savbar: { szoveg: 'Sáv.' }, lablec: { szoveg: 'Régi lábléc.' }, kapcsolat: { bevezeto: 'Bevezető.' } });
  } finally {
    k.done();
  }
});

test('KM-03 a refused value writes nothing and names the field; an unknown path is refused', async () => {
  const k = kornyezet();
  try {
    const r = await csendben(async () => keretMezoMentes(k.f, { locale: 'hu', ut: 'savbar.link', ertek: { cimke: 'x', href: 'javascript:alert(1)' }, expectedVersion: await k.store.head() }));
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.hiba, 'rossz_argumentum');
    assert.ok(!r.ok && r.hibak?.some((h) => h.mezo === 'savbar.link.href'));
    assert.equal(k.fajl('oldal-keret-draft.hu.json'), null);
    const r2 = await csendben(async () => keretMezoMentes(k.f, { locale: 'hu', ut: 'kapcsolat.telefon', ertek: '+36 1 234 5678', expectedVersion: await k.store.head() }));
    assert.equal(!r2.ok && r2.hiba, 'rossz_argumentum');
  } finally {
    k.done();
  }
});

test('KM-04 publish moves every draft to the published layer and deletes the drafts, in one commit', async () => {
  const k = kornyezet();
  try {
    await csendben(async () => keretMezoMentes(k.f, { locale: 'hu', ut: 'savbar.szoveg', ertek: 'Sáv.', expectedVersion: await k.store.head() }));
    await csendben(async () => keretMezoMentes(k.f, { locale: 'en', ut: 'savbar.szoveg', ertek: 'Bar.', expectedVersion: await k.store.head() }));
    const r = await csendben(async () => keretKozzetesz(k.f, { nyelvek: ['hu', 'en'], expectedVersion: await k.store.head() }));
    assert.equal(r.ok, true);
    assert.deepEqual(r.ok && r.nyelvek, ['hu', 'en']);
    assert.deepEqual(k.fajl('oldal-keret.hu.json'), { v: 1, savbar: { szoveg: 'Sáv.' } });
    assert.deepEqual(k.fajl('oldal-keret.en.json'), { v: 1, savbar: { szoveg: 'Bar.' } });
    assert.equal(k.fajl('oldal-keret-draft.hu.json'), null);
    assert.equal(k.fajl('oldal-keret-draft.en.json'), null);
    assert.deepEqual(await keretOlvas(k.store, 'hu', 'publikalt'), { v: 1, savbar: { szoveg: 'Sáv.' } });
    assert.equal(k.backend.entries.at(-1)?.action, 'keret.kozzetetel');
    const ures = await csendben(async () => keretKozzetesz(k.f, { nyelvek: ['hu'], expectedVersion: await k.store.head() }));
    assert.equal(!ures.ok && ures.hiba, 'nincs_draft');
  } finally {
    k.done();
  }
});

test('KM-05 a stale head is a conflict, and nothing is written', async () => {
  const k = kornyezet();
  try {
    const regi = await k.store.head();
    await csendben(async () => keretMezoMentes(k.f, { locale: 'hu', ut: 'savbar.szoveg', ertek: 'Első.', expectedVersion: regi }));
    const r = await csendben(async () => keretMezoMentes(k.f, { locale: 'hu', ut: 'savbar.szoveg', ertek: 'Második.', expectedVersion: regi }));
    assert.equal(!r.ok && r.hiba, 'konfliktus');
    assert.deepEqual(k.fajl('oldal-keret-draft.hu.json'), { v: 1, savbar: { szoveg: 'Első.' } });
  } finally {
    k.done();
  }
});

test('KM-06 an agent may save the draft but never publish, whatever its role', async () => {
  for (const role of ['publikalo', 'admin'] as const) {
    const k = kornyezet('machine', role);
    try {
      const m = await csendben(async () => keretMezoMentes(k.f, { locale: 'hu', ut: 'savbar.szoveg', ertek: 'Sáv.', expectedVersion: await k.store.head() }));
      assert.equal(m.ok, true);
      const r = await csendben(async () => keretKozzetesz(k.f, { nyelvek: ['hu'], expectedVersion: await k.store.head() }));
      assert.equal(!r.ok && r.hiba, 'nincs_jogosultsag');
      assert.equal(!r.ok && r.uzenet, KERET_PUBLIKALAS_SZEMELYE);
      assert.equal(k.fajl('oldal-keret.hu.json'), null, 'nothing published');
      assert.ok(k.fajl('oldal-keret-draft.hu.json'), 'the draft stays');
    } finally {
      k.done();
    }
  }
});

test('KM-07 a person without content.publish cannot publish; a reader cannot save', async () => {
  const sz = kornyezet('human', 'szerkeszto');
  try {
    await csendben(async () => keretMezoMentes(sz.f, { locale: 'hu', ut: 'savbar.szoveg', ertek: 'Sáv.', expectedVersion: await sz.store.head() }));
    const r = await csendben(async () => keretKozzetesz(sz.f, { nyelvek: ['hu'], expectedVersion: await sz.store.head() }));
    assert.equal(!r.ok && r.hiba, 'nincs_jogosultsag');
  } finally {
    sz.done();
  }
  const o = kornyezet('human', 'olvaso' as Subject['editor']['role']);
  try {
    const r = await csendben(async () => keretMezoMentes(o.f, { locale: 'hu', ut: 'savbar.szoveg', ertek: 'Sáv.', expectedVersion: await o.store.head() }));
    assert.equal(r.ok, false);
    assert.equal(o.fajl('oldal-keret-draft.hu.json'), null);
  } finally {
    o.done();
  }
});

test('KM-08 an invalid stored file reads as absent, with a warning, never as a crash', async () => {
  const k = kornyezet();
  try {
    writeFileSync(join(k.gyoker, 'oldal-keret.hu.json'), '{"v":1,"telefon":"x"}');
    writeFileSync(join(k.gyoker, 'oldal-keret.en.json'), '{nem json');
    assert.equal(await csendben(() => keretOlvas(k.store, 'hu', 'publikalt')), null);
    assert.equal(await csendben(() => keretOlvas(k.store, 'en', 'publikalt')), null);
  } finally {
    k.done();
  }
});

test('KM-EN frame-save messages speak EN when lang is "en" (studio-i18n-en 5.1)', async () => {
  const k = kornyezet();
  try {
    const r = await csendben(async () =>
      keretMezoMentes({ ...k.f, lang: 'en' }, { locale: 'hu', ut: 'savbar.szoveg', ertek: null, expectedVersion: await k.store.head() }),
    );
    assert.ok(r.ok || r.hiba === 'rossz_argumentum');
    if (r.ok && r.irva === false) assert.doesNotMatch(r.uzenet, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, 'noChange not EN');
    if (r.ok && r.irva === true) assert.doesNotMatch(r.uzenet, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, 'savedToDraft not EN');
  } finally {
    k.done();
  }
  const k2 = kornyezet('machine', 'publikalo');
  try {
    const r2 = await csendben(async () =>
      keretKozzetesz({ ...k2.f, lang: 'en' }, { nyelvek: ['hu'], expectedVersion: await k2.store.head() }),
    );
    assert.equal(!r2.ok && r2.hiba, 'nincs_jogosultsag');
    assert.doesNotMatch(r2.uzenet, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, 'agentPublishRefusal not EN');
  } finally {
    k2.done();
  }
});

// `page-redirects` 2.2, design D3: the save refuses a row that could never fire; a hidden page's path is the use case.
function lap(gyoker: string, base: string, locale: string, doc: Record<string, unknown>) {
  mkdirSync(join(gyoker, 'pages'), { recursive: true });
  writeFileSync(join(gyoker, 'pages', `${base}.${locale}.json`), JSON.stringify({ path: base.replaceAll('__', '/'), ...doc }));
}

test('KM-R1 a row from a live page is refused with redirect_from_unservable and nothing is written', async () => {
  const k = kornyezet();
  try {
    const loc = defaultLocale;
    lap(k.gyoker, 'arak', loc, {});
    const r = await csendben(async () =>
      keretMezoMentes(k.f, { locale: loc, ut: 'redirects.list', ertek: [{ from: '/regi', to: '/rolunk' }, { from: '/arak', to: '/regi-helyett' }], expectedVersion: await k.store.head() }),
    );
    assert.equal(!r.ok && r.hiba, 'redirect_from_unservable');
    assert.ok(!r.ok && r.hibak?.length === 1 && r.hibak[0]!.mezo === 'redirects.list[1].from', 'names the second row');
    assert.ok(!r.ok && !r.uzenet.includes('/arak'), 'the refusal never echoes the request');
    assert.equal(k.fajl(`oldal-keret-draft.${loc}.json`), null);
  } finally {
    k.done();
  }
});

test('KM-R2 a hidden page path may be redirected; the row is saved to the draft', async () => {
  const k = kornyezet();
  try {
    const loc = defaultLocale;
    lap(k.gyoker, 'arak', loc, { publishAt: null });
    lap(k.gyoker, 'uj-arak', loc, {});
    const r = await csendben(async () => keretMezoMentes(k.f, { locale: loc, ut: 'redirects.list', ertek: [{ from: '/arak', to: '/uj-arak' }], expectedVersion: await k.store.head() }));
    assert.equal(r.ok, true);
    assert.deepEqual(k.fajl(`oldal-keret-draft.${loc}.json`), { v: 1, redirects: { list: [{ from: '/arak', to: '/uj-arak' }] } });
  } finally {
    k.done();
  }
});

test('KM-R3 a locale code, a reserved segment and a prefixed target are refused', async () => {
  const k = kornyezet();
  try {
    const loc = defaultLocale;
    const r = await csendben(async () =>
      keretMezoMentes(k.f, {
        locale: loc,
        ut: 'redirects.list',
        ertek: [{ from: `/${loc}/regi`, to: '/a' }, { from: '/studio-regi', to: '/a' }, { from: '/api', to: '/a' }, { from: '/regi', to: `/${loc}/a` }],
        expectedVersion: await k.store.head(),
      }),
    );
    assert.equal(!r.ok && r.hiba, 'redirect_from_unservable');
    assert.deepEqual(!r.ok && r.hibak?.map((h) => h.mezo), ['redirects.list[0].from', 'redirects.list[2].from', 'redirects.list[3].to']);
  } finally {
    k.done();
  }
});

test('KM-R4 published paths count only the locale and the visible pages; the shadow list names a now-live row', async () => {
  const k = kornyezet();
  try {
    const loc = defaultLocale;
    lap(k.gyoker, 'landing', loc, {});
    lap(k.gyoker, 'rolunk__csapat', loc, {});
    lap(k.gyoker, 'rejtett', loc, { publishAt: null });
    lap(k.gyoker, 'kesobb', loc, { publishAt: '2999-01-01T00:00:00Z' });
    lap(k.gyoker, 'masik', 'zz', {}); // another locale's page does not count
    const paths = await csendben(() => publishedPagePaths(k.store, loc));
    assert.deepEqual([...paths].sort(), ['/', '/rolunk/csapat']);
    const shadowed = await csendben(() => frameRedirectsShadowed(k.store, loc, { v: 1, redirects: { list: [{ from: '/rolunk/csapat', to: '/a' }, { from: '/rejtett', to: '/a' }] } }));
    assert.deepEqual(shadowed, [{ from: '/rolunk/csapat', to: '/a' }]);
  } finally {
    k.done();
  }
});

test('KM-R5 an unreadable page document counts as published, so a row from it is refused (fail closed)', async () => {
  const k = kornyezet();
  try {
    const loc = defaultLocale;
    mkdirSync(join(k.gyoker, 'pages'), { recursive: true });
    writeFileSync(join(k.gyoker, 'pages', `torott.${loc}.json`), '{ not json');
    const r = await csendben(async () => keretMezoMentes(k.f, { locale: loc, ut: 'redirects.list', ertek: [{ from: '/torott', to: '/' }], expectedVersion: await k.store.head() }));
    assert.equal(!r.ok && r.hiba, 'redirect_from_unservable');
  } finally {
    k.done();
  }
});

test('BH-17 KM-D1 discardFrameDraft deletes drafts in one commit, preserves published frames, and audits keret.draft-elvetes', async () => {
  const k = kornyezet('human', 'szerkeszto');
  try {
    writeFileSync(join(k.gyoker, 'oldal-keret.hu.json'), JSON.stringify({ v: 1, savbar: { szoveg: 'Élő sáv.' } }));
    await csendben(async () => keretMezoMentes(k.f, { locale: 'hu', ut: 'savbar.szoveg', ertek: 'Piszkozat sáv.', expectedVersion: await k.store.head() }));
    await csendben(async () => keretMezoMentes(k.f, { locale: 'en', ut: 'savbar.szoveg', ertek: 'Draft bar.', expectedVersion: await k.store.head() }));
    assert.ok(k.fajl('oldal-keret-draft.hu.json'));
    assert.ok(k.fajl('oldal-keret-draft.en.json'));

    const r = await csendben(async () => discardFrameDraft(k.f, { locales: ['hu', 'en'], expectedVersion: await k.store.head() }));
    assert.equal(r.ok, true);
    assert.deepEqual(r.ok && r.nyelvek, ['hu', 'en']);
    assert.equal(k.fajl('oldal-keret-draft.hu.json'), null);
    assert.equal(k.fajl('oldal-keret-draft.en.json'), null);
    assert.deepEqual(k.fajl('oldal-keret.hu.json'), { v: 1, savbar: { szoveg: 'Élő sáv.' } }, 'published frame stays intact');
    assert.equal(k.backend.entries.at(-1)?.action, 'keret.draft-elvetes');

    // Second discard with no remaining draft returns nincs_draft
    const r2 = await csendben(async () => discardFrameDraft(k.f, { locales: ['hu', 'en'], expectedVersion: await k.store.head() }));
    assert.equal(!r2.ok && r2.hiba, 'nincs_draft');
  } finally {
    k.done();
  }
});

test('BH-17 KM-D2 discardFrameDraft enforces content.write, CAS version, and EN copy', async () => {
  const reader = kornyezet('human', 'olvaso' as Subject['editor']['role']);
  try {
    writeFileSync(join(reader.gyoker, 'oldal-keret-draft.hu.json'), JSON.stringify({ v: 1, savbar: { szoveg: 'Sáv.' } }));
    const r = await csendben(async () => discardFrameDraft(reader.f, { locales: ['hu'], expectedVersion: await reader.store.head() }));
    assert.equal(!r.ok && r.hiba, 'nincs_jogosultsag');
    assert.ok(reader.fajl('oldal-keret-draft.hu.json'), 'draft stays when caller lacks content.write');
  } finally {
    reader.done();
  }

  const writer = kornyezet('human', 'szerkeszto');
  try {
    const stale = await writer.store.head();
    await csendben(async () => keretMezoMentes(writer.f, { locale: 'hu', ut: 'savbar.szoveg', ertek: 'Sáv.', expectedVersion: stale }));
    const conflict = await csendben(async () => discardFrameDraft(writer.f, { locales: ['hu'], expectedVersion: stale }));
    assert.equal(!conflict.ok && conflict.hiba, 'konfliktus');

    const okEn = await csendben(async () => discardFrameDraft({ ...writer.f, lang: 'en' }, { locales: ['hu'], expectedVersion: await writer.store.head() }));
    assert.equal(okEn.ok, true);
    assert.doesNotMatch(okEn.uzenet, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, 'discarded message speaks EN');

    const emptyEn = await csendben(async () => discardFrameDraft({ ...writer.f, lang: 'en' }, { locales: ['hu'], expectedVersion: await writer.store.head() }));
    assert.equal(!emptyEn.ok && emptyEn.hiba, 'nincs_draft');
    assert.doesNotMatch(emptyEn.uzenet, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, 'noDraftDiscard message speaks EN');
  } finally {
    writer.done();
  }
});
