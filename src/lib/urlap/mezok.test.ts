import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ALAP_MEZOK,
  CIMKE_MAX,
  MEZO_FAJTAK, OPCIOS_FAJTAK,
  adatkezelesHianyzik,
  dokumentumUt,
  kapcsolatBlokkHibak,
  kapcsolattartoHibak,
  mezoKulcsok,
  urlapHibak,
  urlapMezoi,
} from './mezok.ts';

const ADATKEZELES = { href: '/adatkezeles', cimke: 'Adatkezelési tájékoztató' };

test('UM-01 every kind on the closed list is accepted, with a label and the required flag', () => {
  for (const fajta of MEZO_FAJTAK) {
    const mezo = OPCIOS_FAJTAK.includes(fajta) ? { fajta, cimke: 'Hol?', kotelezo: true, opciok: ['Budapest', 'Szeged'] } : { fajta, cimke: 'X', kotelezo: false };
    assert.deepEqual(urlapHibak({ mezok: [mezo], adatkezeles: ADATKEZELES }), [], fajta);
  }
});

test('UM-02 an unknown kind is refused with a sentence that names the field and the allowed kinds', () => {
  const h = urlapHibak({ mezok: [{ fajta: 'nev' }, { fajta: 'fajl', cimke: 'Csatolmány' }] });
  assert.equal(h.length, 1);
  assert.match(h[0]!, /2\. mező/);
  assert.match(h[0]!, /fajl/);
  assert.match(h[0]!, /nev, ceg, telefon, email, valasztas, uzenet/);
});

test('UM-03 an over-long label, an unknown key and a stray option list are refused', () => {
  assert.equal(urlapHibak({ mezok: [{ fajta: 'nev', cimke: 'x'.repeat(CIMKE_MAX + 1) }] }).length, 1);
  assert.match(urlapHibak({ mezok: [{ fajta: 'nev', cimzett: 'a@b.hu' }] })[0]!, /ismeretlen kulcs „cimzett"/);
  assert.match(urlapHibak({ mezok: [{ fajta: 'email', opciok: ['a'] }] })[0]!, /csak a „valasztas"/);
  assert.match(urlapHibak({ cimzett: 'a@b.hu' })[0]!, /ismeretlen kulcs/);
});

test('UM-04 a choice list needs 1–20 distinct options', () => {
  assert.equal(urlapHibak({ mezok: [{ fajta: 'valasztas' }] }).length, 1);
  assert.equal(urlapHibak({ mezok: [{ fajta: 'valasztas', opciok: ['a', 'a'] }] }).length, 1);
  assert.equal(urlapHibak({ mezok: [{ fajta: 'valasztas', opciok: Array.from({ length: 21 }, (_, i) => `o${i}`) }] }).length, 1);
});

test('UM-05 the privacy link is a site path or an https address', () => {
  for (const href of ['/adatkezeles', 'https://pelda.hu/adatvedelem']) assert.deepEqual(urlapHibak({ adatkezeles: { href, cimke: 'A' } }), [], href);
  for (const href of ['javascript:alert(1)', '//evil.hu/x', 'http://pelda.hu', 'adatkezeles']) {
    assert.equal(urlapHibak({ adatkezeles: { href, cimke: 'A' } }).length, 1, href);
  }
});

test('UM-06 no field list → the default set: name, email, message, all required', () => {
  assert.deepEqual(urlapMezoi({}), ALAP_MEZOK);
  assert.deepEqual(ALAP_MEZOK.map((m) => [m.fajta, m.kotelezo]), [['nev', true], ['email', true], ['uzenet', true]]);
});

test('UM-07 submission keys follow the declared order; repeats are numbered', () => {
  assert.deepEqual(mezoKulcsok([{ fajta: 'nev' }, { fajta: 'telefon' }, { fajta: 'telefon' }, { fajta: 'uzenet' }]), ['nev', 'telefon', 'telefon-2', 'uzenet']);
});

test('UM-08 contact people: a name each, at most six, no unknown key', () => {
  assert.deepEqual(kapcsolattartoHibak([{ nev: 'Minta Anna', szerep: 'ügyvezető', telefon: '+36 1 234 5678', email: 'a@pelda.hu' }]), []);
  assert.equal(kapcsolattartoHibak([{ szerep: 'x' }]).length, 1);
  assert.equal(kapcsolattartoHibak(Array.from({ length: 7 }, () => ({ nev: 'A' }))).length, 1);
  assert.equal(kapcsolattartoHibak([{ nev: 'A', fax: '1' }]).length, 1);
});

test('UM-09 only contact types are checked; the privacy guard sees a form without a link', () => {
  assert.deepEqual(kapcsolatBlokkHibak('landing-hero', { urlap: 'x' }), []);
  assert.equal(kapcsolatBlokkHibak('landing-contact', { heading: 'K', urlap: { mezok: [{ fajta: 'x' }] } }).length, 1);
  assert.equal(adatkezelesHianyzik('landing-contact', { heading: 'K' }), false, 'no form, nothing to cover');
  assert.equal(adatkezelesHianyzik('landing-contact', { heading: 'K', urlap: {} }), true);
  assert.equal(adatkezelesHianyzik('contact-section', { heading: 'K', urlap: { adatkezeles: ADATKEZELES } }), false);
  // The home page is a placeholder, not a notice: the publish guard reads it as missing; the shape check keeps it.
  for (const href of ['/', '/#']) {
    assert.equal(adatkezelesHianyzik('landing-contact', { heading: 'K', urlap: { adatkezeles: { href, cimke: 'Adatkezelés' } } }), true, href);
    assert.deepEqual(urlapHibak({ adatkezeles: { href, cimke: 'A' } }), [], href);
  }
  for (const href of ['/jogi#adatkezeles', '/#adatkezeles'])
    assert.equal(adatkezelesHianyzik('landing-contact', { heading: 'K', urlap: { adatkezeles: { href, cimke: 'A' } } }), false, href);
});

test('UM-11 the button text: optional, 1–40 characters', () => {
  assert.deepEqual(urlapHibak({ gomb: 'Visszahívást kérek' }), []);
  assert.equal(urlapHibak({ gomb: '' }).length, 1);
  assert.equal(urlapHibak({ gomb: 'x'.repeat(41) }).length, 1);
});

test('UM-12 list items may carry the stable item key (check:lap-szerkezet H2); an empty one is refused', () => {
  assert.deepEqual(urlapHibak({ mezok: [{ key: 'nev', fajta: 'nev' }] }), []);
  assert.deepEqual(kapcsolattartoHibak([{ key: 'elso', nev: 'Minta Anna' }]), []);
  assert.equal(urlapHibak({ mezok: [{ key: '', fajta: 'nev' }] }).length, 1);
});

test('UM-10 a visitor path maps to the document path', () => {
  assert.equal(dokumentumUt('/'), 'landing');
  assert.equal(dokumentumUt('/kapcsolat'), 'kapcsolat');
  assert.equal(dokumentumUt('/megoldasok/x/'), 'megoldasok/x');
});
