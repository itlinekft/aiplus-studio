import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  EDITORS_KEY,
  ContentScopeError,
  assertContentWriteScope,
  isDeniedForContentWrite,
  normalizeStoreKey,
} from './content-scope.ts';
import { AUTO_CONNECT_KEY } from './auto-connect.ts';
import { PLUGIN_VERZIO_UT } from './plugin-marker.ts';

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

// the shared tenant's plugin marker cannot be rewritten (or deleted) through a content write, or the
// article gate would silently fall back to the per-tenant warning-only reading. The provisioner writes it in the repo.
test('⚠ the plugin marker is denied on the content write path, with every evasion the editor store has', () => {
  assert.equal(PLUGIN_VERZIO_UT, 'studio/plugin.json');
  const evasions = [
    'studio/plugin.json',
    './studio/plugin.json',
    '/studio/plugin.json',
    'pages/../studio/plugin.json',
    'studio/./plugin.json',
    'studio//plugin.json',
    '  studio/plugin.json  ',
    'studio\\plugin.json',
    'STUDIO/PLUGIN.JSON',
    'Studio/Plugin.Json',
    'studio/plugin.json'.normalize('NFD'),
  ];
  for (const key of evasions) assert.equal(isDeniedForContentWrite(key), true, `slipped through: ${JSON.stringify(key)}`);
  assert.throws(
    () => assertContentWriteScope(['pages/a.hu.json', 'studio/plugin.json']),
    (err: unknown) => err instanceof ContentScopeError && err.deniedPaths.length === 1 && /plugin-path/.test(err.message),
  );
  for (const key of ['studio/plugin.json.bak', 'studio/plugins.json', 'plugin.json', 'pages/studio/plugin.json']) {
    assert.equal(isDeniedForContentWrite(key), false, `wrongly denied: ${key}`);
  }
});

// `studio-auto-connect` D4: the trusted-issuer setting names the Claude issuers whose assertions sign an editor in. A
// content write that could set it could trust an issuer of its choice, so the path is denied like `editors.json`.
test('⚠ the auto-connect setting is denied on the content write path, with every evasion the editor store has', () => {
  assert.equal(AUTO_CONNECT_KEY, 'studio/auto-connect.json');
  const evasions = [
    'studio/auto-connect.json',
    './studio/auto-connect.json',
    '/studio/auto-connect.json',
    'pages/../studio/auto-connect.json',
    'studio/./auto-connect.json',
    'studio//auto-connect.json',
    '  studio/auto-connect.json  ',
    'studio\\auto-connect.json',
    'STUDIO/AUTO-CONNECT.JSON',
    'studio/auto-connect.json'.normalize('NFD'),
  ];
  for (const key of evasions) assert.equal(isDeniedForContentWrite(key), true, `slipped through: ${JSON.stringify(key)}`);
  assert.throws(
    () => assertContentWriteScope(['pages/a.hu.json', 'studio/auto-connect.json']),
    (err: unknown) => err instanceof ContentScopeError && err.deniedPaths.length === 1 && /auto-connect/.test(err.message),
  );
  for (const key of ['studio/auto-connect.json.bak', 'studio/auto-connects.json', 'auto-connect.json', 'pages/studio/auto-connect.json']) {
    assert.equal(isDeniedForContentWrite(key), false, `wrongly denied: ${key}`);
  }
});
