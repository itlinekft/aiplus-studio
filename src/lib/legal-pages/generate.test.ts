import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FILL_IN_RE } from '../studio/placeholder-gate.ts';

import { fitParagraphs, LEGAL_LOCALES, legalPageText, type LegalInput } from './generate.ts';

// SELFTEST — `legal-pages-and-registration-number` D3: one generator for both lines.

const article = (n: string) => (/^[aáeéiíoóöőuúüű]/i.test(n) ? 'az' : 'a');
const FULL = {
  email: 'iroda@pelda.example',
  telefon: '+36 1 555 0100',
  adoszam: '12345678-1-42',
  szekhely: { iranyitoszam: '1111', telepules: 'Budapest', utca: 'Minta utca 1.' },
  registrationNumber: '01-09-000000',
};
const input = (o: Partial<LegalInput> = {}): LegalInput => ({
  kind: 'imprint',
  locale: 'hu',
  displayName: 'Minta',
  legalName: 'Minta Kft.',
  article,
  company: FULL,
  demo: false,
  host: 'vercel',
  taxNumberPlaceholder: false,
  countsVisits: false,
  ...o,
});
const text = (o: Partial<LegalInput> = {}) => JSON.stringify(legalPageText(input(o)));

test('LP-01 a complete company: every Ekertv. § 4 line, no fill-in mark, nothing missing or advised', () => {
  const t = legalPageText(input())!;
  const all = t.sections.flatMap((s) => s.paragraphs);
  assert.deepEqual(all.slice(0, 5), [
    'Az oldalt a Minta Kft. üzemelteti.',
    'Székhely: 1111 Budapest, Minta utca 1.',
    'Adószám: 12345678-1-42.',
    'Cégjegyzékszám: 01-09-000000.',
    'E-mail: iroda@pelda.example. Telefon: +36 1 555 0100.',
  ]);
  assert.match(all[5], /^Tárhely-szolgáltató: Vercel Inc\./);
  assert.equal(all.length, 6, 'no editor sentence unless the caller gives one');
  assert.deepEqual([t.missing, t.advice], [[], []]);
  assert.equal(FILL_IN_RE.test(JSON.stringify(t)), false);
  assert.equal(t.seo.title, 'Impresszum | Minta');
});

test('LP-02 the caller\'s editor sentence follows the hosting line; everything else is the same', () => {
  const own = legalPageText(input())!.sections.flatMap((s) => s.paragraphs);
  const hosted = legalPageText(input({ editorLine: 'A szerkesztőfelületet a Példa Bt. biztosítja.' }))!.sections.flatMap((s) => s.paragraphs);
  assert.deepEqual(hosted.slice(0, own.length), own);
  assert.deepEqual(hosted.slice(own.length), ['A szerkesztőfelületet a Példa Bt. biztosítja.']);
});

test('LP-03 a sole trader number gets its own line', () => {
  assert.match(text({ company: { ...FULL, registrationNumber: '12345678' } }), /Egyéni vállalkozói nyilvántartási szám: 12345678\./);
});

test('LP-04 conditional fields: left out and advised on the content line; the tax number is a fill-in mark on the hosted line', () => {
  const { adoszam: _a, registrationNumber: _r, ...rest } = FULL;
  void _a;
  void _r;
  const own = legalPageText(input({ company: rest }))!;
  assert.deepEqual([own.missing, [...own.advice].sort()], [[], ['adoszam', 'registrationNumber']]);
  assert.equal(FILL_IN_RE.test(JSON.stringify(own)), false);
  const hosted = legalPageText(input({ company: rest, taxNumberPlaceholder: true }))!;
  assert.match(JSON.stringify(hosted), /Adószám: \[KITÖLTENDŐ: adószám\]\./);
  assert.doesNotMatch(JSON.stringify(hosted), /Cégjegyzékszám/);
});

test('LP-04b an empty tax number means "none": no line, no fill-in mark, no advice, on both lines', () => {
  for (const taxNumberPlaceholder of [false, true]) {
    const t = legalPageText(input({ company: { ...FULL, adoszam: '' }, taxNumberPlaceholder }))!;
    assert.doesNotMatch(JSON.stringify(t), /Adószám/);
    assert.deepEqual([t.missing, t.advice], [[], []]);
  }
});

