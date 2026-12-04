import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import type { AjtoKezelo, AjtoValasz } from './ajto.ts';
import { letrehozSzerkesztoTar } from './ajto-allapot.ts';
import { ajtoKezelo, type AjtoKezeloConfig, type AjtoLapok } from './ajto-kezelo.ts';

// SELFTEST — `studio-ui` 3.1, 3.2, és a 2.6 BEKÖTÉSE.
//
// A tárgy: az ajtón át érkező művelet gép-eredetű, a felületen át érkező nem — és a
// kettő UGYANAZT a tárat írja. Ez a különbség szerkezeti, nem konvenció, és ez a fájl
// azt méri, hogy tényleg az.

const LAP = (): PageDocument => ({
  path: 'megoldasok/proba',
  template: 'l2-solution',
  allow: ['solution-faq'],
  blocks: [{ id: 'faq', type: 'solution-faq', props: { items: [{ q: 'K?', a: 'V.' }] } }],
});

/** 1.12.0 — a lap-készlet fixtúrája: a hívásokat rögzíti. */
const lapHivasok: string[] = [];
const LAPOK: AjtoLapok = {
  lapSzerkezet: async (ut) => (lapHivasok.push(`szerkezet:${ut}`), { ok: true, ut, nyelv: 'hu', sablon: 'l2-solution', forras: 'publikalt', allow: [], blokkok: [] }),
  lapLetrehoz: async (f, u) => (lapHivasok.push(`letrehoz:${f}>${u}`), { ok: false, hiba: 'nem_tamogatott', uzenet: 'fixtúra' }),
  nyelviValtozat: async (utak) => (lapHivasok.push(`nyelvi:${utak.join()}`), { ok: false, hiba: 'nem_tamogatott', uzenet: 'fixtúra' }),
  sablonLetrehoz: async (f, u, sz) => (lapHivasok.push(`sablon:${f}>${u}:${sz}`), { ok: false, hiba: 'nem_tamogatott', uzenet: 'fixtúra' }),
};

/** 1.14.0 — a kép-mérés fixtúrája: 13×7-et mond minden LÉTEZŐNEK színlelt címre. */
const MERES: AjtoKezeloConfig['kepMeres'] = async (u) =>
  u.endsWith(`${'b'.repeat(64)}.png`) ? { ok: false, hiba: 'rossz_argumentum', uzenet: 'bad_url' } : { ok: true, szelesseg: 13, magassag: 7 };

/** 1.13.0 — a köteg és a mező-mutatás fixtúrája: szintén rögzít. */
const KOTEG: AjtoKezelo['koteges'] = async (fajta, utak, t) => (lapHivasok.push(`koteg:${fajta}:${utak.join()}:${t ?? '-'}`), { ok: false, hiba: 'nem_tamogatott', uzenet: 'fixtúra' });
const MUTAT: AjtoKezelo['mezoMutat'] = async (b, ut, hol) => (lapHivasok.push(`mutat:${b}:${ut.join('/')}:${hol}`), { ok: true, szerkeszto: null, elonezet: true });

function all(mentValasz: AjtoValasz<{ uzenet?: string }> = { ok: true }) {
  const tar = letrehozSzerkesztoTar({
    lap: LAP(),
    mintaPropsok: { 'solution-faq': { items: [{ q: '', a: '' }] } },
    ment: async () => mentValasz,
  });
  let mentesek = 0;
  const kezelo = ajtoKezelo({
    tar,
    ment: async () => {
      mentesek += 1;
      return mentValasz;
    },
    lapKlonoz: async (ut) => ({ ok: true, lap: ut }),
    archivum: async () => ({ ok: true, lapok: [] }),
    destruktiv: async (fajta, tervAzonosito) => ({ ok: true, fazis: 'alkalmazva', uzenet: `${fajta}:${tervAzonosito ?? '-'}` }),
    menu: async () => ({ ok: false, hiba: 'nem_tamogatott', uzenet: 'fixtúra' }),
    lapok: LAPOK,
    koteges: KOTEG,
    mezoMutat: MUTAT,
    kepMeres: MERES,
    reloadDraft: async () => ({ ok: true, forras: 'draft', uzenet: 'újraolvasva' }),
  });
  return { tar, kezelo, mentesek: () => mentesek };
}

