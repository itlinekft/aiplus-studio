import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  AJTO_VERZIO,
  KONFLIKTUS_AJTO_LEPES,
  NINCS_SZERKESZTO,
  SUGO,
  KOTEGES_AJTO_NEV,
  ELESRE_HATO_AJTO_METODUSOK,
  DESTRUKTIV_FAJTAK,
  aktualisKezelo,
  haromSzabaly,
  regisztralAjto,
  telepitAjto,
  utFeloldas,
  utSzoveg,
  type AjtoAllapot,
  type AjtoKezelo,
  type DestruktivFajta,
  type DestruktivValasz,
  type ItStudio,
} from './ajto.ts';

// SELFTEST — `studio-ui` 2.1, 2.2, 2.7.
//
// A tárgy: az ajtó a szerkesztővel jön és megy, a HÁROM SZABÁLY minden metódusra
// áll, és a verzió gépileg lekérdezhető. A három szabály itt nem próza: a
// `haromSzabaly` burkoló betartatja, és ez a fájl azt méri, hogy tényleg betartja.

const ALLAPOT: AjtoAllapot = {
  verzio: AJTO_VERZIO,
  lap: 'megoldasok/proba',
  mentetlen: false,
  eredet: 'human',
  fej: [{ mezo: 'title', ertek: 'Főcím' }],
  blokkok: [{ id: 'definition', tipus: 'solution-definition', mezok: [{ ut: 'def/title', ertek: 'Cím' }], tombok: [] }],
  felvehetoTipusok: ['solution-faq'],
};

/**
 * ⚠ A destruktív fixtúra ALAPÉRTELMEZÉSE a TERV-fázis, nem az „alkalmazva".
 *
 * Egy „ok: true, kész" alapérték azt a hibát fedné el, ami itt a kockázat: hogy az ajtó
 * megerősítés nélkül továbbengedi a hívást. Tervet adó fixtúrával a selftest LÁTJA, hogy a
 * terv-azonosító végigmegy-e.
 */
const TERV_FAZIS = async (tervAzonosito?: string): Promise<DestruktivValasz> =>
  tervAzonosito === undefined
    ? {
        ok: true,
        fazis: 'terv',
        terv: {
          tervAzonosito: 'terv-1',
          fajta: 'archivalas',
          lap: 'megoldasok/proba',
          figyelmeztetesReszek: [],
          figyelmeztetes: 'A lap ARCHIVÁLÁSRA kerül.',
          nyelvek: ['hu'],
          menupontok: [],
          erintettUtak: ['pages/megoldasok__proba.hu.json'],
          visszafordithato: true,
          elerhetoseg: null,
          elhelyezes: null,
          idopont: null,
        },
      }
    : { ok: true, fazis: 'alkalmazva', uzenet: `alkalmazva: ${tervAzonosito}` };

function kezelo(felul: Partial<AjtoKezelo> = {}): AjtoKezelo {
  return {
    lap: 'megoldasok/proba',
    allapot: () => ALLAPOT,
    mezoIr: () => ({ ok: true }),
    seoIr: () => ({ ok: true }),
    fejIr: () => ({ ok: true }),
    lapArchival: TERV_FAZIS,
    kozzetetelEsElesites: TERV_FAZIS,
    menuKivetel: TERV_FAZIS,
    menuKivetelVissza: TERV_FAZIS,
    lapVisszaallit: (_ut, tervAzonosito) => TERV_FAZIS(tervAzonosito),
    archivum: async () => ({ ok: true, lapok: [{ lap: 'megoldasok/archivalt', nyelvek: ['hu'] }] }),
    lathatova: TERV_FAZIS,
    kozzetetel: TERV_FAZIS,
    visszavonas: TERV_FAZIS,
    blokkMozgat: () => ({ ok: true }),
    blokkFelvesz: () => ({ ok: true, blokkId: 'blokk-1' }),
    blokkTorol: () => ({ ok: true }),
    elemFelvesz: () => ({ ok: true, index: 0, darab: 1 }),
    elemTorol: () => ({ ok: true, darab: 0 }),
    elemMozgat: () => ({ ok: true, index: 0 }),
    ment: async () => ({ ok: true }),
    reloadDraft: async () => ({ ok: true, forras: 'draft', uzenet: 'újraolvasva' }),
    lapKlonoz: async (ut: string) => ({ ok: true as const, lap: ut }),
    menuSzerkeszt: async (muveletek, tervAzonosito) => ({
      ok: true,
      fazis: 'terv',
      terv: { nyelvek: ['hu', 'en'], sorok: [], figyelmeztetes: `lista:${JSON.stringify(muveletek)}` },
      tervAzonosito: tervAzonosito ?? 'terv-menu',
      kovetkezoLepes: 'x',
    }),
    // 1.12.0 — a fixtúra VISSZAMONDJA, mit kapott (a tesztek ebből látják, mi ment végig).
    lapSzerkezet: async (ut, nyelv) => ({ ok: true, ut, nyelv: nyelv ?? 'hu', sablon: 'l2-solution', forras: 'publikalt', allow: [], blokkok: [] }),
    lapLetrehoz: async (forras, ujUt, opciok) => ({ ok: false, hiba: 'nem_tamogatott', uzenet: JSON.stringify([forras, ujUt, opciok]) }),
    nyelviValtozat: async (utak, nyelvek, t) => ({ ok: false, hiba: 'nem_tamogatott', uzenet: JSON.stringify([utak, nyelvek, t ?? null]) }),
    sablonLetrehoz: async (forras, ujUt, sablon, opciok) => ({ ok: false, hiba: 'nem_tamogatott', uzenet: JSON.stringify([forras, ujUt, sablon, opciok]) }),
    // 1.13.0 — szintén visszamondja, mit kapott.
    koteges: async (fajta, utak, t) => ({ ok: false, hiba: 'nem_tamogatott', uzenet: JSON.stringify([fajta, utak, t ?? null]) }),
    mezoMutat: async (blokkId, ut, hol) => ({ ok: false, hiba: 'nem_tamogatott', uzenet: JSON.stringify([blokkId, ut, hol]) }),
    kepBeallit: async (blokkId, ut, assetUrl, alt) => ({ ok: false, hiba: 'nem_tamogatott', uzenet: JSON.stringify([blokkId, ut, assetUrl, alt]) }),
    sarokkartyaBeallit: (kartya) => ({ ok: false, hiba: 'nem_tamogatott', uzenet: JSON.stringify([kartya]) }),
    ...felul,
  };
}

