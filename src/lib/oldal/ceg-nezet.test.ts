import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cegNezet, cegNezetErtekek, nyilvanosNezet, type CegAlap } from './ceg-nezet.ts';
import { locales } from '../../tenant/nyelvek.ts';

// ⚠ These tests also run in every tenant's tree, where the languages are the tenant's (a test tenant: hu only) — the view
// narrows to them by design (`szukit`). So expectations are cut to the tree's languages, and an `en` assertion runs
// only where `en` exists. Measured 2026-11-06: the hu+en literals failed in every hu-only tenant tree.
const VAN_EN = (locales as readonly string[]).includes('en');
const NYELVEIN = <T extends Record<string, unknown>>(o: T): Partial<T> =>
  Object.fromEntries((locales as readonly string[]).map((l) => [l, o[l]])) as Partial<T>;

// SELFTEST — `first-run-in-desktop` 3.1, design D4a: `ceg.json` laid over the build-time company values.

const L = (hu: string, en: string) => ({ hu, en });

const ALAP: CegAlap = {
  LEGAL_NAME: 'Példa Kft.',
  REGISTERED_DETAILS: { name: 'Példa Kft.', taxNumber: 'MINTA: adószám', email: 'info@pelda.hu', phone: 'MINTA: telefonszám', seat: null, registrationNumber: null },
  seatLine: () => null,
  FOUNDING_YEAR: 2010,
  SAME_AS: [],
  PRIMARY_CITIES: ['Budapest'],
  SERVICE_AREA_CITIES: ['Budapest'],
  geoSentence: L('MINTA: ügyfeleinket itt szolgáljuk ki: Budapest.', 'SAMPLE: we serve clients in Budapest.'),
  geoFooterLine: L('MINTA: Budapest', 'SAMPLE: Budapest'),
  geoBlock: { heading: L('MINTA: hol dolgozunk', 'SAMPLE: where we work'), body: [L('MINTA: x', 'SAMPLE: x')], areaLabel: L('MINTA: terület', 'SAMPLE: area') },
  geoFaq: { q: L('MINTA: hol?', 'SAMPLE: where?'), a: L('MINTA: itt', 'SAMPLE: here') },
  AREA_SERVED: [{ '@type': 'City', name: 'Budapest' }, { '@type': 'Country', name: 'Hungary' }],
  llmsIntro: L('MINTA: egy mondat', 'SAMPLE: one sentence'),
  llmsServices: [L('MINTA: szolgáltatás', 'SAMPLE: service')],
  metaDescription: L('MINTA: egy-két mondat a cégről a keresőknek.', 'SAMPLE: a sentence for search engines.'),
};

const minta = (n: ReturnType<typeof cegNezet>) => [...new Set(cegNezetErtekek(n).filter((r) => /MINTA:|SAMPLE:/.test(r.ertek)).map((r) => r.hol))];

test('no file: the build-time values, and every sample is named by the field that replaces it', () => {
  const n = cegNezet(ALAP, null);
  assert.equal(n.REGISTERED_DETAILS.phone, 'MINTA: telefonszám');
  assert.equal(n.seatLine, null);
  assert.deepEqual(n.geoFooterLine, ALAP.geoFooterLine);
  assert.deepEqual(minta(n), ['telefon', 'adoszam', 'terulet (hu)', 'terulet (en)', 'leiras.hu', 'leiras.en', 'szolgaltatasok (hu)', 'szolgaltatasok (en)']);
});

test('a full file replaces every sample: nothing left for the go-live check to refuse', () => {
  const n = cegNezet(ALAP, {
    v: 1,
    telefon: '+36 1 234 5678',
    email: 'info@kavezo.example',
    adoszam: '12345678-1-42',
    szekhely: { iranyitoszam: '1111', telepules: 'Budapest', utca: 'Kitalált utca 1.' },
    terulet: ['Budapest', 'Szeged'],
    leiras: { hu: 'Kávépörkölő.', en: 'A coffee roaster.' },
    szolgaltatasok: [{ hu: 'Pörkölés.', en: 'Roasting.' }],
  });
  assert.deepEqual(minta(n), []);
  assert.equal(n.REGISTERED_DETAILS.phone, '+36 1 234 5678');
  assert.equal(n.REGISTERED_DETAILS.name, 'Példa Kft.');
  assert.equal(n.seatLine, '1111 Budapest, Kitalált utca 1.');
  assert.deepEqual(n.REGISTERED_DETAILS.seat, { postalCode: '1111', locality: 'Budapest', street: 'Kitalált utca 1.' });
  assert.equal(n.geoFooterLine.hu, 'Budapest, Szeged');
  assert.equal(n.geoSentence.hu, 'Ügyfeleinket itt szolgáljuk ki: Budapest, Szeged.');
  assert.deepEqual(n.geoBlock.body, [n.geoSentence]);
  assert.deepEqual(n.geoFaq.a, n.geoSentence);
  assert.deepEqual(n.SERVICE_AREA_CITIES, ['Budapest', 'Szeged']);
  assert.deepEqual(n.AREA_SERVED.map((x) => x.name), ['Budapest', 'Szeged', 'Hungary']);
  assert.deepEqual(n.llmsServices, [{ hu: 'Pörkölés.', en: 'Roasting.' }]);
  assert.deepEqual(n.metaDescription, { hu: 'Kávépörkölő.', en: 'A coffee roaster.' });
});

