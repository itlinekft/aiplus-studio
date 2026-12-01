import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ERROR_LABEL,
  isPublished,
  validatePage,
  type BlockInstance,
  type PageDocument,
} from './block-model.ts';
import { szukit } from './types.ts';

// A BLOKK-MODELL SELFTESTJE.
//
// Futtatás:  npm run check:blocks     (vagy: node --test src/lib/blocks/)
//
// ⚠ MIÉRT SAJÁT REGISZTER, ÉS NEM A GLOBÁLIS. A globális `REGISTRY` ma ÜRES
// (a bejegyzéseket a `solution-page-blocks` hozza). Üres regiszter ellen minden
// ág TRIVIÁLISAN bukna — a teszt zöld volna, és semmit nem mérne. Ezért a
// selftest saját, kétbejegyzéses regiszterrel dolgozik: így a „létezik" és a
// „megengedett" tengely valóban SZÉT tud csúszni, és a teszt látja a különbséget.

// ⚠ A készlet ma NÉVLISTA, nem objektum: a `validatePage` tagságot mér, és a
// regiszter típus-tengelye tisztán fordítási idejű (`BlockPropsByType`).
const REG = ['hero', 'prose', 'gallery'] as const;

const block = (id: string, type: string, props: Record<string, unknown> = {}): BlockInstance => ({
  id,
  type,
  props,
});

const page = (over: Partial<PageDocument> = {}): PageDocument => ({
  path: 'megoldasok/proba',
  template: 'l2-solution',
  templateLabel: 'Megoldás-lap',
  allow: ['hero', 'prose'],
  blocks: [block('b1', 'hero'), block('b2', 'prose')],
  ...over,
});

/**
 * A dobott hibát ADJA VISSZA. A `node:assert` `throws`-a `undefined`-ot ad, tehát
 * az üzenetet nem lehet rajta tovább mérni — márpedig itt pont az üzenet a termék:
 * a D3 szerint a hibának meg kell NEVEZNIE, mi és hol romlott el.
 */
function caught(fn: () => unknown): Error {
  try {
    fn();
  } catch (e) {
    return e as Error;
  }
  throw new Error('a hívás NEM dobott, pedig kellett volna');
}

// ── 1.2 · JSON round-trip és SORREND-megőrzés ───────────────────────────────

test('1.2 a dokumentum JSON round-tripet túlél, és a blokkok SORRENDJE megmarad', () => {
  const original = page({
    blocks: [
      block('b1', 'hero', { title: { hu: 'Első', en: 'First' } }),
      block('b2', 'prose', { body: { hu: 'Második', en: 'Second' } }),
      block('b3', 'prose', { body: { hu: 'Harmadik', en: 'Third' } }),
    ],
    publishAt: '2026-09-23T10:00:00.000Z',
    // A SEO-cím `Localized` (a bérlő nyelvein); a mag-szövegből szűkítve, hogy a csak-magyar bérlőn is forduljon.
    seo: { title: szukit({ hu: 'Cím', en: 'Title' }), noindex: false },
  });

  const round = JSON.parse(JSON.stringify(original)) as PageDocument;

  assert.deepEqual(round, original, 'a round-trip nem veszíthet mezőt');
  assert.deepEqual(
    round.blocks.map((b) => b.id),
    ['b1', 'b2', 'b3'],
    'a tömb SORRENDJE a lap sorrendje — a round-trip nem rendezheti át',
  );
  // A sorrend nem az id-kből, hanem a TÖMB POZÍCIÓJÁBÓL jön: a 3. elem propja a
  // harmadiké. Ha valaki egyszer rendezésre cserélné a bejárást, ez a sor bukik.
  assert.deepEqual(round.blocks[2].props, { body: { hu: 'Harmadik', en: 'Third' } });
});

test('1.2 a validáció UGYANAZT a lapot adja vissza (modul-szintű hívhatóság)', () => {
  const p = page();
  assert.equal(validatePage(p, REG), p, 'ugyanaz a referencia — `export const x = validatePage({…})`');
});

// ── 2.2 / 2.3 · a NÉGY hibaág, külön-külön, MEGKÜLÖNBÖZTETHETŐEN ────────────