/**
 * ⚠ Az ajtó kiolvasása FÜGGVÉNNYEL. Az `assert/strict` `equal`-ja
 * `asserts actual is T`, tehát egy `assert.equal(w.itStudio, undefined)` a
 * property-t `undefined`-ra SZŰKÍTI a blokk hátralévő részére — a következő
 * olvasás `never` lenne, pedig közben a telepítés beleírt.
 */
const ajtoja = (w: { itStudio?: ItStudio }): ItStudio | undefined => w.itStudio;

/** Friss, üres „ablak" minden teszthez — a `window` itt csak egy objektum. */
function ablak(): { itStudio?: ItStudio } {
  return {};
}

// ── 2.1 — az ajtó a szerkesztővel jön és megy ───────────────────────────────

test('telepítés és leszedés', () => {
  const w = ablak();
  assert.equal(ajtoja(w), undefined);
  const le = telepitAjto(w);
  assert.equal(typeof ajtoja(w), 'object');
  assert.equal(ajtoja(w)?.verzio, AJTO_VERZIO);
  le();
  assert.equal(ajtoja(w), undefined);
});

test('⚠ a leszedés FELTÉTELES — nem viszi el egy közben telepített újabb ajtót', () => {
  const w = ablak();
  const leRegi = telepitAjto(w);
  const regi = w.itStudio;
  telepitAjto(w); // egy újabb szerkesztő mountolt
  assert.notEqual(w.itStudio, regi);
  leRegi(); // a RÉGI iratkozik le
  assert.notEqual(w.itStudio, undefined, 'a régi leszedése elvitte az újat');
});

test('⚠ a kezelő-regiszter leiratkozása ugyanígy feltételes', () => {
  const a = kezelo();
  const b = kezelo();
  const leA = regisztralAjto(a);
  regisztralAjto(b);
  leA();
  assert.equal(aktualisKezelo(), b, 'a régi kezelő leiratkozása kiütötte az újat');
  regisztralAjto(a)();
  assert.equal(aktualisKezelo(), null);
});

test('⚠ az ajtó a REGISZTERT kérdezi hívásonként, nem a mountoláskori kezelőt zárja be', () => {
  const w = ablak();
  const le = telepitAjto(w);
  try {
    const elso = kezelo({ lap: 'elso', allapot: () => ({ ...ALLAPOT, lap: 'elso' }) });
    const masodik = kezelo({ lap: 'masodik', allapot: () => ({ ...ALLAPOT, lap: 'masodik' }) });

    const leElso = regisztralAjto(elso);
    const a1 = w.itStudio!.allapot();
    assert.equal(a1.ok && a1.allapot.lap, 'elso');

    leElso();
    regisztralAjto(masodik);
    const a2 = w.itStudio!.allapot();
    assert.equal(a2.ok && a2.allapot.lap, 'masodik', 'az ajtó a régi szerkesztőbe írt volna');
  } finally {
    regisztralAjto(kezelo())();
    le();
  }
});

// ── 2.2 — a három szabály ───────────────────────────────────────────────────

test('szerkesztő nélkül MINDEN metódus nevesített hibát ad, és egyik sem dob', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  regisztralAjto(kezelo())(); // azonnal le is iratkozunk → nincs szerkesztő
  try {
    const d = w.itStudio!;
    const szinkron = [
      d.allapot(),
      d.mezoIr('a', 'b', 'c'),
      d.blokkMozgat('a', 'fel'),
      d.blokkFelvesz('t'),
      d.blokkTorol('a'),
    ];
    for (const v of szinkron) {
      assert.equal(v.ok, false);
      assert.equal(v.ok === false && v.hiba, 'nincs_szerkeszto');
    }
    const m = await d.ment();
    assert.deepEqual(m, NINCS_SZERKESZTO);
  } finally {
    le();
  }
});

test('⚠ 1. szabály — a DOBÓ kezelő nevesített hibává szelídül, szinkronban és aszinkronban', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  const leK = regisztralAjto(
    kezelo({
      mezoIr: () => {
        throw new Error('a szerkesztő elszállt');
      },
      ment: async () => {
        throw new Error('a hálózat elszállt');
      },
    }),
  );
  try {
    const v = w.itStudio!.mezoIr('a', 'b', 'c');
    assert.equal(v.ok, false);
    assert.equal(v.ok === false && v.hiba, 'nem_tamogatott');
    assert.match(v.ok === false ? v.uzenet : '', /a szerkesztő elszállt/);

    const m = await w.itStudio!.ment();
    assert.equal(m.ok, false);
    assert.equal(m.ok === false && m.hiba, 'nem_tamogatott');
    assert.match(m.ok === false ? m.uzenet : '', /a hálózat elszállt/);
  } finally {
    leK();
    le();
  }
});

test('⚠ 2. szabály — minden válasz VESZTESÉG NÉLKÜL megy át JSON-on', () => {
  const w = ablak();
  const le = telepitAjto(w);
  const leK = regisztralAjto(kezelo());
  try {
    const d = w.itStudio!;
    const valaszok: unknown[] = [
      d.sugo(),
      d.allapot(),
      d.mezoIr('definition', 'def/title', 'x'),
      d.blokkMozgat('definition', 'fel'),
      d.blokkFelvesz('solution-faq'),
      d.blokkTorol('definition'),
    ];
    for (const v of valaszok) {
      assert.deepEqual(JSON.parse(JSON.stringify(v)), v, 'a válasz nem élte túl a JSON-t');
    }
  } finally {
    leK();
    le();
  }
});

test('⚠ 2. szabály — a nem sorosítható válasz NEVESÍTETT hiba, nem néma undefined', () => {
  const korkoros: Record<string, unknown> = { ok: true };
  korkoros.on_maga = korkoros;
  const f = haromSzabaly(() => korkoros as never);
  const v = f() as { ok: false; hiba: string };
  assert.equal(v.ok, false);
  assert.equal(v.hiba, 'nem_szerializalhato');
});

test('⚠ 2. szabály — a válasz a TÚLOLDALI kép, nem a nyers érték', () => {
  // ⚠ EZ a szabály tényleges mérése. A „minden válasz átmegy JSON-on" állítás
  // plain objektumokon TRIVIÁLISAN igaz — mutáció-teszttel mérve: a JSON-átengedés
  // kivétele úgy maradt zöld, hogy a szabály közben elveszett. Ezért olyan értékkel
  // mérünk, ami MEGY a JSON-on, de NEM azonos a képével.
  const nyers = {
    ok: true as const,
    mikor: new Date('2026-09-24T00:00:00.000Z'),
    hianyzo: undefined,
  };
  const v = haromSzabaly(() => nyers as never)() as Record<string, unknown>;

  assert.notEqual(v, nyers, 'a nyers objektumot kaptuk vissza, nem a JSON-képét');
  assert.equal(typeof v.mikor, 'string', 'a Date objektumként jött vissza — a sáv stringet lát');
  assert.equal('hianyzo' in v, false, 'az undefined mező bennmaradt — a sáv nem látja');
  assert.deepEqual(v, JSON.parse(JSON.stringify(nyers)));
});

