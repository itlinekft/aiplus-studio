import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { COPY_LANGS, resolveCopy, type CopyLang, type CopyVars } from '../copy-resolver.ts';

// `studio-copy-tail` 1.2: the person-worded copy of group 1 resolves in both languages, and the raw words the
// last proof round found (the store key and „szlug” of the missing-article notice, the raw version line in
// the page history Claude reads) are gone from it. The code that calls these keys comes in group 2; this file pins
// the catalogue alone.

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

const NO_SUCH_ARTICLE = 'studio.home.noSuchArticle';
const ARTICLE_IN_ARCHIVE = 'studio.home.articleContentInArchive';
const COLUMN = 'studio.actionBar.diffField.column';
const HISTORY_RETURNS = 'mcp.tools.studio_get_page_history.returns';
const HISTORY_LIST_NEXT = 'mcp.next.pageHistory.list';

/** Every key task 1.1 added or reworded, with example variables. */
const KEYS: readonly (readonly [string, CopyVars])[] = [
  [NO_SUCH_ARTICLE, { slug: 'nincs-ilyen' }],
  [ARTICLE_IN_ARCHIVE, {}],
  [COLUMN, { column: 'Ár' }],
  [HISTORY_RETURNS, {}],
  [HISTORY_LIST_NEXT, {}],
];

/**
 * The keys whose text shows an answer shape in literal braces (`'{' oid, at '}'` in the catalogue). For these a `{` in
 * the resolved text is the shape itself, so only a `{name}` left unfilled counts as a placeholder.
 */
const SHAPE_KEYS: ReadonlySet<string> = new Set([HISTORY_RETURNS]);