test('⚠ a FELÜLET írása nem jelöl — a tár közvetlen hívása emberi marad', () => {
  const { tar } = all();
  tar.mezoIr('faq', ['items', 0, 'a'], 'ember írta');
  assert.equal(tar.allapot().eredet, 'human');
});

test('⚠ az AJTÓ írása jelöl — ugyanaz a tár, más eredet', () => {
  const { tar, kezelo } = all();
  kezelo.mezoIr('faq', ['items', 0, 'a'], 'gép írta');
  assert.equal(tar.allapot().eredet, 'machine');
});

test('MINDEN író művelet jelöl az ajtón át — adat-vezérelten', () => {
  const muveletek: readonly ((k: ReturnType<typeof all>['kezelo']) => unknown)[] = [
    (k) => k.mezoIr('faq', ['items', 0, 'a'], 'x'),
    (k) => k.blokkMozgat('faq', 'fel'),
    (k) => k.blokkFelvesz('solution-faq'),
    (k) => k.blokkTorol('faq'),
  ];
  for (const [i, m] of muveletek.entries()) {
    const { tar, kezelo } = all();
    assert.equal(tar.allapot().eredet, 'human');
    m(kezelo);
    assert.equal(tar.allapot().eredet, 'machine', `a ${i}. művelet nem jelölt`);
  }
});

test('⚠ az elutasított írás IS jelöl — a szándék a gépé volt', () => {
  // Szándékos: a jelölés a HÍVÁS ténye, nem az eredménye. Ha csak a sikeres írás
  // jelölne, egy elgépelt úttal induló agent-munkamenet emberinek látszana.
  const { tar, kezelo } = all();
  const v = kezelo.mezoIr('nincs-ilyen', ['a'], 'x');
  assert.equal(v.ok, false);
  assert.equal(tar.allapot().eredet, 'machine');
});

test('⚠ az OLVASÁS nem jelöl — aki megnézte, nem írta', () => {
  const { tar, kezelo } = all();
  kezelo.allapot();
  kezelo.allapot();
  assert.equal(tar.allapot().eredet, 'human', 'a puszta lekérdezés gép-eredetűvé tette a mentést');
});

test('az ajtón át indított mentés jelöl, és a mentést TOVÁBBHÍVJA', async () => {
  const { tar, kezelo, mentesek } = all();
  const v = await kezelo.ment();
  assert.equal(v.ok, true);
  assert.equal(mentesek(), 1);
  assert.equal(tar.allapot().eredet, 'machine');
});

test('a kezelő a tár lapját nevezi meg', () => {
  const { tar, kezelo } = all();
  assert.equal(kezelo.lap, tar.lap);
});

test('⚠⚠ a draft-visszatöltés NINCS az ajtón — egy agent nem tölt be dokumentumot', () => {
  // A `visszatoltDraftot` egy lépésben cserél TELJES dokumentumot, megkerülve a
  // nevesített műveleteket. A felület hívhatja, az ajtó nem.
  const { tar, kezelo } = all();
  assert.equal(typeof tar.visszatoltDraftot, 'function', 'a tárból is eltűnt');
  assert.equal('visszatoltDraftot' in kezelo, false, 'a visszatöltés kikerült az ajtóra');
});

test('⚠ az eredet NEM paramétere egyetlen kezelő-műveletnek sem', () => {
  // Szerkezeti állítás: ha bármelyik művelet átvenné, egy agent „human"-t küldhetne.
  const { kezelo } = all();
  const gyanus = ['human', 'machine', 'eredet', 'origin'];
  for (const [nev, fn] of Object.entries(kezelo)) {
    if (typeof fn !== 'function') continue;
    const forras = fn.toString();
    for (const g of gyanus) {
      assert.ok(!forras.includes(`'${g}'`), `a(z) ${nev} eredet-literált visz: ${g}`);
    }
  }
});