test('LP-05 required fields: a missing seat or contact is a fill-in mark and is listed as missing; a phone alone lacks the e-mail', () => {
  const t = legalPageText(input({ company: { telefon: '+36 1 555 0100' } }))!;
  assert.deepEqual(t.missing, ['szekhely', 'email']);
  assert.ok(!t.advice.includes('email' as never));
  assert.match(JSON.stringify(t), /\[KITÖLTENDŐ: székhely\]/);
  assert.deepEqual(legalPageText(input({ company: {} }))!.missing, ['szekhely', 'contact']);
});

test('LP-06b the visitor-statistics section names Vercel, so it is written only on Vercel', () => {
  const on = legalPageText(input({ kind: 'privacy', countsVisits: true }))!;
  const off = legalPageText(input({ kind: 'privacy', countsVisits: true, host: 'other' }))!;
  assert.match(JSON.stringify(on), /Vercel/);
  assert.equal(off.sections.length, on.sections.length - 1);
  assert.doesNotMatch(JSON.stringify(off), /Vercel/);
});

test('LP-06 an own server: the hosting line is a fill-in mark, advised as hostingProvider', () => {
  const t = legalPageText(input({ host: 'other' }))!;
  assert.ok(t.advice.includes('hostingProvider'));
  assert.match(JSON.stringify(t), /Tárhely-szolgáltató: \[KITÖLTENDŐ: a tárhely-szolgáltató neve/);
  assert.doesNotMatch(JSON.stringify(t), /Vercel/);
});

test('LP-07 a demo company says it is invented, and asks for nothing', () => {
  const t = legalPageText(input({ demo: true, company: { telefon: '+36 1 555 0100' } }))!;
  assert.match(JSON.stringify(t), /Bemutató cég: kitalált vállalkozás/);
  assert.deepEqual([t.missing, t.advice], [[], []]);
});

test('LP-08 the privacy notice: the measured text with the names and contact, and the visitor section before the rights', () => {
  const t = legalPageText(input({ kind: 'privacy' }))!;
  assert.deepEqual(t.sections.map((s) => s.id), ['adatkezelo', 'adatok', 'megorzes', 'jogok']);
  assert.equal(t.sections[0].paragraphs[0], 'Az adatkezelő: Minta Kft. E-mail: iroda@pelda.example. Telefon: +36 1 555 0100.', 'one period after Kft.');
  assert.match(t.header.lede, /a Minta csapatát/);
  const counted = legalPageText(input({ kind: 'privacy', countsVisits: true }))!;
  assert.deepEqual(counted.sections.map((s) => s.id), ['adatkezelo', 'adatok', 'megorzes', 'latogatasmeres', 'jogok']);
  const none = legalPageText(input({ kind: 'privacy', company: {} }))!;
  assert.equal(none.sections[0].paragraphs[0], 'Az adatkezelő: Minta Kft.');
  assert.deepEqual(none.missing, ['contact']);
});

test('LP-09 every locale has both pages with the same section ids; an unknown locale has none', () => {
  assert.deepEqual([...LEGAL_LOCALES].sort(), ['en', 'hu']);
  for (const kind of ['imprint', 'privacy'] as const) {
    const ids = (l: string) => legalPageText(input({ kind, locale: l, countsVisits: true }))!.sections.map((s) => s.id);
    assert.deepEqual(ids('en'), ids('hu'), kind);
  }
  assert.equal(legalPageText(input({ locale: 'de' })), null);
  assert.match(text({ locale: 'en' }), /Company registration number: 01-09-000000\./);
});

test('LP-10 every template sentence fits a 150-character paragraph limit, so a design limit rarely refuses the page', () => {
  for (const locale of LEGAL_LOCALES) {
    for (const kind of ['imprint', 'privacy'] as const) {
      for (const s of legalPageText(input({ kind, locale, countsVisits: true, editorLine: 'A weboldal szerkesztőfelületét a Példa Szolgáltató Korlátolt Felelősségű Társaság biztosítja.' }))!.sections) {
        assert.notEqual(fitParagraphs(s.paragraphs, 150), null, `${kind} ${locale} ${s.id}`);
        assert.ok([...s.title].length <= 30, s.title);
      }
    }
  }
});