test('rossz argumentum-alak ⇒ nevesített hiba, nem kivétel', () => {
  const w = ablak();
  const le = telepitAjto(w);
  const leK = regisztralAjto(kezelo());
  try {
    const rosszIrany = w.itStudio!.blokkMozgat('definition', 'oldalra' as 'fel');
    assert.equal(rosszIrany.ok === false && rosszIrany.hiba, 'rossz_argumentum');

    const rosszMezo = w.itStudio!.mezoIr('definition', 'def/title', 42 as unknown as string);
    assert.equal(rosszMezo.ok === false && rosszMezo.hiba, 'rossz_argumentum');
  } finally {
    leK();
    le();
  }
});

test('a haromSzabaly az ígéret elutasítását is elkapja', async () => {
  const f = haromSzabaly(async () => {
    throw new Error('bumm');
  });
  const v = (await f()) as { ok: false; hiba: string };
  assert.equal(v.ok, false);
  assert.equal(v.hiba, 'nem_tamogatott');
});

// ── az út ───────────────────────────────────────────────────────────────────

test('⚠ csak a TISZTA számjegy-szegmens index — a laza Number() több kulcsot elnyelne', () => {
  assert.deepEqual(utFeloldas('def/paragraphs/0'), ['def', 'paragraphs', 0]);
  assert.deepEqual(utFeloldas('/def//title/'), ['def', 'title']);

  // Mindegyik STRING kulcs a props-fában, pedig a `Number()` mindet számmá tenné.
  assert.deepEqual(utFeloldas('a/1e3'), ['a', '1e3']);
  assert.deepEqual(utFeloldas('a/ 1 '), ['a', ' 1 ']);
  assert.deepEqual(utFeloldas('a/-1'), ['a', '-1']);
  assert.deepEqual(utFeloldas('a/1.0'), ['a', '1.0']);

  // Oda-vissza: a szöveges alak visszaadja önmagát.
  assert.equal(utSzoveg(utFeloldas('items/0/q')), 'items/0/q');
});

// ── 2.7 — a verzió gépileg lekérdezhető ─────────────────────────────────────

test('a verzió az ablakról ÉS az állapotból is lekérdezhető, és egyezik', () => {
  const w = ablak();
  const le = telepitAjto(w);
  const leK = regisztralAjto(kezelo());
  try {
    const a = w.itStudio!.allapot();
    assert.equal(w.itStudio!.verzio, AJTO_VERZIO);
    assert.equal(a.ok && a.allapot.verzio, AJTO_VERZIO);
  } finally {
    leK();
    le();
  }
});

test('a verzió alakja SemVer, és a súgó minden műveletet megnevez', () => {
  assert.match(AJTO_VERZIO, /^\d+\.\d+\.\d+$/);
  for (const m of ['allapot()', 'mezoIr(blokkId, ut, ertek)', 'blokkMozgat(blokkId, irany)', 'blokkFelvesz(tipus)', 'blokkTorol(blokkId)', 'ment()']) {
    assert.ok(SUGO[m] !== undefined, `hiányzik a súgóból: ${m}`);
  }
});

// ── 1.3.0 — `studio-page-create`: a klón az ajtón ───────────────────────────

test('SPC lapKlonoz: a kezelőhöz megy az út, a válasz átmegy JSON-on', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  const hivasok: string[] = [];
  const leK = regisztralAjto(
    kezelo({
      lapKlonoz: async (ut: string) => {
        hivasok.push(ut);
        return { ok: true as const, lap: ut, uzenet: 'kész' };
      },
    }),
  );
  try {
    const v = await w.itStudio!.lapKlonoz('megoldasok/uj');
    assert.deepEqual(v, { ok: true, lap: 'megoldasok/uj', uzenet: 'kész' });
    assert.deepEqual(hivasok, ['megoldasok/uj']);
  } finally {
    leK();
    le();
  }
});

test('SPC lapKlonoz: üres vagy nem string út → rossz_argumentum, a kezelő nem hívódik', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  let hivas = 0;
  const leK = regisztralAjto(kezelo({ lapKlonoz: async () => ((hivas += 1), { ok: true as const }) }));
  try {
    for (const rossz of ['', '   ', 42 as unknown as string]) {
      const v = await w.itStudio!.lapKlonoz(rossz);
      assert.equal(!v.ok && v.hiba, 'rossz_argumentum');
    }
    assert.equal(hivas, 0);
  } finally {
    leK();
    le();
  }
});

// ⚠⚠ EZ AZ ÁLLÍTÁS ÁT VAN ÍRVA, NEM TÖRÖLVE — `studio-destructive-ops`, 2026-09-26.
//
// AMIT KORÁBBAN MÉRT: az ajtón NINCS lap-szintű rombolás vagy közzététel (`tiltott` névminta).
// AMI VÁLTOZOTT: a tulajdonos FELÜLÍRTA a döntést — a négy destruktív művelet FELKERÜLT az
// ajtóra, kétfázisú megerősítéssel. Ez az állítás tehát nem avult el, hanem a TÁRGYA mozdult
// el: nem a művelet HIÁNYÁT méri többé, hanem hogy KÉTFÁZISÚ. Egy törölt állítás itt a
// legrosszabb volna: a selftest zöld maradna arra, ami épp az új kockázat — hogy a művelet
// megerősítés nélkül üt.
test('SPC lapKlonoz szerkesztő nélkül → nincs_szerkeszto; a súgó megnevezi', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  regisztralAjto(kezelo())();
  try {
    assert.deepEqual(await w.itStudio!.lapKlonoz('x'), NINCS_SZERKESZTO);
    assert.ok(SUGO['lapKlonoz(ut)'] !== undefined);
  } finally {
    le();
  }
});

// ── 5.1–5.4 A NÉGY DESTRUKTÍV MŰVELET AZ AJTÓN ────────────────────────────────────────────

/** A négy ajtó-metódus neve, a fajta-listából — hogy egy új fajta ne tudjon kimaradni. */
const DESTRUKTIV_AJTO = {
  archivalas: 'lapArchival',
  lathatova: 'lathatova',
  kozzetetel: 'kozzetetel',
  visszavonas: 'visszavonas',
  'kozzetetel-elesites': 'kozzetetelEsElesites',
  visszaallitas: 'lapVisszaallit',
  'menu-kivetel': 'menuKivetel',
  'menu-kivetel-vissza': 'menuKivetelVissza',
} as const;

