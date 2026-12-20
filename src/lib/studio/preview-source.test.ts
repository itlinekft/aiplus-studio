import assert from 'node:assert/strict';
import test from 'node:test';

import type { LapAllapot } from './lap-allapot.ts';
import { PREVIEW_BAR_FONT_SIZE, PREVIEW_SCALE_VAR, applyPreviewScale, previewSource } from './preview-source.ts';

const state = (s: LapAllapot) => async () => s;

test('PREVIEW-SOURCE: a hidden page (publishAt null) is unpublished, shown as draft or published', async () => {
  assert.equal(await previewSource('published', state('nem-el')), 'unpublished');
  assert.equal(await previewSource('draft', state('nem-el')), 'unpublished');
});

test('PREVIEW-SOURCE: a future publishAt and a never-published page are unpublished', async () => {
  assert.equal(await previewSource('published', state('utemezett')), 'unpublished');
  assert.equal(await previewSource('draft', state('nincs-publikalt')), 'unpublished');
});

test('PREVIEW-SOURCE: a live page keeps its source: published, or draft over live', async () => {
  assert.equal(await previewSource('published', state('el')), 'published');
  assert.equal(await previewSource('draft', state('el')), 'draft');
});

test('PREVIEW-SOURCE: a throwing read keeps today\'s bar and does not throw', async () => {
  const corrupt = async (): Promise<LapAllapot> => {
    throw new Error('[blocks.read] broken JSON');
  };
  assert.equal(await previewSource('draft', corrupt), 'draft');
  assert.equal(await previewSource('published', corrupt), 'published');
});

// ── studio-ui-gaps-minors 6.4 (SM-2): the bar's text keeps its size in the Studio's scaled frame ──────────────────────

/** A stand-in for the frame's document: it records the custom properties written on its root. */
const frame = () => {
  const props = new Map<string, string>();
  return { props, doc: { documentElement: { style: { setProperty: (name: string, value: string) => void props.set(name, value) } } } };
};

test('PREVIEW-SCALE: the bar divides 14 px by the scale the Studio wrote, and reads plain without one', () => {
  // 0.875rem is `text-sm` (14 px); the fallback of the custom property is 1, so a preview opened on its own is 14 px
  assert.equal(PREVIEW_BAR_FONT_SIZE, `calc(0.875rem / var(${PREVIEW_SCALE_VAR}, 1))`);
  // a 390 px pane shows the 1280 px frame at about 0.3: the scale reaches the frame as written
  const narrow = frame();
  applyPreviewScale(narrow.doc, 390 / 1280);
  assert.equal(narrow.props.get(PREVIEW_SCALE_VAR), String(390 / 1280));
});

test('PREVIEW-SCALE: a scale that is not a positive number is written as 1, and a frame without a root is left alone', () => {
  for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    const f = frame();
    applyPreviewScale(f.doc, bad);
    assert.equal(f.props.get(PREVIEW_SCALE_VAR), '1', String(bad));
  }
  assert.doesNotThrow(() => applyPreviewScale({ documentElement: null }, 0.5));
});
