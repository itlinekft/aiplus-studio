import { test } from 'node:test';
import assert from 'node:assert/strict';

import { biztonsagosVisszaut } from './visszaut.ts';
import { socialPosztStudioUrl } from './social-poszt.ts';
import { locales } from '../../tenant/nyelvek.ts';

// ── Két nyelvű bérlőre írt állítások (hosted-tenants 1.6) ───────────────────────────────
// Ezek az állítások a kétnyelvű viselkedést (`en` dokumentum, `/en/…` alak, „minden nyelven")
// mérik; egy csak-magyar bérlőn (D12) KIHAGYVA — kimondva. A nyelv-független rész 1.6a óta külön teszt.
const KETNYELVU = { skip: (locales as readonly string[]).includes('en') ? false : 'csak-magyar bérlő (hosted-tenants 1.6)' };

test('az engedett cél átmegy, lekérdező-résszel együtt', () => {
  assert.equal(
    biztonsagosVisszaut('/api/studio/oauth/authorize?client_id=x&state=y'),
    '/api/studio/oauth/authorize?client_id=x&state=y',
  );
  assert.equal(biztonsagosVisszaut('/api/studio/oauth/authorize/'), '/api/studio/oauth/authorize/');
});

test('⚠⚠ a protokoll-relatív alak ABSZOLÚT, noha `/`-rel kezdődik', () => {
  // A böngésző ezeket külső hosztra viszi. Ez a klasszikus nyitott-átirányítás vektor.
  assert.equal(biztonsagosVisszaut('//evil.hu'), null);
  assert.equal(biztonsagosVisszaut('//evil.hu/api/studio/oauth/authorize'), null);
  assert.equal(biztonsagosVisszaut('/\\evil.hu'), null);
});

test('abszolút URL és séma NEM megy át', () => {
  assert.equal(biztonsagosVisszaut('https://evil.hu/api/studio/oauth/authorize'), null);
  assert.equal(biztonsagosVisszaut('javascript:alert(1)'), null);
  assert.equal(biztonsagosVisszaut('data:text/html,x'), null);
});

test('⚠ a prefix nem elég — a teljes útnak kell egyeznie', () => {
  // Különben `/api/studio/oauth/authorize-evil` is átmenne.
  assert.equal(biztonsagosVisszaut('/api/studio/oauth/authorize-evil'), null);
  assert.equal(biztonsagosVisszaut('/api/studio/oauth/authorizeX'), null);
  assert.equal(biztonsagosVisszaut('/api/studio/oauth/authorize/../../evil'), null);
});

test('más saját út sem megy át — a lista KIMONDOTT', () => {
  assert.equal(biztonsagosVisszaut('/api/studio/mcp/'), null);
  // A Studio-fa MÉLYEBB útjai sem célok — csak a gyökér (studio-cowork-view D3).
  assert.equal(biztonsagosVisszaut('/studio/belepes'), null);
  assert.equal(biztonsagosVisszaut('/studio/belepes?vissza=/studio/'), null);
  assert.equal(biztonsagosVisszaut('/studio-evil'), null);
  assert.equal(biztonsagosVisszaut('/de/studio/'), null);
  assert.equal(biztonsagosVisszaut('/masik-ut'), null);
});

// hosted-tenants 1.6a: SZÉTVÁLASZTVA — a gyökér (előtag nélkül) minden bérlőn cél; csak az
// `/en/studio/` alak kíván angol nyelvet, az KIHAGYVA marad a csak-magyar bérlőn.
test('studio-cowork-view: az `/en/studio/` alak is átmegy (nem-alapnyelvű előtag)', KETNYELVU, () => {
  assert.equal(biztonsagosVisszaut('/en/studio/?lap=megoldasok'), '/en/studio/?lap=megoldasok');
});

test('studio-cowork-view: a Studio GYÖKERE átmegy, a lappal és a móddal együtt', () => {
  // ⚠ Ez 2026-09-25-ig SZÁNDÉKOSAN null volt; a Cowork-panel munkája tette céllá.
  assert.equal(biztonsagosVisszaut('/studio/'), '/studio/');
  assert.equal(biztonsagosVisszaut('/studio/?lap=megoldasok&mod=agent'), '/studio/?lap=megoldasok&mod=agent');
  assert.equal(biztonsagosVisszaut('//evil.hu/studio'), null);
});

test('⚠ vezérlőkarakter NEM megy át — fejléc-injektálás a Location-ben', () => {
  assert.equal(biztonsagosVisszaut('/api/studio/oauth/authorize\r\nSet-Cookie: x=y'), null);
  assert.equal(biztonsagosVisszaut('/api/studio/oauth/authorize\n'), null);
});

test('az üres és a hiányzó érték null', () => {
  assert.equal(biztonsagosVisszaut(''), null);
  assert.equal(biztonsagosVisszaut(null), null);
  assert.equal(biztonsagosVisszaut(undefined), null);
});

test('the social link carries the post id in the query, and the return path keeps it through the sign-in', () => {
  const ut = socialPosztStudioUrl('', 'facebook-20261111-j3pfqf');
  assert.equal(ut, '/studio?tab=kozossegi&mod=agent&poszt=facebook-20261111-j3pfqf#facebook-20261111-j3pfqf');
  // what the sign-in redirect stores: path and query, without the fragment
  const vissza = ut.split('#')[0]!;
  assert.equal(biztonsagosVisszaut(vissza), vissza);
  assert.equal(new URLSearchParams(vissza.split('?')[1]).get('poszt'), 'facebook-20261111-j3pfqf');
});