/** A SUGO-kulcs: a visszaállítás az ÚTTAL hívódik (`studio-door-1-7` D1), a többi csak azonosítóval. */
const hivDestruktiv = (w: { itStudio?: ItStudio }, fajta: DestruktivFajta, tervAzonosito?: unknown) =>
  fajta === 'visszaallitas'
    ? w.itStudio!.lapVisszaallit('megoldasok/archivalt', tervAzonosito as string)
    : (w.itStudio![DESTRUKTIV_AJTO[fajta]] as (t?: unknown) => Promise<DestruktivValasz>)(tervAzonosito);

const sugoKulcs = (nev: string) => (nev === 'lapVisszaallit' ? `${nev}(ut, tervAzonosito)` : `${nev}(tervAzonosito)`);

test('5.1 MIND a négy fajtának van ajtó-metódusa, és a SUGO mindegyiket dokumentálja', () => {
  const w = ablak();
  const le = telepitAjto(w);
  try {
    assert.equal(DESTRUKTIV_FAJTAK.length, 8, 'a fajta-lista megváltozott — a fedés is frissítendő');
    for (const fajta of DESTRUKTIV_FAJTAK) {
      const nev = DESTRUKTIV_AJTO[fajta];
      assert.equal(typeof w.itStudio![nev], 'function', `a(z) ${fajta} fajtának NINCS ajtó-metódusa`);
      const kulcs = sugoKulcs(nev);
      assert.ok(SUGO[kulcs] !== undefined, `a SUGO nem dokumentálja: ${kulcs}`);
      // ⚠ A súgó KIMONDJA a kétfázisúságot — aki a súgóból dolgozik, nem tud egyfázisúnak hinni.
      assert.match(SUGO[kulcs] ?? '', /kétfázisú/, `a(z) ${kulcs} súgója nem mondja ki a kétfázisúságot`);
    }
  } finally {
    le();
  }
});

test('5.4 a négy destruktív művelet szerkesztő nélkül `nincs_szerkeszto` — és egyik sem dob', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  regisztralAjto(kezelo())(); // azonnal le is iratkozunk → nincs szerkesztő
  try {
    for (const fajta of DESTRUKTIV_FAJTAK) {
      const v = await hivDestruktiv(w, fajta);
      assert.deepEqual(v, NINCS_SZERKESZTO, `a(z) ${fajta} nem nevesített hibát adott`);
    }
  } finally {
    le();
  }
});

test('5.4 az ÜRES terv-azonosító `rossz_argumentum`, és a kezelő MEG SEM HÍVÓDIK', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  let hivas = 0;
  const szamol = async (): Promise<DestruktivValasz> => ((hivas += 1), { ok: true, fazis: 'alkalmazva', uzenet: '' });
  const leK = regisztralAjto(
    kezelo({
      lapArchival: szamol,
      lathatova: szamol,
      kozzetetel: szamol,
      visszavonas: szamol,
      kozzetetelEsElesites: szamol,
      menuKivetel: szamol,
      menuKivetelVissza: szamol,
      lapVisszaallit: szamol,
    }),
  );
  try {
    for (const fajta of DESTRUKTIV_FAJTAK) {
      for (const rossz of ['', '   ', 5 as never, null as never]) {
        const v = await hivDestruktiv(w, fajta, rossz);
        assert.equal(v.ok === false && v.hiba, 'rossz_argumentum', `${fajta} elfogadta: ${JSON.stringify(rossz)}`);
      }
    }
    assert.equal(hivas, 0, 'a kezelő HÍVÓDOTT rossz argumentummal — egy elgépelt azonosító archiválhatna');
  } finally {
    leK();
    le();
  }
});

test('studio-door-1-7 D1: a `lapVisszaallit` az ÚTTAL hívódik — út nélkül rossz_argumentum, az út VÉGIGMEGY', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  const kapott: [string, string | undefined][] = [];
  const leK = regisztralAjto(
    kezelo({
      lapVisszaallit: async (ut, tervAzonosito) => (kapott.push([ut, tervAzonosito]), TERV_FAZIS(tervAzonosito)),
    }),
  );
  try {
    // ⚠ Út nélkül NEM „tervet kérek": a két string összemosása egy azonosítót útnak olvasna.
    for (const rossz of [undefined as never, '', '  ', 7 as never]) {
      const v = await w.itStudio!.lapVisszaallit(rossz);
      assert.equal(v.ok === false && v.hiba, 'rossz_argumentum', `út nélkül elfogadta: ${JSON.stringify(rossz)}`);
    }
    // Üres AZONOSÍTÓ az út mellett ugyanúgy elgépelés.
    const ures = await w.itStudio!.lapVisszaallit('megoldasok/archivalt', '');
    assert.equal(ures.ok === false && ures.hiba, 'rossz_argumentum');
    assert.equal(kapott.length, 0, 'rossz argumentummal a kezelő HÍVÓDOTT');

    const terv = await w.itStudio!.lapVisszaallit('megoldasok/archivalt');
    assert.equal(terv.ok && terv.fazis, 'terv');
    // 1.19.0: the apply phase reaches the handler again, with the plan id unchanged.
    await w.itStudio!.lapVisszaallit('megoldasok/archivalt', 'terv-1');
    assert.deepEqual(kapott, [
      ['megoldasok/archivalt', undefined],
      ['megoldasok/archivalt', 'terv-1'],
    ]);
  } finally {
    leK();
    le();
  }
});

test('studio-door-1-7 2.1: az `archivum()` a kezelő legárát adja, és szerkesztő nélkül nevesített hiba', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  try {
    assert.deepEqual(await w.itStudio!.archivum(), NINCS_SZERKESZTO);
    const leK = regisztralAjto(kezelo());
    try {
      assert.deepEqual(await w.itStudio!.archivum(), { ok: true, lapok: [{ lap: 'megoldasok/archivalt', nyelvek: ['hu'] }] });
    } finally {
      leK();
    }
  } finally {
    le();
  }
});

test('5.4 azonosító NÉLKÜL a TERV jön vissza, és a válasz átmegy JSON-on', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  const kapott: (string | undefined)[] = [];
  const leK = regisztralAjto(
    kezelo({
      lapArchival: async (id) => {
        kapott.push(id);
        return TERV_FAZIS(id);
      },
    }),
  );
  try {
    const v = await w.itStudio!.lapArchival();
    assert.equal(v.ok && v.fazis, 'terv');
    if (!v.ok || v.fazis !== 'terv') return assert.fail('nem terv');
    // ⚠ A `haromSzabaly` JSON-on átereszt; ha a terv nem sorosítható, itt `nem_szerializalhato` jönne.
    assert.equal(v.terv.tervAzonosito, 'terv-1');
    assert.match(v.terv.figyelmeztetes, /ARCHIVÁLÁSRA/);
    assert.deepEqual(JSON.parse(JSON.stringify(v)), v, 'a terv-válasz nem JSON-azonos');

    const alk = await w.itStudio!.lapArchival('terv-1');
    assert.equal(alk.ok && alk.fazis, 'alkalmazva');
    assert.deepEqual(kapott, [undefined, 'terv-1'], 'a terv-azonosító nem VÁLTOZATLANUL ment át');
  } finally {
    leK();
    le();
  }
});