test('2.2 (a) ismeretlen típus az ENGEDÉLYLISTÁN dob', () => {
  const err = caught(() => validatePage(page({ allow: ['hero', 'prosé'] }), REG));
  assert.match(err.message, /"prosé"/, 'nevezze meg az elgépelt típust');
  assert.match(err.message, /hero, prose, gallery/, 'sorolja fel, mi LETT VOLNA jó');
  assert.ok(err.message.startsWith(ERROR_LABEL));
});

test('2.2 (b) a blokk ismeretlen típusa dob', () => {
  const err = caught(() => validatePage(page({ allow: ['hero', 'prose', 'kacsa'], blocks: [block('b1', 'kacsa')] }), REG));
  // Az (a) ág ELŐBB fut: az `allow`-ban is ott a rossz típus. Ez szándékos —
  // a listát javítva a (b) ág jön elő. Itt most az (a) üzenetét kapjuk:
  assert.match(err.message, /ENGEDÉLYLISTÁN|Ismeretlen blokktípus/);

  // A tiszta (b) eset: az allow rendben van, a BLOKK típusa nem létezik.
  const err2 = caught(() => validatePage(page({ blocks: [block('b1', 'kacsa')] }), REG));
  assert.match(err2.message, /"kacsa"/);
  assert.match(err2.message, /1\. blokk/, 'nevezze meg, HÁNYADIK blokk');
});

test('2.2 (c) LÉTEZŐ, de nem engedélyezett típus dob — és MÁS üzenettel, mint (b)', () => {
  const err = caught(() => validatePage(page({ blocks: [block('b1', 'gallery')] }), REG));
  assert.match(err.message, /"gallery"/);
  assert.match(err.message, /LÉTEZIK a regiszterben/, 'a két ág ne legyen összetéveszthető');
  assert.doesNotMatch(err.message, /Ismeretlen blokktípus:/);
});

test('2.2 (d) ÜRES és ÜTKÖZŐ blokk-id is dob, külön üzenettel', () => {
  const empty = caught(() => validatePage(page({ blocks: [block('', 'hero')] }), REG));
  assert.match(empty.message, /D4/);

  const whitespace = caught(() => validatePage(page({ blocks: [block('   ', 'hero')] }), REG));
  assert.match(
    whitespace.message,
    /ÜRES blokk-azonosító/,
    'a csak-whitespace id HIÁNYZÓ, nem érvényes',
  );

  const clash = caught(() =>
    validatePage(page({ blocks: [block('same', 'hero'), block('same', 'prose')] }), REG),
  );
  assert.match(clash.message, /1\. és 2\./, 'nevezze meg MINDKÉT ütköző pozíciót');
  assert.match(clash.message, /"hero", "prose"/, 'és a típusaikat is');
});

// ── 2.3 · a KÉT TENGELY függetlensége ───────────────────────────────────────

test('2.3 egy ÚJ regiszter-bejegyzés EGYETLEN meglévő dokumentumot sem tesz szélesebbé', () => {
  const p = page({ blocks: [block('b1', 'hero'), block('b2', 'prose')] });
  assert.equal(validatePage(p, REG), p);

  // A regiszter bővül egy új típussal — ez a fejlesztő mozdulata.
  const WIDER = [...REG, 'video-embed'] as const;

  // A meglévő lap ettől nem lesz sem érvénytelen…
  assert.equal(validatePage(p, WIDER), p, 'a bővítés nem törhet el meglévő dokumentumot');

  // …sem megengedőbb: az új típus a lapon TOVÁBBRA IS tilos, mert az `allow`
  // a SABLON tulajdonsága, és azt senki nem mozdította (D2).
  assert.throws(
    () => validatePage(page({ blocks: [block('b1', 'video-embed')] }), WIDER),
    /NINCS ENGEDÉLYEZVE/,
    'a készlet bővítése NEM bővíti egyetlen sablon engedélyét sem',
  );
});

