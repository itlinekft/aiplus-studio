import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';

import { elesitesEllenorzes } from './elesites.ts';
import { BLOKKOLO_LINK_OKOK, elesitesBemenet } from './elesites-gyujto.ts';
import { kapcsolatCel, kodosKapcsolatLinkek } from './kapcsolat-cel.ts';

// SELFTEST — `golive-dead-links` 1.5, 2.2: dead internal links block go-live; the contact target is resolved.

const MOST = new Date('2026-11-14T10:00:00.000Z');
const JOVO = '2026-12-01T00:00:00.000Z';

type Blokk = { id: string; type: string; props?: Record<string, unknown> };
const lap = (path: string, blocks: Blokk[] = [], extra: Record<string, unknown> = {}) =>
  JSON.stringify({ path, template: 't', blocks: blocks.map((b) => ({ props: {}, ...b })), ...extra });
const link = (href: string): Blokk => ({ id: 'b1', type: 'text', props: { href } });
const KAPCSOLAT: Blokk = { id: 'contact', type: 'landing-contact', props: { heading: 'Írj nekünk' } };

/** A file store from `{ relative path: contents }`; a landing page, the legal pages and a company contact are always there. */
function tar(fajlok: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'elesites-linkek-'));
  const minden = {
    'pages/landing.hu.json': lap('landing'),
    'nav.hu.json': JSON.stringify({ entries: [] }),
    'ceg.json': JSON.stringify({ v: 1, telefon: '+36 1 234 5678', leiras: { hu: 'Kávépörkölő.' } }),
    // the legal pages a finished site has (legal-pages-and-registration-number D5)
    'pages/impresszum.hu.json': lap('impresszum'),
    'pages/adatkezeles.hu.json': lap('adatkezeles'),
    ...fajlok,
  };
  for (const [ut, tartalom] of Object.entries(minden)) {
    mkdirSync(dirname(join(dir, ut)), { recursive: true });
    writeFileSync(join(dir, ut), tartalom);
  }
  return { store: createFileStore(dir), done: () => rmSync(dir, { recursive: true, force: true }) };
}

const csendben = async <T>(f: () => Promise<T>) => {
  const [i, w] = [console.info, console.warn];
  console.info = () => {};
  console.warn = () => {};
  try {
    return await f();
  } finally {
    console.info = i;
    console.warn = w;
  }
};

async function ellenoriz(fajlok: Record<string, string>, nyelvek: string[] = ['hu'], headerResolvesContact: boolean | null = true, kodLapok?: ReadonlyMap<string, object>) {
  const t = tar(fajlok);
  try {
    return await csendben(async () =>
      elesitesEllenorzes(
        await elesitesBemenet(t.store, { renderelt: [], nyelvek, alapNyelv: 'hu', link: { sajatHostok: ['pelda.test'], ...(headerResolvesContact === null ? {} : { headerResolvesContact }), ...(kodLapok ? { kodLapok } : {}) }, renderedFrame: [], ownLine: false, most: MOST }),
      ),
    );
  } finally {
    t.done();
  }
}
const halott = (e: Awaited<ReturnType<typeof ellenoriz>>) => e.blokkolo.find((b) => b.kod === 'halott_link')?.hol ?? [];

test('a link to a hidden page blocks with rejtett-lap, named by page, field and target path', async () => {
  const e = await ellenoriz({ 'pages/rolunk.hu.json': lap('rolunk', [link('/arak')]), 'pages/arak.hu.json': lap('arak', [], { publishAt: null }) });
  assert.equal(e.mehet, false);
  assert.deepEqual(halott(e), ['/rolunk (hu) b1/href → /arak [rejtett-lap]']);
});

