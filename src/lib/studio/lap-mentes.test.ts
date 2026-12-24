import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import { ContentStoreConflictError, ContentStoreOutcomeUnknownError, type ContentStore, type ContentVersion } from '../content-store/contract.ts';
import { failingWrites, githubInternalError } from './__fixtures__/store-host-error.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { PageOpError } from '../pages/lifecycle.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { EDITORS_KEY } from './content-scope.ts';
import type { Subject, SubjectOrigin, EditorRole } from './types.ts';
import { allowFor } from '../blocks/templates.ts';
import type { IranymutatasTabla } from '../tartalmi-iranymutatas.ts';
import type { TenantBlockType } from '../tenant-szerzodes.ts';
import { berlo } from '../../tenant/index.ts';
import type { LiveProbe } from './elo-tipusok.ts';
import {
  PUBLISH_GATES,
  draftKulcs,
  elvetDraftot,
  kotegesAlkalmaz,
  kozzeteszDraftot,
  kozzeteszEsElesit,
  lapValtozasai,
  lathatovaTeszLapot,
  lapKulcs,
  mentLapot,
  overrideList,
  publishGateRefusal,
  valaszHibabol,
  visszavonLapot,
  type MentesFuggosegek,
  type PublishGate,
} from './lap-mentes.ts';

// One tenant block type for the live-type gate's case, declared before the first read of the declarations (they are
// cached on the first call). On a template no other test of this file uses, so their allow lists stay as they are.
const GATE_TENANT_TYPE = 'tenant-publish-gate-proba';
const tenantSeat = berlo as unknown as { blockTypes?: readonly TenantBlockType[] };
tenantSeat.blockTypes = [...(tenantSeat.blockTypes ?? []), { type: GATE_TENANT_TYPE, label: 'Próba blokk', templates: ['l5-materials'] }];

// The retired subscription-lock variable (`studio-no-licence`): set on purpose to prove it changes nothing. A computed
// key, so the env gate does not count it as a read the env contract must list.
const RETIRED_LOCK_VAR = ['STUDIO', 'ELOFIZETES'].join('_');

/** ⚠ A `PageSeo` típusa `Localized`, a tárolt dokumentum sztringet visz (l. `store-page.ts`). */
const seo = (title: string) => ({ title, description: 'd' }) as unknown as PageDocument['seo'];

// SELFTEST — `studio-ui` 4.1, 4.2.
//
// A tárgy: a három művelet, és ami elválasztja őket. A legfontosabb állítás nem a
// mentés sikere, hanem hogy a GÉP-ALANY nem tud közzétenni — és nem azért, mert itt
// letiltottuk, hanem mert a képesség-tábla az `origin`-hoz köti.

const alany = (origin: SubjectOrigin, role: EditorRole = 'admin'): Subject => ({
  origin,
  editor: {
    id: origin === 'machine' ? 'agent-1' : 'ember-1',
    kind: 'human',
    email: 'a@pelda.hu',
    displayName: 'Próba Szerkesztő',
    role,
    status: 'active',
    tokenVersion: 1,
    secrets: [],
  },
});

/**
 * ⚠ A `seo` ALAPÉRTELMEZÉSBEN BENNE VAN, és ez MÉRT döntés (2026-09-26).
 *
 * A fixtúra korábban `seo` nélküli lapot tett közzé — tehát pontosan azt az állapotot
 * gyakorolta, ami élőn HTTP 500-at adott (`megoldasok/becsles`), és zölden átengedte.
 * A láthatóvá tétel SEO-kapuja óta ez öt teszten bukott; a javítás a FIXTÚRÁÉ, nem a kapué:
 * egy közzétehető lapnak van címe és leírása. Aki a hiányt AKARJA mérni, `seo: undefined`-et ad.
 */
const LAP = (felul: Partial<PageDocument> = {}): PageDocument => ({
  path: 'megoldasok/proba',
  template: 'l2-solution',
  allow: [...allowFor('l2-solution')],
  seo: seo('Próba lap'),
  blocks: [{ id: 'faq', type: 'solution-faq', props: { items: [{ q: 'K?', a: 'V.', key: 'k' }] } }],
  ...felul,
});