test('5.5 a négy destruktív művelet SOSEM DOB — a dobó kezelő is nevesített hibává szelídül', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  const dobo = async (): Promise<DestruktivValasz> => {
    throw new Error('a végrehajtó elszállt');
  };
  const leK = regisztralAjto(
    kezelo({
      lapArchival: dobo,
      lathatova: dobo,
      kozzetetel: dobo,
      visszavonas: dobo,
      kozzetetelEsElesites: dobo,
      menuKivetel: dobo,
      menuKivetelVissza: dobo,
      lapVisszaallit: dobo,
    }),
  );
  try {
    for (const fajta of DESTRUKTIV_FAJTAK) {
      // 1.18.0: a TERV-fázis éri el a kezelőt (az alkalmazót az ajtó maga utasítja el).
      const v = await hivDestruktiv(w, fajta, undefined);
      assert.equal(v.ok, false, `a(z) ${fajta} DOBOTT a haromSzabaly alatt`);
      assert.equal(v.ok === false && v.hiba, 'nem_tamogatott');
      assert.match(v.ok === false ? v.uzenet : '', /a végrehajtó elszállt/);
    }
  } finally {
    leK();
    le();
  }
});

// ── seoIr — az ajtó 1.4.0 ───────────────────────────────────────────────────
//
// ⚠ MÉRT HIÁNY volt, nem bővítés. A `seoIr` a tárban RÉGÓTA megvolt és tesztelt, csak a
// FELÜLETRE nem volt kivezetve: a SEO-t az ember szerkeszthette, az agent nem. A `lapKlonoz`
// viszont `seo` NÉLKÜL hoz létre lapot, a láthatóvá tétel pedig követeli — az agent tehát
// tudott lapot csinálni, befejezni nem. Élőn 2026-09-26 ezen akadt el a szerkesztő.

test('seoIr: az ajtón át a REGISZTRÁLT kezelőhöz jut, mezőnként', () => {
  const w = ablak();
  const le = telepitAjto(w);
  const irasok: Array<[string, string | boolean]> = [];
  const leK = regisztralAjto(
    kezelo({
      seoIr: (mezo, ertek) => {
        irasok.push([mezo, ertek]);
        return { ok: true };
      },
    }),
  );
  try {
    assert.deepEqual(w.itStudio!.seoIr('title', 'Becslés | Példa'), { ok: true });
    assert.deepEqual(w.itStudio!.seoIr('description', 'Mit mér a becslés.'), { ok: true });
    assert.deepEqual(w.itStudio!.seoIr('noindex', true), { ok: true });
    assert.deepEqual(irasok, [
      ['title', 'Becslés | Példa'],
      ['description', 'Mit mér a becslés.'],
      ['noindex', true],
    ]);
  } finally {
    leK();
    le();
  }
});

// ⚠ A GÉP-EREDET állítása NEM ITT él, hanem az `ajto-kezelo.test.ts`-ben. MÉRVE
// 2026-09-26 mutációval: itt egy fixtúra-kezelő van regisztrálva, tehát az
// `ajto-kezelo.ts` ki sem fut — a kiütése ezt a fájlt ZÖLDEN hagyta. Egy állítás,
// ami a mért esetben nem tud elsülni, rosszabb a hiányzónál.

test('seoIr: ISMERETLEN mező nevesített hibát ad, és NEM ír', () => {
  const w = ablak();
  const le = telepitAjto(w);
  let irt = 0;
  const leK = regisztralAjto(kezelo({ seoIr: () => ((irt += 1), { ok: true }) }));
  try {
    const v = w.itStudio!.seoIr('kulcsszavak', 'x');
    assert.equal(v.ok, false);
    assert.equal(v.ok === false && v.hiba, 'ismeretlen_mezo');
    // ⚠ Az üzenet SOROLJA az ismerteket — különben az agent találgatna.
    assert.match(v.ok === false ? v.uzenet : '', /title, description, ogImage, canonical, noindex/);
    assert.equal(irt, 0, 'az ismeretlen mező ELJUTOTT a tárig');
  } finally {
    leK();
    le();
  }
});

test('seoIr: ROSSZ TÍPUS elutasítva — a szöveges mező nem vesz logikait, és fordítva', () => {
  const w = ablak();
  const le = telepitAjto(w);
  let irt = 0;
  const leK = regisztralAjto(kezelo({ seoIr: () => ((irt += 1), { ok: true }) }));
  try {
    const a = w.itStudio!.seoIr('title', true);
    assert.equal(a.ok === false && a.hiba, 'rossz_argumentum');
    const b = w.itStudio!.seoIr('noindex', 'igen');
    assert.equal(b.ok === false && b.hiba, 'rossz_argumentum');
    assert.equal(irt, 0, 'a rossz típus ELJUTOTT a tárig');
  } finally {
    leK();
    le();
  }
});

test('seoIr: szerkesztő nélkül `nincs_szerkeszto`, nem dobás', () => {
  const w = ablak();
  const le = telepitAjto(w);
  regisztralAjto(kezelo())();
  try {
    const v = w.itStudio!.seoIr('title', 'x');
    assert.equal(v.ok === false && v.hiba, 'nincs_szerkeszto');
  } finally {
    le();
  }
});

// ── fejIr — az ajtó 1.5.0 ───────────────────────────────────────────────────
//
// ⚠ MÉRT HIBA volt: a lap főcíme (`header.title`) nem volt sem az `allapot()`-ban, sem
// írható — a klónok a forrás főcímével ragadtak (élőn 2026-09-26, három lapon).

test('fejIr: az ajtón át a REGISZTRÁLT kezelőhöz jut; az ismeretlen mező és a rossz típus NEM', () => {
  const w = ablak();
  const le = telepitAjto(w);
  const irasok: Array<[string, string]> = [];
  const leK = regisztralAjto(
    kezelo({
      fejIr: (mezo, ertek) => {
        irasok.push([mezo, ertek]);
        return { ok: true };
      },
    }),
  );
  try {
    assert.deepEqual(w.itStudio!.fejIr('title', 'Bérszámfejtés a gyártásban'), { ok: true });
    const a = w.itStudio!.fejIr('backdrop', 'grid');
    assert.equal(a.ok === false && a.hiba, 'ismeretlen_mezo');
    // ⚠ Az üzenet SOROLJA az ismerteket — különben az agent találgatna.
    assert.match(a.ok === false ? a.uzenet : '', /title, keywordTitle/);
    const b = w.itStudio!.fejIr('title', 5 as never);
    assert.equal(b.ok === false && b.hiba, 'rossz_argumentum');
    assert.deepEqual(irasok, [['title', 'Bérszámfejtés a gyártásban']]);
  } finally {
    leK();
    le();
  }
});

