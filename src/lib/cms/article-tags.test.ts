// `article-tags` D1/D3/D4 — invented tags only.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { articleTagNode, hasTag, normalizeTags, tagHref, tagLinkLocale, tagListShapeProblem, tagParam, articlesWithTag, MAX_TAG_LIST } from './article-tags.ts';

test('trims, merges inner spaces, drops empty and duplicate tags, reuses the site spelling', () => {
  assert.deepEqual(normalizeTags(['akvarell', ' Papír ', 'kezdők  nek', '', 'AKVARELL'], ['papír']), {
    ok: true,
    tags: ['akvarell', 'papír', 'kezdők nek'],
    merged: ['AKVARELL'],
  });
});

test('refuses nine tags, a # or a line break, and a tag over 40 characters', () => {
  assert.deepEqual(normalizeTags(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']), { ok: false, reason: 'too_many' });
  assert.equal(normalizeTags(['#akvarell']).ok, false);
  assert.equal(normalizeTags(['a\nb']).ok, false);
  assert.deepEqual(normalizeTags(['x'.repeat(41)]), { ok: false, reason: 'too_long', tag: 'x'.repeat(41) });
  assert.equal(normalizeTags(['ő'.repeat(40)]).ok, true, 'characters, not bytes');
});

test('an empty list is valid (it clears the tags)', () => {
  assert.deepEqual(normalizeTags([]), { ok: true, tags: [], merged: [] });
});

test('the stored check is shape only: an old list that breaks the rule still reads (principle 7)', () => {
  assert.equal(tagListShapeProblem(undefined), null);
  assert.equal(tagListShapeProblem(['akvarell', 'Akvarell', '#régi']), null);
  assert.match(tagListShapeProblem('akvarell') ?? '', /list of strings/);
  assert.match(tagListShapeProblem([1]) ?? '', /list of strings/);
});

test('hasTag is case- and space-insensitive', () => {
  assert.equal(hasTag(['Akvarell', 'papír'], ' akvarell '), true);
  assert.equal(hasTag(['papír'], 'akvarell'), false);
  assert.equal(hasTag(undefined, 'x'), false);
  assert.equal(hasTag(['x'], '  '), false);
});

test('the tag row links each tag to the search page under the article language', () => {
  assert.equal(tagHref('kezdő lépések', 'hu'), '/kereses/?cimke=kezd%C5%91%20l%C3%A9p%C3%A9sek');
  assert.equal(tagHref('a', 'en'), '/en/kereses/?cimke=a');
  assert.equal(articleTagNode([], 'hu', 'Címkék'), null);
  assert.deepEqual(articleTagNode(['akvarell'], 'hu', 'Címkék'), {
    tag: 'nav',
    props: { 'aria-label': 'Címkék', 'data-article-tags': '', className: 'article-tags' },
    children: [{ tag: 'a', props: { href: '/kereses/?cimke=akvarell', rel: 'tag' }, children: ['akvarell'] }],
  });
});

test('the tag link language is the article language, clamped to the tenant locales', () => {
  assert.equal(tagLinkLocale('en', ['hu', 'en'], 'hu'), 'en');
  assert.equal(tagLinkLocale('en', ['hu'], 'hu'), 'hu', 'a Hungarian-only tenant has no /en/kereses route');
  assert.equal(tagLinkLocale('hu', ['hu'], 'hu'), 'hu');
});

test('the tag parameter: first value, trimmed; empty or too long is no filter', () => {
  assert.equal(tagParam(' akvarell '), 'akvarell');
  assert.equal(tagParam(['papír', 'x']), 'papír');
  assert.equal(tagParam(undefined), null);
  assert.equal(tagParam('  '), null);
  assert.equal(tagParam('x'.repeat(41)), null);
});

test('articlesWithTag: this locale, case-insensitive, newest first, capped', () => {
  const a = (slug: string, publishAt: string, tags: string[], lang?: string) => ({ slug, title: slug, summary: '', publishAt, tags, ...(lang ? { lang } : {}) });
  const list = [
    a('regi', '2026-01-01T00:00:00Z', ['Akvarell']),
    a('uj', '2026-06-01T00:00:00Z', ['akvarell', 'papír']),
    a('mas', '2026-07-01T00:00:00Z', ['papír']),
    a('angol', '2026-08-01T00:00:00Z', ['akvarell'], 'en'),
  ];
  assert.deepEqual(articlesWithTag(list, 'AKVARELL', 'hu', 'hu').map((x) => x.slug), ['uj', 'regi']);
  assert.deepEqual(articlesWithTag(list, 'akvarell', 'en', 'hu').map((x) => x.slug), ['angol']);
  assert.deepEqual(articlesWithTag(list, 'nincs', 'hu', 'hu'), []);
  const many = Array.from({ length: 60 }, (_, i) => a(`c${i}`, `2026-01-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z`, ['x']));
  assert.equal(articlesWithTag(many, 'x', 'hu', 'hu').length, MAX_TAG_LIST);
});

test('a duplicate tag is reported as merged, in the spelling it was given', () => {
  const r = normalizeTags(['Metszés', 'metszés ', 'Tél', 'METSZÉS']);
  assert.deepEqual(r, { ok: true, tags: ['Metszés', 'Tél'], merged: ['metszés', 'METSZÉS'] });
  assert.deepEqual(normalizeTags(['Tél']), { ok: true, tags: ['Tél'], merged: [] });
});
