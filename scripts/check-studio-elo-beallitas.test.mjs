/**
 * A `check:studio-elo` S6 bérlő-paramétereinek tesztje — `hosted-tenants` 6.5b.
 *
 *   node --test scripts/check-studio-elo-beallitas.test.mjs
 *
 * Tiszta függvényen mér (hálózat nélkül). A mutációs bizonyítás a commit-üzenetben.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { SITEMAP_MIN_ALAP, s6Beallitas } from './check-studio-elo-beallitas.mjs';

test('S6-K1: üres vagy hiányzó cikk-lista ⇒ a cikk-rész kimarad, és INFO sor mondja ki', () => {
  for (const cikkek of [undefined, '', '  ', ' , ,']) {
    const b = s6Beallitas({ cikkek });
    assert.deepEqual(b.cikkek, []);
    assert.deepEqual(b.hibak, []);
    assert.equal(b.info.length, 1, `nincs INFO sor erre: ${JSON.stringify(cikkek)}`);
    assert.match(b.info[0], /KIMARAD.*skipped/);
  }
});

test('S6-K2: a cikk-lista vesszős, a szóközt levágja, és nem ad INFO sort', () => {
  const b = s6Beallitas({ cikkek: ' egyik-cikk, masik_cikk.v2 ,harmadik,' });
  assert.deepEqual(b.cikkek, ['egyik-cikk', 'masik_cikk.v2', 'harmadik']);
  assert.deepEqual(b.info, []);
  assert.deepEqual(b.hibak, []);
});

test('S6-K3: URL-be nem illő slug HIBA, nem csendes kihagyás', () => {
  const b = s6Beallitas({ cikkek: 'jo-cikk,rossz cikk,../kitores' });
  assert.equal(b.hibak.length, 1);
  assert.match(b.hibak[0], /STUDIO_ELO_CIKKEK érvénytelen slug: "rossz cikk", "\.\.\/kitores"/);
});

test('S6-M1: a sitemap-minimum hiánya vagy üressége ⇒ 100', () => {
  assert.equal(SITEMAP_MIN_ALAP, 100);
  for (const sitemapMin of [undefined, '', ' ']) assert.equal(s6Beallitas({ sitemapMin }).sitemapMin, 100);
});

test('S6-M2: a megadott sitemap-minimum ÉRVÉNYES (nem a 100 marad)', () => {
  assert.equal(s6Beallitas({ sitemapMin: '1' }).sitemapMin, 1);
  assert.equal(s6Beallitas({ sitemapMin: ' 250 ' }).sitemapMin, 250);
  assert.deepEqual(s6Beallitas({ sitemapMin: '1' }).hibak, []);
});

test('S6-M3: érvénytelen sitemap-minimum HIBA, nem visszaesés az alapra', () => {
  for (const sitemapMin of ['abc', '0', '-5', '1.5', '10x', '1e3']) {
    const b = s6Beallitas({ sitemapMin });
    assert.equal(b.sitemapMin, null, `${sitemapMin} ⇒ nem lehet szám`);
    assert.equal(b.hibak.length, 1);
    assert.match(b.hibak[0], /STUDIO_ELO_SITEMAP_MIN érvénytelen/);
  }
});