test('fejIr: szerkesztő nélkül `nincs_szerkeszto`; a súgó megnevezi, és a serviceName-et NEM címként', () => {
  const w = ablak();
  const le = telepitAjto(w);
  regisztralAjto(kezelo())();
  try {
    const v = w.itStudio!.fejIr('title', 'x');
    assert.equal(v.ok === false && v.hiba, 'nincs_szerkeszto');
    assert.match(SUGO['fejIr(mezo, ertek)'] ?? '', /FŐCÍM/);
    assert.match(SUGO['fejIr(mezo, ertek)'] ?? '', /serviceName.*NEM a/);
  } finally {
    le();
  }
});

// ── A SÚGÓ A STUDIO GOMBJAIT NEVEZI MEG — éjszakai E2E, 2026-09-27 ─────────────
// A súgó „láthatóvá tétel"/„visszavonás"-t mondott, a gombok Élesítés/Elrejtés…; a `ment()`
// súgója szerint az ajtón nincs publikálás, holott 1.6.0 óta van. Egy agent, aki a súgót
// követi, olyan gombra küldené a szerkesztőt, ami nincs, és letagadná, amit tud.
test('SÚGÓ a négy lap-szintű művelet a mai GOMBNEVET mondja; a ment() és a lapKlonoz nem tagadja a kétfázisú utat', () => {
  for (const [kulcs, gomb] of [
    ['kozzetetel(tervAzonosito)', 'Publikálás…'],
    ['lathatova(tervAzonosito)', 'Élesítés'],
    ['visszavonas(tervAzonosito)', 'Elrejtés…'],
    ['lapArchival(tervAzonosito)', 'Archiválás…'],
  ] as const) {
    assert.ok((SUGO[kulcs] ?? '').includes(gomb), `a(z) ${kulcs} súgója nem nevezi meg a gombot: ${gomb}`);
  }
  assert.doesNotMatch(SUGO['ment()'] ?? '', /nincs rá metódus/, 'a ment() súgója tagadja a kozzetetel-t');
  assert.doesNotMatch(SUGO['lapKlonoz(ut)'] ?? '', /NEM lehet/, 'a lapKlonoz súgója tagadja a kétfázisú utat');
  assert.match(SUGO['lapKlonoz(ut)'] ?? '', /MINDEN nyelven/, 'a klón-súgó nem figyelmeztet az idegen angol szövegre');
});

// ── `site-structure-and-menu` 3.3 — a menü az ajtón, a referencia-Studio alakjában ──
test('AJTO-MENU a `menuSzerkeszt(muveletek, {tervAzonosito?})` a listát és az azonosítót VÉGIGVISZI; rossz alakra rossz_argumentum, a kezelő nem hívódik', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  const kapott: [unknown, string | undefined][] = [];
  const leK = regisztralAjto(
    kezelo({
      menuSzerkeszt: async (muveletek, tervAzonosito) => {
        kapott.push([muveletek, tervAzonosito]);
        return { ok: true, fazis: 'terv', terv: { nyelvek: ['hu', 'en'], sorok: [], figyelmeztetes: 'f' }, tervAzonosito: 'terv-9', kovetkezoLepes: 'x' };
      },
    }),
  );
  try {
    const lista = [{ fajta: 'beszur', szulo: '/megoldasok', href: '/megoldasok/adps', label: 'ADPS' }];
    for (const [m, o] of [
      [[], undefined],
      ['nem tömb', undefined],
      [lista, 'terv-1'],
      [lista, { tervAzonosito: '' }],
      [lista, { tervAzonosito: '  ' }],
    ] as [unknown, unknown][]) {
      const v = await w.itStudio!.menuSzerkeszt(m, o as never);
      assert.equal(v.ok === false && 'hiba' in v && v.hiba, 'rossz_argumentum', `elfogadta: ${JSON.stringify([m, o])}`);
    }
    assert.equal(kapott.length, 0, 'rossz argumentummal a kezelő HÍVÓDOTT');

    const terv = await w.itStudio!.menuSzerkeszt(lista);
    assert.equal(terv.ok && terv.fazis, 'terv');
    await w.itStudio!.menuSzerkeszt(lista, { tervAzonosito: 'terv-9' });
    assert.deepEqual(kapott, [
      [lista, undefined],
      [lista, 'terv-9'],
    ]);
  } finally {
    leK();
    le();
  }
});

test('AJTO-MENU-NINCS nyitott szerkesztő nélkül `nincs_szerkeszto`', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  try {
    const v = await w.itStudio!.menuSzerkeszt([{ fajta: 'torol', cel: '/x' }]);
    assert.equal(v.ok === false && 'hiba' in v && v.hiba, 'nincs_szerkeszto');
  } finally {
    le();
  }
});

// ── `page-read-create` 5.2 — a lap-készlet az ajtón (1.12.0) ──

const visszamond = (v: { ok: boolean }) => (v.ok === false && 'uzenet' in v ? JSON.parse(String(v.uzenet)) : null);
const hibaja = (v: { ok: boolean }) => (v.ok === false && 'hiba' in v ? v.hiba : null);

