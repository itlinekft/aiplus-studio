import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PLACEHOLDER_SENTENCE, articlePlaceholderRefusal, placeholderFields, placeholderRefusal, FILL_IN_RE } from './placeholder-gate.ts';

// SELFTEST — a fill-in placeholder from the design brief never goes public (owner, 2026-11-07).

test('HK-01 every spelling the brief and the designers use is caught; ordinary text is not', () => {
  for (const s of ['[[KITÖLTENDŐ]]', '[KITÖLTENDŐ: mikor válaszoltok]', '[ kitöltendő ]', '[[KITOLTENDO: ár]]']) assert.ok(FILL_IN_RE.test(s), s);
  for (const s of ['A kitöltendő űrlapot küldd el.', 'Kitöltendő mezők: név, e-mail']) assert.ok(!FILL_IN_RE.test(s), s);
});

test('HK-02 the refusal names the fields, never their text; a clean page passes', () => {
  const doc = {
    path: 'kapcsolat', template: 'l5-explainer',
    header: { title: 'Kapcsolat', lede: 'Írj nekünk.' },
    blocks: [{ id: 'bevezeto', type: 'tenant-text', props: { text: 'Megbeszéljük. [KITÖLTENDŐ: mikor válaszoltok]', paragraphs: ['ok', '[[KITÖLTENDŐ]]'] } }],
  };
  const h = placeholderRefusal(doc as never, 'kapcsolat', 'hu')!;
  assert.ok(h.startsWith(PLACEHOLDER_SENTENCE));
  assert.match(h, /bevezeto\.text, bevezeto\.paragraphs\[1\]/);
  assert.ok(!h.includes('mikor válaszoltok'));
  assert.equal(placeholderRefusal({ ...doc, blocks: [] } as never, 'kapcsolat', 'hu'), null);
  assert.deepEqual(placeholderFields({ a: ['x', { b: '[KITÖLTENDŐ]' }] }), ['a[1].b']);
});

test('HK-03 the refusal speaks the editor’s UI language: English sentence, same field paths, no Hungarian word', () => {
  const doc = {
    path: 'kapcsolat', template: 'l5-explainer', header: { title: 'Kapcsolat' },
    blocks: Array.from({ length: 10 }, (_, i) => ({ id: `b${i}`, type: 'tenant-text', props: { text: '[[KITÖLTENDŐ]]' } })),
  };
  const h = placeholderRefusal(doc as never, 'kapcsolat', 'hu', 'en')!;
  assert.match(h, /^A fill-in placeholder/);
  assert.match(h, /Fields: b0\.text, b1\.text/);
  assert.match(h, / and 2 more\.$/);
  assert.ok(!/Mezők|és még/.test(h), h);
});

test('HK-04 articles refuse fill-in placeholders on publish and activation just like pages', () => {
  const doc = {
    slug: 'egyedi-polo', title: 'Így készül', summary: 'Rövid leírás.',
    body: 'Elkészül a póló. [KITÖLTENDŐ: elkészítési idő napokban]', publishAt: null, updatedAt: null,
    type: 'article', tags: ['polo'], duration: '1 perc', audience: ['decision-maker'], lang: 'hu', heroImage: null,
  };
  const h = articlePlaceholderRefusal(doc as never, 'egyedi-polo', 'hu')!;
  assert.ok(h.startsWith(PLACEHOLDER_SENTENCE));
  assert.match(h, /body/);
  assert.ok(!h.includes('elkészítési idő'));
  assert.equal(articlePlaceholderRefusal({ ...doc, body: '3–5 munkanap alatt elkészül.' } as never, 'egyedi-polo', 'hu'), null);
});
