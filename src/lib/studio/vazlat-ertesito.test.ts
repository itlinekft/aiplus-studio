import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';

import { letrehozSzerkesztoTar } from './ajto-allapot.ts';
import { utBol } from './elonezet-reteg.ts';
import { readFileSync } from 'node:fs';

import {
  SZERKEZET_MENTES_KESLELTETES,
  SZERKEZETI_MUVELETEK,
  keslelteto,
  vazlatErtesito,
} from './vazlat-ertesito.ts';

/**
 * A VÁZLAT-ÉRTESÍTŐ SELFTESTJE — `studio-preview-structure` 3.1–3.3, 1.5.
 *
 * ⚠ VALÓDI tárral mér, nem csonkkal: a burkoló épp azt állítja, hogy a hívás ÁTMEGY és a
 * válasz változatlan. Egy csonk ezt nem tudná megmérni, csak azt, hogy a burkoló hív valamit.
 */

const LAP: PageDocument = {
  path: 'proba',
  template: 'content',
  allow: ['content-section'],
  header: { title: 'Próba' },
  blocks: [
    { id: 'egy', type: 'content-section', props: { title: 'Egy', items: ['a', 'b', 'c'] } },
    { id: 'ketto', type: 'content-section', props: { title: 'Kettő', items: [] } },
  ],
} as unknown as PageDocument;

function tarral() {
  const ertesitesek: PageDocument[] = [];
  const utemezett: (() => void)[] = [];
  const alap = letrehozSzerkesztoTar({
    lap: structuredClone(LAP),
    mintaPropsok: { 'content-section': { title: 'Új', items: [] } },
    ment: async () => ({ ok: true }),
  });
  const tar = vazlatErtesito(alap, (l) => ertesitesek.push(l), (fn) => utemezett.push(fn));
  /** A „tick vége": lefuttatja, amit a burkoló ütemezett. */
  const tick = () => {
    const sor = utemezett.splice(0);
    for (const fn of sor) fn();
  };
  return { tar, ertesitesek, tick };
}

test('a hat szerkezeti művelet neve rögzítve — a lista maga se csússzon el', () => {
  assert.deepEqual([...SZERKEZETI_MUVELETEK], [
    'blokkFelvesz',
    'blokkTorol',
    'blokkMozgat',
    'elemFelvesz',
    'elemTorol',
    'elemMozgat',
  ]);
});

test('3.1 szerkezeti művelet UTÁN értesítés jön, a friss dokumentummal', () => {
  const { tar, ertesitesek, tick } = tarral();
  const v = tar.blokkFelvesz('content-section');
  assert.equal(v.ok, true, 'a felvételnek sikerülnie kell, különben nem ezt mérjük');
  assert.equal(ertesitesek.length, 0, 'a tickben még nem — egy tick EGY értesítés');
  tick();
  assert.equal(ertesitesek.length, 1);
  assert.equal(ertesitesek[0]!.blocks.length, 3, 'az értesítés a MÁR MÓDOSÍTOTT lapot vigye');
});

test('3.2 mező-írás NEM értesít — a keret gépelés közben nem tölthet újra', () => {
  const { tar, ertesitesek, tick } = tarral();
  const v = tar.mezoIr('egy', utBol('title'), 'Átírva');
  assert.equal(v.ok, true);
  tick();
  assert.equal(ertesitesek.length, 0, 'a mező-írás szerkezetileg nem változtat semmit');
  assert.equal(tar.lapMost().blocks[0]!.props.title, 'Átírva', 'az írás azért MEGTÖRTÉNT');
});

test('3.3 egy tickben kiadott több művelet EGY értesítést ad', () => {
  const { tar, ertesitesek, tick } = tarral();
  tar.blokkFelvesz('content-section');
  tar.blokkFelvesz('content-section');
  tar.elemFelvesz('egy', utBol('items'));
  tick();
  assert.equal(ertesitesek.length, 1, 'három művelet, egy renderelés');
  assert.equal(ertesitesek[0]!.blocks.length, 4, 'és a legutolsó állapotot vigye');
});

test('a SIKERTELEN művelet NEM értesít — az újratöltés ott csak villogás volna', () => {
  const { tar, ertesitesek, tick } = tarral();
  const v = tar.blokkTorol('nincs-ilyen-blokk');
  assert.equal(v.ok, false, 'ismeretlen blokkra elutasítás jár');
  tick();
  assert.equal(ertesitesek.length, 0);
});