// ── seoIr — az ajtó 1.4.0 ───────────────────────────────────────────────────
//
// ⚠ EZ AZ ÁLLÍTÁS IDE TARTOZIK, nem az `ajto.test.ts`-be. MÉRVE 2026-09-26 mutációval:
// ott egy fixtúra-kezelő van regisztrálva, tehát ez a modul ki sem fut, és a kiütése a
// másik fájlt ZÖLDEN hagyta. Az az állítás semmit nem mért volna.

test('seoIr: a kezelő TOVÁBBADJA a tárnak, és a hívás GÉP-EREDETŰVÉ teszi a mentést', () => {
  const { tar, kezelo } = all();
  assert.equal(tar.allapot().eredet, 'human', 'a kiinduló eredet nem emberi');

  assert.deepEqual(kezelo.seoIr('title', 'Becslés | Példa'), { ok: true });

  assert.equal(
    (tar.lapMost().seo as Record<string, unknown> | undefined)?.title,
    'Becslés | Példa',
    'a seoIr NEM jutott el a tárig',
  );
  assert.equal(tar.allapot().eredet, 'machine', 'az ajtón át írt SEO nem lett gép-eredetű');
});

test('seoIr: a FELÜLET írása (közvetlen tár-hívás) NEM jelöl gép-eredetet', () => {
  const { tar } = all();
  tar.seoIr('description', 'Az ember írta.');
  assert.equal(
    (tar.lapMost().seo as Record<string, unknown> | undefined)?.description,
    'Az ember írta.',
  );
  assert.equal(tar.allapot().eredet, 'human', 'a felület írása gép-eredetűvé tette a lapot');
});

// ── fejIr — az ajtó 1.5.0 ───────────────────────────────────────────────────
// ⚠ Ugyanazért itt, mint a `seoIr`: a fixtúra-kezelős `ajto.test.ts` ezt a modult nem futtatja.

test('fejIr: a kezelő TOVÁBBADJA a tárnak, és a hívás GÉP-EREDETŰVÉ teszi a mentést', () => {
  const tar = letrehozSzerkesztoTar({
    lap: { ...LAP(), header: { title: 'A forrás főcíme', backdrop: 'circuit' } },
    mintaPropsok: {},
    ment: async () => ({ ok: true }),
  });
  const kezelo = ajtoKezelo({
    tar,
    ment: async () => ({ ok: true }),
    lapKlonoz: async () => ({ ok: true }),
    archivum: async () => ({ ok: true, lapok: [] }),
    destruktiv: async () => ({ ok: true, fazis: 'alkalmazva', uzenet: '' }),
    menu: async () => ({ ok: false, hiba: 'nem_tamogatott', uzenet: 'fixtúra' }),
    lapok: LAPOK,
    koteges: KOTEG,
    mezoMutat: MUTAT,
    kepMeres: MERES,
    reloadDraft: async () => ({ ok: true, forras: 'draft', uzenet: 'újraolvasva' }),
  });
  assert.equal(tar.allapot().eredet, 'human');

  assert.deepEqual(kezelo.fejIr('title', 'A klón saját főcíme'), { ok: true });

  assert.equal((tar.lapMost().header as Record<string, unknown>).title, 'A klón saját főcíme', 'a fejIr NEM jutott el a tárig');
  assert.equal(tar.allapot().eredet, 'machine', 'az ajtón át írt főcím nem lett gép-eredetű');
});