function kornyezet(subject: Subject = alany('human')) {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-mentes-'));
  // `publish-menu-placement`: a próba-lap a menüben áll, különben az élesítés kapuja megállítaná.
  for (const l of ['hu', 'en']) {
    writeFileSync(join(gyoker, `nav.${l}.json`), `${JSON.stringify({ entries: [{ href: '/megoldasok/proba', label: 'Próba', order: 1 }] }, null, 2)}\n`);
  }
  const store = createFileStore(gyoker);
  const backend = createMemoryAuditBackend();
  const f: MentesFuggosegek = { store, subject, audit: { backend } };
  return { gyoker, store, backend, f, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const bajt = (d: PageDocument) => new TextEncoder().encode(`${JSON.stringify(d, null, 2)}\n`);

/** Egy PUBLIKÁLT dokumentum a tárba, a mentésen kívül (a seed). */
async function publikal(store: ContentStore, lap: PageDocument, locale = 'hu') {
  await store.commit([{ op: 'put', path: lapKulcs(lap.path, locale), bytes: bajt(lap) }], { message: 'seed' });
}

const olvas = async (store: ContentStore, kulcs: string): Promise<PageDocument | null> => {
  const doc = await store.read(kulcs);
  return doc === null ? null : (JSON.parse(new TextDecoder().decode(doc.bytes)) as PageDocument);
};

// ── a kulcs ─────────────────────────────────────────────────────────────────

test('a lap-kulcs a `pages/` alá lapít, és az útvonal-trükk nem visz ki onnan', () => {
  assert.equal(lapKulcs('megoldasok/proba', 'hu'), 'pages/megoldasok__proba.hu.json');
  // ⚠ A `/` → `__` csere miatt a `..` NEM könyvtárat lép, hanem a fájlnév RÉSZE lesz.
  // A mérendő tulajdonság tehát nem az, hogy a string nem tartalmaz „/.."-t (tartalmaz),
  // hanem hogy egyetlen ÚTVONAL-SZEGMENSE sem `..`.
  const trukkos = lapKulcs('../editors', 'hu');
  assert.equal(trukkos, 'pages/..__editors.hu.json');
  assert.deepEqual(
    trukkos.split('/').filter((sz) => sz === '..'),
    [],
    'maradt könyvtárat lépő szegmens',
  );
  assert.equal(trukkos.startsWith('pages/'), true);
  assert.notEqual(trukkos, EDITORS_KEY);
});

// ── a mentés ────────────────────────────────────────────────────────────────

test('a mentés kiírja a dokumentumot, és a SZERZŐ-NYOM a tartalommal EGYÜTT megy', async () => {
  const k = kornyezet();
  try {
    const verzio = await k.store.head();
    const v = await mentLapot(k.f, { lap: LAP(), locale: 'hu', expectedVersion: verzio });
    assert.equal(v.ok, true);

    const tarolt = await olvas(k.store, 'pages-draft/megoldasok__proba.hu.json');
    assert.notEqual(tarolt, null);
    assert.equal(tarolt!.createdBy, undefined, 'a legacy dokumentum createdBy-ja kitöltődött');
    assert.equal(tarolt!.updatedBy, 'ember-1');
    assert.equal(tarolt!.blocks.length, 1, 'a tartalom nem ment ki');
  } finally {
    k.takarit();
  }
});

test('studio-no-licence: the old lock variable set, an editor saves a page draft; a reader is still refused', async () => {
  const before = process.env[RETIRED_LOCK_VAR];
  process.env[RETIRED_LOCK_VAR] = 'lejart';
  const k = kornyezet();
  const r = kornyezet(alany('human', 'olvaso'));
  try {
    const v = await mentLapot(k.f, { lap: LAP(), locale: 'hu', expectedVersion: await k.store.head() });
    assert.equal(v.ok, true, JSON.stringify(v));
    assert.notEqual(await olvas(k.store, 'pages-draft/megoldasok__proba.hu.json'), null);
    const x = await mentLapot(r.f, { lap: LAP(), locale: 'hu', expectedVersion: await r.store.head() });
    assert.equal(x.ok === false && x.hiba, 'nincs_jogosultsag');
    assert.equal(await olvas(r.store, 'pages-draft/megoldasok__proba.hu.json'), null);
  } finally {
    if (before === undefined) delete process.env[RETIRED_LOCK_VAR];
    else process.env[RETIRED_LOCK_VAR] = before;
    k.takarit();
    r.takarit();
  }
});

test('a MEGLÉVŐ createdBy változatlan marad, az updatedBy az új szerkesztő', async () => {
  const k = kornyezet();
  try {
    const v = await mentLapot(k.f, {
      lap: LAP({ createdBy: 'valaki-mas', updatedBy: 'harmadik' }),
      locale: 'hu',
      expectedVersion: await k.store.head(),
    });
    assert.equal(v.ok, true);
    const tarolt = await olvas(k.store, 'pages-draft/megoldasok__proba.hu.json');
    assert.equal(tarolt!.createdBy, 'valaki-mas', 'a létrehozó megváltozott');
    assert.equal(tarolt!.updatedBy, 'ember-1');
  } finally {
    k.takarit();
  }
});

test('⚠ a GÉP-ALANY MENTHET — az ajtón át érkező tartalom-írás megy', async () => {
  const k = kornyezet(alany('machine'));
  try {
    const v = await mentLapot(k.f, { lap: LAP(), locale: 'hu', expectedVersion: await k.store.head() });
    assert.equal(v.ok, true);
    assert.equal((await olvas(k.store, 'pages-draft/megoldasok__proba.hu.json'))!.updatedBy, 'agent-1');
  } finally {
    k.takarit();
  }
});

// ⚠⚠ ÁTÍRVA 2026-09-26 (`studio-destructive-ops` D1), NEM TÖRÖLVE. Korábban azt mérte, hogy a
// gép-alany a TÁBLÁN akad el. A korlát a MŰVELET szintjére költözött, tehát a mérés is oda megy:
// a gép-alany terv NÉLKÜL továbbra sem megy át, és a napló továbbra sem kap bejegyzést.
test('⚠⚠ a GÉP-ALANY TERV NÉLKÜL nem tesz láthatóvá és nem von vissza — és nem is naplóz', async () => {
  const k = kornyezet(alany('machine'));
  try {
    for (const [nev, fn] of [
      ['láthatóvá tétel', lathatovaTeszLapot],
      ['visszavonás', visszavonLapot],
    ] as const) {
      const v = await fn(k.f, { page: 'megoldasok/proba' });
      assert.equal(v.ok, false, `${nev}: átment`);
      // ⚠ `nem_tamogatott`, NEM `nincs_jogosultsag`: a hívó következő lépése TERV, nem más
      // alany. A `nincs_jogosultsag` arra tanítaná az agentet, hogy adja fel.
      assert.equal(v.ok === false && v.hiba, 'nem_tamogatott', `${nev}: rossz hibakód`);
      assert.match(v.ok === false ? v.uzenet : '', /tervAzonosito|terv/i, `${nev}: az üzenet nem mondja meg a teendőt`);
    }
    // ⚠ És a napló EGY bejegyzést sem kapott: a művelet el sem indult.
    assert.equal(k.backend.entries.length, 0, 'a megerősítetlen művelet naplóbejegyzést hagyott');
  } finally {
    k.takarit();
  }
});

test('⚠ a GÉP-ALANY TERV-AZONOSÍTÓVAL viszont átmegy — ez a kétfázisú út értelme', async () => {
  const k = kornyezet(alany('machine'));
  try {
    await publikal(k.store, LAP({ publishAt: null }));
    const v = await lathatovaTeszLapot(k.f, { page: 'megoldasok/proba', tervAzonosito: 'sha256:proba' });
    assert.equal(v.ok, true, v.ok ? '' : v.uzenet);
  } finally {
    k.takarit();
  }
});

test('⚠ az EMBER-alany közzétehet — a különbség az origin, nem a szerepkör', async () => {
  const k = kornyezet(alany('human'));
  try {
    await publikal(k.store, LAP({ publishAt: null }));
    const v = await lathatovaTeszLapot(k.f, { page: 'megoldasok/proba' });
    assert.equal(v.ok, true, v.ok === false ? v.uzenet : '');
  } finally {
    k.takarit();
  }
});

// ── a CAS ───────────────────────────────────────────────────────────────────

test('⚠ az ELAVULT horgony konfliktus, nem néma felülírás', async () => {
  const k = kornyezet();
  try {
    const regi = await k.store.head();
    // Valaki más ír a tárba — a fej elmozdul.
    await k.store.commit(
      [{ op: 'put', path: 'pages/megoldasok__proba.hu.json', bytes: new TextEncoder().encode('{}') }],
      { message: 'idegen írás' },
    );

    const v = await mentLapot(k.f, { lap: LAP(), locale: 'hu', expectedVersion: regi });
    assert.equal(v.ok, false);
    assert.equal(v.ok === false && v.hiba, 'konfliktus');
    assert.match(v.ok === false ? v.uzenet : '', /Olvasd újra/);
  } finally {
    k.takarit();
  }
});

// ── sosem dob ───────────────────────────────────────────────────────────────

test('⚠ a DOBÓ tár nevesített hibává szelídül — a hívó nem kap kivételt', async () => {
  const k = kornyezet();
  try {
    const dobo: ContentStore = {
      ...k.store,
      commit: async () => {
        throw new Error('a tár elszállt');
      },
    };
    const v = await mentLapot({ ...k.f, store: dobo }, {
      lap: LAP(),
      locale: 'hu',
      expectedVersion: await k.store.head(),
    });
    assert.equal(v.ok, false);
    assert.equal(v.ok === false && v.hiba, 'mentes_sikertelen');
    assert.match(v.ok === false ? v.uzenet : '', /a tár elszállt/);
  } finally {
    k.takarit();
  }
});

test('a konfliktus-hiba akkor is konfliktus, ha a tár dobja', async () => {
  const k = kornyezet();
  try {
    const dobo: ContentStore = {
      ...k.store,
      commit: async () => {
        throw new ContentStoreConflictError(['pages/megoldasok__proba.hu.json']);
      },
    };
    const v = await mentLapot({ ...k.f, store: dobo }, {
      lap: LAP(),
      locale: 'hu',
      expectedVersion: await k.store.head(),
    });
    assert.equal(v.ok === false && v.hiba, 'konfliktus');
  } finally {
    k.takarit();
  }
});

// ── a napló ─────────────────────────────────────────────────────────────────

test('a sikeres mentés pending + ok bejegyzést hagy, SZÁRMAZTATOTT eredettel', async () => {
  const k = kornyezet(alany('machine'));
  try {
    await mentLapot(k.f, { lap: LAP(), locale: 'hu', expectedVersion: await k.store.head() });
    const e = k.backend.entries;
    assert.equal(e.length, 2);
    assert.deepEqual(
      e.map((x) => x.outcome),
      ['pending', 'ok'],
    );
    // ⚠ Az eredet a SUBJECT-ből jön, nem paraméterből — egy agent nem írhatja emberire.
    assert.ok(e.every((x) => x.origin === 'machine'));
    assert.ok(e.every((x) => x.action === 'lap.mentes'));
    assert.ok(e.every((x) => x.resource === 'pages-draft/megoldasok__proba.hu.json'));
  } finally {
    k.takarit();
  }
});

test('a BUKOTT mentés `failed` kimenetet naplóz, és a hiba nem vész el', async () => {
  const k = kornyezet();
  try {
    const dobo: ContentStore = {
      ...k.store,
      commit: async () => {
        throw new Error('bumm');
      },
    };
    const v = await mentLapot({ ...k.f, store: dobo }, {
      lap: LAP(),
      locale: 'hu',
      expectedVersion: await k.store.head(),
    });
    assert.equal(v.ok, false);
    assert.deepEqual(
      k.backend.entries.map((x) => x.outcome),
      ['pending', 'failed'],
    );
  } finally {
    k.takarit();
  }
});

// ══════════════════════════════════════════════════════════════════════════
// page-draft-layer — a draft-műveletek
// ══════════════════════════════════════════════════════════════════════════

const PUB = 'pages/megoldasok__proba.hu.json';
const DRAFT = 'pages-draft/megoldasok__proba.hu.json';
const nyers = async (store: ContentStore, kulcs: string) => {
  const d = await store.read(kulcs);
  return d === null ? null : new TextDecoder().decode(d.bytes);
};
const szoveg = (valasz: string) => LAP({ blocks: [{ id: 'faq', type: 'solution-faq', props: { items: [{ q: 'K?', a: valasz, key: 'k' }] } }] });

test('AC-2 a mentés a DRAFTBA ír; a publikált BÁJTRA változatlan', async () => {
  const k = kornyezet();
  try {
    await publikal(k.store, szoveg('Élő.'));
    const elotte = await nyers(k.store, PUB);
    const v = await mentLapot(k.f, { lap: szoveg('Új.'), locale: 'hu', expectedVersion: await k.store.head() });
    assert.equal(v.ok, true);
    assert.equal(await nyers(k.store, PUB), elotte, 'a mentés a publikáltat írta');
    assert.match((await nyers(k.store, DRAFT)) ?? '', /Új\./);
    assert.equal(draftKulcs('megoldasok/proba', 'hu'), DRAFT);
  } finally {
    k.takarit();
  }
});

test('AC-10 a gép-alany mentése a draftba kerül, és a válasz ezt KIMONDJA', async () => {
  const k = kornyezet(alany('machine'));
  try {
    await publikal(k.store, szoveg('Élő.'));
    const v = await mentLapot(k.f, { lap: szoveg('Agent írta.'), locale: 'hu', expectedVersion: await k.store.head() });
    assert.equal(v.ok && v.draft, true, 'a válasz nem jelzi a draftot');
    assert.match(v.ok ? (v.uzenet ?? '') : '', /mentve a piszkozatba/);
    assert.match(v.ok ? (v.uzenet ?? '') : '', /a piszkozatot a Publikálás… viszi ki, a szerkesztő igenje után/);
    // ⚠ A régi mondat hamis az ajtó 1.6.0 óta (kétfázisú `kozzetetel()`), és az agentet félrevitte.
    assert.doesNotMatch(v.ok ? (v.uzenet ?? '') : '', /emberi lépés/);
    assert.match((await nyers(k.store, PUB)) ?? '', /Élő\./);
  } finally {
    k.takarit();
  }
});

test('2.1 a SEO-mező is a draftba megy — a publikált seo változatlan', async () => {
  const k = kornyezet();
  try {
    await publikal(k.store, LAP({ seo: seo('Régi cím') }));
    const v = await mentLapot(k.f, {
      lap: LAP({ seo: seo('Új cím') }),
      locale: 'hu',
      expectedVersion: await k.store.head(),
    });
    assert.equal(v.ok, true);
    assert.equal((await olvas(k.store, PUB))!.seo?.title, 'Régi cím');
    assert.equal((await olvas(k.store, DRAFT))!.seo?.title, 'Új cím');
  } finally {
    k.takarit();
  }
});

test('AC-17 az ÉRVÉNYTELEN dokumentum nem íródik ki draftként, és a hiba megnevezi az okot', async () => {
  const k = kornyezet();
  try {
    const rossz = LAP({ blocks: [{ id: 'x', type: 'nincs-ilyen-blokk', props: {} }] as PageDocument['blocks'] });
    const v = await mentLapot(k.f, { lap: rossz, locale: 'hu', expectedVersion: await k.store.head() });
    assert.equal(v.ok === false && v.hiba, 'mentes_sikertelen');
    assert.match(v.ok === false ? v.uzenet : '', /nincs-ilyen-blokk/);
    assert.equal(await nyers(k.store, DRAFT), null, 'az érvénytelen draft kiíródott');
  } finally {
    k.takarit();
  }
});

test('AC-8 a közzététel: a publikált a draft tartalmát kapja, a draft megszűnik, EGY commitban', async () => {
  const k = kornyezet();
  try {
    await publikal(k.store, szoveg('Élő.'));
    await mentLapot(k.f, { lap: szoveg('Közzéteendő.'), locale: 'hu', expectedVersion: await k.store.head() });
    let commitok = 0;
    const szamlalo: ContentStore = { ...k.store, commit: (w, o) => ((commitok += 1), k.store.commit(w, o)) };
    const v = await kozzeteszDraftot({ ...k.f, store: szamlalo }, { page: 'megoldasok/proba', expectedVersion: await k.store.head() });
    assert.equal(v.ok, true, v.ok ? '' : v.uzenet);
    assert.equal(commitok, 1, 'nem egy commit');
    assert.match((await nyers(k.store, PUB)) ?? '', /Közzéteendő\./);
    assert.equal(await nyers(k.store, DRAFT), null, 'a draft megmaradt');
    assert.deepEqual(v.ok ? v.nyelvek : [], ['hu']);
  } finally {
    k.takarit();
  }
});

test('6.1 the content-store commit messages stay Hungarian byte for byte (a log trail, design D7), in either UI language', async () => {
  for (const lang of ['hu', 'en'] as const) {
    const k = kornyezet();
    try {
      const uzenetek: string[] = [];
      const kem: ContentStore = { ...k.store, commit: (w, o) => (uzenetek.push(o.message), k.store.commit(w, o)) };
      const f = { ...k.f, store: kem, lang };
      await publikal(k.store, szoveg('Élő.'));
      assert.equal((await mentLapot(f, { lap: szoveg('Egy.'), locale: 'hu', expectedVersion: await k.store.head() })).ok, true);
      assert.equal((await kozzeteszDraftot(f, { page: 'megoldasok/proba', expectedVersion: await k.store.head() })).ok, true);
      assert.equal((await mentLapot(f, { lap: szoveg('Kettő.'), locale: 'hu', expectedVersion: await k.store.head() })).ok, true);
      assert.equal((await elvetDraftot(f, { page: 'megoldasok/proba', expectedVersion: await k.store.head() })).ok, true);
      assert.deepEqual(uzenetek, [
        'studio: megoldasok/proba (hu) mentve a draftba',
        'studio: draft KÖZZÉTÉVE — megoldasok/proba (hu)',
        'studio: megoldasok/proba (hu) mentve a draftba',
        'studio: draft ELVETVE — megoldasok/proba (hu)',
      ], lang);
    } finally {
      k.takarit();
    }
  }
});

test('D5 a közzététel a PUBLIKÁLT `publishAt`-ját tartja — a draft nem vonja vissza a lapot', async () => {
  const k = kornyezet();
  try {
    // A draft egy VISSZAVONT állapotból készült, azóta a lap láthatóvá vált.
    // (the go-live comes first: with a draft waiting it is refused, `golive-waits-for-draft`)
    await publikal(k.store, LAP({ publishAt: null }));
    assert.equal((await lathatovaTeszLapot(k.f, { page: 'megoldasok/proba' })).ok, true);
    await mentLapot(k.f, { lap: LAP({ publishAt: null }), locale: 'hu', expectedVersion: await k.store.head() });
    assert.equal((await kozzeteszDraftot(k.f, { page: 'megoldasok/proba', expectedVersion: await k.store.head() })).ok, true);
    assert.equal('publishAt' in (await olvas(k.store, PUB))!, false, 'a közzététel visszavonta a lapot');
  } finally {
    k.takarit();
  }
});

test('SD-20 kereso-konzol D9: a broken site-wide JSON-LD node warns after the publish and never blocks it; a failing check is ignored', async () => {
  const k = kornyezet();
  try {
    const rosszCeg = {
      '@context': 'https://schema.org',
      '@type': ['Organization', 'LocalBusiness'],
      name: 'Példa Kft.',
      url: 'https://pelda.hu',
      address: { '@type': 'PostalAddress', streetAddress: 'Kitalált utca 1.', addressLocality: 'Budapest', addressCountry: 'HU' },
    };
    await mentLapot(k.f, { lap: szoveg('Közzéteendő.'), locale: 'hu', expectedVersion: await k.store.head() });
    const v = await kozzeteszDraftot({ ...k.f, jsonLdKornyezet: async () => [{ hol: 'oldal', node: rosszCeg }] }, { page: 'megoldasok/proba', expectedVersion: await k.store.head() });
    assert.equal(v.ok, true, v.ok ? '' : v.uzenet);
    assert.match(v.ok ? (v.uzenet ?? '') : '', /rejtett adatokban 1 hibát/);
    assert.deepEqual(v.ok ? v.jsonLdFigyelmeztetesek : [], ['Organization+LocalBusiness (oldal) address.postalCode: Hiányzik a cím része: postalCode.']);
    assert.match((await nyers(k.store, PUB)) ?? '', /Közzéteendő\./);

    await mentLapot(k.f, { lap: szoveg('Másodszor.'), locale: 'hu', expectedVersion: await k.store.head() });
    const hibas = await kozzeteszDraftot(
      { ...k.f, jsonLdKornyezet: async () => { throw new Error('nincs cégadat'); } },
      { page: 'megoldasok/proba', expectedVersion: await k.store.head() },
    );
    assert.equal(hibas.ok, true);
    assert.equal(hibas.ok ? hibas.jsonLdFigyelmeztetesek : 'x', undefined);
  } finally {
    k.takarit();
  }
});

test('SZÖVEGKAPU a publikált lapon MÁR meglévő hiba hátralék, nem akasztja meg a közzétételt', async () => {
  const k = kornyezet();
  try {
    const hatralek = 'Ha Önnek is ismerős, írjon.';
    await publikal(k.store, LAP({ blocks: [{ id: 'faq', type: 'solution-faq', props: { items: [{ q: hatralek, a: 'Élő.', key: 'k' }] } }] }));
    await mentLapot(k.f, { lap: LAP({ blocks: [{ id: 'faq', type: 'solution-faq', props: { items: [{ q: hatralek, a: 'Új válasz.', key: 'k' }] } }] }), locale: 'hu', expectedVersion: await k.store.head() });
    const v = await kozzeteszDraftot(k.f, { page: 'megoldasok/proba', expectedVersion: await k.store.head() });
    assert.equal(v.ok, true, v.ok ? '' : v.uzenet);
  } finally {
    k.takarit();
  }
});

test('AC-16 visibility of a page with a draft: go-live is refused, withdraw runs; neither writes the draft', async () => {
  const k = kornyezet();
  try {
    await publikal(k.store, LAP({ publishAt: null }));
    await mentLapot(k.f, { lap: szoveg('Draft.'), locale: 'hu', expectedVersion: await k.store.head() });
    const draftElotte = await nyers(k.store, DRAFT);
    const pubElotte = await nyers(k.store, PUB);
    const v = await lathatovaTeszLapot(k.f, { page: 'megoldasok/proba' });
    assert.equal(v.ok, false);
    assert.match(!v.ok ? v.uzenet : '', /Publikálás…/);
    assert.equal(await nyers(k.store, PUB), pubElotte, 'the refused go-live wrote the published document');
    assert.equal(await nyers(k.store, DRAFT), draftElotte);
    assert.equal((await visszavonLapot(k.f, { page: 'megoldasok/proba' })).ok, true);
    assert.equal(await nyers(k.store, DRAFT), draftElotte, 'a visszavonás a draftot is írta');
  } finally {
    k.takarit();
  }
});

test('2.3 az elvetés törli a draftot; a publikált változatlan', async () => {
  const k = kornyezet();
  try {
    await publikal(k.store, szoveg('Élő.'));
    const elotte = await nyers(k.store, PUB);
    await mentLapot(k.f, { lap: szoveg('Eldobandó.'), locale: 'hu', expectedVersion: await k.store.head() });
    const v = await elvetDraftot(k.f, { page: 'megoldasok/proba', expectedVersion: await k.store.head() });
    assert.equal(v.ok, true);
    assert.equal(await nyers(k.store, DRAFT), null);
    assert.equal(await nyers(k.store, PUB), elotte);
    const ujra = await elvetDraftot(k.f, { page: 'megoldasok/proba', expectedVersion: await k.store.head() });
    assert.equal(ujra.ok === false && ujra.hiba, 'nincs_draft');
  } finally {
    k.takarit();
  }
});

// ⚠⚠ ÁTÍRVA 2026-09-26: a hibakód `nincs_jogosultsag` → `nem_tamogatott`, mert a korlát a
// táblából a műveletbe költözött. A VÉDETT TULAJDONSÁG VÁLTOZATLAN: a gép-alany terv nélkül
// egyik draft-műveletet sem hajtja végre, és egyik dokumentum sem változik.
// ⚠ Az ELVETÉS azért van itt, mert a `MACHINE_DENIED` kiürítése CSENDBEN kinyitotta volna —
// a tulajdonos nem kérte az ajtóra, és amit elvisz, az a szerkesztő mentett munkája.
test('AC-11 ⚠⚠ a GÉP-ALANY TERV NÉLKÜL nem tesz közzé és nem vet el draftot — és egyik dokumentum sem változik', async () => {
  const k = kornyezet(alany('machine'));
  try {
    await publikal(k.store, szoveg('Élő.'));
    await mentLapot(k.f, { lap: szoveg('Agent draftja.'), locale: 'hu', expectedVersion: await k.store.head() });
    const [pub, draft] = [await nyers(k.store, PUB), await nyers(k.store, DRAFT)];
    for (const [nev, fn] of [
      ['közzététel', kozzeteszDraftot],
      ['elvetés', elvetDraftot],
    ] as const) {
      const v = await fn(k.f, { page: 'megoldasok/proba', expectedVersion: await k.store.head() });
      assert.equal(v.ok === false && v.hiba, 'nem_tamogatott', `${nev}: a gép-alany átment`);
    }
    assert.equal(await nyers(k.store, PUB), pub);
    assert.equal(await nyers(k.store, DRAFT), draft);
  } finally {
    k.takarit();
  }
});

test('AC-9 elavult horgonnyal a közzététel NÉV SZERINT bukik, újraolvasást kérve, írás nélkül', async () => {
  const k = kornyezet();
  try {
    await publikal(k.store, szoveg('Élő.'));
    await mentLapot(k.f, { lap: szoveg('Draft.'), locale: 'hu', expectedVersion: await k.store.head() });
    const regi = await k.store.head();
    await k.store.commit([{ op: 'put', path: 'pages/mas.hu.json', bytes: bajt(LAP({ path: 'mas' })) }], { message: 'idegen' });
    const v = await kozzeteszDraftot(k.f, { page: 'megoldasok/proba', expectedVersion: regi });
    assert.equal(v.ok === false && v.hiba, 'konfliktus');
    assert.match(v.ok === false ? v.uzenet : '', /Olvasd újra/);
    assert.match((await nyers(k.store, PUB)) ?? '', /Élő\./);
  } finally {
    k.takarit();
  }
});

test('D7 a változáslista a draftos nyelvekre a `diffPage` sorait adja', async () => {
  const k = kornyezet();
  try {
    await publikal(k.store, szoveg('Élő.'));
    await mentLapot(k.f, { lap: szoveg('Új.'), locale: 'hu', expectedVersion: await k.store.head() });
    const v = await lapValtozasai(k.f, { page: 'megoldasok/proba' });
    assert.equal(v.ok, true);
    assert.deepEqual(
      v.ok ? v.sorok.map((r) => [r.nyelv, r.blokk, r.mezo, r.uj]) : [],
      [['hu', 'faq', 'props.items[k].a', 'Új.']], // keyed fixture: lap-diff addresses an item by its key
    );
  } finally {
    k.takarit();
  }
});

// ── SEO-KAPU A DRAFT-KÖZZÉTÉTELEN ───────────────────────────────────────────
//
// A `lifecycle.ts` kapuja a LÁTHATÓVÁ TÉTELT fogja meg. Ez a másik út: egy MÁR látható
// lap draftjának közzététele is tartalmat tesz ki — ha abból hiányzik a `seo`, a nyilvános
// lap HTTP 500-ra vált (MÉRVE élőn 2026-09-26: `megoldasok/becsles`).

test('SEO-kapu: LÁTHATÓ lap seo NÉLKÜLI draftja nem tehető közzé, és SEMMI nem íródik', async () => {
  const k = kornyezet();
  try {
    await publikal(k.store, LAP()); // látható lap, seo-val
    await mentLapot(k.f, { lap: LAP({ seo: undefined }), locale: 'hu', expectedVersion: await k.store.head() });
    const elotte = await nyers(k.store, PUB);

    const v = await kozzeteszDraftot(k.f, { page: 'megoldasok/proba', expectedVersion: await k.store.head() });

    assert.equal(v.ok, false, 'a seo nélküli draft közzététele ÁTMENT');
    assert.equal(v.ok ? '' : v.hiba, 'nem_tamogatott');
    assert.match(v.ok ? '' : v.uzenet, /SEO-mezői hiányoznak/);
    // ⚠ Az elutasítás nem lehet FÉLIG megtett: a publikált bájtra áll, a draft megmarad.
    assert.equal(await nyers(k.store, PUB), elotte, 'a publikált dokumentum megváltozott');
    assert.notEqual(await nyers(k.store, DRAFT), null, 'a draft eltűnt egy BUKOTT közzététel után');
  } finally {
    k.takarit();
  }
});

test('SEO-kapu: NEM látható lap draftja seo nélkül is közzétehető — ott a láthatóvá tétel a kapu', async () => {
  const k = kornyezet();
  try {
    await publikal(k.store, LAP({ publishAt: null })); // visszavont: a látogató nem látja
    await mentLapot(k.f, {
      lap: LAP({ seo: undefined, publishAt: null }),
      locale: 'hu',
      expectedVersion: await k.store.head(),
    });
    const v = await kozzeteszDraftot(k.f, { page: 'megoldasok/proba', expectedVersion: await k.store.head() });
    assert.equal(v.ok, true, v.ok ? '' : v.uzenet);
  } finally {
    k.takarit();
  }
});

// ── A SIKER-ÜZENET A SZERKESZTŐNEK SZÓL — éjszakai E2E, 2026-09-27 ────────────
// A sáv a commit-üzenetet írta ki („studio: lap KÖZZÉTÉVE — …"), a régi, félrevezető szóval.
test('ÜZ az Élesítés és az Elrejtés sikere MONDAT a mai gombnévvel, nem a commit-üzenet', async () => {
  const k = kornyezet();
  try {
    await publikal(k.store, LAP({ publishAt: null }));
    const el = await lathatovaTeszLapot(k.f, { page: 'megoldasok/proba' });
    assert.equal(el.ok, true);
    const elU = el.ok ? (el.uzenet ?? '') : '';
    assert.match(elU, /^Élesítve \(hu\)\. /, `az Élesítés sikere: ${elU}`);
    const rejt = await visszavonLapot(k.f, { page: 'megoldasok/proba' });
    const rejtU = rejt.ok ? (rejt.uzenet ?? '') : '';
    assert.match(rejtU, /^Elrejtve \(hu\)\. /, `az Elrejtés sikere: ${rejtU}`);
    for (const u of [elU, rejtU]) assert.doesNotMatch(u, /studio:|KÖZZÉTÉVE|VISSZAVONVA/, `commit-üzenet szivárgott: ${u}`);
  } finally {
    k.takarit();
  }
});

// ── KULCS-KAPU — `check:lap-szerkezet` H2 on the publish path (2026-11-01) ────
// Nine duplicate item keys, written into drafts by a script, went live through publishing and would have failed the
// next rollout's gate. Both publish write-builders now run the gate's own measurer (`tomb-kulcsok.ts`).

const ketElem = (k1: string | undefined, k2: string | undefined) =>
  LAP({
    blocks: [
      {
        id: 'faq',
        type: 'solution-faq',
        props: { items: [{ q: 'K1?', a: 'V1.', ...(k1 ? { key: k1 } : {}) }, { q: 'K2?', a: 'V2.', ...(k2 ? { key: k2 } : {}) }] },
      },
    ],
  });

for (const [eset, lap, minta] of [
  ['ismétlődő kulcs', ketElem('a', 'a'), /faq\.items\[1\]: a „a” kulcs ismétlődik/],
  ['hiányzó kulcs', ketElem('a', undefined), /faq\.items\[1\]: nincs „key”/],
] as const) {
  for (const [ut, fut] of [
    ['Publikálás', (f: MentesFuggosegek, v: ContentVersion) => kozzeteszDraftot(f, { page: 'megoldasok/proba', expectedVersion: v })],
    ['Publikálás + élesítés', (f: MentesFuggosegek, v: ContentVersion) => kozzeteszEsElesit(f, { page: 'megoldasok/proba', expectedVersion: v })],
  ] as const) {
    test(`KULCS-KAPU ${ut}: ${eset} a draftban — elutasítva, a publikált és a draft bájtra változatlan`, async () => {
      const k = kornyezet();
      try {
        await publikal(k.store, LAP());
        await mentLapot(k.f, { lap, locale: 'hu', expectedVersion: await k.store.head() });
        const pub = await nyers(k.store, PUB);
        const draft = await nyers(k.store, DRAFT);
        const v = await fut(k.f, await k.store.head());
        assert.equal(v.ok, false, `${eset}: a közzététel ÁTMENT`);
        assert.equal(v.ok ? '' : v.hiba, 'nem_tamogatott');
        assert.match(v.ok ? '' : v.uzenet, minta);
        assert.equal(await nyers(k.store, PUB), pub, 'a publikált megváltozott');
        assert.equal(await nyers(k.store, DRAFT), draft, 'a draft megváltozott');
      } finally {
        k.takarit();
      }
    });
  }
}

test('KULCS-KAPU egyedi kulcsokkal a közzététel átmegy', async () => {
  const k = kornyezet();
  try {
    await publikal(k.store, LAP());
    await mentLapot(k.f, { lap: ketElem('a', 'b'), locale: 'hu', expectedVersion: await k.store.head() });
    const v = await kozzeteszDraftot(k.f, { page: 'megoldasok/proba', expectedVersion: await k.store.head() });
    assert.equal(v.ok, true, v.ok ? '' : v.uzenet);
  } finally {
    k.takarit();
  }
});

// ── publish-override ────────────────────────────────────────────────

const HELYORZOS = () =>
  LAP({ blocks: [{ id: 'faq', type: 'solution-faq', props: { items: [{ q: 'K?', a: '[KITÖLTENDŐ: válasz]', key: 'k' }] } }] });

test('PO-01 the placeholder refusal names its gate; the person overrides it and the audit row says so', async () => {
  const k = kornyezet();
  try {
    await mentLapot(k.f, { lap: HELYORZOS(), locale: 'hu', expectedVersion: await k.store.head() });
    const v = await kozzeteszDraftot(k.f, { page: 'megoldasok/proba', expectedVersion: await k.store.head() });
    assert.equal(v.ok, false);
    assert.equal(!v.ok && 'overridable' in v ? v.overridable : null, 'placeholder');
    const w = await kozzeteszDraftot(k.f, { page: 'megoldasok/proba', expectedVersion: await k.store.head(), override: ['placeholder'] });
    assert.equal(w.ok, true, JSON.stringify(w));
    assert.notEqual(await olvas(k.store, lapKulcs('megoldasok/proba', 'hu')), null);
    assert.ok(k.backend.entries.some((e) => e.action === 'lap.draft-kozzetetel.override:placeholder' && e.outcome === 'ok'));
  } finally {
    k.takarit();
  }
});

test('PO-02 a machine subject cannot override, even with a plan id; nothing is written', async () => {
  const k = kornyezet(alany('machine'));
  try {
    await mentLapot(k.f, { lap: HELYORZOS(), locale: 'hu', expectedVersion: await k.store.head() });
    const v = await kozzeteszDraftot(k.f, {
      page: 'megoldasok/proba',
      expectedVersion: await k.store.head(),
      tervAzonosito: 'sha256:proba',
      override: ['placeholder'],
    });
    assert.equal(v.ok, false);
    assert.equal(!v.ok ? v.hiba : null, 'nincs_jogosultsag');
    assert.equal(await olvas(k.store, lapKulcs('megoldasok/proba', 'hu')), null);
  } finally {
    k.takarit();
  }
});

test('PO-03 only the two listed gates can be overridden; anything else is dropped', () => {
  assert.deepEqual(overrideList(['privacy', 'guidance', 'seo', 'placeholder', 'x']), ['placeholder', 'privacy']);
  assert.deepEqual(overrideList('placeholder'), []);
  assert.deepEqual(overrideList(undefined), []);
});

// ── `selfhost-design-handover-fixes` 1.5: a failed store write reaches the person as a catalogue sentence ──

test('RD-1 a page save and publish show the store sentence, never GitHub’s English text', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const k = kornyezet();
  try {
    const save = await mentLapot({ ...k.f, store: failingWrites(k.store, githubInternalError()) }, { lap: LAP(), locale: 'hu', expectedVersion: await k.store.head() });
    assert.deepEqual(save, { ok: false, hiba: 'mentes_sikertelen', uzenet: resolveCopy('studio.save.storeFailed', null, 'hu') });

    await mentLapot(k.f, { lap: LAP(), locale: 'hu', expectedVersion: await k.store.head() });
    const unknown = failingWrites(k.store, new ContentStoreOutcomeUnknownError());
    const publish = await kozzeteszDraftot({ ...k.f, store: unknown }, { page: 'megoldasok/proba', expectedVersion: await k.store.head() });
    assert.deepEqual(publish, { ok: false, hiba: 'mentes_sikertelen', uzenet: resolveCopy('studio.save.storeOutcomeUnknown', null, 'hu') });
  } finally {
    k.takarit();
  }
});

test('RD-1 the batch and the change list answer in the editor’s language too', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const k = kornyezet();
  try {
    await publikal(k.store, LAP());
    const sentence = resolveCopy('studio.save.storeFailed', null, 'en');
    const batch = await kotegesAlkalmaz(
      { ...k.f, lang: 'en', store: failingWrites(k.store, githubInternalError()) },
      { fajta: 'visszavonas', lapok: ['megoldasok/proba'], horgony: (await k.store.head()).oid, tervAzonosito: 'terv-1' },
    );
    assert.deepEqual(batch, { ok: false, hiba: 'mentes_sikertelen', uzenet: sentence });
    const unreadable: ContentStore = { ...k.store, read: () => Promise.reject(githubInternalError()) };
    assert.deepEqual(await lapValtozasai({ store: unreadable, lang: 'en' }, { page: 'megoldasok/proba' }), { ok: false, hiba: 'mentes_sikertelen', uzenet: sentence });
  } finally {
    k.takarit();
  }
});

