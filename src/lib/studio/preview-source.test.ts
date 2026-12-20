import assert from 'node:assert/strict';
import test from 'node:test';

import type { LapAllapot } from './lap-allapot.ts';
import { previewSource } from './preview-source.ts';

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
