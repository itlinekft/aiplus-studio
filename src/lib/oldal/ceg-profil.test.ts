import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cegHibai, cegJson, validateCeg, type CegAdat } from './ceg.ts';
import { cegNezet, type CegAlap } from './ceg-nezet.ts';

// SELFTEST — `kereshetoseg-mag` D2: the company's own profiles and opening hours in `ceg.json`.

const mezok = (raw: unknown) => cegHibai(raw).map((h) => h.mezo);

test('KM-01 profiles: a Google Business Profile share link, a Maps cid link and a Facebook page pass', () => {
  assert.deepEqual(
    cegHibai({
      v: 1,
      profilok: ['https://maps.app.goo.gl/AbCdEf123', 'https://www.google.com/maps?cid=1234567890', 'https://www.facebook.com/pelda.kavezo'],
    }),
    [],
  );
});

test('KM-02 profiles: http, a bare word, credentials and a tracking parameter are refused by index, the value never echoed', () => {
  const titok = 'https://www.facebook.com/titkos-oldal?utm_source=x';
  const h = cegHibai({ v: 1, profilok: ['http://pelda.hu', 'pelda', 'https://a:b@pelda.hu/', titok, 'https://youtu.be/x?si=abc'] });
  assert.deepEqual(
    h.map((x) => x.mezo),
    ['profilok[0]', 'profilok[1]', 'profilok[2]', 'profilok[3]', 'profilok[4]'],
  );
  assert.match(h[3]!.uzenet, /követő részt/);
  assert.throws(() => validateCeg({ v: 1, profilok: [titok] }, 'x'), (e: Error) => !e.message.includes('titkos-oldal') && /profilok\[0\]/.test(e.message));
});

test('KM-03 profiles: 1–10, no duplicates', () => {
  assert.deepEqual(mezok({ v: 1, profilok: [] }), ['profilok']);
  assert.deepEqual(mezok({ v: 1, profilok: Array.from({ length: 11 }, (_, i) => `https://pelda.hu/${i}`) }), ['profilok']);
  assert.deepEqual(mezok({ v: 1, profilok: ['https://pelda.hu/a', 'https://pelda.hu/a'] }), ['profilok']);
});

test('KM-04 opening hours: day groups, a split day as two entries, and 24:00 pass', () => {
  assert.deepEqual(
    cegHibai({
      v: 1,
      nyitvatartas: [
        { napok: ['hetfo', 'kedd', 'szerda', 'csutortok', 'pentek'], nyit: '08:00', zar: '12:00' },
        { napok: ['hetfo', 'kedd', 'szerda', 'csutortok', 'pentek'], nyit: '13:00', zar: '17:00' },
        { napok: ['szombat'], nyit: '18:00', zar: '24:00' },
      ],
    }),
    [],
  );
});

test('KM-05 opening hours: a close before the open, a bad time, an unknown or repeated day, an extra key are named', () => {
  assert.deepEqual(mezok({ v: 1, nyitvatartas: [{ napok: ['hetfo'], nyit: '17:00', zar: '08:00' }] }), ['nyitvatartas[0]']);
  assert.deepEqual(mezok({ v: 1, nyitvatartas: [{ napok: ['hetfo'], nyit: '8:00', zar: '25:00' }] }), ['nyitvatartas[0].nyit', 'nyitvatartas[0].zar']);
  assert.deepEqual(mezok({ v: 1, nyitvatartas: [{ napok: ['monday'], nyit: '08:00', zar: '17:00' }] }), ['nyitvatartas[0].napok']);
  assert.deepEqual(mezok({ v: 1, nyitvatartas: [{ napok: ['hetfo', 'hetfo'], nyit: '08:00', zar: '17:00' }] }), ['nyitvatartas[0].napok']);
  assert.deepEqual(mezok({ v: 1, nyitvatartas: [{ napok: ['hetfo'], nyit: '08:00', zar: '17:00', megj: 'x' }] }), ['nyitvatartas[0]']);
  assert.deepEqual(mezok({ v: 1, nyitvatartas: [] }), ['nyitvatartas']);
});

test('KM-06 the bytes keep both fields in the closed order', () => {
  const c: CegAdat = { v: 1, nyitvatartas: [{ napok: ['hetfo'], nyit: '08:00', zar: '17:00' }], profilok: ['https://pelda.hu/'], telefon: '+36 1 234 5678' };
  assert.deepEqual(Object.keys(JSON.parse(cegJson(c))), ['v', 'telefon', 'profilok', 'nyitvatartas']);
});

const ALAP = {
  LEGAL_NAME: 'Példa Kft.',
  REGISTERED_DETAILS: { name: 'Példa Kft.', taxNumber: '', email: '', phone: '', seat: null, registrationNumber: null },
  seatLine: () => null,
  FOUNDING_YEAR: null,
  SAME_AS: ['https://www.e-cegjegyzek.hu/?cegadatlap/0109000000/TaroltCegkivonat'],
  PRIMARY_CITIES: [],
  SERVICE_AREA_CITIES: [],
  geoSentence: { hu: '', en: '' },
  geoFooterLine: { hu: '', en: '' },
  geoBlock: { heading: { hu: '', en: '' }, body: [], areaLabel: { hu: '', en: '' } },
  geoFaq: { q: { hu: '', en: '' }, a: { hu: '', en: '' } },
  AREA_SERVED: [],
  llmsIntro: { hu: '', en: '' },
  llmsServices: [],
  metaDescription: { hu: '', en: '' },
} as unknown as CegAlap;

test('KM-07 the view: sameAs is the descriptor list united with the profiles, without duplicates; hours pass through', () => {
  const n = cegNezet(ALAP, {
    v: 1,
    profilok: ['https://www.facebook.com/pelda', ALAP.SAME_AS[0]!],
    nyitvatartas: [{ napok: ['hetfo'], nyit: '08:00', zar: '17:00' }],
  });
  assert.deepEqual(n.SAME_AS, [ALAP.SAME_AS[0], 'https://www.facebook.com/pelda']);
  assert.deepEqual(n.NYITVATARTAS, [{ napok: ['hetfo'], nyit: '08:00', zar: '17:00' }]);
  const ures = cegNezet(ALAP, null);
  assert.deepEqual(ures.SAME_AS, ALAP.SAME_AS);
  assert.deepEqual(ures.NYITVATARTAS, []);
});
