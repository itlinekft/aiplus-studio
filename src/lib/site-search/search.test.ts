import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { EXCERPT, MAX_RESULTS, excerpt, normalise, queryWords, searchSite, textOf, type SearchEntry } from './search.ts';

// `site-search` 2.1 — the pure search, on invented Hungarian texts.

const e = (title: string, text: string, description = '', url = `/${title.toLowerCase().replace(/\s+/g, '-')}`): SearchEntry => ({ url, title, description, text });

test('normalise drops accents and case; the query keeps words of 2+ characters, once each', () => {
  assert.equal(normalise('  Kertépítés   ÉS  öntözés '), 'kertepites es ontozes');
  assert.deepEqual(queryWords('a Kert kert ő'), ['kert']);
  assert.equal(queryWords('a ő'), null);
});

test('textOf walks block props: localised values in the request language, link and image keys skipped', () => {
  const props = {
    title: { hu: 'Szolgáltatások', en: 'Services' },
    items: [{ cim: 'Öntözés', href: '/ontozes', kep: { url: '/api/assets/x.png', alt: 'Csepegtető cső' } }],
    variant: 'dark',
  };
  assert.deepEqual(textOf(props, 'hu'), ['Szolgáltatások', 'Öntözés']);
  assert.deepEqual(textOf(props, 'en'), ['Services', 'Öntözés']);
});

test('empty, too short, none', () => {
  const list = [e('Kertépítés', 'Kertet tervezünk és építünk.')];
  assert.deepEqual(searchSite(list, '   '), { code: 'empty' });
  assert.deepEqual(searchSite(list, 'a'), { code: 'too_short' });
  assert.deepEqual(searchSite(list, 'tetőfedés'), { code: 'none', query: 'tetőfedés' });
});

test('accent-insensitive, every word required, title hits first', () => {
  const list = [
    e('Rólunk', 'Kertepites a szenvedélyünk, öntözés is.'),
    e('Kertépítés', 'Kertet tervezünk és építünk, öntözéssel.'),
    e('Kapcsolat', 'Írjon nekünk.'),
  ];
  const r = searchSite(list, 'KERTEPITES öntözés');
  assert.equal(r.code, 'hits');
  if (r.code !== 'hits') return;
  assert.deepEqual(r.hits.map((h) => h.title), ['Kertépítés', 'Rólunk']);
  assert.equal(searchSite(list, 'kertépítés tetőfedés').code, 'none', 'every word must match');
});

test('the excerpt is cut around the first hit, on word boundaries, with ellipses', () => {
  const long = `${'Bevezető szöveg a cégről. '.repeat(12)}Itt az öntözőrendszer telepítése következik, gyorsan és tisztán. ${'Záró mondat. '.repeat(12)}`;
  const x = excerpt(long, ['ontozorendszer']);
  assert.ok(x.includes('öntözőrendszer'), x);
  assert.ok(x.startsWith('…') && x.endsWith('…'), x);
  assert.ok(x.length <= EXCERPT + 2, `${x.length}`);
});

test('too many: the first MAX_RESULTS and the code to narrow', () => {
  const list = Array.from({ length: MAX_RESULTS + 5 }, (_, i) => e(`Lap ${i}`, 'kert'));
  const r = searchSite(list, 'kert');
  assert.equal(r.code, 'too_many');
  if (r.code === 'too_many') assert.equal(r.hits.length, MAX_RESULTS);
});

test('the excerpt finds the hit in a text written with decomposed accents too', () => {
  const decomposed = `${'Előszó a cégről, sok mondattal. '.repeat(8)}Az öntözés tervezése`.normalize('NFD');
  const x = excerpt(decomposed, ['ontozes']);
  assert.ok(x.includes('öntözés tervezése'), x);
});

test('the search route stays force-dynamic so an epul build never freezes /kereses/ as the construction page', () => {
  const page = readFileSync(new URL('../../app/[locale]/kereses/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /^export const dynamic = 'force-dynamic';/m);
});