test('⚠ ELEM-MOZGATÁS is értesít — ezt egy ujjlenyomat-alapú megoldás elvétené', () => {
  const { tar, ertesitesek, tick } = tarral();
  // Két azonos ALAKÚ elem cseréje: a szöveget kiürítve megkülönböztethetetlenek volnának.
  const v = tar.elemMozgat('egy', utBol('items'), 2, 'fel');
  assert.equal(v.ok, true);
  tick();
  assert.equal(ertesitesek.length, 1, 'a mozgatás szerkezet — a keretnek újra kell töltenie');
  assert.deepEqual(ertesitesek[0]!.blocks[0]!.props.items, ['a', 'c', 'b']);
});

test('a burkoló ÁTENGEDI a választ és a többi metódust', () => {
  const { tar } = tarral();
  assert.equal(typeof tar.feliratkoz, 'function', 'a feliratkozás nem veszhet el');
  assert.equal(tar.allapot().lap, 'proba');
  const v = tar.blokkFelvesz('nincs-ilyen-tipus');
  assert.equal(v.ok, false, 'a hibát a TÁR adja, a burkoló nem nyeli el');
});

// ── A FÉK — `studio-preview-structure` 5.5 ───────────────────────────────────
//
// ⚠⚠ MIÉRT ITT, ÉS NEM E2E-BEN. MÉRVE 2026-09-26, mutációval: az e2e „hat művelet egy
// ablakban EGY újratöltést ad" állítása a fék KIÜTÉSE után is ZÖLD maradt (7 passed).
// Az ok: fék nélkül a hat mentés egymásra fut, és a compare-and-set a másodikat
// elutasítja — a `jelez()` pedig csak SIKERES mentésre tölt újra. Vagyis egyetlen
// újratöltés KÉT különböző mechanizmusból is kijöhet (fék VAGY ütközés-elnyelés), és az
// e2e a kettőt nem tudja szétválasztani. Egy állítás, ami így nem tud pirosra váltani,
// nem állítás — ezért az e2e-ből KIKERÜLT, és ide jött, ahol az ütemezés IZOLÁLTAN mérhető.

/**
 * A fék ablaka KÉZZEL zárva: a teszt nyitja, a teszt zárja. ⚠ Valódi órával (`keslelteto(60)`) ez a teszt terhelés
 * alatt bukott (mérve 2026-11-06: 24 futásból 4, négy párhuzamos körrel; egy kiadás-kapuban is): hat `setTimeout(1)`
 * együtt túlnyúlt a 60 ms-on, és jött egy második értesítés. A fék logikája óra nélküli (`fuggoben` + ütemező), ezért
 * az ablak itt az ütemező sora, nem egy időtartam. A `keslelteto` bekötését a produkciós teszt nézi.
 */
function kezziAblak() {
  const sor: (() => void)[] = [];
  return {
    utemez: (fn: () => void) => {
      sor.push(fn);
    },
    zar: () => {
      for (const fn of sor.splice(0)) fn();
    },
  };
}

/** Az ablakon BELÜL, külön makrotaskokban érkező jelzések száma → ennyi értesítés az ablak zárásakor. */
async function fekAblakban(jelzesek: number): Promise<number> {
  const ertesitesek: unknown[] = [];
  const alap = letrehozSzerkesztoTar({
    lap: structuredClone(LAP),
    mintaPropsok: { 'content-section': { title: 'Új', items: [] } },
    ment: async () => ({ ok: true }),
  });
  const ablak = kezziAblak();
  const tar = vazlatErtesito(alap, (l) => ertesitesek.push(l), ablak.utemez);
  for (let i = 0; i < jelzesek; i += 1) {
    tar.blokkFelvesz('content-section');
    // KÜLÖN makrotask — épp az az alakzat, amit a fék össze kell fogjon.
    await new Promise((r) => setTimeout(r, 1));
  }
  ablak.zar();
  return ertesitesek.length;
}

test('5.5 a FÉK: hat jelzés az ablakon belül, KÜLÖN tickekben → EGY értesítés', async () => {
  assert.equal(await fekAblakban(6), 1, 'a fék nem fogta össze a sorozatot');
});

test('5.5 fék NÉLKÜL (azonnali ütemező) ugyanaz a sorozat HAT értesítést ad', async () => {
  /*
   * ⚠ EZ A KONTRASZT az, ami a fenti állítást állítássá teszi: megmutatja, hogy a
   * különbség VALÓBAN az ütemezőn múlik, nem a burkoló per-tick kötegelésén. A `3.3`
   * ugyanis EGY tickben mér, és az bármelyik ütemezővel egy értesítést ad.
   */
  const ertesitesek: unknown[] = [];
  const alap = letrehozSzerkesztoTar({
    lap: structuredClone(LAP),
    mintaPropsok: { 'content-section': { title: 'Új', items: [] } },
    ment: async () => ({ ok: true }),
  });
  const tar = vazlatErtesito(alap, (l) => ertesitesek.push(l), (fn) => fn());
  for (let i = 0; i < 6; i += 1) {
    tar.blokkFelvesz('content-section');
    await new Promise((r) => setTimeout(r, 1));
  }
  assert.equal(ertesitesek.length, 6, 'azonnali ütemezővel minden művelet külön értesít');
});

