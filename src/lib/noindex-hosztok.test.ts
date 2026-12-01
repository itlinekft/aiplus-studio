/**
 * `internal-tenant` spec, task 1.5 (D9): a nem kanonikus hosztok — a `STUDIO_NOINDEX_HOSTS` olvasása és a `next.config.ts`
 * fejléc-szabályai. Kitalált hosztok: a mag márka-mentes. Az `NI-xx` azonosítót a mutációs bizonyítás keresi.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hosztNev } from './hoszt-csatolas.ts';
import { NOINDEX_FEJLEC, noindexFejlecSzabalyok, noindexHoszt, noindexHosztok } from './noindex-hosztok.ts';

const KANONIKUS = 'https://www.pelda.test';

test('NI-01 üres vagy hiányzó változó: nincs nem kanonikus hoszt, nincs szabály', () => {
  for (const env of [{}, { STUDIO_NOINDEX_HOSTS: '' }, { STUDIO_NOINDEX_HOSTS: ' , ' }]) {
    assert.deepEqual(noindexHosztok(env, KANONIKUS), []);
  }
  assert.deepEqual(noindexFejlecSzabalyok([]), []);
});

test('NI-02 a lista vesszővel, kisbetűsítve, szóköz és ismétlés nélkül', () => {
  assert.deepEqual(noindexHosztok({ STUDIO_NOINDEX_HOSTS: ' Dev.Pelda.test, elo.pelda.test ,dev.pelda.test' }, KANONIKUS), ['dev.pelda.test', 'elo.pelda.test']);
});

test('NI-03 hibás elem (séma, port, út) és a kanonikus hoszt a listán: a build dob, a javítás megnevezésével', () => {
  for (const rossz of ['https://dev.pelda.test', 'dev.pelda.test:3000', 'dev.pelda.test/x', 'nem hoszt']) {
    assert.throws(() => noindexHosztok({ STUDIO_NOINDEX_HOSTS: rossz }, KANONIKUS), /not a bare lowercase host name/, rossz);
  }
  assert.throws(() => noindexHosztok({ STUDIO_NOINDEX_HOSTS: 'dev.pelda.test,www.pelda.test' }, KANONIKUS), /lists the canonical host www\.pelda\.test/);
});

test('NI-04 a szabály: a listázott hoszt MINDEN útján X-Robots-Tag: noindex, nofollow — csak ott', () => {
  const sz = noindexFejlecSzabalyok(['dev.pelda.test']);
  assert.deepEqual(sz, [{ source: '/:path*', has: [{ type: 'host', value: '^dev\\.pelda\\.test$' }], headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }]);
  assert.deepEqual(NOINDEX_FEJLEC, { key: 'X-Robots-Tag', value: 'noindex, nofollow' });
  const minta = new RegExp(sz[0].has[0].value);
  assert.ok(minta.test('dev.pelda.test'));
  assert.ok(!minta.test('www.pelda.test') && !minta.test('devXpelda.test') && !minta.test('a.dev.pelda.test'));
});

test('NI-05 a kérés hosztja úgy olvasva, mint a proxyban (Host-fejléc, kisbetű, port nélkül); a kanonikus hoszt sosem találat', () => {
  const lista = noindexHosztok({ STUDIO_NOINDEX_HOSTS: 'dev.pelda.test' }, KANONIKUS);
  const url = new URL(KANONIKUS);
  assert.equal(noindexHoszt(hosztNev('DEV.pelda.test:443', url), lista), true);
  assert.equal(noindexHoszt(hosztNev('www.pelda.test', url), lista), false);
  // hiányzó Host-fejléc: a kanonikus hoszt, tehát nem noindex
  assert.equal(noindexHoszt(hosztNev(null, url), lista), false);
});
