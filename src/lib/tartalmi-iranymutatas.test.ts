import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ellenoriz,
  feloldIranymutatas,
  iranymutatasValasz,
  karakterSzam,
  lapLeletei,
  mezokFigyelmeztetesei,
  mintaBol,
  mintaMezoUtbol,
  sablonIranymutatasai,
  type IranymutatasTabla,
} from './tartalmi-iranymutatas.ts';
import { MAX_VALUE_CHARS } from './studio/page-fields.ts';

// A MAG TESZTJE, SEMLEGES TÁBLÁN (`hosted-tenants` 3.1). A blokk-típusok és a sablon kitaláltak
// (`proba-*`, `l9-proba`): a feloldót mérjük, nem egy bérlő adatát. A bérlő valódi tábláját a
// `tartalmi-iranymutatas.berlo.test.ts` méri.

const TABLA: IranymutatasTabla = {
  blokkok: {
    'proba-fej': {
      cim: { maxKarakter: 10, maxSor: 2, sortores: 'megengedett', stilus: 'proba-stilus', forras: 'teszt' },
      gomb: { maxKarakter: 8, sortores: 'tilos', utkozes: 'kétemeletes gomb', forras: 'teszt' },
    },
    'proba-lista': {
      'elemek/*/szoveg': { maxKarakter: 5, forras: 'teszt' },
      'elemek/*': { maxKarakter: 3, forras: 'teszt' },
    },
  },
  sablonFeluliras: {
    'l9-proba': { 'proba-fej': { cim: { maxKarakter: 20, forras: 'teszt-sablon' } } },
  },
};

test('feloldó: a táblában nem szereplő mező és blokk-típus keret nélküli', () => {
  assert.equal(feloldIranymutatas(TABLA, 'proba-fej', 'alcim'), null);
  assert.equal(feloldIranymutatas(TABLA, 'ismeretlen', 'cim'), null);
  assert.equal(feloldIranymutatas({ blokkok: {} }, 'proba-fej', 'cim'), null);
});

test('feloldó: a blokk-bejegyzést adja, másolatként', () => {
  const ir = feloldIranymutatas(TABLA, 'proba-fej', 'cim');
  assert.deepEqual(ir, TABLA.blokkok['proba-fej'].cim);
  assert.notEqual(ir, TABLA.blokkok['proba-fej'].cim);
});

test('feloldó: a konkrét listaelem-út a csillagos mintára old fel', () => {
  assert.equal(mintaBol('elemek/3/szoveg'), 'elemek/*/szoveg');
  assert.equal(mintaBol('elemek/12'), 'elemek/*');
  assert.equal(feloldIranymutatas(TABLA, 'proba-lista', 'elemek/7/szoveg')?.maxKarakter, 5);
  assert.equal(feloldIranymutatas(TABLA, 'proba-lista', 'elemek/0')?.maxKarakter, 3);
});

test('feloldó: a sablon felülírása kulcsonként a blokk-bejegyzésre terül', () => {
  const ir = feloldIranymutatas(TABLA, 'proba-fej', 'cim', 'l9-proba');
  assert.equal(ir?.maxKarakter, 20, 'a sablon kulcsa nyer');
  assert.equal(ir?.forras, 'teszt-sablon');
  assert.equal(ir?.maxSor, 2, 'a nem felülírt kulcs a blokk-bejegyzésből marad');
  assert.equal(ir?.stilus, 'proba-stilus');
  assert.equal(TABLA.blokkok['proba-fej'].cim.maxKarakter, 10, 'a tábla nem változik');
});

test('feloldó: más sablonon vagy sablon nélkül a blokk-bejegyzés áll', () => {
  assert.equal(feloldIranymutatas(TABLA, 'proba-fej', 'cim', 'l1-masik')?.maxKarakter, 10);
  assert.equal(feloldIranymutatas(TABLA, 'proba-fej', 'cim')?.maxKarakter, 10);
  assert.equal(feloldIranymutatas(TABLA, 'proba-fej', 'gomb', 'l9-proba')?.maxKarakter, 8);
});

test('mérő: grafémát számol, a kényszerített törést nem', () => {
  assert.equal(karakterSzam('árvíztűrő'), 9);
  assert.equal(karakterSzam('é'), 1, 'kombináló ékezet: egy graféma');
  assert.equal(karakterSzam('👩‍💻'), 1, 'ZWJ-sorozat: egy graféma');
  assert.equal(karakterSzam('ab\ncd\u2028e'), 5);
});

