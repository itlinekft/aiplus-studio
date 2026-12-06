import { test } from 'node:test';
import assert from 'node:assert/strict';

import { bekuld, sentPagePath, URLAP_VEGPONT, type UrlapAdat } from './bekuldes.ts';

const ADAT: UrlapAdat = {
  oldal: '/kapcsolat',
  nyelv: 'hu',
  blokk: 'contact',
  mezok: [
    { kulcs: 'nev', fajta: 'nev', cimke: 'Név', kotelezo: true },
    { kulcs: 'telefon', fajta: 'telefon', cimke: 'Telefonszám', kotelezo: true },
  ],
  adatkezeles: { href: '/adatkezeles', cimke: 'Adatkezelési tájékoztató' },
  szovegek: {
    siker: 'SIKER',
    nemKuldheto: 'NEM MENT EL, hívj: +36 1 234 5678',
    tulSok: 'TÚL SOK',
    hibasMezo: 'HIBÁS: {mezo}',
    tulHosszu: 'HOSSZÚ: {mezo}',
    ismeretlen: 'ISMERETLEN',
    kuldes: 'Küldés',
    kuldesFolyamatban: 'Küldés…',
    kotelezo: 'kötelező',
  },
};
const valasz = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

test('UB-01 success only on 200 {ok:true}; the request carries page, block, values and the honeypot', async () => {
  let keres: { url: string; body: unknown } | null = null;
  const f = (async (url: string, init: RequestInit) => {
    keres = { url, body: JSON.parse(String(init.body)) };
    return new Response('{"ok":true}', { status: 200 });
  }) as unknown as typeof fetch;
  assert.deepEqual(await bekuld(ADAT, { nev: 'Anna', telefon: '+36 1 234 5678' }, '', f), { fajta: 'siker', szoveg: 'SIKER' });
  assert.equal(keres!.url, URLAP_VEGPONT);
  assert.deepEqual(keres!.body, { oldal: '/kapcsolat', nyelv: 'hu', blokk: 'contact', mezok: { nev: 'Anna', telefon: '+36 1 234 5678' }, _csapda: '' });
});

test('UB-02 a provider error (503) shows the sentence with the phone, not success', async () => {
  assert.deepEqual(await bekuld(ADAT, {}, '', valasz(503, { kod: 'nem_kuldheto' })), { fajta: 'hiba', szoveg: 'NEM MENT EL, hívj: +36 1 234 5678' });
});

test('UB-03 a network failure shows the same sentence', async () => {
  const le = (async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
  assert.deepEqual(await bekuld(ADAT, {}, '', le), { fajta: 'hiba', szoveg: 'NEM MENT EL, hívj: +36 1 234 5678' });
});

test('UB-04 a 200 without ok, an HTML error page, or an unknown code is never success', async () => {
  assert.equal((await bekuld(ADAT, {}, '', valasz(200, {}))).fajta, 'hiba');
  const html = (async () => new Response('<html>502</html>', { status: 502 })) as unknown as typeof fetch;
  assert.equal((await bekuld(ADAT, {}, '', html)).fajta, 'hiba');
});

test('UB-05 refusals map to their sentences, naming the field by its label', async () => {
  assert.equal((await bekuld(ADAT, {}, '', valasz(400, { kod: 'hibas_mezo', mezo: 'telefon' }))).szoveg, 'HIBÁS: Telefonszám');
  assert.equal((await bekuld(ADAT, {}, '', valasz(400, { kod: 'tul_hosszu', mezo: 'nev' }))).szoveg, 'HOSSZÚ: Név');
  assert.equal((await bekuld(ADAT, {}, '', valasz(400, { kod: 'hibas_mezo' }))).szoveg, 'ISMERETLEN');
  assert.equal((await bekuld(ADAT, {}, '', valasz(429, { kod: 'tul_sok' }))).szoveg, 'TÚL SOK');
});

// `form-field-types` proof 5.1: a subpage form rendered with the front page's '/' names its own page in the send.
test('SENT-PATH-01: the front page stays /, a subpage form that says / sends the browser path, other paths are kept', () => {
  assert.equal(sentPagePath('/', '/', 'hu'), '/');
  assert.equal(sentPagePath('/', '/teli-faultetes/', 'hu'), '/teli-faultetes');
  assert.equal(sentPagePath('/', '/en/winter-planting', 'en'), '/winter-planting');
  assert.equal(sentPagePath('/', '/en', 'en'), '/');
  assert.equal(sentPagePath('/szolgaltatasok', '/masik', 'hu'), '/szolgaltatasok');
  assert.equal(sentPagePath('/', undefined, 'hu'), '/');
});

test('SENT-PATH-02: the send body carries the corrected page path', async () => {
  let body = '';
  const f = (async (_u: string, init?: RequestInit) => { body = String(init?.body); return new Response(JSON.stringify({ ok: true }), { status: 200 }); }) as typeof fetch;
  await bekuld({ ...ADAT, oldal: '/' }, {}, '', f, '/teli-faultetes/');
  assert.equal(JSON.parse(body).oldal, '/teli-faultetes');
});

test('UB-LEAD one event on success only, with the sent page path; a throwing sender changes nothing', async () => {
  const seen: unknown[] = [];
  const count = (e: unknown) => void seen.push(e);
  await bekuld({ ...ADAT, oldal: '/' }, { nev: 'Anna' }, '', valasz(200, { ok: true }), '/kapcsolat/', count);
  assert.deepEqual(seen, [{ name: 'generate_lead', formId: ADAT.blokk, pagePath: '/kapcsolat' }]);
  await bekuld(ADAT, {}, '', valasz(503, { kod: 'nem_kuldheto' }), '/', count);
  await bekuld(ADAT, {}, '', valasz(200, {}), '/', count);
  assert.equal(seen.length, 1);
  const r = await bekuld(ADAT, {}, '', valasz(200, { ok: true }), '/', () => {
    throw new Error('x');
  });
  assert.equal(r.fajta, 'siker');
});