test('RD-1 a planner’s refusal and a conflict keep their own sentences', () => {
  assert.deepEqual(valaszHibabol(new PageOpError('[page] nincs ilyen lap')), { ok: false, hiba: 'nem_tamogatott', uzenet: 'nincs ilyen lap' });
  assert.deepEqual(valaszHibabol(new ContentStoreConflictError(['pages/a.hu.json'])), {
    ok: false,
    hiba: 'konfliktus',
    uzenet: resolveCopy('studio.save.conflict', { utak: 'pages/a.hu.json' }, 'hu'),
  });
});

// ── `site-second-language-guided` 5.1: the publish gate set as one function ─────────────────────
// The two doors call `publishGateRefusal`; here each gate is met directly, on a document that was never published.

const GATE_PAGE = 'megoldasok/proba';
const explainer = (props: Record<string, unknown>): PageDocument => ({
  path: 'kapcsolat',
  template: 'l5-explainer',
  allow: [...allowFor('l5-explainer')],
  seo: seo('Kapcsolat'),
  header: { title: 'Kapcsolat' },
  blocks: [{ id: 'contact', type: 'contact-section', props: { heading: 'Kapcsolat', ...props } }],
});
const faqWith = (a: string) => LAP({ blocks: [{ id: 'faq', type: 'solution-faq', props: { items: [{ q: 'K?', a, key: 'k' }] } }] });
/** A live build that has none of the asked types; nothing reaches the network. */
const emptyLiveBuild = (): LiveProbe => ({
  memo: new Map(),
  fetchImpl: (async () => Response.json({ schema: 1, present: [] })) as typeof fetch,
});
const LIMITS: IranymutatasTabla = { blokkok: { 'solution-faq': { 'items/*/a': { maxKarakter: 10, forras: 'invented' } } } };