test('5.5 az ablak UTÁN érkező jelzés ÚJ értesítést kap — a fék nem nyel el örökre', async () => {
  const ertesitesek: unknown[] = [];
  const alap = letrehozSzerkesztoTar({
    lap: structuredClone(LAP),
    mintaPropsok: { 'content-section': { title: 'Új', items: [] } },
    ment: async () => ({ ok: true }),
  });
  const ablak = kezziAblak();
  const tar = vazlatErtesito(alap, (l) => ertesitesek.push(l), ablak.utemez);
  tar.blokkFelvesz('content-section');
  ablak.zar();
  assert.equal(ertesitesek.length, 1, 'az első ablak nem sült el');
  tar.blokkFelvesz('content-section');
  ablak.zar();
  assert.equal(ertesitesek.length, 2, 'a fék a MÁSODIK sorozatot is elnyelte — az örök csend');
});

test('5.5 a PRODUKCIÓS bekötés a féket használja, nem azonnali ütemezőt', () => {
  /*
   * ⚠ A fenti három állítás a MODULT méri. Ez azt méri, hogy a felület TÉNYLEGESEN ezt
   * köti be — enélkül a modul tökéletes lehet, miközben a `lap-szerkeszto.tsx`
   * `queueMicrotask`-ot ad át, és a fék sehol nem hat. A hívási helyet nézzük, nem kommentet.
   */
  const forras = readFileSync(new URL('../../components/studio/lap-szerkeszto.tsx', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  assert.ok(forras.includes('vazlatErtesito('), 'a burkoló nincs bekötve');
  assert.ok(
    /*
     * ⚠ Az ablak 900 karakter, és ez MÉRÉS: a visszahívás törzse a néma-hiba javításakor
     * megnőtt, és a korábbi 200-as ablak ettől bukott — pedig a bekötés ÉP volt. Egy szűk
     * ablak itt hamis pirosat ad, ami a legrosszabb fajta: leszoktat a kapuról.
     */
    /vazlatErtesito\([\s\S]{0,900}?keslelteto\(SZERKEZET_MENTES_KESLELTETES\)/.test(forras),
    'a burkoló NEM a fékkel van bekötve — a fék így nem hat',
  );
  assert.ok(SZERKEZET_MENTES_KESLELTETES >= 500, `a fék ${SZERKEZET_MENTES_KESLELTETES} ms — ennyi nem fék`);
});

test('⚠ a szerkezeti auto-mentés BUKÁSA nem tűnhet el némán', () => {
  /*
   * ⚠⚠ MIÉRT ÁLLÍTÁS EZ. Az auto-mentés nem a művelet-sáv `futtat`-ján megy, tehát a
   * bukása magától SEHOL nem látszik: a keret nem tölt újra (a `jelez` csak sikerre tölt),
   * hibajel pedig nincs — a szerkesztő azt hiszi, hogy a szerkezeti változása mentve van,
   * holott nincs. Ez a `set-code-quality.md` tiltott alakja: „NEVER silently swallow errors".
   *
   * ⚠ MÉRT aktualitás (2026-09-26): az `l4-content` `allow`-ja `content-difference`-szel
   * bővült, és a validátor `allow == template allow`-t kér — egy régi kóddal betöltött
   * dokumentum mentése tehát VALÓBAN elutasításra kerülhet. Nem elméleti eset.
   *
   * A hívási helyet nézzük, nem kommentet.
   */
  const forras = readFileSync(new URL('../../components/studio/lap-szerkeszto.tsx', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

  // A bukott válasz TOVÁBB MEGY: van `!v.ok` ág, és az jelez.
  assert.ok(
    /alap\.ment\(\)\s*\.then\(/.test(forras),
    'az auto-mentés válaszát senki nem veszi át — `alap.ment()` eldobva',
  );
  assert.ok(/!v\.ok/.test(forras), 'nincs a bukásra ágazó feltétel');
  assert.ok(/AUTO_MENTES_HIBA/.test(forras), 'a bukás nem kerül ki a felületre');
  // ⚠ És a KORÁBBI, néma alak SEHOL nem állhat vissza.
  assert.ok(
    !/\(\)\s*=>\s*void\s+alap\.ment\(\)/.test(forras),
    'visszaállt a NÉMA alak: `() => void alap.ment()` — a bukás így nyom nélkül elveszik',
  );
});