test('a link to an archived page and to a page that does not exist both block', async () => {
  const e = await ellenoriz({
    'pages/rolunk.hu.json': lap('rolunk', [link('/regi'), { id: 'b2', type: 'text', props: { href: '/nincs-ilyen' } }]),
    'pages-archive/regi.hu.json': lap('regi'),
  });
  assert.deepEqual(halott(e), ['/rolunk (hu) b1/href → /regi [archivalt-lap]', '/rolunk (hu) b2/href → /nincs-ilyen [nincs-ilyen-lap]']);
});

test('hu+en: an English link to a page published only in Hungarian blocks with nincs-ilyen-nyelven', async () => {
  const e = await ellenoriz(
    {
      'pages/landing.en.json': lap('landing', [link('/csak-magyar')]),
      'pages/csak-magyar.hu.json': lap('csak-magyar'),
      'nav.en.json': JSON.stringify({ entries: [] }),
    },
    ['hu', 'en'],
  );
  assert.deepEqual(halott(e), ['/ (en) b1/href → /csak-magyar [nincs-ilyen-nyelven]']);
});

test('links to a code page, to a published article and to an external site that is down do not block', async () => {
  const e = await ellenoriz({
    'pages/rolunk.hu.json': lap('rolunk', [
      link('/mcp'),
      { id: 'b2', type: 'text', props: { href: '/articles/kave' } },
      { id: 'b3', type: 'text', props: { href: 'https://nem-letezik.invalid/' } },
    ]),
    'articles/kave.json': JSON.stringify({ title: 'Kávé', body: 'Szöveg.', publishAt: '2026-11-01T00:00:00.000Z' }),
  });
  assert.deepEqual(halott(e), []);
  assert.equal(e.mehet, true);
});

test('a redirected path, an own-domain absolute link and asset findings are not go-live blockers', () => {
  for (const ok of ['atiranyitott-ut', 'sajat-domain-abszolut', 'nincs-ilyen-fajl', 'nem-ellenorizheto'] as const) {
    assert.equal(BLOKKOLO_LINK_OKOK.has(ok), false, ok);
  }
});

test('a dead link in the menu and in the published site frame blocks; the menu label is never in the message', async () => {
  const e = await ellenoriz({
    'nav.hu.json': JSON.stringify({ entries: [{ label: 'Titkos menüpont', href: '/nincs-menu', order: 1 }] }),
    'oldal-keret.hu.json': JSON.stringify({ v: 1, lablec: { linkek: [{ key: 'aszf', cimke: 'ÁSZF', href: '/aszf' }] } }),
  });
  assert.deepEqual(halott(e), ['nav.hu.json → /nincs-menu [nincs-ilyen-lap]', 'oldalkeret (hu) lablec.linkek/aszf → /aszf [nincs-ilyen-lap]']);
  assert.ok(!JSON.stringify(e).includes('Titkos menüpont'));
});

test('a fixed /#kapcsolat button blocks while the landing page has no contact section, and passes once it has', async () => {
  const cta: Blokk = { id: 'cta', type: 'solution-cta', props: { text: 'Kérj ajánlatot' } };
  const nelkule = await ellenoriz({ 'pages/szolgaltatas.hu.json': lap('szolgaltatas', [cta]) });
  assert.deepEqual(halott(nelkule), ['szolgaltatas (hu) cta/text → /#kapcsolat [nincs-kapcsolat-szakasz]']);
  const vele = await ellenoriz({ 'pages/landing.hu.json': lap('landing', [KAPCSOLAT]), 'pages/szolgaltatas.hu.json': lap('szolgaltatas', [cta]) });
  assert.deepEqual(halott(vele), []);
});

test('the landing hero jumps to #kapcsolat on its own page: a hero without a contact section blocks', async () => {
  const e = await ellenoriz({ 'pages/landing.hu.json': lap('landing', [{ id: 'hero', type: 'landing-hero', props: { cta: 'Írj' } }]) });
  assert.deepEqual(halott(e), ['landing (hu) hero/cta → #kapcsolat [nincs-kapcsolat-szakasz]']);
});