test('AJTO-LAPOK a négy művelet az argumentumokat VÉGIGVISZI; az opció alapértéke {}; rossz alakra rossz_argumentum', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  const leK = regisztralAjto(kezelo());
  try {
    const sz = await w.itStudio!.lapSzerkezet('megoldasok/x', 'en');
    assert.deepEqual(sz.ok && [sz.ut, sz.nyelv], ['megoldasok/x', 'en']);
    assert.deepEqual(visszamond(await w.itStudio!.lapLetrehoz('a', 'b')), ['a', 'b', {}]);
    assert.deepEqual(visszamond(await w.itStudio!.lapLetrehoz('a', 'b', { menuSzulo: null })), ['a', 'b', { menuSzulo: null }]);
    assert.deepEqual(visszamond(await w.itStudio!.nyelviValtozat(['a'], { nyelvek: ['en'], tervAzonosito: 't-1' })), [['a'], ['en'], 't-1']);
    assert.deepEqual(visszamond(await w.itStudio!.sablonLetrehoz('a', 'b', 'l2-solution')), ['a', 'b', 'l2-solution', {}]);

    const rossz: Promise<{ ok: boolean }>[] = [
      w.itStudio!.lapSzerkezet(''),
      w.itStudio!.lapSzerkezet('x', 1 as never),
      w.itStudio!.lapLetrehoz('', 'b'),
      w.itStudio!.lapLetrehoz('a', '  '),
      w.itStudio!.lapLetrehoz('a', 'b', 'opció' as never),
      w.itStudio!.nyelviValtozat([], { nyelvek: ['en'] }),
      w.itStudio!.nyelviValtozat(['a'], undefined as never),
      w.itStudio!.nyelviValtozat(['a'], { nyelvek: [] }),
      w.itStudio!.nyelviValtozat(['a'], { nyelvek: ['en'], tervAzonosito: ' ' }),
      w.itStudio!.sablonLetrehoz('a', 'b', ''),
      w.itStudio!.sablonLetrehoz('a', 'b', 'l2-solution', [] as never),
    ];
    for (const [i, v] of (await Promise.all(rossz)).entries()) assert.equal(hibaja(v), 'rossz_argumentum', `a(z) ${i}. rossz hívás átment`);
  } finally {
    leK();
    le();
  }
});

test('AJTO-LAPOK-NINCS nyitott szerkesztő nélkül mind a négy `nincs_szerkeszto`', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  try {
    for (const v of [
      await w.itStudio!.lapSzerkezet('x'),
      await w.itStudio!.lapLetrehoz('a', 'b'),
      await w.itStudio!.nyelviValtozat(['a'], { nyelvek: ['en'] }),
      await w.itStudio!.sablonLetrehoz('a', 'b', 'l2-solution'),
    ]) {
      assert.equal(hibaja(v), 'nincs_szerkeszto');
    }
  } finally {
    le();
  }
});

// ── 1.13.0 — `batch-lifecycle-mezomutat` 3.1 ──

test('AJTO-KOTEG az öt köteges metódus a SAJÁT fajtáját, az út-listát és az azonosítót viszi; rossz alakra rossz_argumentum', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  const leK = regisztralAjto(kezelo());
  try {
    const a = w.itStudio!;
    assert.deepEqual(visszamond(await a.lapLathatova(['a', 'b'])), ['lathatova', ['a', 'b'], null]);
    assert.deepEqual(visszamond(await a.lapVisszavon(['a'], { tervAzonosito: 't-1' })), ['visszavonas', ['a'], 't-1']);
    assert.deepEqual(visszamond(await a.draftPublikal(['a'])), ['kozzetetel', ['a'], null]);
    assert.deepEqual(visszamond(await a.draftPublikalEsElesit(['a'], {})), ['kozzetetel-elesites', ['a'], null]);
    assert.deepEqual(visszamond(await a.lapokArchival(['a', 'c'], { tervAzonosito: 't-2' })), ['archivalas', ['a', 'c'], 't-2']);

    const rossz: Promise<{ ok: boolean }>[] = [
      a.lapLathatova([]),
      a.lapVisszavon('megoldasok/x' as never),
      a.draftPublikal(['a', '  ']),
      a.draftPublikalEsElesit(['a'], 't-1' as never),
      a.lapokArchival(['a'], { tervAzonosito: '' }),
      a.lapokArchival(['a'], { tervAzonosito: 't', torles: true } as never),
    ];
    for (const [i, v] of (await Promise.all(rossz)).entries()) assert.equal(hibaja(v), 'rossz_argumentum', `a(z) ${i}. rossz hívás átment`);
  } finally {
    leK();
    le();
  }
});

test('AJTO-MEZOMUTAT a `hol` alapból "mindketto"; az út tömbbé oldódik; ismeretlen `hol` és üres blokk rossz_argumentum', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  const leK = regisztralAjto(kezelo());
  try {
    const a = w.itStudio!;
    assert.deepEqual(visszamond(await a.mezoMutat('faq', 'items/0/q')), ['faq', ['items', 0, 'q'], 'mindketto']);
    assert.deepEqual(visszamond(await a.mezoMutat('@fej', 'title', 'elonezet')), ['@fej', ['title'], 'elonezet']);
    for (const v of [await a.mezoMutat('faq', 'x', 'mindenhol' as never), await a.mezoMutat('', 'x'), await a.mezoMutat('faq', 3 as never)]) {
      assert.equal(hibaja(v), 'rossz_argumentum');
    }
  } finally {
    leK();
    le();
  }
});

test('AJTO-KOTEG-NINCS nyitott szerkesztő nélkül a köteg és a mezoMutat is `nincs_szerkeszto`', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  try {
    for (const v of [await w.itStudio!.lapokArchival(['a']), await w.itStudio!.draftPublikal(['a']), await w.itStudio!.mezoMutat('faq', 'x')]) {
      assert.equal(hibaja(v), 'nincs_szerkeszto');
    }
  } finally {
    le();
  }
});

test('SUGO-1.13 a köteg öt metódusa kétfázisúnak és EGY commitosnak, a mezoMutat mért és író-mentesnek mondja magát', () => {
  for (const nev of Object.values(KOTEGES_AJTO_NEV)) {
    const sz = SUGO[`${nev}(utak, {tervAzonosito?})`] ?? '';
    assert.match(sz, /kétfázisú/, `${nev}`);
    assert.match(sz, /EGY commit/, `${nev}`);
    assert.match(sz, /részleges siker NINCS/, `${nev}`);
  }
  assert.match(SUGO['mezoMutat(blokkId, ut, hol?)'] ?? '', /soha nem ír/);
  assert.match(SUGO['mezoMutat(blokkId, ut, hol?)'] ?? '', /NEM esik vissza a blokkra/);
});

test('AJTO-SK a sarokkartyaBeallit a vágott kulcsot viszi; üresre rossz_argumentum; szerkesztő nélkül nincs_szerkeszto; súgó', () => {
  const w = ablak();
  const le = telepitAjto(w);
  try {
    assert.equal(hibaja(w.itStudio!.sarokkartyaBeallit('excel')), 'nincs_szerkeszto');
    const leK = regisztralAjto(kezelo());
    try {
      assert.deepEqual(visszamond(w.itStudio!.sarokkartyaBeallit('  excel ')), ['excel']);
      assert.equal(hibaja(w.itStudio!.sarokkartyaBeallit('   ')), 'rossz_argumentum');
      assert.equal(hibaja(w.itStudio!.sarokkartyaBeallit(7 as unknown as string)), 'rossz_argumentum');
    } finally {
      leK();
    }
  } finally {
    le();
  }
  assert.match(SUGO['sarokkartyaBeallit(kartya)'] ?? '', /NYELVENKÉNT/);
});

