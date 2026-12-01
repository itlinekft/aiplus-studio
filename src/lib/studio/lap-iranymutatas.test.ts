import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { IranymutatasLap, IranymutatasTabla } from '../tartalmi-iranymutatas.ts';
import { guidelineResz, kepSlotSzukites, lapFigyelmeztetesei, lapGuideline, valtozatMertLapjai } from './lap-iranymutatas.ts';
import { szabalyokValasz } from './szabalyok-mcp.ts';

// A VÁLASZ-ALAKÍTÁS TESZTJE SEMLEGES TÁBLÁN (`hosted-tenants` 3.3). A blokk-típusok, a sablon és a
// szabályok kitaláltak (`proba-*`, `l9-proba`): az MCP-válasz `guideline` / `guidelineWarnings`
// mezőjét mérjük, nem egy bérlő adatát.

const TABLA: IranymutatasTabla = {
  blokkok: {
    'proba-fej': {
      cim: { maxKarakter: 10, maxSor: 2, sortores: 'megengedett', stilus: 'proba-stilus', forras: 'teszt' },
      gomb: { maxKarakter: 8, sortores: 'tilos', utkozes: 'kétemeletes gomb', forras: 'teszt' },
    },
    'proba-kep': {
      'kep/alt': { maxKarakter: 12, forras: 'teszt' },
      felirat: { maxKarakter: 4, forras: 'teszt' },
    },
    'proba-nem-a-lapon': { cim: { maxKarakter: 3, forras: 'teszt' } },
  },
  sablonFeluliras: { 'l9-proba': { 'proba-fej': { cim: { maxKarakter: 20 } } } },
};

const lap = (cim: string, gomb: string, template?: string): IranymutatasLap => ({
  ...(template ? { template } : {}),
  blocks: [
    { id: 'fej', type: 'proba-fej', props: { cim, gomb } },
    { id: 'kep1', type: 'proba-kep', props: { kep: { alt: 'rövid alt', src: '/x.png' }, felirat: 'hosszú felirat' } },
    { id: 'keret-nelkul', type: 'proba-ismeretlen', props: { cim: 'x'.repeat(500) } },
  ],
});

test('GL-1 olvasás: a guideline a lapon szereplő típusok kerete, forrás nélkül, figyelmeztetés nélkül', () => {
  const r = guidelineResz(TABLA, [{ locale: 'hu', lap: lap('Rövid', 'OK') }], { figyelmeztet: false });
  assert.deepEqual(Object.keys(r.guideline).sort(), ['proba-fej', 'proba-kep']);
  assert.deepEqual(r.guideline['proba-fej'].cim, { maxKarakter: 10, maxSor: 2, sortores: 'megengedett', stilus: 'proba-stilus' });
  assert.equal('forras' in r.guideline['proba-fej'].gomb, false, 'a `forras` nem megy ki');
  assert.equal(r.guidelineWarnings, undefined, 'olvasón nincs figyelmeztetés-mező');
  assert.match(r.guidelineNote, /szabalyok/);
});

test('GL-2 a guideline a lap sablonjára oldódik fel', () => {
  assert.equal(lapGuideline(TABLA, lap('a', 'b', 'l9-proba'))['proba-fej'].cim.maxKarakter, 20);
  assert.equal(lapGuideline(TABLA, lap('a', 'b'))['proba-fej'].cim.maxKarakter, 10);
});

test('GW-1 írás: a maxKarakter-túllépés és a tiltott törés guidelineWarnings-ba kerül, nyelvvel', () => {
  const r = guidelineResz(
    TABLA,
    [
      { locale: 'hu', lap: lap('Ez a cím túl hosszú', 'Ide\nki') },
      { locale: 'en', lap: lap('Short', 'OK') },
    ],
    { figyelmeztet: true },
  );
  assert.deepEqual(r.guidelineWarnings, [
    { field: 'fej/cim', rule: 'maxKarakter', measured: 19, limit: 10, locale: 'hu' },
    { field: 'fej/gomb', rule: 'sortores', measured: 1, limit: 0, risk: 'kétemeletes gomb', locale: 'hu' },
    { field: 'kep1/felirat', rule: 'maxKarakter', measured: 14, limit: 4, locale: 'hu' },
    { field: 'kep1/felirat', rule: 'maxKarakter', measured: 14, limit: 4, locale: 'en' },
  ]);
});

test('GW-2 a kereten belüli lap üres figyelmeztetés-listát ad, nem hiányzó mezőt', () => {
  const ok: IranymutatasLap = { blocks: [{ id: 'fej', type: 'proba-fej', props: { cim: 'Rövid', gomb: 'OK' } }] };
  const r = guidelineResz(TABLA, [{ locale: 'hu', lap: ok }], { figyelmeztet: true });
  assert.deepEqual(r.guidelineWarnings, []);
});

test('GW-3 kép-slot írás: csak a slot alatti mezők figyelmeztetnek', () => {
  const l: IranymutatasLap = {
    blocks: [{ id: 'kep1', type: 'proba-kep', props: { kep: { alt: 'nagyon hosszú alt-szöveg' }, felirat: 'hosszú felirat' } }],
  };
  const ki = lapFigyelmeztetesei(TABLA, l, kepSlotSzukites('kep1.kep'));
  assert.deepEqual(ki.map((f) => f.field), ['kep1/kep/alt']);
  assert.equal(kepSlotSzukites('kep1.kep')('kep1/kepek/alt'), false, 'az előtag szegmens-határon illeszkedik');
});

test('GW-4 nyelvi változat: a terv a forrás-nyelvet, az alkalmazás a változatot méri, egyszer', () => {
  const sorok = [
    { ut: 'a', nyelv: 'en', forrasNyelv: 'hu' },
    { ut: 'a', nyelv: 'de', forrasNyelv: 'hu' },
  ];
  assert.deepEqual(valtozatMertLapjai('terv', sorok), [['a', 'hu']]);
  assert.deepEqual(valtozatMertLapjai('alkalmazva', sorok), [['a', 'en'], ['a', 'de']]);
});

test('SZ-1 a szabalyok válasza a készletet és a sablonra feloldott keret-táblát adja', () => {
  const szabalyok = {
    hangnem: { leiras: 'h', szabalyok: [], stilusok: { 'proba-stilus': 'tömör' } },
    nevek: { leiras: 'n', megnevezheto: [], figyelt: ['Próba Kft.'] },
    tiltottFordulatok: { leiras: 't', kategoriak: [{ id: 'k', indok: 'i', kifejezesek: ['izgalmas'] }] },
    kepStilus: { leiras: 'k', prompt: 'p', tilos: [], nyitott: [] },
  };
  const v = szabalyokValasz(szabalyok, TABLA, 'l9-proba') as {
    rules: unknown;
    guideline: { template: string; templatesWithOverrides: string[]; blocks: Record<string, Record<string, { maxKarakter?: number }>> };
  };
  assert.deepEqual(v.rules, szabalyok);
  assert.equal(v.guideline.template, 'l9-proba');
  assert.deepEqual(v.guideline.templatesWithOverrides, ['l9-proba']);
  assert.equal(v.guideline.blocks['proba-fej'].cim.maxKarakter, 20);
  assert.equal(v.guideline.blocks['proba-nem-a-lapon'].cim.maxKarakter, 3, 'a teljes tábla, nem egy lapé');
});

test('SZ-2 szabálykészlet nélkül a rules kimondottan null, megjegyzéssel', () => {
  const v = szabalyokValasz(undefined, { blokkok: {} });
  assert.equal(v.rules, null);
  assert.match(String(v.rulesNote), /nincs szabálykészlete/);
});
