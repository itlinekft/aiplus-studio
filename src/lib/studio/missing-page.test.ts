import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { COPY_LANGS, resolveCopy } from '../copy-resolver.ts';
import { MISSING_PAGE_PATH_MAX, missingPageNotice } from './missing-page.ts';

// `studio-pane-leftovers` 3.1 (SL-1): the missing-page notice names the page by its address, never the store key.

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

test('SL-1 `index` on one locale names the address, no language', () => {
  const n = missingPageNotice('index', 'hu', false);
  assert.equal(n.key, 'studio.home.noSuchPage');
  assert.deepEqual(n.vars, { path: 'index' });
  assert.equal(resolveCopy(n.key, n.vars, 'hu'), 'Nincs ilyen lap: /index. Válassz a lenti listából.');
});

test('SL-1 `rolunk/csapat` on two locales names the address and the language', () => {
  const n = missingPageNotice('rolunk/csapat', 'en', true);
  assert.equal(n.key, 'studio.home.noSuchPageInLocale');
  assert.deepEqual(n.vars, { path: 'rolunk/csapat', locale: 'en' });
  assert.match(resolveCopy(n.key, n.vars, 'hu'), /\/rolunk\/csapat \(angol\)/);
  assert.match(resolveCopy(n.key, n.vars, 'en'), /\/rolunk\/csapat \(English\)/);
});

test('SL-1 a 200-character path is cut with an ellipsis', () => {
  const n = missingPageNotice('a'.repeat(200), 'hu', false);
  assert.equal(n.vars.path, `${'a'.repeat(MISSING_PAGE_PATH_MAX)}…`);
  assert.equal(MISSING_PAGE_PATH_MAX, 60);
  // a path at the limit stays whole
  assert.equal(missingPageNotice('b'.repeat(60), 'hu', false).vars.path, 'b'.repeat(60));
});

test('SL-1 no result shows `.json` and every key resolves in hu and en', () => {
  for (const multi of [false, true]) {
    for (const path of ['index', 'rolunk/csapat', 'x'.repeat(200)]) {
      const n = missingPageNotice(path, 'hu', multi);
      for (const lang of COPY_LANGS) {
        const text = resolveCopy(n.key, n.vars, lang);
        assert.ok(text.length > 0);
        assert.ok(!text.includes('.json'), text);
        assert.ok(!text.includes('{'), text);
        assert.ok(!text.startsWith('[studio.'), text);
      }
    }
  }
});

test('SL-1 the pane page no longer prints a store key (source match)', () => {
  const src = readFileSync(join(ROOT, 'src/app/[locale]/(studio)/studio/page.tsx'), 'utf8');
  assert.ok(!src.includes('archiveDocumentKey('), 'archiveDocumentKey( still in page.tsx');
  assert.ok(!src.includes('contentInArchiveBefore'), 'contentInArchiveBefore still in page.tsx');
  assert.ok(!src.includes('noDocumentAtKey'), 'noDocumentAtKey still in page.tsx');
  assert.ok(src.includes('missingPageNotice('));
});