// ── article-lifecycle 4.4: a CIKK-nézet kezelője ──
test('CIKK-KEZELŐ: az `allapot()` cikket mond; a szöveg-írók `nem_tamogatott`-at adnak a `cikk_blokk_ir` nevével', async () => {
  const { cikkAjtoKezelo } = await import('./ajto-kezelo.ts');
  const hivasok: [string, string | undefined, string | undefined][] = [];
  const k = cikkAjtoKezelo({
    cikk: { szlug: 'x', cim: 'X', osszefoglalo: 'Y', allapot: 'rejtett', draftVan: true, url: '/articles/x.html' },
    destruktiv: async (fajta, terv, ut) => {
      hivasok.push([fajta, terv, ut]);
      return { ok: true, fazis: 'alkalmazva', uzenet: 'ok', verzio: undefined };
    },
    archivum: async () => ({ ok: true, lapok: [] }),
    menu: async () => ({ ok: false, hiba: 'nem_tamogatott', uzenet: 'fixtúra' }),
    lapok: LAPOK,
    koteges: KOTEG,
  });
  const a = k.allapot();
  assert.equal(a.tipus, 'cikk');
  assert.equal(a.lap, 'articles/x');
  assert.equal(a.cikk?.draftVan, true);
  for (const v of [k.mezoIr('b', ['t'], 'z'), k.seoIr('title', 'z'), k.fejIr('title', 'z'), k.blokkFelvesz('faq'), await k.ment()]) {
    assert.equal(!v.ok && v.hiba, 'nem_tamogatott', JSON.stringify(v));
    assert.match(!v.ok ? v.uzenet : '', /cikk_blokk_ir/);
  }
  await k.lathatova('t1');
  await k.lapVisszaallit('articles/y', 't2');
  assert.deepEqual(hivasok, [
    ['lathatova', 't1', 'articles/x'],
    ['visszaallitas', 't2', 'articles/y'],
  ]);
});

test('KEZELO-LAPOK a lap-készlet a kezelőn át a bekötött magra fut — és NEM jelöl gép-eredetet (lapon és cikken)', async () => {
  const { kezelo, tar } = all();
  lapHivasok.length = 0;
  await kezelo.lapSzerkezet('a');
  await kezelo.lapLetrehoz('a', 'b', {});
  await kezelo.nyelviValtozat(['a'], ['en']);
  await kezelo.sablonLetrehoz('a', 'b', 'l2-solution', {});
  assert.deepEqual(lapHivasok, ['szerkezet:a', 'letrehoz:a>b', 'nyelvi:a', 'sablon:a>b:l2-solution']);
  assert.equal(tar.allapot().eredet, 'human', 'a lap-készlet gép-eredetűvé tette a megnyitott lap mentését');

  const { cikkAjtoKezelo } = await import('./ajto-kezelo.ts');
  const c = cikkAjtoKezelo({
    cikk: { szlug: 'x', cim: 'X', osszefoglalo: 'Y', allapot: 'rejtett', draftVan: false, url: '/articles/x.html' },
    destruktiv: async () => ({ ok: true, fazis: 'alkalmazva', uzenet: '' }),
    archivum: async () => ({ ok: true, lapok: [] }),
    menu: async () => ({ ok: false, hiba: 'nem_tamogatott', uzenet: 'fixtúra' }),
    lapok: LAPOK,
    koteges: KOTEG,
  });
  lapHivasok.length = 0;
  await c.lapLetrehoz('a', 'b', {});
  assert.deepEqual(lapHivasok, ['letrehoz:a>b'], 'a cikk-nézetről a lap-készlet nem érhető el');
});

test('KEZELO-KOTEG a köteg és a mezoMutat a bekötött függvényre fut, és NEM jelöl gép-eredetet; a cikk-nézet mezoMutat-ja nem_tamogatott', async () => {
  const { kezelo, tar } = all();
  lapHivasok.length = 0;
  await kezelo.koteges('archivalas', ['a', 'b'], 't-1');
  await kezelo.mezoMutat('faq', ['items', 0, 'q'], 'elonezet');
  assert.deepEqual(lapHivasok, ['koteg:archivalas:a,b:t-1', 'mutat:faq:items/0/q:elonezet']);
  assert.equal(tar.allapot().eredet, 'human', 'a köteg vagy a mutatás gép-eredetűvé tette a megnyitott lapot');

  const { cikkAjtoKezelo } = await import('./ajto-kezelo.ts');
  const c = cikkAjtoKezelo({
    cikk: { szlug: 'x', cim: 'X', osszefoglalo: 'Y', allapot: 'rejtett', draftVan: false, url: '/articles/x.html' },
    destruktiv: async () => ({ ok: true, fazis: 'alkalmazva', uzenet: '' }),
    archivum: async () => ({ ok: true, lapok: [] }),
    menu: async () => ({ ok: false, hiba: 'nem_tamogatott', uzenet: 'fixtúra' }),
    lapok: LAPOK,
    koteges: KOTEG,
  });
  lapHivasok.length = 0;
  await c.koteges('lathatova', ['a'], undefined);
  assert.deepEqual(lapHivasok, ['koteg:lathatova:a:-']);
  const m = await c.mezoMutat('b', ['t'], 'mindketto');
  assert.equal(!m.ok && m.hiba, 'nem_tamogatott');
});