test('a scheduled contact page counts as hidden: a menu link to it blocks until it is published', async () => {
  const e = await ellenoriz({
    'pages/kapcsolat.hu.json': lap('kapcsolat', [KAPCSOLAT], { publishAt: JOVO }),
    'nav.hu.json': JSON.stringify({ entries: [{ label: 'Kapcsolat', href: '/kapcsolat', order: 1 }] }),
  });
  assert.deepEqual(halott(e), ['nav.hu.json → /kapcsolat [rejtett-lap]']);
});

test('a published contact page is the header target and passes the check', async () => {
  const e = await ellenoriz({ 'pages/kapcsolat.hu.json': lap('kapcsolat', [KAPCSOLAT]) });
  assert.deepEqual(halott(e), []);
});

test('a tenant header that does not resolve its contact button is judged by its fixed /kapcsolat link (measured 2026-11-14)', async () => {
  const landing = { 'pages/landing.hu.json': lap('landing', [KAPCSOLAT]) };
  // No code pages from the site map: a tenant site may have its own code page /kapcsolat, which this test must not see.
  const nincsKodLap = new Map<string, object>();
  // The resolver alone would say /#kapcsolat and pass; the legacy header links /kapcsolat, a 404.
  assert.deepEqual(halott(await ellenoriz(landing, ['hu'], true, nincsKodLap)), []);
  assert.deepEqual(halott(await ellenoriz(landing, ['hu'], false, nincsKodLap)), ['fejléc gomb (hu) → /kapcsolat [nincs-ilyen-lap]']);
  // No marker at all counts as a legacy header (fail closed).
  assert.equal(halott(await ellenoriz(landing, ['hu'], null, nincsKodLap)).some((h) => h.includes('/kapcsolat [nincs-ilyen-lap]')), true);
  // Once the contact page is published, the legacy header passes too.
  assert.deepEqual(halott(await ellenoriz({ ...landing, 'pages/kapcsolat.hu.json': lap('kapcsolat', [KAPCSOLAT]) }, ['hu'], false, nincsKodLap)), []);
  // A code page /kapcsolat (a site map node) is a real target, so the legacy header passes on such a site.
  assert.deepEqual(halott(await ellenoriz(landing, ['hu'], false, new Map([['/kapcsolat', {}]]))), []);
});

test('the header resolver: the contact page, else the landing section, else no button', () => {
  assert.deepEqual(kapcsolatCel(new Set(['/kapcsolat']), null), { ut: '/kapcsolat' });
  assert.deepEqual(kapcsolatCel(new Set(), { blocks: [{ id: 'x', type: 'contact-section', props: {} }] }), { ut: '/', horgony: 'kapcsolat' });
  // The starter block's id is `contact`, but the type decides, and the anchor is always `kapcsolat`.
  assert.deepEqual(kapcsolatCel(new Set(), { blocks: [{ id: 'contact', type: 'landing-contact', props: {} }] }), { ut: '/', horgony: 'kapcsolat' });
  assert.equal(kapcsolatCel(new Set(), { blocks: [{ id: 'kapcsolat', type: 'text', props: {} }] }), null);
  assert.equal(kapcsolatCel(new Set(), null), null);
});

test('the code-fixed contact links are found in every renderer that has one', () => {
  const l = kodosKapcsolatLinkek({
    template: 'l2-solution',
    header: { cta: 'Kérj ajánlatot' },
    blocks: [
      { id: 'h', type: 'landing-hero', props: {} },
      { id: 's', type: 'solution-cta', props: { text: '' } },
      { id: 'c', type: 'content-body', props: { items: [{ key: 'k', kind: 'cta', label: 'Írj' }] } },
    ],
  });
  assert.deepEqual(l, [
    { mezo: 'fej/cta', cel: 'fooldal' },
    { mezo: 'h/cta', cel: 'lap' },
    { mezo: 'c/items/0', cel: 'fooldal' },
  ]);
});
