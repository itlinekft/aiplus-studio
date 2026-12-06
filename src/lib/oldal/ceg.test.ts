import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';

import { CEG_KULCS, cegHibai, cegJson, cegKapcsolat, cegValtozas, validateCeg, type CegAdat } from './ceg.ts';
import { readCeg } from './read.ts';

// SELFTEST — `first-run-in-desktop` 3.1: the closed company-details document.

const TELJES: CegAdat = {
  v: 1,
  telefon: '+36 1 234 5678',
  email: 'info@kavezo.example',
  adoszam: '12345678-1-42',
  szekhely: { iranyitoszam: '1111', telepules: 'Budapest', utca: 'Kitalált utca 1.' },
  terulet: ['Budapest', 'Pest megye'],
  leiras: { hu: 'Kávépörkölő a XI. kerületben.', en: 'A coffee roaster in Budapest.' },
  szolgaltatasok: [{ hu: 'Kávé pörkölése kávézóknak.', en: 'Coffee roasting for cafés.' }, { hu: 'Barista-tanfolyam.' }],
};

test('a full document and the bare version both pass', () => {
  assert.deepEqual(cegHibai(TELJES), []);
  assert.deepEqual(cegHibai({ v: 1 }), []);
});

test('each malformed field is named, and no value is ever echoed', () => {
  const rossz = {
    v: 1,
    telefon: 'hívj fel',
    email: 'titkos-cim-nem-email',
    adoszam: '?',
    szekhely: { iranyitoszam: '1111', telepules: 'Budapest' },
    terulet: [],
    leiras: { de: 'x' },
    titok: 'x',
  };
  const h = cegHibai(rossz);
  assert.deepEqual(h.map((x) => x.mezo).sort(), ['adoszam', 'email', 'leiras', 'szekhely', 'telefon', 'terulet', 'titok']);
  const szoveg = JSON.stringify(h);
  for (const v of ['hívj fel', 'titkos-cim-nem-email']) assert.ok(!szoveg.includes(v), `echoed: ${v}`);
  assert.throws(() => validateCeg(rossz, 'x'), (e: Error) => !e.message.includes('titkos-cim') && /email: e-mail cím kell/.test(e.message));
});

test('a sample line is refused in every text field, with the field named', () => {
  const h = cegHibai({ v: 1, telefon: 'MINTA: 06 1 234 5678', szekhely: { iranyitoszam: '1111', telepules: 'MINTA: város', utca: 'x 1' }, leiras: { hu: 'SAMPLE: text' } });
  assert.deepEqual(h.map((x) => x.mezo).sort(), ['leiras.hu', 'szekhely.telepules', 'telefon', 'telefon']);
  assert.ok(h.every((x) => !x.uzenet.includes('06 1 234')));
});

test('the services: 1–12 sentences of {hu, en?}; a sample one is named by its place', () => {
  assert.deepEqual(cegHibai({ v: 1, szolgaltatasok: [] }).map((x) => x.mezo), ['szolgaltatasok']);
  assert.deepEqual(cegHibai({ v: 1, szolgaltatasok: [{ en: 'only English' }] }).map((x) => x.mezo), ['szolgaltatasok']);
  assert.deepEqual(cegHibai({ v: 1, szolgaltatasok: [{ hu: 'x', de: 'y' }] }).map((x) => x.mezo), ['szolgaltatasok']);
  assert.deepEqual(cegHibai({ v: 1, szolgaltatasok: Array.from({ length: 13 }, () => ({ hu: 'x' })) }).map((x) => x.mezo), ['szolgaltatasok']);
  assert.deepEqual(cegHibai({ v: 1, szolgaltatasok: [{ hu: 'Kávé.' }, { hu: 'Tea.', en: 'SAMPLE: tea' }] }).map((x) => x.mezo), ['szolgaltatasok[1].en']);
});

test('a phone needs at least six digits', () => {
  assert.equal(cegHibai({ v: 1, telefon: '+36 12' }).length, 1);
  assert.deepEqual(cegHibai({ v: 1, telefon: '06-30/123-4567' }), []);
});