test('a language the file lacks keeps the build-time text, so a sample there still names its field', () => {
  const n = cegNezet(ALAP, { v: 1, leiras: { hu: 'Kávépörkölő.' }, szolgaltatasok: [{ hu: 'Pörkölés.' }, { hu: 'Tanfolyam.' }] });
  assert.deepEqual(NYELVEIN(n.llmsIntro), NYELVEIN({ hu: 'Kávépörkölő.', en: 'SAMPLE: one sentence' }));
  assert.deepEqual(NYELVEIN(n.metaDescription), NYELVEIN({ hu: 'Kávépörkölő.', en: 'SAMPLE: a sentence for search engines.' }));
  assert.deepEqual(n.llmsServices.map((x) => NYELVEIN(x)), [NYELVEIN({ hu: 'Pörkölés.', en: 'SAMPLE: service' }), NYELVEIN({ hu: 'Tanfolyam.', en: 'Tanfolyam.' })]);
  if (VAN_EN) assert.ok(minta(n).includes('leiras.en') && minta(n).includes('szolgaltatasok (en)'));
});

test('a partial file overrides only what it holds', () => {
  const n = cegNezet(ALAP, { v: 1, email: 'info@kavezo.example' });
  assert.equal(n.REGISTERED_DETAILS.email, 'info@kavezo.example');
  assert.equal(n.REGISTERED_DETAILS.taxNumber, 'MINTA: adószám');
  assert.deepEqual(n.PRIMARY_CITIES, ['Budapest']);
  assert.deepEqual(n.llmsIntro, ALAP.llmsIntro);
});

// ── `kereshetoseg-skill` D3: the public view ──────────────────────────────────────────────────────────────────────
const MINTA_RE = /MINTA:|SAMPLE:/;
const mindenSzoveg = (x: unknown): string[] =>
  typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(mindenSzoveg) : x && typeof x === 'object' ? Object.values(x).flatMap(mindenSzoveg) : [];

test('KS-01 public view: no sample line survives anywhere in the view of a non-demo tenant', () => {
  const n = nyilvanosNezet(cegNezet(ALAP, null), false);
  assert.deepEqual(mindenSzoveg(n).filter((s) => MINTA_RE.test(s)), []);
  assert.equal(n.REGISTERED_DETAILS.phone, '', 'a sample phone is empty, so its line is left out');
  assert.equal(n.REGISTERED_DETAILS.email, 'info@pelda.hu', 'a real value is untouched');
  assert.deepEqual(n.llmsServices, [], 'a sample service is no entry, not an empty one');
  assert.equal(n.llmsIntro.hu, '');
  assert.deepEqual(n.geoBlock.body, []);
  assert.deepEqual(n.AREA_SERVED, ALAP.AREA_SERVED, 'real city names stay');
});

test('KS-02 public view: the company details fill what the samples left empty', () => {
  const n = nyilvanosNezet(
    cegNezet(ALAP, { v: 1, leiras: { hu: 'Pályázatot írunk.' }, szolgaltatasok: [{ hu: 'Pályázatírás' }], terulet: ['Szeged'], telefon: '+36 30 123 4567' }),
    false,
  );
  assert.equal(n.llmsIntro.hu, 'Pályázatot írunk.');
  assert.deepEqual(n.llmsServices.map((s) => s.hu), ['Pályázatírás']);
  if (VAN_EN) assert.equal((n.llmsServices[0] as Record<string, string>).en, '', 'a Hungarian-only service keeps its entry; the template English sample beside it is empty');
  assert.equal(n.REGISTERED_DETAILS.phone, '+36 30 123 4567');
  assert.match(n.geoSentence.hu, /Szeged/);
});