test('2.3 és fordítva: a szűk engedélylista nem korlátozza a KÉSZLETET', () => {
  const narrow = page({ allow: ['hero'], blocks: [block('b1', 'hero')] });
  assert.equal(validatePage(narrow, REG), narrow);
  // a `prose` és a `gallery` létezik, csak ezen a sablonon nem áll:
  assert.throws(() => validatePage(page({ allow: ['hero'] }), REG), /NINCS ENGEDÉLYEZVE/);
});

// ── 2.4 · nincs olyan kódág, ami KIHAGYJA a hibás blokkot ───────────────────

test('2.4 a hibás blokk sosem „marad ki" — a lap EGÉSZE bukik, bárhol is áll', () => {
  // A hibás blokk ELSŐ, KÖZÉPSŐ és UTOLSÓ pozícióban is megállítja a validációt.
  // Ez az a hibaosztály, amit a D3 kimond: a kihagyott blokk üres szekciót adna,
  // és az pontosan úgy néz ki, mint egy szándékosan rövid lap.
  const positions = [0, 1, 2];
  for (const at of positions) {
    const blocks = [block('b1', 'hero'), block('b2', 'prose'), block('b3', 'prose')];
    blocks[at] = block(`bad${at}`, 'nincs-ilyen');
    assert.throws(
      () => validatePage(page({ blocks }), REG),
      /Ismeretlen blokktípus:/,
      `a ${at + 1}. pozíción álló hibás blokk sem maradhat ki`,
    );
  }

  // És a validáció nem ad vissza SEMMILYEN részleges eredményt: nincs olyan ág,
  // ahol lapot kapnánk vissza hibás blokkal. Ha valaki egyszer `continue`-t írna
  // a `throw` helyére, ez a sor bukik.
  let returned: unknown = 'nem futott le';
  try {
    returned = validatePage(page({ blocks: [block('b1', 'nincs-ilyen')] }), REG);
  } catch {
    returned = 'dobott';
  }
  assert.equal(returned, 'dobott', 'a hibás dokumentum SOHA nem tér vissza értékkel');
});

// ── publishAt — a hiányzó mező PUBLIKÁLT ────────────────────────────────────

test('a hiányzó `publishAt` PUBLIKÁLT, a null DRAFT, a jövőbeli ÜTEMEZETT', () => {
  const now = new Date('2026-09-23T12:00:00.000Z');
  assert.equal(isPublished(page(), now), true, 'a hiányzó mező = publikált');
  assert.equal(isPublished(page({ publishAt: null }), now), false, 'null = draft');
  assert.equal(isPublished(page({ publishAt: '2026-09-23T11:59:59.000Z' }), now), true);
  assert.equal(isPublished(page({ publishAt: '2026-09-23T12:00:01.000Z' }), now), false);
  assert.throws(() => isPublished(page({ publishAt: 'tegnap' }), now), /Értelmezhetetlen/);
});

test('first-tenant-fixes 1.2 (f) a kapcsolat-blokk ismeretlen űrlap-mezője és kapcsolattartó-kulcsa dob, a jó átmegy', () => {
  const reg = ['landing-contact'] as const;
  const lap = (props: Record<string, unknown>) => page({ allow: ['landing-contact'], blocks: [block('contact', 'landing-contact', { heading: 'K', ...props })] });
  const jo = { urlap: { mezok: [{ fajta: 'nev', kotelezo: true }, { fajta: 'valasztas', cimke: 'Hol?', opciok: ['A', 'B'] }], adatkezeles: { href: '/adatkezeles', cimke: 'Adatkezelés' } }, kapcsolattartok: [{ nev: 'Minta Anna', telefon: '+36 1 234 5678' }] };
  assert.doesNotThrow(() => validatePage(lap(jo), reg));
  const e1 = caught(() => validatePage(lap({ urlap: { mezok: [{ fajta: 'fajl' }] } }), reg));
  assert.match(e1.message, /ismeretlen fajta „fajl"/);
  assert.match(e1.message, /"contact"/);
  const e2 = caught(() => validatePage(lap({ kapcsolattartok: [{ nev: 'A', fax: '1' }] }), reg));
  assert.match(e2.message, /ismeretlen kulcs „fax"/);
});
