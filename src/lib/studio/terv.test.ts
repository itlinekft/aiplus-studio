import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import type { ContentDoc, ContentStore, ContentVersion } from '../content-store/contract.ts';
import {
  HIANYZO,
  kanonikus,
  keszitsTerv,
  ketFazisu,
  tervAzonosito,
  ujjlenyomat,
} from './terv.ts';

// SELFTEST — `studio-mcp-surface` 3.1–3.6.
//
// A tárgy: a terv-azonosító MIRE érzékeny és mire NEM. A legfontosabb állítás nem az,
// hogy az elavult terv elutasít — hanem hogy a FÜGGETLEN írás NEM avítja el (3.2). Ez a
// különbség a referenciától, és ez az, amit egy tár-verziót hordozó azonosító elvesztene.
//
// ⚠ A protokoll-szcenáriók VALÓDI tárral futnak (`createFileStore`), nem attrapppal: egy
// magunk írta tár épp azt a kérdést kerülné meg, hogy a `head()` tényleg elmozdul-e.

const BAJT = (s: string) => new TextEncoder().encode(s);

function kornyezet() {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-terv-'));
  const store = createFileStore(gyoker);
  return { gyoker, store, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const ir = (store: ContentStore, path: string, s: string) =>
  store.commit([{ op: 'put', path, bytes: BAJT(s) }], { message: `próba: ${path}` });

// ── az ujjlenyomat ──────────────────────────────────────────────────────────

test('⚠ a HIÁNYZÓ dokumentum ujjlenyomata NEM az üres bájtsoré', () => {
  // A tár-szerződés külön `put`-ot és `delete`-et ad, mert a kettő más művelet. Ha itt
  // egybeesnének, egy törlést követő üres-írás NEM avítaná el a tervet.
  assert.notEqual(ujjlenyomat(null), ujjlenyomat(new Uint8Array(0)));
  assert.equal(ujjlenyomat(null), HIANYZO);
});

test('a HIÁNYZÓ jelölő nem ütközhet egy hash-sel', () => {
  // A sha256 hex 64 karakter [0-9a-f]-ből, a jelölő nem az — ezért nem lehet ütközés.
  assert.ok(!/^[0-9a-f]{64}$/.test(HIANYZO));
  assert.ok(ujjlenyomat(BAJT('x')).startsWith('sha256:'));
});

test('ugyanazok a bájtok ugyanazt az ujjlenyomatot adják, mások mást', () => {
  assert.equal(ujjlenyomat(BAJT('alma')), ujjlenyomat(BAJT('alma')));
  assert.notEqual(ujjlenyomat(BAJT('alma')), ujjlenyomat(BAJT('almb')));
});

// ── a kanonikus sorosítás ───────────────────────────────────────────────────

test('⚠⚠ a kulcs-SORREND nem változtatja az azonosítót', () => {
  // Ez nem szépészet: ha a sorrend számítana, ugyanaz a művelet két azonosítót kapna,
  // és a második alkalmazás HAMISAN utasítana el.
  assert.equal(kanonikus({ a: 1, b: 2 }), kanonikus({ b: 2, a: 1 }));
});

test('⚠ a NaN és az Infinity DOB — a JSON némán null-lá tenné', () => {
  assert.throws(() => kanonikus({ n: Number.NaN }), /\$\.n/);
  assert.throws(() => kanonikus({ n: Number.POSITIVE_INFINITY }), /\$\.n/);
});

test('⚠ az undefined értékű kulcs DOB — a JSON eldobná a kulcsot', () => {
  assert.throws(() => kanonikus({ cim: undefined }), /\$\.cim.*undefined/s);
});

test('⚠⚠ a Map, a Set és a Date DOB — mindhármat elvesztené a JSON', () => {
  // A `JSON.stringify(new Map([['a',1]]))` → "{}" — vagyis két KÜLÖNBÖZŐ terv ugyanazt a
  // sort adná, és az egyik azonosítója a másikra is illene.
  assert.equal(JSON.stringify({ m: new Map([['a', 1]]) }), '{"m":{}}'); // a veszély MÉRVE
  assert.throws(() => kanonikus({ m: new Map([['a', 1]]) }), /Map/);
  assert.throws(() => kanonikus({ s: new Set([1]) }), /Set/);
  assert.throws(() => kanonikus({ d: new Date(0) }), /Date/);
});

test('a körkörös hivatkozás DOB, nem akad végtelen ciklusba', () => {
  const a: Record<string, unknown> = {};
  a.self = a;
  assert.throws(() => kanonikus(a), /circular reference/);
});

test('a függvény és a symbol DOB', () => {
  assert.throws(() => kanonikus({ f: () => 1 }), /function/);
  assert.throws(() => kanonikus({ s: Symbol('x') }), /symbol/);
});

test('a tömb SORRENDJE viszont SZÁMÍT — az sorrend-jelentésű adat', () => {
  assert.notEqual(kanonikus({ blokkok: ['a', 'b'] }), kanonikus({ blokkok: ['b', 'a'] }));
});

// ── a terv-azonosító ────────────────────────────────────────────────────────

test('⚠⚠ a MŰVELET is benne van — azonos érintettekkel sem cserélhető fel két terv', () => {
  // Enélkül egy TÖRLÉSRE adott megerősítés egy ÁTÍRÁST is alkalmazna: a kétfázisú
  // megerősítés kijátszása, nem elméleti kockázat.
  const erintett = [{ path: 'pages/a.json', ujjlenyomat: ujjlenyomat(BAJT('x')) }];
  assert.notEqual(
    tervAzonosito({ mit: 'torles', path: 'pages/a.json' }, erintett),
    tervAzonosito({ mit: 'atiras', path: 'pages/a.json' }, erintett),
  );
});

test('az UJJLENYOMAT is benne van — azonos művelet más állapoton más azonosító', () => {
  const muvelet = { mit: 'torles', path: 'pages/a.json' };
  assert.notEqual(
    tervAzonosito(muvelet, [{ path: 'pages/a.json', ujjlenyomat: ujjlenyomat(BAJT('x')) }]),
    tervAzonosito(muvelet, [{ path: 'pages/a.json', ujjlenyomat: ujjlenyomat(BAJT('y')) }]),
  );
});

test('ugyanaz a művelet + ugyanaz az állapot ⇒ ugyanaz az azonosító', () => {
  const muvelet = { mit: 'torles', path: 'pages/a.json' };
  const erintett = [{ path: 'pages/a.json', ujjlenyomat: ujjlenyomat(BAJT('x')) }];
  assert.equal(tervAzonosito(muvelet, erintett), tervAzonosito(muvelet, erintett));
});

// ── a terv készítése ────────────────────────────────────────────────────────

test('⚠ az ÜRES érintett-lista DOB — egy sosem avuló terv nem védene semmit', async () => {
  const k = kornyezet();
  try {
    await assert.rejects(() => keszitsTerv(k.store, { mit: 'torles' }, []), /not a single document as affected/);
  } finally {
    k.takarit();
  }
});

test('az érintett utak RENDEZVE és duplikátum nélkül kerülnek a tervbe', async () => {
  const k = kornyezet();
  try {
    await ir(k.store, 'pages/b.json', 'B');
    const terv = await keszitsTerv(k.store, { mit: 'x' }, ['pages/b.json', 'pages/a.json', 'pages/b.json']);
    assert.deepEqual(terv.erintett.map((e) => e.path), ['pages/a.json', 'pages/b.json']);
    // A sorrend nem befolyásolhatja az azonosítót:
    const masik = await keszitsTerv(k.store, { mit: 'x' }, ['pages/a.json', 'pages/b.json']);
    assert.equal(terv.id, masik.id);
  } finally {
    k.takarit();
  }
});

test('a NEM LÉTEZŐ út is a tervbe kerül, HIÁNYZÓ ujjlenyomattal', async () => {
  const k = kornyezet();
  try {
    const terv = await keszitsTerv(k.store, { mit: 'letrehozas' }, ['pages/uj.json']);
    assert.deepEqual(terv.erintett, [{ path: 'pages/uj.json', ujjlenyomat: HIANYZO }]);
  } finally {
    k.takarit();
  }
});

test('⚠⚠ a HORGONY a tár feje — és az OLVASÁSOK ELŐTT kérjük le', async () => {
  // Ha a fejet az olvasások UTÁN kérnénk le, egy közben landoló írás FRISSEBB horgonyt
  // adna, mint a bájtok, amikből az ujjlenyomatot képeztük: a `commit()` CAS-a átmenne,
  // miközben a terv már elavult feltevésre épül.
  const hivasok: string[] = [];
  const fej = (oid: string): ContentVersion => ({ oid });
  let fejSzamlalo = 0;
  const attrapp: ContentStore = {
    async head() {
      hivasok.push('head');
      return fej(`fej-${++fejSzamlalo}`);
    },
    async read(path): Promise<ContentDoc | null> {
      hivasok.push(`read:${path}`);
      return { bytes: BAJT('x'), version: fej('mindegy') };
    },
    async list() {
      return [];
    },
    async commit() {
      throw new Error('a tervezés NEM ír');
    },
  };

  const terv = await keszitsTerv(attrapp, { mit: 'x' }, ['a', 'b']);
  assert.deepEqual(hivasok, ['head', 'read:a', 'read:b']);
  assert.equal(terv.horgony.oid, 'fej-1');
});

test('⚠ a HORGONY KÍVÜL van a hashen — különben visszajönne a livelock', async () => {
  const erintett = [{ path: 'a', ujjlenyomat: ujjlenyomat(BAJT('x')) }];
  const id = tervAzonosito({ mit: 'x' }, erintett);
  // A `tervAzonosito` nem is KAP horgonyt — a szerkezet zárja ki, nem a fegyelem.
  assert.equal(tervAzonosito({ mit: 'x' }, erintett), id);
  // És a forrásban sincs mód rá, hogy bekerüljön:
  const forras = readFileSync(new URL('./terv.ts', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  const fn = forras.slice(forras.indexOf('export function tervAzonosito'));
  const test = fn.slice(0, fn.indexOf('\n}'));
  assert.ok(!/horgony|version|oid/.test(test), 'a terv-azonosító tár-verziót lát — ez a livelock');
});

// ── a kétfázisú protokoll: a NÉGY spec-szcenárió ────────────────────────────

test('3.3 — terv-azonosító NÉLKÜL: felsorol, és a tár VÁLTOZATLAN', async () => {
  const k = kornyezet();
  try {
    await ir(k.store, 'pages/a.json', 'eredeti');
    const elotte = await k.store.head();

    let futott = false;
    const r = await ketFazisu(
      k.store,
      { muvelet: { mit: 'torles' }, erintettUtak: ['pages/a.json'] },
      async () => {
        futott = true;
        return 'nem szabadna';
      },
    );

    assert.equal(r.fazis, 'terv');
    assert.equal(futott, false, 'a végrehajtó lefutott terv-azonosító nélkül');
    assert.deepEqual(r.fazis === 'terv' ? r.terv.erintett.map((e) => e.path) : [], ['pages/a.json']);
    // A tár tényleg érintetlen — a fej sem mozdult:
    assert.equal((await k.store.head()).oid, elotte.oid);
    assert.equal(new TextDecoder().decode((await k.store.read('pages/a.json'))!.bytes), 'eredeti');

    // ⚠ D6: a válasz megnevezi a kilábalást, és VISZI a sikerhez vezető értéket.
    const v = r.fazis === 'terv' ? r.valasz : null;
    assert.ok(v && v.error.length > 0 && v.message.length > 0);
    assert.ok(v!.nextStep.includes(r.fazis === 'terv' ? r.terv.id : ''), 'a nextStep nem hozza a terv-azonosítót');
  } finally {
    k.takarit();
  }
});

test('a HELYES terv-azonosítóval a művelet lefut', async () => {
  const k = kornyezet();
  try {
    await ir(k.store, 'pages/a.json', 'eredeti');
    const terv = await keszitsTerv(k.store, { mit: 'torles' }, ['pages/a.json']);

    const r = await ketFazisu(
      k.store,
      { muvelet: { mit: 'torles' }, erintettUtak: ['pages/a.json'], tervAzonosito: terv.id },
      async (t) => {
        await k.store.commit([{ op: 'delete', path: 'pages/a.json' }], {
          message: 'terv szerint',
          expectedVersion: t.horgony,
          dependentPaths: t.erintett.map((e) => e.path),
        });
        return 'kész';
      },
    );

    assert.equal(r.fazis, 'alkalmazva');
    assert.equal(r.fazis === 'alkalmazva' ? r.eredmeny : null, 'kész');
    assert.equal(await k.store.read('pages/a.json'), null);
  } finally {
    k.takarit();
  }
});

test('3.4 — az ELAVULT terv elutasít, és a válasz az ÚJ tervet adja', async () => {
  const k = kornyezet();
  try {
    await ir(k.store, 'pages/a.json', 'eredeti');
    const terv = await keszitsTerv(k.store, { mit: 'torles' }, ['pages/a.json']);

    // Az ÉRINTETT dokumentum megváltozik:
    await ir(k.store, 'pages/a.json', 'közben más írta');

    let futott = false;
    const r = await ketFazisu(
      k.store,
      { muvelet: { mit: 'torles' }, erintettUtak: ['pages/a.json'], tervAzonosito: terv.id },
      async () => {
        futott = true;
        return null;
      },
    );

    assert.equal(r.fazis, 'elavult');
    assert.equal(futott, false, 'elavult terv mellett lefutott a művelet');
    assert.ok(r.fazis === 'elavult' && r.ujTerv.id !== terv.id, 'az új terv azonosítója nem változott');
    // ⚠ A válasz VISZI az új azonosítót — a hívó egy második kör nélkül kilábal.
    assert.ok(r.fazis === 'elavult' && r.valasz.nextStep.includes(r.ujTerv.id));
  } finally {
    k.takarit();
  }
});

test('⚠⚠ 3.2 — a FÜGGETLEN írás NEM avítja el a tervet (ez a különbség a referenciától)', async () => {
  const k = kornyezet();
  try {
    await ir(k.store, 'pages/a.json', 'eredeti');
    const terv = await keszitsTerv(k.store, { mit: 'torles' }, ['pages/a.json']);
    const fejElotte = (await k.store.head()).oid;

    // Valaki MÁSIK lapot ír. Ettől a TÁR FEJE elmozdul — és ez mérve van, különben a
    // teszt semmit nem bizonyítana: egy mozdulatlan fej mellett triviális a zöld.
    await ir(k.store, 'pages/masik.json', 'egy másik agent munkája');
    assert.notEqual((await k.store.head()).oid, fejElotte, 'a tár feje NEM mozdult — a teszt nem mérne semmit');

    const r = await ketFazisu(
      k.store,
      { muvelet: { mit: 'torles' }, erintettUtak: ['pages/a.json'], tervAzonosito: terv.id },
      async () => 'lefutott',
    );

    assert.equal(r.fazis, 'alkalmazva', 'a független írás érvénytelenítette a tervet — ez a livelock');
  } finally {
    k.takarit();
  }
});

test('3.6 — a MÁSODIK alkalmazás elutasít, mert az ujjlenyomat elmozdult', async () => {
  const k = kornyezet();
  try {
    await ir(k.store, 'pages/a.json', 'eredeti');
    const terv = await keszitsTerv(k.store, { mit: 'atiras' }, ['pages/a.json']);

    const hivas = (id: string) =>
      ketFazisu(
        k.store,
        { muvelet: { mit: 'atiras' }, erintettUtak: ['pages/a.json'], tervAzonosito: id },
        async () => {
          await ir(k.store, 'pages/a.json', 'új tartalom');
          return 'ok';
        },
      );

    assert.equal((await hivas(terv.id)).fazis, 'alkalmazva');
    assert.equal((await hivas(terv.id)).fazis, 'elavult');
  } finally {
    k.takarit();
  }
});

test('⚠⚠ A KIMONDOTT HATÁR: ha a művelet NEM mozdítja az ujjlenyomatot, a terv újra alkalmazható', async () => {
  // Ez nem hiba-jelentés, hanem a modul fejlécében kimondott eltérés MÉRÉSE. Valódi
  // egyszeri felhasználás OSZTOTT állapotot kívánna — architektúra-döntés, nem
  // implementációs részlet. Ugyanaz a műfaj, mint az `oauth.ts` újra beváltható kódja.
  const k = kornyezet();
  try {
    await ir(k.store, 'pages/a.json', 'változatlan');
    const terv = await keszitsTerv(k.store, { mit: 'nooop' }, ['pages/a.json']);

    let hanyszor = 0;
    const hivas = () =>
      ketFazisu(
        k.store,
        { muvelet: { mit: 'nooop' }, erintettUtak: ['pages/a.json'], tervAzonosito: terv.id },
        async () => {
          hanyszor += 1;
          // UGYANAZOK a bájtok mennek vissza — az ujjlenyomat nem mozdul.
          await ir(k.store, 'pages/a.json', 'változatlan');
          return 'ok';
        },
      );

    assert.equal((await hivas()).fazis, 'alkalmazva');
    assert.equal((await hivas()).fazis, 'alkalmazva', 'ha ez elavult lenne, a fejléc HATÁR-bekezdése elavult');
    assert.equal(hanyszor, 2);
  } finally {
    k.takarit();
  }
});

test('az üres string terv-azonosító TERVET kér, nem elavult elutasítást', async () => {
  // Egy kliens, ami az opcionális mezőt üresen küldi, ugyanazt kapja, mint aki elhagyja —
  // különben az első hívása megmagyarázhatatlan „elavult terv" hibával indulna.
  const k = kornyezet();
  try {
    await ir(k.store, 'pages/a.json', 'x');
    const r = await ketFazisu(
      k.store,
      { muvelet: { mit: 'x' }, erintettUtak: ['pages/a.json'], tervAzonosito: '' },
      async () => 'nem szabadna',
    );
    assert.equal(r.fazis, 'terv');
  } finally {
    k.takarit();
  }
});

test('IDEGEN terv-azonosító elutasít, és a művelet nem fut le', async () => {
  const k = kornyezet();
  try {
    await ir(k.store, 'pages/a.json', 'x');
    let futott = false;
    const r = await ketFazisu(
      k.store,
      { muvelet: { mit: 'x' }, erintettUtak: ['pages/a.json'], tervAzonosito: 'sha256:hamis' },
      async () => {
        futott = true;
        return null;
      },
    );
    assert.equal(r.fazis, 'elavult');
    assert.equal(futott, false);
  } finally {
    k.takarit();
  }
});

// ── 5.3 / 5.4: az elutasítás alakja és a kilábalás ──────────────────────────

test('5.3 — MINDKÉT terv-válasz hordozza a három mezőt, egyik sem üres', async () => {
  const k = kornyezet();
  try {
    await ir(k.store, 'pages/a.json', 'x');
    const terv = await ketFazisu(k.store, { muvelet: { mit: 'x' }, erintettUtak: ['pages/a.json'] }, async () => null);
    const elavult = await ketFazisu(
      k.store,
      { muvelet: { mit: 'x' }, erintettUtak: ['pages/a.json'], tervAzonosito: 'sha256:hamis' },
      async () => null,
    );
    for (const v of [terv.fazis === 'terv' ? terv.valasz : null, elavult.fazis === 'elavult' ? elavult.valasz : null]) {
      assert.ok(v !== null);
      for (const mezo of ['error', 'message', 'nextStep'] as const) {
        assert.ok(v![mezo].trim().length > 0, `üres ${mezo}`);
      }
    }
  } finally {
    k.takarit();
  }
});

test('⚠⚠ 5.4 — az elutasítás VISZI a sikerhez vezető értékeket, nem csak a hibát', async () => {
  // Puszta hibakód mellett a hívó TALÁLGAT, egy találgató agent pedig ugyanazt a bukó
  // hívást ismétli. Itt a szerver MÁR ISMERI a helyes terv-azonosítót és az érintett
  // utakat — tehát oda kell adnia, hogy ne kelljen egy második kör.
  const k = kornyezet();
  try {
    await ir(k.store, 'pages/a.json', 'x');
    await ir(k.store, 'pages/b.json', 'y');
    const r = await ketFazisu(
      k.store,
      { muvelet: { mit: 'x' }, erintettUtak: ['pages/a.json', 'pages/b.json'], tervAzonosito: 'sha256:hamis' },
      async () => null,
    );
    assert.equal(r.fazis, 'elavult');
    const v = r.fazis === 'elavult' ? r.valasz : null;
    assert.ok(v!.nextStep.includes(r.fazis === 'elavult' ? r.ujTerv.id : ''), 'hiányzik az ÚJ terv-azonosító');
    assert.ok(v!.nextStep.includes('pages/a.json') && v!.nextStep.includes('pages/b.json'), 'hiányoznak az érintett utak');
  } finally {
    k.takarit();
  }
});