/** Resolves a key and fails when the resolver had to fall back (it logs each fallback with `console.warn`). */
function clean(key: string, vars: CopyVars, lang: CopyLang): string {
  const logged: string[] = [];
  const orig = console.warn;
  console.warn = (...a: unknown[]) => void logged.push(a.map(String).join(' '));
  let text: string;
  try {
    text = resolveCopy(key, vars, lang);
  } finally {
    console.warn = orig;
  }
  assert.deepEqual(logged, [], `${lang} ${key} resolved through a fallback`);
  assert.notEqual(text.trim(), '', `${lang} ${key} is empty`);
  assert.doesNotMatch(text, SHAPE_KEYS.has(key) ? /\{\w+\}/ : /\{/, `${lang} ${key} left a placeholder`);
  assert.doesNotMatch(text, /\[(mcp|studio)\./, `${lang} ${key} shows its key path`);
  return text;
}

/** The core catalogue of a language, as stored. */
function core(lang: CopyLang): Record<string, unknown> {
  return JSON.parse(readFileSync(join(ROOT, `messages/mag/${lang}.json`), 'utf8')) as Record<string, unknown>;
}

/** The stored message at a dotted key, or `undefined`. */
function raw(lang: CopyLang, key: string): unknown {
  let node: unknown = core(lang);
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

/** The last sentence of a text: what follows the last „. ”. */
function lastSentence(text: string): string {
  return text.slice(text.lastIndexOf('. ') + 2);
}

test('1.2 every key of 1.1 is stored and resolves in hu and en: not empty, no placeholder left, no key path', () => {
  for (const lang of COPY_LANGS) {
    for (const [key, vars] of KEYS) {
      // Stored in this language's own core catalogue: a key present only in `hu` would resolve for `en` by fallback.
      assert.equal(typeof raw(lang, key), 'string', `${lang} ${key} is in the catalogue`);
      clean(key, vars, lang);
    }
  }
});

test('1.2 the missing-article notice names the address and ends with the pointer of the missing-page notice', () => {
  assert.equal(clean(NO_SUCH_ARTICLE, { slug: 'nincs-ilyen' }, 'hu'), 'Nincs ilyen cikk: /articles/nincs-ilyen.html. Válassz a lenti listából.');
  assert.equal(clean(NO_SUCH_ARTICLE, { slug: 'nincs-ilyen' }, 'en'), 'No such article: /articles/nincs-ilyen.html. Pick one from the list below.');
  for (const lang of COPY_LANGS) {
    const pointer = lastSentence(clean('studio.home.noSuchPage', { path: 'index' }, lang));
    assert.match(pointer, /\.$/, `${lang}: the pointer is a whole sentence`);
    assert.ok(pointer.length > 10, `${lang}: the pointer is a sentence, not a fragment (${pointer})`);
    const article = clean(NO_SUCH_ARTICLE, { slug: 'nincs-ilyen' }, lang);
    assert.ok(article.endsWith(`. ${pointer}`), `${lang}: ${article}`);
  }
});

test('1.2 neither article notice says „szlug” or shows a store key', () => {
  for (const lang of COPY_LANGS) {
    for (const [key, vars] of [
      [NO_SUCH_ARTICLE, { slug: 'nincs-ilyen' }],
      [ARTICLE_IN_ARCHIVE, {}],
    ] as const) {
      // The stored message is checked without its `{slug}` placeholder: the variable's name is not text a person reads.
      for (const text of [String(raw(lang, key)).replaceAll('{slug}', ''), clean(key, vars, lang)]) {
        assert.doesNotMatch(text, /szlug/i, `${lang} ${key}`);
        assert.doesNotMatch(text, /\bslug\b/i, `${lang} ${key}`);
        assert.doesNotMatch(text, /articles-archive\//, `${lang} ${key}`);
        assert.doesNotMatch(text, /\.json/, `${lang} ${key}`);
      }
    }
  }
});

test('1.2 the archived-article sentence is one sentence with no parenthesis, and leaves the restore pointer to its own key', () => {
  assert.equal(clean(ARTICLE_IN_ARCHIVE, {}, 'hu'), 'A cikk tartalma nem veszett el, az archívumban van, és az útja most 404.');
  for (const lang of COPY_LANGS) {
    const text = clean(ARTICLE_IN_ARCHIVE, {}, lang);
    assert.doesNotMatch(text, /[()]/, lang);
    assert.match(text, /404/, lang);
    assert.equal(text.split(/\.\s/).length, 1, `${lang}: one sentence`);
    // It names an article, not a page or the sitemap (why `contentInArchive` is not reused).
    assert.doesNotMatch(text, /sitemap/i, lang);
    // The page renders `restoreFromArchive` after it, so the pointer is not said twice.
    const restore = clean('studio.home.restoreFromArchive', {}, lang);
    assert.match(restore, /…\)\.$/, `${lang}: the restore pointer still names the button`);
    assert.doesNotMatch(text, lang === 'hu' ? /Visszaállít/ : /Restore/, lang);
  }
  assert.match(clean(ARTICLE_IN_ARCHIVE, {}, 'hu'), /^A cikk /);
  assert.match(clean(ARTICLE_IN_ARCHIVE, {}, 'en'), /article/);
});

test('1.2 a table row field is named by its column header', () => {
  assert.equal(clean(COLUMN, { column: 'Ár' }, 'hu'), 'Ár oszlop');
  assert.equal(clean(COLUMN, { column: 'Ár' }, 'en'), 'Ár column');
  // It sits beside the other field words of the publish diff.
  for (const lang of COPY_LANGS) {
    const group = raw(lang, 'studio.actionBar.diffField');
    assert.ok(group !== null && typeof group === 'object', `${lang}: diffField is an object`);
    assert.ok('itemField' in (group as object) && 'column' in (group as object), lang);
  }
});

test('1.2 the page history tool describes a row with `action`, never with the raw version line', () => {
  for (const lang of COPY_LANGS) {
    const returns = clean(HISTORY_RETURNS, {}, lang);
    assert.ok(returns.includes("versions: [{ oid, at, kind, action }]"), `${lang}: ${returns}`);
    assert.doesNotMatch(returns, /\bmessage\b/, lang);
    // It says what `action` is: the pane's word for the version's operation.
    assert.match(returns, /`action`[^.]*Studio/, lang);
  }
  assert.match(clean(HISTORY_RETURNS, {}, 'hu'), /Az `action` a változat művelete, úgy, ahogy a Studio panel mutatja\./);
  assert.match(clean(HISTORY_RETURNS, {}, 'en'), /`action` is the version's operation, as the Studio pane shows it\./);
});

test('1.2 the list next step asks for the time and the `action`, and keeps `oid` from the person', () => {
  for (const lang of COPY_LANGS) {
    const next = clean(HISTORY_LIST_NEXT, {}, lang);
    assert.match(next, /`action`/, lang);
    assert.match(next, /`oid`/, lang);
    assert.doesNotMatch(next, /\bmessage\b/, lang);
  }
  const hu = clean(HISTORY_LIST_NEXT, {}, 'hu');
  assert.match(hu, /az idejükkel és a műveletükkel \(`action`\)/);
  assert.match(hu, /Az `oid`[^.]*soha ne mutasd meg\./);
  const en = clean(HISTORY_LIST_NEXT, {}, 'en');
  assert.match(en, /with their times and their operation \(`action`\)/);
  assert.match(en, /`oid`[^.]*never show it to the editor\./);
});