test('mérő: maxKarakter, tiltott törés, maxSor', () => {
  const cim = TABLA.blokkok['proba-fej'].cim;
  const gomb = TABLA.blokkok['proba-fej'].gomb;
  assert.deepEqual(ellenoriz('rövid cím', cim), []);
  assert.deepEqual(ellenoriz('tizenegy kar', cim), [{ szabaly: 'maxKarakter', mert: 12, hatar: 10 }]);
  assert.deepEqual(ellenoriz('a\nb\nc', cim), [{ szabaly: 'maxSor', mert: 3, hatar: 2 }]);
  assert.deepEqual(ellenoriz('a\nb', gomb), [{ szabaly: 'sortores', mert: 1, hatar: 0, utkozes: 'kétemeletes gomb' }]);
});

test('lap-bejárás: a leletet blokk-azonosítóval, mezővel és sablonnal adja', () => {
  const lap = {
    template: 'l9-proba',
    blocks: [
      { id: 'fej', type: 'proba-fej', props: { cim: 'tizenöt karakter', gomb: 'Kattints ide' } },
      { id: 'lista', type: 'proba-lista', props: { elemek: [{ szoveg: 'ok' }, { szoveg: 'túl hosszú' }] } },
      { id: 'idegen', type: 'nincs-keretje', props: { cim: 'akármilyen hosszú szöveg' } },
    ],
  };
  const { leletek, mezoSzam } = lapLeletei(TABLA, lap);
  assert.equal(mezoSzam, 4);
  assert.deepEqual(
    leletek.map((l) => `${l.blokkId}:${l.mezo}:${l.szabaly}`),
    ['fej:gomb:maxKarakter', 'lista:elemek/1/szoveg:maxKarakter'],
    'a cím a sablon 20-as keretén belül van, a gomb nem',
  );
});

test('író-figyelmeztetés: a `<blockId>/<mező>` utat oldja fel, ismeretlen blokkra csend', () => {
  assert.equal(mintaMezoUtbol('lista/elemek/2/szoveg'), 'elemek/*/szoveg');
  const lap = { blocks: [{ id: 'fej', type: 'proba-fej' }] };
  assert.deepEqual(mezokFigyelmeztetesei(TABLA, lap, { 'fej/gomb': 'a\nb', 'nincs/cim': 'x'.repeat(99) }), [
    { field: 'fej/gomb', rule: 'sortores', measured: 1, limit: 0, risk: 'kétemeletes gomb' },
  ]);
});

test('kimenő alak: a `forras` nem megy ki, a sablonra feloldott tábla igen', () => {
  assert.equal(iranymutatasValasz(null), null);
  assert.deepEqual(iranymutatasValasz(TABLA.blokkok['proba-lista']['elemek/*']), { maxKarakter: 3 });
  const feloldott = sablonIranymutatasai(TABLA, 'l9-proba');
  assert.equal(feloldott['proba-fej'].cim.maxKarakter, 20);
  assert.equal('forras' in feloldott['proba-fej'].cim, false);
  assert.equal(sablonIranymutatasai(TABLA)['proba-fej'].cim.maxKarakter, 10);
});

// An installed design's table keeps what its run measured (a paragraph limit of 20), so the resolver lifts it.
test('resolver: a measured limit never caps the text block’s paragraphs below a field value’s cap', () => {
  const measured = { maxKarakter: 20, forras: 'measured: page /, section 5, 10 graphemes × 1.5, rounded up to 5, min. 20' };
  const written = { maxKarakter: 40, forras: 'decision: two lines' };
  const table: IranymutatasTabla = {
    blokkok: {
      'tenant-text': { 'paragraphs/*': measured, title: measured },
      'berlo-text': { 'paragraphs/*': measured },
      'tenant-faq': { 'paragraphs/*': measured },
    },
    sablonFeluliras: { 'l9-proba': { 'tenant-text': { 'paragraphs/*': written } } },
  };
  for (const type of ['tenant-text', 'berlo-text']) assert.equal(feloldIranymutatas(table, type, 'paragraphs/3')!.maxKarakter, MAX_VALUE_CHARS, type);
  assert.equal(feloldIranymutatas(table, 'tenant-text', 'title')!.maxKarakter, 20, 'a title keeps its place in the layout');
  assert.equal(feloldIranymutatas(table, 'tenant-faq', 'paragraphs/0')!.maxKarakter, 20, 'the text block only');
  assert.equal(feloldIranymutatas(table, 'tenant-text', 'paragraphs/0', 'l9-proba')!.maxKarakter, 40, 'a limit a person set stays');
  assert.deepEqual(lapLeletei(table, { blocks: [{ id: 'a', type: 'tenant-text', props: { paragraphs: ['x'.repeat(300)] } }] }).leletek, []);
});
