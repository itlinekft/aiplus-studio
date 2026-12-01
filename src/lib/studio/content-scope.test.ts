import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  EDITORS_KEY,
  ContentScopeError,
  assertContentWriteScope,
  isDeniedForContentWrite,
  normalizeStoreKey,
} from './content-scope.ts';

// SELFTEST — `studio-editor-identity` 1.5, D2.
//
// A tárgy: a szerep-emelés SZERKEZETI zárása. Ez a fájl méri azt az EGYETLEN dolgot,
// amin a „közös tár" tulajdonosi döntés áll — ha ez elbukik, a jogosultsági modell a
// tartalom egy darabjává válik.

test('⚠⚠ a szerkesztő-tár kulcsa tiltott a tartalom-író úton', () => {
  assert.equal(isDeniedForContentWrite(EDITORS_KEY), true);
  assert.throws(() => assertContentWriteScope([EDITORS_KEY]), ContentScopeError);
});

test('⚠ a kerülőutak ugyanúgy tiltottak — a nyers string-egyezés NEM elég', () => {
  const evasions = [
    './editors.json',
    '/editors.json',
    'pages/../editors.json',
    'a/b/../../editors.json',
    '  editors.json  ',
    'editors.json/',
    '\\editors.json',
    'pages\\..\\editors.json',
    'EDITORS.JSON',
    'Editors.Json',
    './/editors.json',
  ];
  for (const key of evasions) {
    assert.equal(isDeniedForContentWrite(key), true, `átcsúszott: ${JSON.stringify(key)}`);
  }
});

test('a valódi tartalmi kulcsok NEM esnek áldozatul', () => {
  const allowed = [
    'pages/megoldasok-gyartoszoftver.hu.json',
    'nav.hu.json',
    'nav.en.json',
    'pages/editors-guide.hu.json',
    'editors/team.json',
    'pages/editors.json',
    'my-editors.json',
  ];
  for (const key of allowed) {
    assert.equal(isDeniedForContentWrite(key), false, `hamisan tiltva: ${key}`);
    assert.doesNotThrow(() => assertContentWriteScope([key]));
  }
});

test('⚠ a gyökér FÖLÉ lépő kulcs nem oldódik ártalmatlan relatív úttá', () => {
  // A `..` a gyökér fölé visz: a normalizált alak megjelölt, tehát nem egyezhet
  // véletlenül egy ártatlan kulccsal.
  assert.notEqual(normalizeStoreKey('../editors.json'), normalizeStoreKey('editors.json'));
  assert.match(normalizeStoreKey('../pages/x.json'), /^\u0000escaped\//);
});

test('a listából EGY tiltott kulcs is megállítja a teljes commitot', () => {
  const writes = ['pages/a.hu.json', 'nav.hu.json', 'editors.json', 'pages/b.hu.json'];
  assert.throws(
    () => assertContentWriteScope(writes),
    (err: unknown) => {
      assert.ok(err instanceof ContentScopeError);
      assert.deepEqual(err.deniedPaths, ['editors.json']);
      return true;
    },
  );
});

test('⚠ a hibaüzenet megnevezi a KILÁBALÁST, nem csak a tiltást', () => {
  try {
    assertContentWriteScope([EDITORS_KEY]);
    assert.fail('nem dobott');
  } catch (err) {
    assert.ok(err instanceof ContentScopeError);
    assert.match(err.message, /editors\.manage/, 'a hiba nem mondja meg, mi a helyes út');
  }
});

test('az ÜRES lista átmegy, és nem ad hamis biztonságot', () => {
  assert.doesNotThrow(() => assertContentWriteScope([]));
});

test('a Unicode-normálforma nem kerülőút', () => {
  // NFD-ben írt, vizuálisan azonos kulcs — a normalizálás NFC-re hoz.
  assert.equal(isDeniedForContentWrite('editors.json'.normalize('NFD')), true);
});
