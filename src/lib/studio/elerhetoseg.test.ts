import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ContentStore } from '../content-store/contract.ts';
import { siteMap } from '../site-map.ts';
import { elerhetoseg, elerhetosegSzoveg, elhelyezett, kanonikus, menuHelye, type ElerhetosegCel } from './elerhetoseg.ts';
import { MENU_JAVASLAT_KOD } from './elerhetoseg-szoveg.ts';
import { resolveCopy } from '../copy-resolver.ts';

const MENU_JAVASLAT = resolveCopy(MENU_JAVASLAT_KOD).trim();
import { locales } from '../../tenant/nyelvek.ts';

// ── Két nyelvű bérlőre írt állítások (hosted-tenants 1.6) ───────────────────────────────
// Ezek az állítások a kétnyelvű viselkedést (`en` dokumentum, `/en/…` alak, „minden nyelven")
// mérik; egy csak-magyar bérlőn (D12) KIHAGYVA — kimondva. A nyelv-független rész 1.6a óta külön teszt.
const KETNYELVU = { skip: (locales as readonly string[]).includes('en') ? false : 'csak-magyar bérlő (hosted-tenants 1.6)' };

// SELFTEST — `reachability-notice` 1.3.

const enc = new TextEncoder();
const MOST = new Date('2026-09-28T12:00:00Z');

function tar(fajlok: Record<string, unknown>): ContentStore {
  const m = new Map(Object.entries(fajlok).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    async read(p: string) {
      const raw = m.get(p);
      return raw === undefined ? null : { bytes: enc.encode(raw), version: { oid: 'oid-1' } };
    },
    async list(prefix: string) {
      return [...m.keys()].filter((k) => k.startsWith(prefix)).sort();
    },
  } as unknown as ContentStore;
}

const lap = (path: string, blocks: unknown[], publishAt?: string | null) => ({
  path,
  template: 'l2-solution',
  blocks,
  ...(publishAt === undefined ? {} : { publishAt }),
});
const nav = (...entries: unknown[]) => ({ entries });
const UJ: ElerhetosegCel = { tipus: 'lap', ut: 'proba/uj' };

// hosted-tenants 1.6a: SZÉTVÁLASZTVA — a záró perjel / query / horgony / külső-út szabály minden
// bérlőn fut; az `/en` előtag levétele angol nyelvet kíván, az KIHAGYVA marad a csak-magyaron.
test('kanonikus: az `/en` nyelv-előtag lejön', KETNYELVU, () => {
  assert.equal(kanonikus('/en/proba/uj/?x=1#y'), '/proba/uj');
  assert.equal(kanonikus('/en'), '/');
});

test('kanonikus: záró perjel, query és horgony le; a külső és a protokoll-relatív nem belső', () => {
  assert.equal(kanonikus('/proba/uj/?x=1#y'), '/proba/uj');
  assert.equal(kanonikus('/proba/uj/'), '/proba/uj');
  assert.equal(kanonikus('/'), '/');
  assert.equal(kanonikus('/english-page'), '/english-page');
  assert.equal(kanonikus('https://pelda.hu/proba/uj'), null);
  assert.equal(kanonikus('//pelda.hu/x'), null);
});

test('ELÉR-ÜRES: semmi nem hivatkozik → üres forrás-lista és figyelmeztető szöveg', async () => {
  const e = await elerhetoseg(tar({ 'pages/proba__uj.hu.json': lap('proba/uj', []) }), UJ, MOST);
  assert.deepEqual(e.forrasok, []);
  assert.match(elerhetosegSzoveg(UJ, e), /ELÉRHETŐSÉG/);
  // A sáv erről a mondatról ismeri fel, hogy Menü-linket mutasson (`elerhetoseg-szoveg.ts`).
  assert.ok(elerhetosegSzoveg(UJ, e).includes(MENU_JAVASLAT), 'a lap-figyelmeztetés nem viszi a Menü-javaslatot');
});

