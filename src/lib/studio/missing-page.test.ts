import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { COPY_LANGS, resolveCopy } from '../copy-resolver.ts';
import { MISSING_PAGE_PATH_MAX, missingArticleNotice, missingPageNotice } from './missing-page.ts';
import { aktivTab } from './studio-tab.ts';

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

// `studio-copy-tail` 2.1 (box 26): the missing-article notice names the article by its address.

const PAGE_SRC = () => readFileSync(join(ROOT, 'src/app/[locale]/(studio)/studio/page.tsx'), 'utf8');
/** The article notice block: from its data attribute to the picker that closes it. */
const noticeBlock = (src: string) => {
  const from = src.indexOf('data-studio-nincs-cikk');
  assert.ok(from > 0, 'data-studio-nincs-cikk not found');
  const end = src.indexOf('{lapValaszto}', from);
  assert.ok(end > from, '{lapValaszto} not found after the notice');
  return src.slice(from, end + '{lapValaszto}'.length);
};

/** The page notice block: the twin of `noticeBlock`, from `data-studio-nincs-lap` to the picker that closes it. */
const pageNoticeBlock = (src: string) => {
  const from = src.indexOf('data-studio-nincs-lap');
  assert.ok(from > 0, 'data-studio-nincs-lap not found');
  const end = src.indexOf('{lapValaszto}', from);
  assert.ok(end > from, '{lapValaszto} not found after the notice');
  return src.slice(from, end + '{lapValaszto}'.length);
};

// `studio-notice-announce` 1.2 (box 33): each missing-content notice is a status region, its wrapper is not.
for (const [name, pick, own] of [
  ['article', noticeBlock, ['missingArticleNotice(', 'articleArchived']],
  ['page', pageNoticeBlock, ['missingPageNotice(', 'pageArchived']],
] as const) {
  test(`box 33 the ${name} notice has two role="status" and none on its wrapper (source match)`, () => {
    const block = pick(PAGE_SRC());
    for (const needle of own) assert.ok(block.includes(needle), `${needle} not in the ${name} block`);
    assert.equal(block.split('role="status"').length - 1, 2, 'expected exactly two role="status"');
    const opening = block.slice(0, block.indexOf('>'));
    assert.ok(!opening.includes('role='), `the wrapper carries a role: ${opening}`);
    assert.ok(!opening.includes('aria-live'), `the wrapper carries aria-live: ${opening}`);
  });
}

test('box 26 a short slug is named by its public address', () => {
  const n = missingArticleNotice('elso-cikk');
  assert.equal(n.key, 'studio.home.noSuchArticle');
  assert.deepEqual(n.vars, { slug: 'elso-cikk' });
  assert.match(resolveCopy(n.key, n.vars, 'hu'), /\/articles\/elso-cikk\.html/);
});

test('box 26 a 200-character slug is cut with an ellipsis', () => {
  const n = missingArticleNotice('a'.repeat(200));
  assert.equal(n.vars.slug, `${'a'.repeat(MISSING_PAGE_PATH_MAX)}…`);
  assert.equal(missingArticleNotice('b'.repeat(60)).vars.slug, 'b'.repeat(60));
});

test('box 26 the result resolves in hu and en with no slug word, no .json, no archive key', () => {
  for (const slug of ['elso-cikk', 'x'.repeat(200)]) {
    const n = missingArticleNotice(slug);
    for (const lang of COPY_LANGS) {
      const text = resolveCopy(n.key, n.vars, lang);
      assert.ok(text.length > 0);
      assert.ok(!/szlug/i.test(text), text);
      assert.ok(!text.includes('.json'), text);
      assert.ok(!text.includes('articles-archive/'), text);
      assert.ok(!text.includes('{'), text);
      assert.ok(!text.startsWith('[studio.'), text);
    }
  }
});

test('box 26 the pane page prints no store key in the article notice (source match)', () => {
  const block = noticeBlock(PAGE_SRC());
  assert.ok(!block.includes('noArticleOnSlug'), 'noArticleOnSlug still in the notice');
  assert.ok(!block.includes('contentKeptBefore'), 'contentKeptBefore still in the notice');
  assert.ok(!block.includes('contentKeptAfter'), 'contentKeptAfter still in the notice');
  assert.ok(!block.includes('<code className="font-mono text-xs">{articleArchiveKey('), 'the archive key is still printed');
  assert.ok(block.includes('missingArticleNotice('));
  assert.ok(block.includes('articleContentInArchive'));
});

test('box 26 the picker with the Archívum list stands under both article notices (source match)', () => {
  const src = PAGE_SRC();
  assert.ok(noticeBlock(src).includes('{lapValaszto}'));
  const from = src.indexOf('const lapValaszto');
  assert.ok(from > 0, 'the lapValaszto definition not found');
  const def = src.slice(from, src.indexOf('\n  );', from));
  assert.ok(def.includes('data-studio-lapvalaszto'), 'the picker lost data-studio-lapvalaszto');
  assert.ok(def.includes('{archivumLista}'), 'the picker lost the Archívum list');
});

test('box 26 the Archívum list still renders the restore label the archived sentence points at (source match)', () => {
  const src = readFileSync(join(ROOT, 'src/components/studio/archivum-lista.tsx'), 'utf8');
  assert.ok(src.includes("t('studio.archive.restore')"));
});

// `studio-article-notice-exit` 1.3 (box 35): the missing-article notice leads to the Tartalmak tab.
test('box 35 the article notice has an exit to the Tartalmak tab, after both branches (source match)', () => {
  const block = noticeBlock(PAGE_SRC());
  const exit = block.indexOf('data-studio-kiut="cikkek"');
  assert.ok(exit > 0, 'data-studio-kiut="cikkek" not in the article block');
  assert.ok(block.includes("'studio.home.toContentsTab'"));
  assert.ok(block.includes('TAB_KULCS}=cikkek&${MOD_KULCS}=${mod}'));
  assert.ok(exit > block.indexOf('articleArchived'), 'the exit stands before the archived branch');
  assert.ok(exit > block.indexOf('missingArticleNotice('), 'the exit stands before the unknown branch');
  assert.ok(exit < block.indexOf('{lapValaszto}'), 'the exit stands after the picker');
  assert.ok(!block.includes('modotMegorzo('), 'modotMegorzo drops mod=teljes (BH-15)');
  for (const lang of COPY_LANGS) {
    const text = resolveCopy('studio.home.toContentsTab', {}, lang);
    assert.ok(text.length > 0 && !text.startsWith('[studio.'), `${lang}: ${text}`);
  }
});

test('box 35 a requested article, missing or archived, opens the full view on the page tabs (source match)', () => {
  const src = PAGE_SRC();
  assert.ok(src.includes('kezdeti={aktivTab(egyErtek(TAB_KULCS), lap !== null || cikkSzlug !== null)}'));
  assert.ok(!src.includes('lap !== null || ajtoCikk !== null)}'));
  // the notice is in the page area, which only the page tabs show
  assert.equal(aktivTab(null, true), 'elonezet');
  assert.equal(aktivTab('cikkek', true), 'cikkek');
});
