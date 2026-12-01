import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { lapAllapot, valtozatAllapot } from './lap-allapot.ts';

// SELFTEST — `page-draft-layer` 3.2, 3.4: a két tengely, és hogy egyik sem nyeli el a másikat.

const NOW = new Date('2026-09-25T12:00:00Z');
const lap = (publishAt?: string | null): PageDocument =>
  ({ path: 'x', template: 'l4-content', allow: [], blocks: [], ...(publishAt === undefined ? {} : { publishAt }) }) as PageDocument;

test('3.2 a lap-állapot a PUBLIKÁLT dokumentumból: él, nem él, ütemezett, nincs publikált', () => {
  assert.equal(lapAllapot(lap(), NOW), 'el');
  assert.equal(lapAllapot(lap(null), NOW), 'nem-el');
  assert.equal(lapAllapot(lap('2026-12-01T00:00:00Z'), NOW), 'utemezett');
  assert.equal(lapAllapot(null, NOW), 'nincs-publikalt');
});

test('3.4 a három változat-állapot; a mentetlen munka előzi a mentett draftot', () => {
  assert.equal(valtozatAllapot({ mentetlen: false, draftVan: false }), 'kozzetett');
  assert.equal(valtozatAllapot({ mentetlen: false, draftVan: true }), 'mentett-nem-kozzetett');
  assert.equal(valtozatAllapot({ mentetlen: true, draftVan: true }), 'mentetlen');
  assert.equal(resolveCopy('studio.actionBar.versionUnsaved'), 'mentetlen (ez a gép)');
});

test('AC-15 élő lap drafttal: mindkét tengely kimondja a magáét, és a lap-állapot NEM „draft"', () => {
  const [l, v] = [lapAllapot(lap(), NOW), valtozatAllapot({ mentetlen: false, draftVan: true })];
  const lapCimke = resolveCopy(`studio.actionBar.${l === 'el' ? 'pageStateLive' : l === 'nem-el' ? 'pageStateNotLive' : l === 'utemezett' ? 'pageStateScheduled' : 'pageStateNoPublished'}`);
  const valtozatCimke = resolveCopy(`studio.actionBar.${v === 'mentetlen' ? 'versionUnsaved' : v === 'mentett-nem-kozzetett' ? 'versionSavedNotPublished' : 'versionPublished'}`);
  assert.equal(lapCimke, 'él');
  assert.equal(valtozatCimke, 'mentett, nem publikált');
  assert.doesNotMatch(lapCimke, /draft/i);
});

test('LA-EN studio.actionBar keys have EN translations (studio-i18n-en 5.1)', () => {
  assert.equal(resolveCopy('studio.actionBar.pageStateLive', {}, 'en'), 'live');
  assert.equal(resolveCopy('studio.actionBar.versionUnsaved', {}, 'en'), 'unsaved (this computer)');
  assert.equal(resolveCopy('studio.actionBar.versionSavedNotPublished', {}, 'en'), 'saved, not published');
  for (const k of ['pageStateLive', 'pageStateNotLive', 'pageStateScheduled', 'pageStateNoPublished', 'versionUnsaved', 'versionSavedNotPublished', 'versionPublished', 'versionSavedHidden']) {
    assert.doesNotMatch(resolveCopy(`studio.actionBar.${k}`, {}, 'en'), /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, `EN key ${k} has Hungarian accented chars`);
  }
});
