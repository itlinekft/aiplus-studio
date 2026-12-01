import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { utOr, type UtOrKornyezet } from './ut-or.ts';

// `studio-page-create` 1.3 — minden ok-kódra egy eset, KITALÁLT listákkal: a modul a
// környezetét paraméterként kapja, a valódi route-lista itt nem számít.
const K: UtOrKornyezet = {
  statikus: ['/kapcsolat', '/megoldasok/kodlap'],
  dinamikusElotagok: ['/kamara'],
  csomopontok: ['/regi-lap'],
  nyelviElotagok: ['en'],
};

test('1.2 érvényes új út → null (létrehozható)', () => {
  assert.equal(utOr('megoldasok/uj-lap', K), null);
  assert.equal(utOr('/uj-lap/', K), null, 'a vezető és záró per-jel normalizálódik');
});

test('1.2 forma: nagybetű, ékezet, szóköz, túl mély út', () => {
  for (const rossz of ['Megoldasok/x', 'megoldások/x', 'uj lap', 'a/b/c/d', 'a//b', '-a', '']) {
    assert.equal(utOr(rossz, K)?.kod, 'forma', rossz);
  }
});

test('1.2 fenntartott: a Studio, az API és a nem-alap nyelv előtagja', () => {
  assert.equal(utOr('studio/valami', K)?.kod, 'fenntartott');
  assert.equal(utOr('api/x', K)?.kod, 'fenntartott');
  assert.equal(utOr('en/megoldasok', K)?.kod, 'fenntartott');
  assert.equal(utOr('articles', K)?.kod, 'fenntartott');
});

test('1.2 ütközés kódbeli route-tal — pontos út és dinamikus szülő alatt', () => {
  assert.equal(utOr('kapcsolat', K)?.kod, 'utkozes_route');
  assert.equal(utOr('megoldasok/kodlap', K)?.kod, 'utkozes_route');
  assert.equal(utOr('kamara/valami', K)?.kod, 'utkozes_route', 'a kamara/[slug] elnyeli');
  assert.equal(utOr('kamarazene', K), null, 'az előtag SZEGMENSRE illeszt, nem karakterre');
});

test('1.2 ütközés lap-tábla-csomóponttal', () => {
  assert.equal(utOr('regi-lap', K)?.kod, 'utkozes_csomopont');
});

test('site-search 2.3: the generated route list reserves `kereses`, so a new page there is refused', async () => {
  const kodbeli = JSON.parse(readFileSync(new URL('./statikus-utak.generated.json', import.meta.url), 'utf8')) as { statikus: string[]; dinamikusElotagok: string[] };
  assert.ok(kodbeli.statikus.includes('/kereses'), 'run npm run pages:utak');
  const k = { statikus: kodbeli.statikus, dinamikusElotagok: kodbeli.dinamikusElotagok, csomopontok: [], nyelviElotagok: ['en'] };
  assert.equal(utOr('kereses', k)?.kod, 'utkozes_route');
  assert.equal(utOr('kereses-tippek', k), null, 'only the exact path is reserved');
});
