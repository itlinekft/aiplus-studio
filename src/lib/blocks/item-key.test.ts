import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  KEY_MAX_LENGTH,
  freeKey,
  isValidKey,
  keyArray,
  keySource,
  pairByKey,
  slugFrom,
  type KeyedRow,
} from './item-key.ts';

// 3.2 — a kulcs-generátor selftestje. A három állítás, amit a taszk kér:
//   · az ÁTNEVEZÉS nem mozdítja a kulcsot (FAGY)
//   · a CSERE viszi a kulcsot (a kulcs az elemé, nem a pozícióé)
//   · két nyelv KULCS szerint párosul, nem index szerint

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


test('3.2 a slug: diakritika le, kisbetű, kötőjel, 48 karakter', () => {
  assert.equal(slugFrom('Ügyviteli rend'), 'ugyviteli-rend');
  assert.equal(slugFrom('Árvíztűrő TÜKÖRFÚRÓGÉP'), 'arvizturo-tukorfurogep');
  assert.equal(slugFrom('  Nem kell nekem ERP.  '), 'nem-kell-nekem-erp');
  assert.equal(slugFrom('A/B — teszt (2026)'), 'a-b-teszt-2026');
  assert.equal(slugFrom('!!!'), '', 'csupa írásjelből ÜRES slug — a hívó dönt');
  assert.equal(slugFrom(''), '');

  const long = slugFrom('a'.repeat(200));
  assert.equal(long.length, KEY_MAX_LENGTH);

  // a vágás után nem maradhat záró kötőjel:
  const cut = slugFrom(`${'a'.repeat(KEY_MAX_LENGTH - 1)} b`);
  assert.doesNotMatch(cut, /-$/, 'a 48-nál levágott slug nem végződhet kötőjelre');
});

test('3.2 a forrás-mezők SORRENDJE számít, és az `id` nyer', () => {
  assert.deepEqual(keySource({ id: 'praxis', heading: { hu: 'Egészségügyi praxis', en: 'x' } }), {
    ok: true,
    field: 'id',
    slug: 'praxis',
  });
  assert.deepEqual(keySource({ heading: { hu: 'Mi a helyzet', en: 'x' }, body: { hu: 'hosszú', en: 'y' } }), {
    ok: true,
    field: 'heading',
    slug: 'mi-a-helyzet',
  });
  // a `Localized` a HU-ból képez — különben két nyelvben két kulcs születne:
  assert.deepEqual(keySource({ q: { hu: 'Mennyibe kerül?', en: 'How much?' } }), {
    ok: true,
    field: 'q',
    slug: 'mennyibe-kerul',
  });
  // az üres slugú mezőt ÁTLÉPI, nem bukik rajta:
  assert.deepEqual(keySource({ heading: '!!!', title: 'Rendes cím' }), {
    ok: true,
    field: 'title',
    slug: 'rendes-cim',
  });
});

test('3.2 forrás nélkül NEM talál ki kulcsot — felsorolja, mit LÁTOTT', () => {
  const res = keySource({ width: 100, height: 50 });
  assert.equal(res.ok, false);
  if (!res.ok) assert.deepEqual(res.seenFields, ['width', 'height']);

  const err = caught(() => keyArray([{ width: 100 }], 'figure.rows'));
  assert.match(err.message, /figure\.rows\[0\]/, 'nevezze meg a HELYET');
  assert.match(err.message, /indexből NEM képezünk/, 'és mondja ki, miért nem esik vissza');
});

test('3.2 ÜTKÖZÉS: -2, -3 a tömb-beli sorrendben', () => {
  assert.equal(freeKey('esetek', new Set()), 'esetek');
  assert.equal(freeKey('esetek', new Set(['esetek'])), 'esetek-2');
  assert.equal(freeKey('esetek', new Set(['esetek', 'esetek-2'])), 'esetek-3');

  const keyed = keyArray([
    { heading: { hu: 'Eset', en: 'Case' } },
    { heading: { hu: 'Eset', en: 'Case' } },
    { heading: { hu: 'Eset', en: 'Case' } },
  ]);
  assert.deepEqual(keyed.map((r) => r.key), ['eset', 'eset-2', 'eset-3']);
});

