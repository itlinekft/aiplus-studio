import assert from 'node:assert/strict';
import { test } from 'node:test';

import { menuAlkalmazasSzemelye, studioMenuUrl } from './szemely-eles.ts';

test('STUDIO-LINK az edit_menu alkalmazó fázisának elutasítása: rögzített kód, a Studio menü-füle, nincs visszhang', () => {
  const v = menuAlkalmazasSzemelye('https://pelda-studio.pelda.hu/');
  assert.equal(v.ok, false);
  assert.equal(v.hiba, 'szemely_teszi_elesre');
  assert.equal(v.studioUrl, 'https://pelda-studio.pelda.hu/studio?tab=menu&mod=agent');
  assert.ok(v.uzenet.includes(v.studioUrl));
  assert.match(v.uzenet, /Menü mentése/);
});

test('STUDIO-LINK a menü-link a záró perjelet nem duplázza', () => {
  assert.equal(studioMenuUrl('http://localhost:3000'), 'http://localhost:3000/studio?tab=menu&mod=agent');
  assert.equal(studioMenuUrl('https://a.hu//'), 'https://a.hu/studio?tab=menu&mod=agent');
});

test('the MCP `edit_menu` no longer refuses the apply phase: the plan id goes to the menu writer', async () => {
  const { readFileSync } = await import('node:fs');
  const route = readFileSync(new URL('../../app/api/studio/[transport]/route.ts', import.meta.url), 'utf8');
  const kezd = route.indexOf("'edit_menu',");
  assert.ok(kezd > 0, 'nincs edit_menu regisztráció');
  // A blokk vége a KÖVETKEZŐ tool neve (a regisztráció sorrendje: edit_menu → get_page_layout).
  const vege = route.indexOf("'get_page_layout',", kezd);
  assert.ok(vege > kezd, 'a regisztráció sorrendje változott — igazítsd a blokk végét');
  const blokk = route.slice(kezd, vege);
  assert.equal(blokk.indexOf('menuAlkalmazasSzemelye('), -1, 'edit_menu still refuses the apply phase');
  assert.ok(blokk.indexOf('menuSzerkeszt(') > 0, 'edit_menu does not call the shared menu core');
  assert.match(blokk, /tervAzonosito: tervAzonosito as string/, 'the plan id does not reach the menu core');
});

test('PERSON-STEP-EN: the menu-save sentence is English, and the Hungarian is pinned byte for byte', () => {
  const hu = menuAlkalmazasSzemelye('https://a.hu', 'hu').uzenet;
  const en = menuAlkalmazasSzemelye('https://a.hu', 'en').uzenet;
  assert.equal(
    hu,
    'A menüt a szerkesztő menti a Studióban, a Menü fülön a „Menü mentése" gombbal: https://a.hu/studio?tab=menu&mod=agent. A tervet a terv-azonosító nélküli hívás adja — mutasd meg változatlanul, és add meg neki ezt a linket.',
  );
  assert.match(en, /“Save menu” button: https:\/\/a\.hu\/studio\?tab=menu&mod=agent\./);
  assert.doesNotMatch(en, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/);
});