type GateCase = {
  gate: Exclude<PublishGate, 'stored-document'>;
  doc: PageDocument;
  findings: unknown;
  overridable?: true;
  opts?: Parameters<typeof publishGateRefusal>[5];
};
const GATE_CASES: GateCase[] = [
  {
    gate: 'live-block-types',
    doc: {
      path: 'anyagok',
      template: 'l5-materials',
      allow: [...allowFor('l5-materials'), GATE_TENANT_TYPE],
      seo: seo('Anyagok'),
      blocks: [{ id: 't0', type: GATE_TENANT_TYPE, props: {} }],
    },
    findings: [{ field: GATE_TENANT_TYPE, rule: 'notLiveYet' }],
    opts: { liveProbe: emptyLiveBuild() },
  },
  { gate: 'array-keys', doc: ketElem('a', 'a'), findings: [{ field: 'faq.items[1]', rule: 'duplicate-key' }] },
  {
    gate: 'required-header',
    doc: { path: 'jogi', template: 'l4-content', allow: [...allowFor('l4-content')], seo: seo('Jogi'), header: { title: 'Jogi' }, blocks: [] },
    findings: [{ field: 'header/backdrop', rule: 'missing' }],
  },
  {
    gate: 'privacy',
    doc: explainer({ urlap: { mezok: [{ fajta: 'nev', kotelezo: true, key: 'nev' }] } }),
    findings: [{ field: 'contact', rule: 'form' }],
    overridable: true,
  },
  {
    gate: 'newsletter',
    doc: explainer({ newsletter: { heading: 'Hírlevél', privacy: { href: '/adatkezeles', label: 'Adatkezelési tájékoztató' } } }),
    findings: [],
  },
  { gate: 'placeholder', doc: HELYORZOS(), findings: [{ field: 'faq.items[0].a' }], overridable: true },
  {
    gate: 'field-limits',
    doc: faqWith('Tizenkét jel.'),
    findings: [{ field: 'faq/items/0/a', rule: 'maxKarakter', limit: 10 }],
    opts: { fieldLimits: LIMITS },
  },
  {
    gate: 'text-rules',
    doc: faqWith('Az adataidat anonimizált formában tároljuk.'),
    findings: [{ field: 'faq', rule: 'A1', excerpt: 'Az adataidat anonimizált formában tároljuk.' }],
  },
  {
    gate: 'seo',
    doc: LAP({ seo: { title: ' ' } as unknown as PageDocument['seo'] }),
    findings: [{ field: 'seo/title', rule: 'empty' }, { field: 'seo/description', rule: 'missing' }],
  },
];