test('AJTO-KEP a kepBeallit az utat tömbbé oldja és mindent végigvisz; rossz alakra rossz_argumentum; szerkesztő nélkül nincs_szerkeszto', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  const url = `/api/assets/${'a'.repeat(64)}.png`;
  try {
    assert.equal(hibaja(await w.itStudio!.kepBeallit('proza', 'kep', url, 'x')), 'nincs_szerkeszto');
    const leK = regisztralAjto(kezelo());
    try {
      assert.deepEqual(visszamond(await w.itStudio!.kepBeallit('esetek', 'items/0/kep', url, 'Alt')), ['esetek', ['items', 0, 'kep'], url, 'Alt']);
      for (const v of [
        await w.itStudio!.kepBeallit('', 'kep', url, 'x'),
        await w.itStudio!.kepBeallit('proza', '', url, 'x'),
        await w.itStudio!.kepBeallit('proza', 'kep', 'https://pelda.hu/k.png', 'x'),
        await w.itStudio!.kepBeallit('proza', 'kep', '/article-images/k.png', 'x'),
        await w.itStudio!.kepBeallit('proza', 'kep', url, '   '),
        await w.itStudio!.kepBeallit('proza', 'kep', url, 'x'.repeat(301)),
      ]) {
        assert.equal(hibaja(v), 'rossz_argumentum');
      }
    } finally {
      leK();
    }
  } finally {
    le();
  }
});

test('SUGO-1.14 a kepBeallit súgója kimondja: kép-slot, feltöltött cím, kötelező alt, mentetlen a ment()-ig', () => {
  const sz = SUGO['kepBeallit(blokkId, ut, assetUrl, alt)'] ?? '';
  assert.match(sz, /KÉP-SLOT/);
  assert.match(sz, /create_image_upload/);
  assert.match(sz, /KÖTELEZŐ/);
  assert.match(sz, /MENTETLENÜL/);
});

// ── 1.18.0 — `publish-via-studio-link`: élesre a SZEMÉLY teszi ────────────────────
//
// A lényegi állítás: az élesre ható ajtó-metódusok ALKALMAZÓ fázisa a kezelőt SOHA nem éri el —
// minden fajtára, nem egy kiválasztottra. A terv-fázis (azonosító nélkül) változatlanul átmegy.
test('every destructive door method passes its apply phase to the handler with the plan id', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  const hivasok: string[] = [];
  const figyel = (nev: string) => async (...a: unknown[]): Promise<DestruktivValasz> => {
    hivasok.push(`${nev}:${JSON.stringify(a)}`);
    return TERV_FAZIS(undefined);
  };
  const leK = regisztralAjto(
    kezelo({
      lapArchival: figyel('lapArchival'),
      lathatova: figyel('lathatova'),
      kozzetetel: figyel('kozzetetel'),
      visszavonas: figyel('visszavonas'),
      kozzetetelEsElesites: figyel('kozzetetelEsElesites'),
      menuKivetel: figyel('menuKivetel'),
      menuKivetelVissza: figyel('menuKivetelVissza'),
      lapVisszaallit: figyel('lapVisszaallit'),
    }),
  );
  try {
    for (const fajta of DESTRUKTIV_FAJTAK) {
      const v = await hivDestruktiv(w, fajta, 'terv-1');
      assert.notEqual(v.ok === false && v.hiba, 'szemely_teszi_elesre', `a(z) ${fajta} alkalmazó fázisa elutasítva`);
    }
    assert.equal(hivasok.length, DESTRUKTIV_FAJTAK.length, 'az alkalmazó fázis nem jutott el minden kezelőhöz');
    assert.ok(hivasok.every((h) => h.includes('terv-1')), 'a terv-azonosító nem ment át');
  } finally {
    leK();
    le();
  }
});

test('STUDIO-LINK a súgó élesre ható listája PONTOSAN a kapuzott metódusok: a destruktív gyár, a köteges gyár és a menü', () => {
  const kapuzott = new Set<string>([
    ...DESTRUKTIV_FAJTAK.map((f) => (f === 'visszaallitas' ? 'lapVisszaallit' : DESTRUKTIV_AJTO[f as keyof typeof DESTRUKTIV_AJTO])),
    ...Object.values(KOTEGES_AJTO_NEV),
    'menuSzerkeszt',
  ]);
  assert.deepEqual([...ELESRE_HATO_AJTO_METODUSOK].sort(), [...kapuzott].sort());
});

// ── 1.20.0 — `door-reload-after-conflict` ─────────────────────────────────────────────────────

test('DR-04 a konfliktus answer of ment() names the door step; the server sentence stays in front', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  const leK = regisztralAjto(kezelo({ ment: async () => ({ ok: false, hiba: 'konfliktus', uzenet: 'A lapot közben más is módosította.' }) }));
  try {
    const v = await w.itStudio!.ment();
    assert.equal(v.ok === false && v.hiba, 'konfliktus');
    const u = v.ok === false ? v.uzenet : '';
    assert.ok(u.startsWith('A lapot közben más is módosította.'));
    assert.ok(u.endsWith(KONFLIKTUS_AJTO_LEPES));
    // another error is passed through untouched
    const leK2 = regisztralAjto(kezelo({ ment: async () => ({ ok: false, hiba: 'mentes_sikertelen', uzenet: 'hálózat' }) }));
    const m = await w.itStudio!.ment();
    assert.equal(m.ok === false ? m.uzenet : '', 'hálózat');
    leK2();
  } finally {
    leK();
    le();
  }
});

test('DR-05 reloadDraft on the door: the argument guard, the handler call, and the help names it', async () => {
  const w = ablak();
  const le = telepitAjto(w);
  const kapott: unknown[] = [];
  const leK = regisztralAjto(kezelo({ reloadDraft: async (o) => (kapott.push(o), { ok: true, forras: 'published', uzenet: 'ok' }) }));
  try {
    for (const rossz of [null, 'igen', { discard: 'true' }]) {
      const v = await w.itStudio!.reloadDraft(rossz as never);
      assert.equal(v.ok === false && v.hiba, 'rossz_argumentum', JSON.stringify(rossz));
    }
    assert.equal(kapott.length, 0);
    const v = await w.itStudio!.reloadDraft({ discard: true });
    assert.deepEqual(JSON.parse(JSON.stringify(v)), { ok: true, forras: 'published', uzenet: 'ok' });
    assert.deepEqual(kapott, [{ discard: true }]);
    assert.ok(SUGO['reloadDraft({ discard })'] !== undefined);
    assert.match(SUGO['ment()'], /reloadDraft\(\{ discard: true \}\)/);
  } finally {
    leK();
    le();
  }
});