test('KEZELO-KEP a kepBeallit a MÉRT képet a slotba írja, gép-eredetet jelöl, az allapot() kepek-je mutatja; rossz slot és bukott mérés nem ír', async () => {
  const url = `/api/assets/${'a'.repeat(64)}.png`;
  const tar = letrehozSzerkesztoTar({
    lap: { ...LAP(), allow: ['solution-faq', 'solution-prose'], blocks: [...LAP().blocks, { id: 'proza', type: 'solution-prose', props: { paragraphs: ['p'] } }] },
    mintaPropsok: {},
    ment: async () => ({ ok: true }),
  });
  const kezelo = ajtoKezelo({
    tar,
    ment: async () => ({ ok: true }),
    lapKlonoz: async () => ({ ok: true }),
    archivum: async () => ({ ok: true, lapok: [] }),
    destruktiv: async () => ({ ok: true, fazis: 'alkalmazva', uzenet: '' }),
    menu: async () => ({ ok: false, hiba: 'nem_tamogatott', uzenet: 'fixtúra' }),
    lapok: LAPOK,
    koteges: KOTEG,
    mezoMutat: MUTAT,
    kepMeres: MERES,
    reloadDraft: async () => ({ ok: true, forras: 'draft', uzenet: 'újraolvasva' }),
  });
  assert.deepEqual(tar.allapot().blokkok.find((b) => b.id === 'proza')?.kepek, [{ ut: 'kep', van: false }]);
  assert.deepEqual(tar.allapot().blokkok.find((b) => b.id === 'faq')?.kepek, []);

  const rossz = await kezelo.kepBeallit('faq', ['kep'], url, 'x');
  assert.equal(!rossz.ok && rossz.hiba, 'ismeretlen_mezo');
  assert.match(!rossz.ok ? rossz.uzenet : '', /nincs kép-slotja/);
  // ⚠ Formailag ÉRVÉNYES cím, amit a szerver mérése elutasít — így a tár alak-őre nem takarja el a mérés ágát.
  const bukott = await kezelo.kepBeallit('proza', ['kep'], `/api/assets/${'b'.repeat(64)}.png`, 'x');
  assert.equal(!bukott.ok && bukott.uzenet, 'bad_url');
  assert.equal(tar.allapot().mentetlen, false, 'a bukott mérés után írás történt');

  const v = await kezelo.kepBeallit('proza', ['kep'], url, '  Piros téglalap ');
  assert.deepEqual(v, { ok: true, szelesseg: 13, magassag: 7, csere: false });
  assert.deepEqual((tar.lapMost().blocks[1].props as Record<string, unknown>).kep, { url, szelesseg: 13, magassag: 7, alt: 'Piros téglalap', forras: 'feltoltes' });
  assert.equal(tar.allapot().eredet, 'machine');
  assert.deepEqual(tar.allapot().blokkok.find((b) => b.id === 'proza')?.kepek, [{ ut: 'kep', van: true, url, alt: 'Piros téglalap' }]);
  const csere = await kezelo.kepBeallit('proza', ['kep'], url, 'Új alt');
  assert.ok(csere.ok && csere.csere, 'a második beállítás nem cserének látszik');
});