test('PG-00 the nine returning gates each have a case here, in the order the gates run', () => {
  assert.deepEqual(['stored-document', ...GATE_CASES.map((c) => c.gate)], [...PUBLISH_GATES]);
});

for (const c of GATE_CASES) {
  test(`PG-01 publishGateRefusal names the gate ${c.gate}, with the door's sentence and the gate's own findings`, async () => {
    const k = kornyezet();
    try {
      const r = await publishGateRefusal(k.store, c.doc, null, c.doc.path, 'hu', c.opts);
      assert.equal(r?.gate, c.gate, JSON.stringify(r));
      assert.deepEqual(r.findings, c.findings);
      assert.equal(r.overridable, c.overridable === true);
      assert.ok(r.sentence.length > 0);
      if (c.overridable) {
        // the person's override skips exactly this gate
        assert.equal(await publishGateRefusal(k.store, c.doc, null, c.doc.path, 'hu', { ...c.opts, override: [c.gate as 'privacy' | 'placeholder'] }), null);
      }
    } finally {
      k.takarit();
    }
  });
}

test('PG-02 the stored-document validation is the first step and throws by name; a clean document passes every gate', async () => {
  const k = kornyezet();
  try {
    const unknownType = LAP({ blocks: [{ id: 'x', type: 'no-such-block-type', props: {} }] });
    await assert.rejects(() => publishGateRefusal(k.store, unknownType, null, GATE_PAGE, 'hu'), /no-such-block-type/);
    assert.equal(await publishGateRefusal(k.store, LAP(), null, GATE_PAGE, 'hu'), null);
    // a locale that no site routes is judged like any other: the parameter is a string
    assert.equal(await publishGateRefusal(k.store, LAP(), null, GATE_PAGE, 'xx'), null);
  } finally {
    k.takarit();
  }
});

test('PG-03 a finding the published document already has is not the new document\'s: the limit and text gates pass', async () => {
  const k = kornyezet();
  try {
    const doc = faqWith('Az adataidat anonimizált formában tároljuk.');
    assert.equal(await publishGateRefusal(k.store, doc, doc, GATE_PAGE, 'hu', { fieldLimits: LIMITS }), null);
    // a hidden document meets neither the newsletter nor the SEO gate
    const hidden = { ...LAP({ seo: undefined }), publishAt: null } as PageDocument;
    assert.equal(await publishGateRefusal(k.store, hidden, null, GATE_PAGE, 'hu'), null);
  } finally {
    k.takarit();
  }
});