test('ELÉR-MENÜ: a nav-bejegyzés forrás, és a szöveg üres', async () => {
  const e = await elerhetoseg(
    tar({ 'nav.hu.json': nav({ href: '/proba/uj', label: 'Új lap', order: 1 }) }),
    UJ,
    MOST,
  );
  assert.deepEqual(e.forrasok, [{ fajta: 'menu', hol: 'Új lap' }]);
  assert.equal(elerhetosegSzoveg(UJ, e), '');
});

test('ELÉR-TERVEZETT: a tervezett (href nélküli) menüpont nem forrás', async () => {
  const e = await elerhetoseg(tar({ 'nav.hu.json': nav({ label: 'Majd', order: 1, planned: true }) }), UJ, MOST);
  assert.deepEqual(e.forrasok, []);
});

test('ELÉR-LINK: href, path, törzs-link és /en/…/ alak — mind forrás, a hivatkozó lap útjával', KETNYELVU, async () => {
  const e = await elerhetoseg(
    tar({
      'pages/a.hu.json': lap('a', [{ id: '1', type: 'x', props: { items: [{ href: '/proba/uj/' }] } }]),
      'pages/b.hu.json': lap('b', [{ id: '1', type: 'x', props: { cards: [{ path: '/proba/uj' }] } }]),
      'pages/c.en.json': lap('c', [{ id: '1', type: 'x', props: { body: [{ kind: 'link', href: '/en/proba/uj/' }] } }]),
    }),
    UJ,
    MOST,
  );
  assert.deepEqual(
    e.forrasok.map((f) => `${f.fajta} ${f.hol}`),
    ['lap /a', 'lap /b', 'lap /c'],
  );
});

test('ELÉR-NEM-ÉLŐ: draft, publishAt: null, jövőbeli dátum, archívum és a saját lap NEM forrás', async () => {
  const link = [{ id: '1', type: 'x', props: { href: '/proba/uj' } }];
  const e = await elerhetoseg(
    tar({
      'pages-draft/a.hu.json': lap('a', link),
      'pages/b.hu.json': lap('b', link, null),
      'pages/c.hu.json': lap('c', link, '2099-01-01T00:00:00Z'),
      'pages-archive/d.hu.json': lap('d', link),
      'pages/proba__uj.hu.json': lap('proba/uj', link),
    }),
    UJ,
    MOST,
  );
  assert.deepEqual(e.forrasok, []);
});

test('ELÉR-MÚLT: a múltbeli publishAt élő, tehát forrás', async () => {
  const e = await elerhetoseg(
    tar({ 'pages/b.hu.json': lap('b', [{ id: '1', type: 'x', props: { href: '/proba/uj' } }], '2020-01-01T00:00:00Z') }),
    UJ,
    MOST,
  );
  assert.deepEqual(e.forrasok, [{ fajta: 'lap', hol: '/b' }]);
});

test('ELÉR-GYŰJTŐ: cikknél a MÁSIK cikkre hivatkozó élő lap a javaslat; a draft nem', async () => {
  const cikkLink = (slug: string) => [{ id: '1', type: 'grid', props: { items: [{ href: `/articles/${slug}.html` }] } }];
  const cel: ElerhetosegCel = { tipus: 'cikk', ut: 'uj-cikk' };
  const e = await elerhetoseg(
    tar({
      'pages/tudastar.hu.json': lap('tudastar', cikkLink('regi')),
      'pages-draft/vazlat.hu.json': lap('vazlat', cikkLink('regi')),
      'pages/mas.hu.json': lap('mas', [{ id: '1', type: 'x', props: { href: '/kapcsolat' } }]),
    }),
    cel,
    MOST,
  );
  assert.deepEqual(e.forrasok, []);
  assert.deepEqual(e.javaslat, ['/tudastar']);
  assert.match(elerhetosegSzoveg(cel, e), /innen érhető el: \/tudastar/);
});

