import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { blockShownAs, headerShownAs } from '../blocks/shown-as.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { letrehozSzerkesztoTar } from './ajto-allapot.ts';
import { lapSzerkezetOlvas } from './lap-olvasas.ts';
import type { PageDocument } from '../blocks/block-model.ts';

// SELFTEST — the field list says what the visitor sees each opening text as. Invented data.

const PAGE = {
  path: 'landing',
  template: 'l1-landing',
  allow: ['landing-hero'],
  blocks: [
    {
      id: 'hero',
      type: 'landing-hero',
      props: { h1: 'Családi pékség Mintafalván', tagline1: 'Minden, ami', tagline2: 'kenyér.', subtitle: 'Reggel hatkor nyitunk.', beliefs: [], cta: 'Rendelek' },
    },
  ],
};

test('the main page hero: the headline is the two large lines, `h1` is the small line above them', async () => {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-roles-'));
  try {
    mkdirSync(join(root, 'pages'));
    writeFileSync(join(root, 'pages', 'landing.hu.json'), JSON.stringify(PAGE));
    const r = await lapSzerkezetOlvas(createFileStore(root), { ut: 'landing' });
    assert.ok(r.ok, r.ok ? '' : r.message);
    if (!r.ok) return;
    const roles = Object.fromEntries(r.lap.editableFields.map((f) => [f.path, f.shownAs]));
    assert.deepEqual(roles, {
      'hero/h1': 'eyebrow',
      'hero/tagline1': 'headline',
      'hero/tagline2': 'headline',
      'hero/subtitle': 'lead',
      'hero/cta': undefined,
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a page header reaches the read with its roles', async () => {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-roles-'));
  try {
    mkdirSync(join(root, 'pages'));
    const page = { path: 'szolgaltatas', template: 'l2-solution', allow: [], blocks: [], header: { keywordTitle: 'kis sor', title: 'Nagy cím', lede: 'Bevezető.' } };
    writeFileSync(join(root, 'pages', 'szolgaltatas.hu.json'), JSON.stringify(page));
    const r = await lapSzerkezetOlvas(createFileStore(root), { ut: 'szolgaltatas' });
    assert.ok(r.ok, r.ok ? '' : r.message);
    if (!r.ok) return;
    assert.deepEqual(Object.fromEntries(r.lap.fej.map((f) => [f.path, f.shownAs])), {
      'header/title': 'headline',
      'header/keywordTitle': 'eyebrow',
      'header/lede': 'lead',
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the open page\'s door state carries the same roles', () => {
  const store = letrehozSzerkesztoTar({ lap: PAGE as unknown as PageDocument, mintaPropsok: {}, ment: async () => ({ ok: true }) });
  assert.deepEqual(
    store.allapot().blokkok[0]!.mezok.map((m) => [m.ut, m.shownAs]),
    [['h1', 'eyebrow'], ['tagline1', 'headline'], ['tagline2', 'headline'], ['subtitle', 'lead'], ['cta', undefined]],
  );
});

test('a page header: `keywordTitle` is the small line only when a `title` stands under it', () => {
  assert.equal(headerShownAs({ title: 'Nagy cím', keywordTitle: 'kis sor' }, 'keywordTitle'), 'eyebrow');
  assert.equal(headerShownAs({ title: 'Nagy cím', keywordTitle: 'kis sor' }, 'title'), 'headline');
  assert.equal(headerShownAs({ keywordTitle: 'Kapcsolat' }, 'keywordTitle'), 'headline');
  assert.equal(headerShownAs({}, 'lede'), 'lead');
  assert.equal(headerShownAs({}, 'callout'), undefined);
});

test('the other openings, and no role for an ordinary block or an inherited key', () => {
  assert.equal(blockShownAs('materials-grid', 'headingAccent'), 'headline');
  assert.equal(blockShownAs('tenant-hero', 'kicker'), 'eyebrow');
  assert.equal(blockShownAs('berlo-hero', 'title'), 'headline');
  assert.equal(blockShownAs('tenant-text', 'title'), undefined);
  assert.equal(blockShownAs('constructor', 'name'), undefined);
  assert.equal(blockShownAs('landing-hero', 'toString'), undefined);
});