test('a change replaces, removes with null, keeps what was not sent, and trims', () => {
  const uj = cegValtozas(TELJES, { telefon: '  +36 30 111 2222 ', adoszam: null, terulet: [' Buda '] });
  assert.equal(uj.telefon, '+36 30 111 2222');
  assert.equal('adoszam' in uj, false);
  assert.deepEqual(uj.terulet, ['Buda']);
  assert.equal(uj.email, TELJES.email);
  assert.deepEqual(cegValtozas(null, { email: 'a@b.hu' }), { v: 1, email: 'a@b.hu' });
});

test('the bytes are stable and refuse an invalid document', () => {
  const j = cegJson({ v: 1, email: 'a@b.hu', telefon: '+36 1 234 5678' });
  assert.equal(j, '{\n  "v": 1,\n  "telefon": "+36 1 234 5678",\n  "email": "a@b.hu"\n}\n');
  assert.throws(() => cegJson({ v: 1, email: 'nem' }));
});

test('the contact lines come from the file only', () => {
  assert.equal(cegKapcsolat(null), null);
  assert.equal(cegKapcsolat({ v: 1, adoszam: '12345678-1-42' }), null);
  assert.deepEqual(cegKapcsolat({ v: 1, email: 'a@b.hu' }), { email: 'a@b.hu' });
});

test('the reader: missing → null; invalid → null with a warning naming the field only', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ceg-'));
  const figy: string[] = [];
  const eredeti = console.warn;
  console.warn = (...a: unknown[]) => void figy.push(a.join(' '));
  try {
    const store = createFileStore(dir);
    assert.equal(await readCeg(store), null);
    writeFileSync(join(dir, CEG_KULCS), JSON.stringify({ v: 1, email: 'szemelyes-adat-nem-email' }));
    assert.equal(await readCeg(store), null);
    assert.equal(figy.length, 1);
    assert.match(figy[0]!, /érvénytelen \(email\)/);
    assert.ok(!figy[0]!.includes('szemelyes-adat'));
    writeFileSync(join(dir, CEG_KULCS), cegJson(TELJES));
    assert.deepEqual(await readCeg(store), TELJES);
  } finally {
    console.warn = eredeti;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('ceg.json: an empty phone is „no public phone”, an empty tax number „no tax number”; a blank one is refused', () => {
  assert.deepEqual(cegHibai({ v: 1, telefon: '', email: 'iroda@pelda.hu' }), []);
  assert.deepEqual(cegHibai({ v: 1, adoszam: '' }), []);
  assert.ok(cegHibai({ v: 1, adoszam: '   ' }).some((h) => h.mezo === 'adoszam'));
  assert.equal(cegKapcsolat(validateCeg({ v: 1, telefon: '', email: 'iroda@pelda.hu' }, 'test'))?.telefon, undefined);
});

// `legal-pages-and-registration-number` D1: the registration number, by its two shapes.
test('a registration number is stored bare, and only in one of the two shapes', () => {
  const company = cegValtozas(null, { registrationNumber: '  Cg. 01 09 000000 ' });
  assert.equal(company.registrationNumber, '01-09-000000');
  assert.deepEqual(cegHibai(company), []);
  const sole = cegValtozas(null, { registrationNumber: '1234 5678' });
  assert.equal(sole.registrationNumber, '12345678');
  assert.deepEqual(cegHibai(sole), []);
  for (const bad of ['21-09-000000', '1234567', 'MINTA: 01-09-000000', '']) {
    const h = cegHibai(cegValtozas(null, { registrationNumber: bad }));
    assert.deepEqual(h.map((x) => x.mezo), ['registrationNumber'], bad);
    assert.ok(!h[0].uzenet.includes(bad) || bad === '', 'the fault never echoes the value');
  }
  // a hand-edited file with the dashes missing is refused: the file holds the stored form only
  assert.deepEqual(cegHibai({ v: 1, registrationNumber: '0109000000' }).map((x) => x.mezo), ['registrationNumber']);
  assert.equal('registrationNumber' in cegValtozas({ v: 1, registrationNumber: '12345678' }, { registrationNumber: null }), false);
  assert.match(cegJson({ v: 1, registrationNumber: '01-09-000000' }), /"registrationNumber": "01-09-000000"/);
});