test('ELÉR-CIKK-LINK: a cikkre hivatkozó élő lap forrás, és a gyűjtőlap nem önmagát javasolja', async () => {
  const cel: ElerhetosegCel = { tipus: 'cikk', ut: 'uj-cikk' };
  const e = await elerhetoseg(
    tar({ 'pages/tudastar.hu.json': lap('tudastar', [{ id: '1', type: 'g', props: { items: [{ href: '/articles/uj-cikk.html' }] } }]) }),
    cel,
    MOST,
  );
  assert.deepEqual(e.forrasok, [{ fajta: 'lap', hol: '/tudastar' }]);
  assert.deepEqual(e.javaslat, []);
});

test('RN-KL a page linked from the published site frame\'s footer is placed; a draft frame only while the site is being built; another page\'s link never', async () => {
  // The page is a slug reserved for this test: a real tenant may have its own code page at any ordinary path (`/jogi` is
  // one on a real site), and this core test runs in tenant trees too.
  const keret = (href: string) => ({ v: 1, lablec: { linkek: [{ key: 'rn-kl-page', cimke: 'Jogi tudnivalók', href }] } });
  const alap = { 'nav.hu.json': nav(), 'pages/rn-kl-page.hu.json': lap('rn-kl-page', []) };
  for (const href of ['/rn-kl-page', '/rn-kl-page#adatkezeles']) {
    const h = await menuHelye(tar({ ...alap, 'oldal-keret.hu.json': keret(href) }), 'rn-kl-page');
    assert.equal(h.keretLablec, true, href);
    assert.equal(elhelyezett('rn-kl-page', h), true, href);
  }
  // On a live site only the published frame counts: a draft link is not on the live pages yet.
  assert.equal(elhelyezett('rn-kl-page', await menuHelye(tar({ ...alap, 'oldal-keret-draft.hu.json': keret('/rn-kl-page') }), 'rn-kl-page')), false);
  assert.equal(elhelyezett('rn-kl-page', await menuHelye(tar({ ...alap, 'oldal.json': { v: 1, allapot: 'elo' }, 'oldal-keret-draft.hu.json': keret('/rn-kl-page') }), 'rn-kl-page')), false);
  // While the site is being built nothing is visible yet: the draft frame's footer link places the page too.
  assert.equal(elhelyezett('rn-kl-page', await menuHelye(tar({ ...alap, 'oldal.json': { v: 1, allapot: 'epul' }, 'oldal-keret-draft.hu.json': keret('/rn-kl-page') }), 'rn-kl-page')), true);
  // An external link, or a link to another page, does not place this one.
  assert.equal(elhelyezett('rn-kl-page', await menuHelye(tar({ ...alap, 'oldal-keret.hu.json': keret('/masik') }), 'rn-kl-page')), false);
  assert.equal(elhelyezett('rn-kl-page', await menuHelye(tar({ ...alap, 'oldal-keret.hu.json': keret('https://pelda.hu/rn-kl-page') }), 'rn-kl-page')), false);
});

// The footer's own links live in the page frame (`lablec.linkek`), not in the menu, so
// an imprint the footer links was reported as reachable from nowhere.
const frame = (...linkek: unknown[]) => ({ v: 1, lablec: { szoveg: 'x', linkek } });
const IMPRINT: ElerhetosegCel = { tipus: 'lap', ut: 'impresszum' };

test('FOOTER-LINK-01 a link in the published frame footer is a source; a frame DRAFT link is not', async () => {
  const link = { key: 'impresszum', cimke: 'Impresszum', href: '/impresszum#top' };
  const published = await elerhetoseg(tar({ 'oldal-keret.hu.json': frame(link) }), IMPRINT, MOST);
  assert.deepEqual(published.forrasok.filter((f) => f.fajta === 'lablec'), [{ fajta: 'lablec', hol: 'Impresszum' }]);
  const draftOnly = await elerhetoseg(tar({ 'oldal-keret-draft.hu.json': frame(link) }), IMPRINT, MOST);
  assert.deepEqual(draftOnly.forrasok.filter((f) => f.fajta === 'lablec'), []);
});