test('KS-03 public view: a demo tenant keeps its samples but not a sample tax number; the raw view still names them for the checks', () => {
  const nyers = cegNezet(ALAP, null);
  const demo = nyilvanosNezet(nyers, true);
  assert.equal(demo.REGISTERED_DETAILS.phone, nyers.REGISTERED_DETAILS.phone);
  if (/^\s*MINTA\s*:/i.test(nyers.REGISTERED_DETAILS.taxNumber)) assert.equal(demo.REGISTERED_DETAILS.taxNumber, '', 'an invented company has no tax number');
  else assert.deepEqual(demo, nyers);
  assert.ok(minta(nyers).includes('telefon'), 'the go-live check and the audit read the raw view');
});

test('KS-03b go-live values: a demo company\'s sample tax number is not among them; a real company\'s is', () => {
  const n = cegNezet(ALAP, { v: 1, adoszam: 'MINTA: adószám' } as never);
  assert.ok(cegNezetErtekek(n).some((r) => r.hol === 'adoszam'));
  assert.ok(!cegNezetErtekek(n, true).some((r) => r.hol === 'adoszam'));
  const valodi = cegNezet(ALAP, { v: 1, adoszam: '12345678-1-42' } as never);
  assert.ok(cegNezetErtekek(valodi, true).some((r) => r.hol === 'adoszam'), 'a given tax number stays checked and shown');
});

test('KS-10 nationwide: a country entry gives the nationwide sentence and is the Country, never a City', () => {
  const n = cegNezet(ALAP, { v: 1, terulet: ['Budapest', 'Debrecen', 'az ország egész területén'] });
  assert.equal(n.geoSentence.hu, 'Az ország egész területén dolgozunk, többek között itt: Budapest, Debrecen.');
  if (VAN_EN) assert.equal((n.geoSentence as Record<string, string>).en, 'We work across the whole country, including Budapest, Debrecen.');
  assert.deepEqual(n.AREA_SERVED, [{ '@type': 'City', name: 'Budapest' }, { '@type': 'City', name: 'Debrecen' }, { '@type': 'Country', name: 'Hungary' }]);
  assert.deepEqual(n.PRIMARY_CITIES, ['Budapest', 'Debrecen']);
  assert.equal(n.geoFooterLine.hu, 'Országosan · Budapest, Debrecen');
  assert.deepEqual(n.geoFaq.a, n.geoSentence);
});

test('KS-11 nationwide alone, any accepted spelling: no town list, one Country', () => {
  for (const t of ['Országosan', '  Magyarország ', 'egész Magyarország']) {
    const n = cegNezet(ALAP, { v: 1, terulet: [t] });
    assert.equal(n.geoSentence.hu, 'Az ország egész területén dolgozunk.', t);
    assert.deepEqual(n.AREA_SERVED, [{ '@type': 'Country', name: 'Hungary' }], t);
  }
});

test('KS-12 a town list without a country entry keeps the town sentence', () => {
  const n = cegNezet(ALAP, { v: 1, terulet: ['Budapest', 'Szeged'] });
  assert.equal(n.geoSentence.hu, 'Ügyfeleinket itt szolgáljuk ki: Budapest, Szeged.');
  assert.deepEqual(n.AREA_SERVED, [{ '@type': 'City', name: 'Budapest' }, { '@type': 'City', name: 'Szeged' }, { '@type': 'Country', name: 'Hungary' }]);
});

test('an explicitly empty phone wins over the build-time sample: no phone line, nothing for the go-live check', () => {
  const n = cegNezet(ALAP, { v: 1, telefon: '', email: 'iroda@pelda.hu' } as Parameters<typeof cegNezet>[1]);
  assert.equal(n.REGISTERED_DETAILS.phone, '');
  assert.ok(!minta(n).includes('telefon'), 'the empty phone is not a sample');
  assert.ok(minta(n).includes('adoszam'), 'an absent tax number still falls back and is named');
  assert.equal(nyilvanosNezet(n, false).REGISTERED_DETAILS.phone, '');
});

test('an explicitly empty tax number wins over the build-time sample: nothing shown, nothing for the go-live check', () => {
  const n = cegNezet(ALAP, { v: 1, adoszam: '' } as Parameters<typeof cegNezet>[1]);
  assert.equal(n.REGISTERED_DETAILS.taxNumber, '');
  assert.ok(!minta(n).includes('adoszam'), 'the empty tax number is not a sample');
  assert.equal(nyilvanosNezet(n, false).REGISTERED_DETAILS.taxNumber, '');
});

test('the registration number: the file wins, the descriptor value stays without one (legal-pages D2)', () => {
  assert.equal(cegNezet(ALAP, null).REGISTERED_DETAILS.registrationNumber, null);
  assert.equal(cegNezet(ALAP, { v: 1, registrationNumber: '01-09-000000' }).REGISTERED_DETAILS.registrationNumber, '01-09-000000');
});
