import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { COPY_LANGS, resolveCopy, type CopyLang, type CopyVars } from '../copy-resolver.ts';

// `studio-pane-leftovers` 1.2: the person-worded copy of group 1 resolves in both languages, and the raw words the
// win-test logs found (SL-1, SM-8, SM-9, the `{oid}` / `{kind}` refusals) are gone from it. The code that calls these
// keys comes in groups 2 and 3; this file pins the catalogue alone.

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** An example Budapest time, in the shape `formatServerTime` prints. */
const TIME = '2026. 12. 19. 20:12';

/** Every key task 1.1 added or reworded, with example variables. */
const NEW_KEYS: readonly (readonly [string, CopyVars])[] = [
  ['studio.home.noSuchPage', { path: 'index' }],
  ['studio.home.noSuchPageInLocale', { path: 'rolunk/csapat', locale: 'hu' }],
  ['studio.home.contentInArchive', {}],
  ['mcp.pageHistory.noSuchVersionDraft', {}],
  ['mcp.pageHistory.noSuchVersionPublished', {}],
  ['mcp.pageHistory.versionInvalid', { time: TIME }],
  ['mcp.pageHistory.versionInvalidNoTime', {}],
  ['studio.actionBar.diffField.title', {}],
  ['studio.actionBar.diffField.lede', {}],
  ['studio.actionBar.diffField.seo', {}],
  ['studio.actionBar.diffField.seoTitle', {}],
  ['studio.actionBar.diffField.seoDescription', {}],
  ['studio.actionBar.diffField.unknown', {}],
  ['studio.actionBar.diffField.itemField', { field: 'Név' }],
  ['studio.deleteDialog.docUnknown', {}],
];

/** The door sentences task 1.1 reworded: the ones that named `llms.txt`, and the one that named `redirects.list`. */
const LIST_DOOR_KEYS = [
  'studio.door.page.archive',
  'studio.door.page.makeVisible',
  'studio.door.page.publishAndGoLive',
  'studio.door.page.makeVisibleScheduled',
  'studio.door.article.archive',
  'studio.door.article.makeVisible',
  'studio.door.article.makeVisibleScheduled',
] as const;
const REDIRECT_DOOR_KEY = 'studio.door.page.withdraw';

/** The variables any `studio.door.page.*` / `studio.door.article.*` sentence takes. */
const DOOR_VARS: CopyVars = { path: 'rolunk/csapat', langs: 'hu, en', entries: 'Rólunk', ido: TIME };