test('KEPIR-TAR a tár kepIr-je az érvénytelen képet (kitalált cím, üres alt, 0 méret) a slotba sem engedi', () => {
  const tar = letrehozSzerkesztoTar({
    lap: { ...LAP(), allow: ['solution-prose'], blocks: [{ id: 'proza', type: 'solution-prose', props: { paragraphs: ['p'] } }] },
    mintaPropsok: {},
    ment: async () => ({ ok: true }),
  });
  const jo = { url: `/api/assets/${'a'.repeat(64)}.png`, szelesseg: 13, magassag: 7, alt: 'x', forras: 'feltoltes' };
  for (const rossz of [{ ...jo, url: '/article-images/k.png' }, { ...jo, alt: ' ' }, { ...jo, szelesseg: 0 }]) {
    const v = tar.kepIr('proza', ['kep'], rossz);
    assert.equal(!v.ok && v.hiba, 'rossz_argumentum', JSON.stringify(rossz));
  }
  assert.equal(tar.allapot().mentetlen, false);
  assert.ok(tar.kepIr('proza', ['kep'], jo).ok);
});

test('KEPIR-BERLO design-import-complete 4.1: a bérlő-típus kép-mintája a Studio szerkesztő-tárában is slot, és oda ír', () => {
  const lap = { ...LAP(), allow: ['tenant-illusztracio'], blocks: [{ id: 'abra', type: 'tenant-illusztracio', props: { cim: 'Ábra' } }] } as unknown as Parameters<typeof letrehozSzerkesztoTar>[0]['lap'];
  const jo = { url: `/api/assets/${'a'.repeat(64)}.png`, szelesseg: 13, magassag: 7, alt: 'Ábra', forras: 'feltoltes' };
  const nelkule = letrehozSzerkesztoTar({ lap, mintaPropsok: {}, ment: async () => ({ ok: true }) });
  assert.deepEqual(nelkule.allapot().blokkok[0].kepek, []);
  assert.equal(nelkule.kepIr('abra', ['kep'], jo).ok, false);
  const tar = letrehozSzerkesztoTar({ lap, mintaPropsok: {}, kepMintak: { 'tenant-illusztracio': ['kep'] }, ment: async () => ({ ok: true }) });
  assert.deepEqual(tar.allapot().blokkok[0].kepek, [{ ut: 'kep', van: false }]);
  assert.ok(tar.kepIr('abra', ['kep'], jo).ok);
  assert.deepEqual(tar.allapot().blokkok[0].kepek, [{ ut: 'kep', van: true, url: jo.url, alt: 'Ábra' }]);
});

// ── 1.20.0 — `door-reload-after-conflict`: the re-read from the server ─────────────────────────────

test('DR-01 reloadDraft with unsaved work and no discard: refused, the component is not called, the editor unchanged', async () => {
  let hivas = 0;
  const { tar, kezelo } = all();
  const k = ajtoKezelo({ ...cfg(tar), reloadDraft: async () => (hivas++, { ok: true, forras: 'draft', uzenet: 'x' }) });
  kezelo.mezoIr('faq', ['items', 0, 'a'], 'mentetlen');
  const elotte = JSON.stringify(tar.lapMost());
  const v = await k.reloadDraft();
  assert.equal(v.ok, false);
  assert.equal(v.ok === false && v.hiba, 'rossz_argumentum');
  assert.match(v.ok === false ? v.uzenet : '', /reloadDraft\(\{ discard: true \}\)/);
  assert.equal(hivas, 0);
  assert.equal(JSON.stringify(tar.lapMost()), elotte);
  assert.equal((await k.reloadDraft({ discard: false })).ok, false, 'discard: false is not a discard');
});

test('DR-02 reloadDraft: with discard, or with nothing unsaved, the component re-reads; no machine-origin mark', async () => {
  let hivas = 0;
  const { tar, kezelo } = all();
  const k = ajtoKezelo({ ...cfg(tar), reloadDraft: async () => (hivas++, { ok: true, forras: 'draft', uzenet: 'x' }) });
  assert.equal((await k.reloadDraft()).ok, true);
  tar.mezoIr('faq', ['items', 0, 'a'], 'ember írta');
  assert.equal((await k.reloadDraft({ discard: true })).ok, true);
  assert.equal(hivas, 2);
  assert.equal(tar.allapot().eredet, 'human', 'a re-read writes nothing, so it marks nothing');
  void kezelo;
});