test('3.2 FAGY: az ÁTNEVEZÉS nem mozdítja a meglévő kulcsot', () => {
  const before = keyArray([{ heading: { hu: 'Régi cím', en: 'Old' } }]);
  assert.equal(before[0].key, 'regi-cim');

  // ugyanaz az elem, ÚJ címmel, de a kulcsát már viseli:
  const after = keyArray([{ ...before[0], heading: { hu: 'Teljesen más cím', en: 'New' } }]);
  assert.equal(after[0].key, 'regi-cim', 'a cím változása NEM mozdítja a kulcsot');
});

test('3.2 a CSERE viszi a kulcsot — a kulcs az ELEMÉ, nem a pozícióé', () => {
  const rows = keyArray([
    { heading: { hu: 'Első', en: 'First' } },
    { heading: { hu: 'Második', en: 'Second' } },
  ]);
  assert.deepEqual(rows.map((r) => r.key), ['elso', 'masodik']);

  const swapped = keyArray([rows[1], rows[0]]);
  assert.deepEqual(swapped.map((r) => r.key), ['masodik', 'elso'], 'a kulcs az elemmel utazik');
  // …és a MEGLÉVŐ kulcsok foglalnak: új elem nem kaphatja meg egy fagyott elemét
  const withNew = keyArray([rows[0], { heading: { hu: 'Első', en: 'First' } }]);
  assert.deepEqual(withNew.map((r) => r.key), ['elso', 'elso-2']);
});

test('3.2 két nyelv KULCS szerint párosul, nem index szerint', () => {
  const hu: KeyedRow[] = [
    { key: 'elso', body: 'Első' },
    { key: 'masodik', body: 'Második' },
    { key: 'harmadik', body: 'Harmadik' },
  ];
  // a fordító FELCSERÉLTE az első kettőt — az indexes párosítás itt némán hibázna
  const en: KeyedRow[] = [
    { key: 'masodik', body: 'Second' },
    { key: 'elso', body: 'First' },
    { key: 'harmadik', body: 'Third' },
  ];

  const { pairs, missing, extra } = pairByKey(hu, en);
  assert.deepEqual(missing, []);
  assert.deepEqual(extra, []);
  assert.deepEqual(
    pairs.map((p) => [p.base.body, p.target.body]),
    [['Első', 'First'], ['Második', 'Second'], ['Harmadik', 'Third']],
    'a párosítás a KULCSOT követi — a felcserélt sorrend nem téveszti meg',
  );

  // az index-alapú párosítás ugyanezen az adaton ROSSZ eredményt adna:
  assert.notDeepEqual(
    hu.map((r, i) => [r.body, en[i].body]),
    pairs.map((p) => [p.base.body, p.target.body]),
    'ha ez a két párosítás egyezne, a teszt nem mérne semmit',
  );
});

test('3.2 a hiányzó párt KI KELL MONDANI — nincs néma index-visszaesés', () => {
  const hu: KeyedRow[] = [{ key: 'a' }, { key: 'b' }];
  const en: KeyedRow[] = [{ key: 'a' }, { key: 'c' }];
  const { pairs, missing, extra } = pairByKey(hu, en);
  assert.deepEqual(pairs.map((p) => p.key), ['a']);
  assert.deepEqual(missing, ['b'], 'a célnyelvből HIÁNYZÓ kulcsot jelenteni kell');
  assert.deepEqual(extra, ['c'], 'és a fölöslegeset is');
});

test('3.2 a csak-whitespace kulcs HIÁNYZÓ, nem érvényes', () => {
  assert.equal(isValidKey('a'), true);
  assert.equal(isValidKey('   '), false);
  assert.equal(isValidKey(''), false);
  assert.equal(isValidKey(undefined), false);

  // …és a generátor pótolja, ahelyett hogy megtartaná:
  const rows = keyArray([{ key: '  ', heading: { hu: 'Pótolt', en: 'x' } }]);
  assert.equal(rows[0].key, 'potolt');
});
