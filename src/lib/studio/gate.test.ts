import assert from 'node:assert/strict';
import { test } from 'node:test';

import { STUDIO_SEGMENT, isStudioPath, studioGate } from './gate.ts';
import { routing } from '../../i18n/routing.ts';

// SELFTEST — `studio-ui` 1.2, 1.3; `studio-editor-identity` D6, D7.
//
// A tárgy: a felület-fa kapuja. A két legfontosabb állítás: MINDEN locale kapuzott
// (a referencia `/de/studio` csapdája), és a három elutasítás nem mosódik össze.

const ON = { STUDIO_ENABLED: 'true', STUDIO_SESSION_SECRET: 'titok' };

test('⚠⚠ MINDEN locale Studio-útvonala kapuzott — a lista a routing configból jön', () => {
  // ⚠ Ez a teszt ADAT-VEZÉRELT: ha a `routing.locales` új nyelvvel bővül, ez a ciklus
  // magától lefedi. Egy kézzel írt ['hu','en'] itt ugyanazt a csapdát állítaná fel,
  // amit a kapuban elkerülünk.
  for (const locale of routing.locales) {
    assert.equal(isStudioPath(`/${locale}/${STUDIO_SEGMENT}`), true, `${locale} nincs kapuzva`);
    assert.equal(isStudioPath(`/${locale}/${STUDIO_SEGMENT}/lapok`), true, `${locale} alútvonal nincs kapuzva`);
    assert.equal(studioGate(`/${locale}/${STUDIO_SEGMENT}`, {}).kind, 'disabled', `${locale} átengedve`);
  }
});

test('az alapértelmezett locale prefix NÉLKÜL is kapuzott (as-needed)', () => {
  assert.equal(isStudioPath('/studio'), true);
  assert.equal(isStudioPath('/studio/lapok/x'), true);
});

test('⚠ ISMERETLEN locale-prefix NEM nyit kaput', () => {
  // A referencián épp ez állt nyitva: a kapu csak a felsorolt nyelveken futott, és a
  // `/de/studio` teljesen szabad volt. Nálunk a `de` nem ismert locale, tehát a
  // `/de/studio` első szegmense NEM locale — a `studio` nem a második helyen van,
  // tehát ez nem Studio-útvonal, és a Next amúgy is 404-et ad rá.
  assert.equal(isStudioPath('/de/studio'), false);
  assert.equal(isStudioPath('/de/studio/lapok'), false);
});

test('a nem-Studio útvonalakba a kapu nem szól bele', () => {
  for (const p of ['/', '/en', '/megoldasok/gyartoszoftver', '/en/materials', '/studiozo', '/nem-studio']) {
    assert.equal(isStudioPath(p), false, p);
    assert.equal(studioGate(p, {}).kind, 'not-studio', p);
  }
});

test('⚠⚠ kikapcsolt flag ⇒ 404 — a Studio létezését sem áruljuk el', () => {
  for (const env of [{}, { STUDIO_ENABLED: 'false' }, { STUDIO_ENABLED: '' }, { STUDIO_ENABLED: 'igen' }]) {
    const v = studioGate('/studio', env);
    assert.equal(v.kind, 'disabled', JSON.stringify(env));
    assert.equal(v.kind === 'disabled' && v.status, 404);
  }
});

test('⚠⚠ a flag-ellenőrzés ELÖL van: kikapcsolt Studio + hiányzó titok ⇒ 404, NEM 503', () => {
  // Egy 503 itt elárulná, hogy a felület létezik, csak nincs beállítva.
  const v = studioGate('/studio', { STUDIO_ENABLED: 'false', STUDIO_SESSION_SECRET: '' });
  assert.equal(v.kind, 'disabled');
});

test('⚠⚠ bekapcsolt flag + hiányzó session-titok ⇒ 503, NEM 404 és NEM 403', () => {
  for (const secret of [undefined, '', '   ']) {
    const v = studioGate('/studio', { STUDIO_ENABLED: 'true', STUDIO_SESSION_SECRET: secret });
    assert.equal(v.kind, 'misconfigured', JSON.stringify(secret));
    assert.equal(v.kind === 'misconfigured' && v.status, 503);
    // ⚠ A 503 MEGMONDJA, hogy üzemeltetési hiba — különben jogosultságinak olvasnák.
    assert.match(v.kind === 'misconfigured' ? v.reason : '', /OPERATIONS fault/);
  }
});

test('flag be + titok megvan ⇒ átengedve (az azonosításról a route dönt)', () => {
  assert.equal(studioGate('/studio', ON).kind, 'pass');
  for (const locale of routing.locales) {
    assert.equal(studioGate(`/${locale}/${STUDIO_SEGMENT}/lapok`, ON).kind, 'pass');
  }
});

test('⚠ a flag CSAK a pontos "true" értékre nyit — a fail-closed irány', () => {
  for (const value of ['TRUE', 'True', '1', 'yes', 'on', ' true ']) {
    const v = studioGate('/studio', { ...ON, STUDIO_ENABLED: value });
    // A ' true ' trimmelve érvényes; a többi NEM.
    assert.equal(v.kind, value.trim() === 'true' ? 'pass' : 'disabled', value);
  }
});

test('⚠ a kapuzó kódban NINCS locale-literál', async () => {
  // A kapu forrása nem tartalmazhat beégetett nyelvkódot — ez a referencia
  // `/de/studio` csapdájának mechanikus kizárása.
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('./gate.ts', import.meta.url), 'utf8');
  const code = src
    .split('\n')
    .filter((l) => !l.trimStart().startsWith('*') && !l.trimStart().startsWith('//') && !l.trimStart().startsWith('/*'))
    .join('\n');
  for (const locale of routing.locales) {
    assert.ok(!new RegExp(`['"\`]${locale}['"\`]`).test(code), `locale-literál a kapuban: ${locale}`);
  }
});
