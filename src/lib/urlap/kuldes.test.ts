import { test } from 'node:test';
import assert from 'node:assert/strict';

import { erdeklodesKuld, erdeklodesLevel, urlapBeallitas, URLAP_CIMZETT_ENV, URLAP_FELADO_ENV, URLAP_KULCS_ENV } from './kuldes.ts';
import type { Erdeklodes } from './kuldes.ts';

const E: Erdeklodes = {
  oldalNev: 'Minta Kft.',
  host: 'minta.hu',
  oldal: '/kapcsolat',
  blokk: 'contact',
  mezok: [
    { kulcs: 'nev', fajta: 'nev', cimke: 'Az Ön neve', ertek: 'Minta Anna' },
    { kulcs: 'email', fajta: 'email', ertek: 'anna@pelda.hu' },
    { kulcs: 'uzenet', fajta: 'uzenet', ertek: 'Hívjanak vissza.' },
  ],
};

function stubFetch(valasz: () => Response | Promise<Response>) {
  const hivasok: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    hivasok.push({ url, init });
    return valasz();
  }) as unknown as typeof fetch;
  return { f, hivasok };
}

test('UK-01 settings: both present → ok; a missing one is named, never its value', () => {
  const mind = { [URLAP_KULCS_ENV]: 're_x', [URLAP_CIMZETT_ENV]: 'info@minta.hu', [URLAP_FELADO_ENV]: 'urlap@kuldo.hu' };
  assert.deepEqual(urlapBeallitas(mind), { ok: true, b: { kulcs: 're_x', cimzett: 'info@minta.hu', felado: 'urlap@kuldo.hu' } });
  assert.deepEqual(urlapBeallitas({ ...mind, [URLAP_CIMZETT_ENV]: 'nem cím' }), { ok: false, hianyzik: [URLAP_CIMZETT_ENV] });
  assert.deepEqual(urlapBeallitas({}), { ok: false, hianyzik: [URLAP_KULCS_ENV, URLAP_CIMZETT_ENV, URLAP_FELADO_ENV] });
});

test('UK-02 the mail names the site and the page, lists labelled fields, and replies to the visitor', () => {
  const l = erdeklodesLevel(E);
  assert.equal(l.targy, 'Új érdeklődés: Minta Kft.');
  assert.match(l.szoveg, /űrlapján: minta\.hu\/kapcsolat/);
  assert.match(l.szoveg, /Az Ön neve: Minta Anna/);
  assert.match(l.szoveg, /E-mail: anna@pelda\.hu/, 'an unlabelled field gets the kind label');
  assert.match(l.szoveg, /Üzenet:\nHívjanak vissza\./);
  assert.equal(l.replyTo, 'anna@pelda.hu');
  assert.equal(erdeklodesLevel({ ...E, mezok: E.mezok.filter((m) => m.fajta !== 'email') }).replyTo, undefined);
});

test('UK-03 delivery goes to the configured recipient with reply-to and an idempotency key', async () => {
  const { f, hivasok } = stubFetch(() => new Response(JSON.stringify({ id: 'msg_1' }), { status: 200 }));
  const e = await erdeklodesKuld({ kulcs: 're_x', cimzett: 'info@minta.hu', felado: 'urlap@kuldo.hu' }, E, f);
  assert.deepEqual(e, { ok: true, id: 'msg_1' });
  const body = JSON.parse(String(hivasok[0]!.init.body));
  assert.deepEqual(body.to, ['info@minta.hu']);
  assert.equal(body.reply_to, 'anna@pelda.hu');
  assert.equal(body.from, 'Minta Kft. <urlap@kuldo.hu>');
  const h = hivasok[0]!.init.headers as Record<string, string>;
  assert.match(h['Idempotency-Key']!, /^urlap-[0-9a-f]{40}$/);
  // the same enquiry twice → the same key (a double click sends one mail)
  await erdeklodesKuld({ kulcs: 're_x', cimzett: 'info@minta.hu', felado: 'urlap@kuldo.hu' }, E, f);
  assert.equal((hivasok[1]!.init.headers as Record<string, string>)['Idempotency-Key'], h['Idempotency-Key']);
});

test('UK-04 a provider refusal and an unreachable provider are told apart, without the key', async () => {
  const rossz = stubFetch(() => new Response(JSON.stringify({ name: 'validation_error' }), { status: 422 }));
  assert.deepEqual(await erdeklodesKuld({ kulcs: 're_titok', cimzett: 'info@minta.hu', felado: 'urlap@kuldo.hu' }, E, rossz.f), { ok: false, hiba: 'http', status: 422, nev: 'validation_error' });
  const le = stubFetch(() => Promise.reject(new TypeError('fetch failed')));
  const e = await erdeklodesKuld({ kulcs: 're_titok', cimzett: 'info@minta.hu', felado: 'urlap@kuldo.hu' }, E, le.f);
  assert.deepEqual(e, { ok: false, hiba: 'elerhetetlen', nev: 'TypeError' });
  assert.doesNotMatch(JSON.stringify(e), /re_titok/);
});

test('form-enquiries 2.1 the mailbox search is the subject, and a quote in the name is dropped from it', async () => {
  const { erdeklodesKereses, erdeklodesLevel, erdeklodesTargy } = await import('./kuldes.ts');
  const e = { oldalNev: 'Próba Kert', host: 'proba.hu', oldal: '/kapcsolat', blokk: 'b1', mezok: [] };
  const l = erdeklodesLevel(e);
  assert.equal(l.targy, erdeklodesTargy('Próba Kert'));
  assert.equal(erdeklodesKereses('Próba Kert'), `subject:"${l.targy}"`);
  assert.equal(erdeklodesKereses('A "Nagy" Kert'), 'subject:"Új érdeklődés: A Nagy Kert"');
});
