import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { PageDocument } from '../blocks/block-model.ts';
import { createThrottle } from '../studio/login-throttle.ts';
import { URLAP_FEK, urlapFogad, type FogadDeps } from './fogad.ts';
import type { Erdeklodes } from './kuldes.ts';

const URLAP = {
  mezok: [
    { fajta: 'nev', cimke: 'Név', kotelezo: true },
    { fajta: 'telefon', cimke: 'Telefon', kotelezo: true },
    { fajta: 'uzenet', cimke: 'Üzenet' },
  ],
  adatkezeles: { href: '/adatkezeles', cimke: 'Adatkezelés' },
};
const PUBLIKALT = {
  path: 'kapcsolat',
  template: 'l5-explainer',
  allow: ['contact-section'],
  blocks: [
    { id: 'urlap', type: 'contact-section', props: { heading: 'Kapcsolat', urlap: URLAP } },
    { id: 'csak-kartya', type: 'contact-section', props: { heading: 'Kapcsolat' } },
  ],
} as unknown as PageDocument;
const JO = { oldal: '/kapcsolat', nyelv: 'hu', blokk: 'urlap', mezok: { nev: 'Minta Anna', telefon: '+36 1 234 5678' } };

function deps(over: Partial<FogadDeps> = {}) {
  const naplo: string[] = [];
  const kuldott: Erdeklodes[] = [];
  const d: FogadDeps = {
    dokumentum: async (ut, nyelv) => (ut === 'kapcsolat' && nyelv === 'hu' ? PUBLIKALT : null),
    nyelvek: ['hu', 'en'],
    fek: createThrottle(URLAP_FEK),
    beallitas: () => ({ ok: true, b: { kulcs: 're_titok', cimzett: 'info@minta.hu', felado: 'urlap@kuldo.hu' } }),
    kuld: async (_b, e) => (kuldott.push(e), { ok: true, id: 'msg_1' }),
    oldalNev: 'Minta Kft.',
    host: 'minta.hu',
    log: (s) => naplo.push(s),
    ...over,
  };
  return { d, naplo, kuldott };
}

test('UR-01 a valid enquiry on a published block is mailed; the log has the code and no value', async () => {
  const { d, naplo, kuldott } = deps();
  assert.deepEqual(await urlapFogad(JO, '1.2.3.4', d), { status: 200, body: { ok: true } });
  assert.equal(kuldott.length, 1);
  assert.equal(kuldott[0]!.oldal, '/kapcsolat');
  assert.deepEqual(naplo, ['[urlap] elkuldve host=minta.hu']);
  assert.doesNotMatch(naplo.join('\n'), /Minta Anna|234/);
});

test('UR-02 a block that exists only in a draft (not in the published document) is an unknown form', async () => {
  const { d, kuldott } = deps();
  assert.deepEqual(await urlapFogad({ ...JO, blokk: 'uj-a-draftban' }, '1.2.3.4', d), { status: 400, body: { kod: 'ismeretlen_urlap' } });
  assert.deepEqual(await urlapFogad({ ...JO, oldal: '/nem-publikalt' }, '1.2.3.4', d), { status: 400, body: { kod: 'ismeretlen_urlap' } });
  assert.deepEqual(await urlapFogad({ ...JO, blokk: 'csak-kartya' }, '1.2.3.4', d), { status: 400, body: { kod: 'ismeretlen_urlap' } }, 'a contact block without a form');
  assert.deepEqual(await urlapFogad({ ...JO, nyelv: 'de' }, '1.2.3.4', d), { status: 400, body: { kod: 'ismeretlen_urlap' } });
  assert.equal(kuldott.length, 0);
});

test('UR-03 an extra field is refused and nothing is sent', async () => {
  const { d, kuldott } = deps();
  const v = await urlapFogad({ ...JO, mezok: { ...JO.mezok, cimzett: 'x@y.hu' } }, '1.2.3.4', d);
  assert.deepEqual(v, { status: 400, body: { kod: 'hibas_mezo' } });
  assert.equal(kuldott.length, 0);
  assert.deepEqual(await urlapFogad({ ...JO, mezok: { nev: 'A' } }, '1.2.3.5', d), { status: 400, body: { kod: 'hibas_mezo', mezo: 'telefon' } });
});

test('UR-04 the honeypot: answered as success, nothing sent, counted as caught', async () => {
  const { d, naplo, kuldott } = deps();
  assert.deepEqual(await urlapFogad({ ...JO, _csapda: 'http://spam' }, '1.2.3.4', d), { status: 200, body: { ok: true } });
  assert.equal(kuldott.length, 0);
  assert.deepEqual(naplo, ['[urlap] csapda host=minta.hu']);
});

test('UR-05 a burst from one address: the sixth within 10 minutes is refused, another address is not', async () => {
  const { d, kuldott } = deps();
  for (let i = 0; i < 5; i++) assert.equal((await urlapFogad(JO, '9.9.9.9', d)).status, 200);
  assert.deepEqual(await urlapFogad(JO, '9.9.9.9', d), { status: 429, body: { kod: 'tul_sok' } });
  assert.equal(kuldott.length, 5);
  assert.equal((await urlapFogad(JO, '8.8.8.8', d)).status, 200);
});

test('UR-06 no mail settings → nem_kuldheto, and the log names the missing setting', async () => {
  const { d, naplo } = deps({ beallitas: () => ({ ok: false, hianyzik: ['STUDIO_URLAP_RESEND_KEY'] }) });
  assert.deepEqual(await urlapFogad(JO, '1.2.3.4', d), { status: 503, body: { kod: 'nem_kuldheto' } });
  assert.deepEqual(naplo, ['[urlap] nem_kuldheto host=minta.hu hianyzik=STUDIO_URLAP_RESEND_KEY']);
});

test('UR-07 a provider failure → nem_kuldheto, never success', async () => {
  const { d, naplo } = deps({ kuld: async () => ({ ok: false, hiba: 'http', status: 500 }) });
  assert.deepEqual(await urlapFogad(JO, '1.2.3.4', d), { status: 503, body: { kod: 'nem_kuldheto' } });
  assert.match(naplo[0]!, /szolgaltato=http-500/);
  const { d: d2 } = deps({ dokumentum: async () => { throw new Error('rossz json'); } });
  assert.equal((await urlapFogad(JO, '1.2.3.4', d2)).status, 503);
});