test('DR-03 reloadDraft takes no document from the caller — the draft-restore stays off the door', () => {
  const { kezelo } = all();
  assert.equal(kezelo.reloadDraft.length <= 1, true);
  assert.equal('visszatoltDraftot' in kezelo, false);
});

function cfg(tar: ReturnType<typeof letrehozSzerkesztoTar>): AjtoKezeloConfig {
  return {
    tar,
    ment: async () => ({ ok: true }),
    lapKlonoz: async (ut) => ({ ok: true, lap: ut }),
    archivum: async () => ({ ok: true, lapok: [] }),
    destruktiv: async () => ({ ok: true, fazis: 'alkalmazva', uzenet: '-' }),
    menu: async () => ({ ok: false, hiba: 'nem_tamogatott', uzenet: 'fixtúra' }),
    lapok: LAPOK,
    koteges: KOTEG,
    mezoMutat: MUTAT,
    kepMeres: MERES,
    reloadDraft: async () => ({ ok: true, forras: 'draft', uzenet: 'x' }),
  };
}

test('DOOR-EN: the door sentences follow the injected translator, and stay Hungarian (byte for byte) without one', async () => {
  const { resolveCopy } = await import('../copy-resolver.ts');
  const kezeloBol = (tr?: AjtoKezeloConfig['tr']) =>
    ajtoKezelo({
      tar: letrehozSzerkesztoTar({ lap: LAP(), mintaPropsok: { 'solution-faq': { items: [{ q: '', a: '' }] } }, ment: async () => ({ ok: true }) }),
      ment: async () => ({ ok: true }),
      lapKlonoz: async (ut) => ({ ok: true, lap: ut }),
      archivum: async () => ({ ok: true, lapok: [] }),
      destruktiv: async (fajta) => ({ ok: true, fazis: 'alkalmazva', uzenet: fajta }),
      menu: async () => ({ ok: false, hiba: 'nem_tamogatott', uzenet: 'fixtúra' }),
      lapok: LAPOK,
      koteges: KOTEG,
      mezoMutat: MUTAT,
      kepMeres: MERES,
      reloadDraft: async () => ({ ok: true, forras: 'draft', uzenet: 'újraolvasva' }),
      ...(tr ? { tr } : {}),
    });
  const en: AjtoKezeloConfig['tr'] = (key, vars) => resolveCopy(key, vars ?? {}, 'en');
  const url = `/api/assets/${'a'.repeat(64)}.png`;
  const huNoBlock = await kezeloBol().kepBeallit('nincs', ['x'], url, 'alt');
  assert.ok(!huNoBlock.ok && huNoBlock.uzenet === 'Nincs "nincs" azonosítójú blokk a lapon.');
  const enNoBlock = await kezeloBol(en).kepBeallit('nincs', ['x'], url, 'alt');
  assert.ok(!enNoBlock.ok && enNoBlock.uzenet === 'There is no block "nincs" on the page.');
  const huNoSlot = await kezeloBol().kepBeallit('faq', ['x'], url, 'alt');
  assert.ok(!huNoSlot.ok && huNoSlot.uzenet === 'A "x" nem kép-slot a "faq" blokkon. Ennek a blokknak nincs kép-slotja.');
  const enNoSlot = await kezeloBol(en).kepBeallit('faq', ['x'], url, 'alt');
  assert.ok(!enNoSlot.ok && enNoSlot.uzenet === '"x" is not an image slot on block "faq". This block has no image slot.');
  assert.doesNotMatch(enNoSlot.ok ? '' : enNoSlot.uzenet, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/);
  assert.doesNotMatch(resolveCopy('studio.editor.reloadUnsaved', {}, 'en'), /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/);
  assert.equal(
    resolveCopy('studio.editor.reloadUnsaved', {}, 'hu'),
    'A szerkesztőben mentetlen módosítás van, és az újraolvasás eldobná. Ha eldobható, hívd így: reloadDraft({ discard: true }), aztán végezd el újra a módosítást.',
  );
});
