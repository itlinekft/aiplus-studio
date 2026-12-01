import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import type { ContentStore, ContentWrite } from '../content-store/contract.ts';
import type { BlockInstance, PageDocument } from '../blocks/block-model.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import type { Subject } from './types.ts';
import { draftKulcs, lapKulcs, mentLapot, type MentesFuggosegek } from './lap-mentes.ts';
import { allowFor } from '../blocks/templates.ts';
import type { Locale } from '../../i18n/routing.ts';
import { locales } from '../../tenant/nyelvek.ts';

// ── Két nyelvű bérlőre írt állítások (hosted-tenants 1.6) ───────────────────────────────
// A nyelvi-változat gépezetét két nyelven méri; egy csak-magyar bérlőn (D12) nincs mit mérni,
// ezért ott KIHAGYVA — kimondva, nem némán zöldre hajlítva.
const ANGOL = 'en' as Locale;
const KETNYELVU = { skip: (locales as readonly string[]).includes('en') ? false : 'csak-magyar bérlő (hosted-tenants 1.6)' };

// SELFTEST — `studio-editor-fields` 3.2–3.4: az alapnyelvi mentés a többi nyelvet EGY
// commitban igazítja; a nem-alapnyelvi szerkezet-változás a szerveren is elutasítva.

const EMBER: Subject = {
  origin: 'human',
  editor: {
    id: 'ember-1',
    kind: 'human',
    email: 'a@pelda.hu',
    displayName: 'Próba',
    role: 'admin',
    status: 'active',
    tokenVersion: 1,
    secrets: [],
  },
};

const DOK = (items: { q: string; a: string; key: string }[]): PageDocument => ({
  path: 'megoldasok/proba',
  template: 'l2-solution',
  allow: [...allowFor('l2-solution')],
  blocks: [
    { id: 'faq', type: 'solution-faq', props: { items } },
    { id: 'prose', type: 'solution-prose', props: { title: 'T', paragraphs: ['P'] } },
  ],
});

const HU = () => DOK([{ q: 'K1', a: 'V1', key: 'k1' }, { q: 'K2', a: 'V2', key: 'k2' }]);
const EN = () => DOK([{ q: 'Q1', a: 'A1', key: 'k1' }, { q: 'Q2', a: 'A2', key: 'k2' }]);

const bajt = (d: PageDocument) => new TextEncoder().encode(`${JSON.stringify(d, null, 2)}\n`);