/** The file's name in the person's words; Hungarian inflects the last word („listából”, „listába”). */
const LIST_WORDS: Record<CopyLang, string> = {
  hu: 'a keresőknek és AI-eszközöknek szóló listá',
  en: 'the list for search engines and AI tools',
};
const REDIRECT_WORDS: Record<CopyLang, string> = {
  hu: 'az átirányítások listájára a keretben',
  en: 'the redirects list in the site frame',
};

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
  assert.doesNotMatch(text, /\{/, `${lang} ${key} left a placeholder`);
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

/** The keys under `studio.door.<group>` whose value is a sentence. */
function doorKeys(lang: CopyLang, group: 'page' | 'article'): string[] {
  const node = raw(lang, `studio.door.${group}`);
  assert.ok(node !== null && typeof node === 'object', `${lang} studio.door.${group} is an object`);
  return Object.entries(node as Record<string, unknown>)
    .filter(([, v]) => typeof v === 'string')
    .map(([k]) => `studio.door.${group}.${k}`);
}

test('1.2 every new key resolves in hu and en: not empty, no placeholder left, no key path', () => {
  for (const lang of COPY_LANGS) {
    for (const [key, vars] of NEW_KEYS) clean(key, vars, lang);
  }
});

test('1.2 no door sentence of a page or an article says llms or redirects.list, in either language', () => {
  for (const lang of COPY_LANGS) {
    const keys = [...doorKeys(lang, 'page'), ...doorKeys(lang, 'article')];
    assert.ok(keys.length >= 20, `${lang}: the scan finds the door sentences (${keys.length})`);
    for (const key of keys) {
      for (const text of [String(raw(lang, key)), clean(key, DOOR_VARS, lang)]) {
        assert.doesNotMatch(text, /llms/i, `${lang} ${key}`);
        assert.doesNotMatch(text, /redirects\.list/, `${lang} ${key}`);
      }
    }
  }
});

test('1.2 the reworded door sentences name the list and the redirects in words', () => {
  for (const lang of COPY_LANGS) {
    for (const key of LIST_DOOR_KEYS) {
      assert.ok(clean(key, DOOR_VARS, lang).includes(LIST_WORDS[lang]), `${lang} ${key}`);
    }
    assert.ok(clean(REDIRECT_DOOR_KEY, DOOR_VARS, lang).includes(REDIRECT_WORDS[lang]), `${lang} ${REDIRECT_DOOR_KEY}`);
    // The sitemap stays named: a person knows the word (design D4).
    assert.match(clean('studio.door.page.archive', DOOR_VARS, lang), /sitemap/);
  }
});

test('1.2 the missing-page notice names the address, and the language on a multi-locale site', () => {
  assert.equal(clean('studio.home.noSuchPage', { path: 'index' }, 'hu'), 'Nincs ilyen lap: /index. Válassz a lenti listából.');
  assert.equal(clean('studio.home.noSuchPage', { path: 'index' }, 'en'), 'No such page: /index. Pick one from the list below.');
  const inLocale = (locale: string, lang: CopyLang) => clean('studio.home.noSuchPageInLocale', { path: 'rolunk/csapat', locale }, lang);
  assert.equal(inLocale('hu', 'hu'), 'Nincs ilyen lap: /rolunk/csapat (magyar). Válassz a lenti listából.');
  assert.equal(inLocale('en', 'hu'), 'Nincs ilyen lap: /rolunk/csapat (angol). Válassz a lenti listából.');
  assert.equal(inLocale('hu', 'en'), 'No such page: /rolunk/csapat (Hungarian). Pick one from the list below.');
  // A language the catalogue has no word for is shown by its code, never dropped.
  assert.match(inLocale('de', 'hu'), /\(de\)/);
  for (const lang of COPY_LANGS) {
    assert.doesNotMatch(clean('studio.home.noSuchPage', { path: 'index' }, lang), /\.json|pages\//);
    assert.doesNotMatch(inLocale('hu', lang), /\.json|pages\//);
  }
});

test('1.2 the archived notice is one text with no parenthesis and no store key', () => {
  for (const lang of COPY_LANGS) {
    const text = clean('studio.home.contentInArchive', {}, lang);
    assert.doesNotMatch(text, /[()]/, lang);
    assert.doesNotMatch(text, /pages-archive|\.json/, lang);
    assert.match(text, /404/, lang);
  }
});

test('1.2 a version with no such document: the layer is said in words, with no hash and no raw kind', () => {
  const draft = clean('mcp.pageHistory.noSuchVersionDraft', {}, 'hu');
  const published = clean('mcp.pageHistory.noSuchVersionPublished', {}, 'hu');
  assert.match(draft, /nincs piszkozat\./);
  assert.match(published, /nincs publikált változat\./);
  for (const text of [draft, published]) {
    // The raw `{kind}` values are `draft` and `published`. English „draft” is the en person word, so en is not checked.
    assert.doesNotMatch(text, /\b(draft|published)\b/i);
    assert.ok(text.endsWith('Válassz egy másik változatot a listából.'), text);
  }
  for (const lang of COPY_LANGS) {
    for (const key of ['mcp.pageHistory.noSuchVersionDraft', 'mcp.pageHistory.noSuchVersionPublished']) {
      assert.doesNotMatch(String(raw(lang, key)), /\{(oid|kind)\}/, `${lang} ${key}`);
      assert.doesNotMatch(clean(key, {}, lang), /\b[0-9a-f]{7}\b/, `${lang} ${key}`);
    }
  }
});

test('1.2 a version that cannot be restored is named by its time, or as „ez a változat”: no {oid}', () => {
  for (const lang of COPY_LANGS) {
    for (const key of ['mcp.pageHistory.versionInvalid', 'mcp.pageHistory.versionInvalidNoTime']) {
      assert.doesNotMatch(String(raw(lang, key)), /\{(oid|kind)\}/, `${lang} ${key}`);
    }
    // It resolves with the time alone: a message that still took `{oid}` would fall back, and `clean` would fail.
    assert.ok(clean('mcp.pageHistory.versionInvalid', { time: TIME }, lang).includes(TIME), lang);
    assert.ok(!clean('mcp.pageHistory.versionInvalidNoTime', {}, lang).includes(TIME), lang);
  }
  const timed = clean('mcp.pageHistory.versionInvalid', { time: TIME }, 'hu');
  const untimed = clean('mcp.pageHistory.versionInvalidNoTime', {}, 'hu');
  assert.ok(timed.startsWith(`A ${TIME} időpontú változat a mai oldalon már nem állítható vissza:`), timed);
  assert.doesNotMatch(timed, /A\(z\)/);
  assert.ok(untimed.startsWith('Ez a változat a mai oldalon már nem állítható vissza:'), untimed);
  for (const text of [timed, untimed]) {
    assert.match(text, /Semmi nem változott\./);
    assert.ok(text.endsWith('Válassz egy másik változatot a listából, vagy írd át a lapot a mai blokkokkal.'), text);
  }
  assert.ok(clean('mcp.pageHistory.versionInvalid', { time: TIME }, 'en').startsWith(`The version of ${TIME} cannot be restored`));
  assert.ok(clean('mcp.pageHistory.versionInvalidNoTime', {}, 'en').startsWith('This version cannot be restored'));
});

test('1.2 the publish diff has a word for each document field, and a neutral one for the rest', () => {
  const word = (leaf: string, lang: CopyLang) => clean(`studio.actionBar.diffField.${leaf}`, {}, lang);
  assert.deepEqual(
    ['title', 'lede', 'seo', 'seoTitle', 'seoDescription', 'unknown'].map((leaf) => word(leaf, 'hu')),
    ['cím', 'bevezető', 'keresőoptimalizálás', 'keresőcím', 'keresőleírás', 'egy mező'],
  );
  assert.equal(clean('studio.actionBar.diffField.itemField', { field: 'Név' }, 'hu'), 'Név (egy elem mezője)');
  assert.equal(clean('studio.actionBar.diffField.itemField', { field: 'Name' }, 'en'), 'Name (a field of a list item)');
  for (const lang of COPY_LANGS) {
    for (const leaf of ['title', 'lede', 'seo', 'seoTitle', 'seoDescription', 'unknown']) {
      // No raw field path: no dot, no bracket.
      assert.doesNotMatch(word(leaf, lang), /[.[\]]/, `${lang} ${leaf}`);
    }
  }
});

test('1.2 a document whose kind is unknown has a word, never its key', () => {
  assert.equal(clean('studio.deleteDialog.docUnknown', {}, 'hu'), 'egy dokumentum');
  assert.equal(clean('studio.deleteDialog.docUnknown', {}, 'en'), 'a document');
});
