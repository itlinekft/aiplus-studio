import assert from 'node:assert/strict';
import { test } from 'node:test';

import { GUIDANCE_SENTENCE, guidanceRefusal, newGuidanceFindings } from './guidance-gate.ts';
import type { IranymutatasTabla } from '../tartalmi-iranymutatas.ts';

// SELFTEST — a publish never adds a field-limit finding the next rollout's check:iranymutatas would stop on.

const TABLE: IranymutatasTabla = {
  blokkok: {
    hero: { title: { maxKarakter: 10, sortores: 'tilos', forras: 'invented' } },
    faq: { 'items/*/q': { maxKarakter: 12, forras: 'invented' } },
  },
};

const page = (title: string, qs: string[]) => ({
  template: 'l1',
  blocks: [
    { id: 'h', type: 'hero', props: { title } },
    { id: 'f', type: 'faq', props: { items: qs.map((q) => ({ q })) } },
    { id: 'x', type: 'text', props: { text: 'a text with no limit can be as long as it wants' } },
  ],
});

test('GG-01 a new over-long field is refused with its path and numbers, never its text', () => {
  const next = page('Kertépítés Pesten', ['Mennyi?']);
  const h = guidanceRefusal(TABLE, next, null, 'fooldal', 'hu')!;
  assert.ok(h.startsWith(GUIDANCE_SENTENCE));
  assert.match(h, /h\/title \(17\/10 karakter\)/);
  assert.ok(!h.includes('Kertépítés'));
});

test('GG-02 a page within the limits passes; a field without a limit is never measured', () => {
  assert.equal(guidanceRefusal(TABLE, page('Kert', ['Mennyi?']), null, 'fooldal', 'hu'), null);
});

test('GG-03 a finding the published page already has is not the draft’s; only the added one counts', () => {
  const published = page('Kertépítés Pesten', ['Mennyi?']);
  const next = page('Kertépítés Budán', ['Mennyibe kerül egy kert?']);
  const found = newGuidanceFindings(TABLE, next, published);
  assert.deepEqual(
    found.map((l) => `${l.blokkId}/${l.mezo}:${l.szabaly}`),
    ['f/items/0/q:maxKarakter'],
  );
});

test('GG-04 a forced line break on a no-break field is refused like a length', () => {
  const found = newGuidanceFindings(TABLE, page('Kert\nház', []), null);
  assert.deepEqual(found.map((l) => l.szabaly), ['sortores']);
});

test('GG-05 an empty table (a tenant without limits) never refuses', () => {
  assert.equal(guidanceRefusal({ blokkok: {} }, page('Kertépítés Pesten, nagyon hosszan', []), null, 'fooldal', 'hu'), null);
});

test('GG-04 the refusal speaks the editor’s UI language: English sentence and unit, the same numbers', () => {
  const h = guidanceRefusal(TABLE, page('Kertépítés Pesten', ['Mennyi?']), null, 'fooldal', 'hu', 'en')!;
  assert.match(h, /^A text on this page is longer/);
  assert.match(h, /Fields: h\/title \(17\/10 characters\)\.$/);
  assert.ok(!/Mezők|karakter\b/.test(h), h);
});