async function kornyezet() {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-igazitas-'));
  const alap = createFileStore(gyoker);
  await alap.commit(
    [
      { op: 'put', path: lapKulcs('megoldasok/proba', 'hu'), bytes: bajt(HU()) },
      { op: 'put', path: lapKulcs('megoldasok/proba', ANGOL), bytes: bajt(EN()) },
    ],
    { message: 'seed', expectedVersion: await alap.head() },
  );
  /** Számláló burok: hány commit ment, és mit írt. */
  const commitok: ContentWrite[][] = [];
  const store: ContentStore = {
    ...alap,
    read: (p) => alap.read(p),
    list: (p) => alap.list(p),
    head: () => alap.head(),
    commit: (w, o) => {
      commitok.push([...w]);
      return alap.commit(w, o);
    },
  };
  const f: MentesFuggosegek = { store, subject: EMBER, audit: { backend: createMemoryAuditBackend() } };
  return { store, f, commitok, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

/** DRAFT-FIRST, ahogy a szerkesztő látja (`page-draft-layer` D3). */
const olvas = async (store: ContentStore, locale: string): Promise<PageDocument> =>
  JSON.parse(
    new TextDecoder().decode(
      ((await store.read(draftKulcs('megoldasok/proba', locale))) ?? (await store.read(lapKulcs('megoldasok/proba', locale))))!.bytes,
    ),
  );

test('hu-n felvett kártya: EGY commit írja a hu-t és az en-t; az en-ben üres, azonos key', KETNYELVU, async () => {
  const k = await kornyezet();
  try {
    const hu = HU();
    (hu.blocks[0].props.items as unknown[]).push({ q: 'K3', a: 'V3', key: 'uj-elem' });
    const v = await mentLapot(k.f, { lap: hu, locale: 'hu', expectedVersion: await k.store.head() });
    assert.equal(v.ok, true);
    assert.ok(v.ok && v.nyelvek?.join(',') === 'hu,en', 'a válasz nem nevezi meg az igazított nyelvet');
    assert.equal(k.commitok.length, 1, 'nem EGY commit');
    assert.deepEqual(k.commitok[0].map((w) => w.path).sort(), [
      draftKulcs('megoldasok/proba', ANGOL),
      draftKulcs('megoldasok/proba', 'hu'),
    ]);
    const en = await olvas(k.store, ANGOL);
    const items = en.blocks[0].props.items as Record<string, string>[];
    assert.deepEqual(items.map((e) => e.key), ['k1', 'k2', 'uj-elem']);
    assert.deepEqual([items[2].q, items[2].a], ['', '']);
    assert.deepEqual([items[0].q, items[1].a], ['Q1', 'A2']);
  } finally {
    k.takarit();
  }
});

test('csak szöveg-változás: egyetlen dokumentum íródik, az en érintetlen', KETNYELVU, async () => {
  const k = await kornyezet();
  try {
    const enElotte = new TextDecoder().decode((await k.store.read(lapKulcs('megoldasok/proba', ANGOL)))!.bytes);
    const hu = HU();
    (hu.blocks[1].props as { title: string }).title = 'Más';
    const v = await mentLapot(k.f, { lap: hu, locale: 'hu', expectedVersion: await k.store.head() });
    assert.equal(v.ok, true);
    assert.deepEqual(k.commitok[0].map((w) => w.path), [draftKulcs('megoldasok/proba', 'hu')]);
    const enUtana = new TextDecoder().decode((await k.store.read(lapKulcs('megoldasok/proba', ANGOL)))!.bytes);
    assert.equal(enUtana, enElotte);
  } finally {
    k.takarit();
  }
});

test('ütközés: közben mozdult tár-fej ⇒ SEMMI nem íródik, egyik nyelv sem', KETNYELVU, async () => {
  const k = await kornyezet();
  try {
    const horgony = await k.store.head();
    // Valaki más közben az en-t írja.
    const masEn = EN();
    (masEn.blocks[1].props as { title: string }).title = 'Közbeírt';
    await k.store.commit([{ op: 'put', path: lapKulcs('megoldasok/proba', ANGOL), bytes: bajt(masEn) }], {
      message: 'közbe',
      expectedVersion: horgony,
    });
    const hu = HU();
    (hu.blocks[0].props.items as unknown[]).push({ q: 'K3', a: 'V3', key: 'uj-elem' });
    const v = await mentLapot(k.f, { lap: hu, locale: 'hu', expectedVersion: horgony });
    assert.equal(v.ok, false);
    assert.equal(!v.ok && v.hiba, 'konfliktus');
    assert.equal(((await olvas(k.store, 'hu')).blocks[0].props.items as unknown[]).length, 2, 'a hu mégis íródott');
    assert.equal(((await olvas(k.store, ANGOL)).blocks[0].props.items as unknown[]).length, 2, 'az en mégis íródott');
  } finally {
    k.takarit();
  }
});

test('en-mentés, ami a szerkezetet változtatná: szerkezet_zarolva a szerveren, írás nélkül', KETNYELVU, async () => {
  const k = await kornyezet();
  try {
    const en = EN();
    (en.blocks as BlockInstance[]).reverse();
    const v = await mentLapot(k.f, { lap: en, locale: ANGOL, expectedVersion: await k.store.head() });
    assert.equal(!v.ok && v.hiba, 'szerkezet_zarolva');
    assert.equal(k.commitok.length, 0);
    // A szöveg-mentés az en-en megy.
    const en2 = EN();
    (en2.blocks[1].props as { title: string }).title = 'ANGOL cím';
    assert.equal((await mentLapot(k.f, { lap: en2, locale: ANGOL, expectedVersion: await k.store.head() })).ok, true);
  } finally {
    k.takarit();
  }
});

// ── page-draft-layer: a draft-halmazon belüli paritás és a draft-first írás ──────────────

test('AC-18 en-mentés hu-DRAFT mellett: a paritás a hu DRAFTHOZ mér, a publikált hu-tól való eltérés nem blokkol', KETNYELVU, async () => {
  const k = await kornyezet();
  try {
    // A hu draftja új kártyát kap (a publikált hu-nak 2 van) — az en draft igazodik.
    const hu = HU();
    (hu.blocks[0].props.items as unknown[]).push({ q: 'K3', a: 'V3', key: 'uj-elem' });
    assert.equal((await mentLapot(k.f, { lap: hu, locale: 'hu', expectedVersion: await k.store.head() })).ok, true);
    // A fordító az en DRAFTOT tölti ki — 3 elem, a publikált hu-tól ELTÉR, a hu drafttal EGYEZIK.
    const en = await olvas(k.store, ANGOL);
    (en.blocks[0].props.items as Record<string, string>[])[2].q = 'Q3';
    const v = await mentLapot(k.f, { lap: en, locale: ANGOL, expectedVersion: await k.store.head() });
    assert.equal(v.ok, true, v.ok ? '' : `a paritás a publikált hu-hoz mért: ${v.uzenet}`);
    assert.equal(((await olvas(k.store, ANGOL)).blocks[0].props.items as Record<string, string>[])[2].q, 'Q3');
  } finally {
    k.takarit();
  }
});

test('AC-5 két egymást követő mentés, más-más blokk: a draft MINDKETTŐT tartalmazza', async () => {
  const k = await kornyezet();
  try {
    const elso = HU();
    (elso.blocks[1].props as { title: string }).title = 'Első változás';
    assert.equal((await mentLapot(k.f, { lap: elso, locale: 'hu', expectedVersion: await k.store.head() })).ok, true);
    // A második szerkesztés a szerkesztő draft-first nézetéből indul.
    const masodik = await olvas(k.store, 'hu');
    (masodik.blocks[0].props.items as Record<string, string>[])[0].a = 'Második változás';
    assert.equal((await mentLapot(k.f, { lap: masodik, locale: 'hu', expectedVersion: await k.store.head() })).ok, true);
    const vegso = await olvas(k.store, 'hu');
    assert.equal((vegso.blocks[1].props as { title: string }).title, 'Első változás', 'az első mentés elveszett');
    assert.equal((vegso.blocks[0].props.items as Record<string, string>[])[0].a, 'Második változás');
  } finally {
    k.takarit();
  }
});
