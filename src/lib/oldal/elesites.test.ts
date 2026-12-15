import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';

import type { BerloCikkKeret } from '../tenant-szerzodes.ts';

import { articleFrameValues, type RenderedFrameValue } from './article-frame-values.ts';
import { elesitesEllenorzes, sampleFields } from './elesites.ts';
import { elesitesBemenet } from './elesites-gyujto.ts';

/** Fixture frames (never `src/tenant/*`): a finished one, a sample one, and the empty one `tenant:init` renders. */
const KERET_KESZ: BerloCikkKeret = {
  nyelv: 'hu',
  felsoLinkek: [{ href: '/', cimke: 'kavezo.example' }],
  fejlecMarka: { nev: 'Kávézó', url: 'https://www.kavezo.example/' },
  kapcsolodo: { cim: 'Kapcsolódó írások', linkek: [{ href: '/blog', cimke: 'Blog' }] },
  kolofon: {
    szerzo: { nev: 'Próba Admin', url: 'https://www.kavezo.example/' },
    ceg: { nev: 'Kávézó Kft.', url: 'https://www.kavezo.example/' },
    cegLeiras: 'Kávét pörkölünk.',
    visszajelzes: 'info@kavezo.example',
  },
};
/** A hand-edited sample: a half-filled related box and a sample company name. */
const KERET_MINTA: BerloCikkKeret = {
  ...KERET_KESZ,
  kapcsolodo: { cim: 'SAMPLE: related', linkek: [{ href: '/', cimke: 'Blog' }] },
  kolofon: { ...KERET_KESZ.kolofon, ceg: { ...KERET_KESZ.kolofon.ceg, nev: 'MINTA: cégnév' } },
};
/** The untouched template sample (`go-live-person-way-outs`): never rendered, so never blocking. */
const KERET_SABLON: BerloCikkKeret = {
  ...KERET_KESZ,
  kapcsolodo: { cim: 'SAMPLE: related', linkek: [{ href: '/', cimke: 'SAMPLE: home' }] },
  kolofon: { ...KERET_KESZ.kolofon, cegLeiras: 'SAMPLE: one line on what the company does.' },
};
const KERET_URES: BerloCikkKeret = { ...KERET_KESZ, kapcsolodo: { cim: '', linkek: [] }, kolofon: { ...KERET_KESZ.kolofon, cegLeiras: '' } };

// SELFTEST — `first-run-in-desktop` 4.1: the go-live checks, from a real (file) store.

const LAP = (cim: string, publishAt?: string | null) => JSON.stringify({ path: 'x', template: 't', blocks: [{ type: 'hero', cim }], ...(publishAt !== undefined ? { publishAt } : {}) });

const FOOTER = (hrefs: string[]) => JSON.stringify({ v: 1, lablec: { linkek: hrefs.map((href, i) => ({ key: `l${i}`, cimke: href.slice(1), href })) } });

function tar(o: { landing?: string | null; rolunk?: string; piszkozat?: boolean; menu?: string; ceg?: object | null; legal?: Record<string, string>; frame?: string | null; articles?: Record<string, string> } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'elesites-'));
  mkdirSync(join(dir, 'pages'));
  mkdirSync(join(dir, 'pages-draft'));
  if (o.articles) {
    mkdirSync(join(dir, 'articles'));
    for (const [slug, doc] of Object.entries(o.articles)) writeFileSync(join(dir, 'articles', `${slug}.json`), doc);
  }
  if (o.landing !== null) writeFileSync(join(dir, 'pages', 'landing.hu.json'), o.landing ?? LAP('Kávé, frissen pörkölve'));
  writeFileSync(join(dir, 'pages', 'rolunk.hu.json'), o.rolunk ?? LAP('Rólunk'));
  // the two legal pages a finished site has (legal-pages-and-registration-number D5); `legal` replaces them
  for (const [path, doc] of Object.entries(o.legal ?? { impresszum: LAP('Impresszum'), adatkezeles: LAP('Adatkezelés') })) {
    writeFileSync(join(dir, 'pages', `${path}.hu.json`), doc);
  }
  if (o.piszkozat) writeFileSync(join(dir, 'pages-draft', 'arak__kave.hu.json'), LAP('Árak'));
  // the published frame's footer links the legal pages, as on a finished site
  if (o.frame !== null) writeFileSync(join(dir, 'oldal-keret.hu.json'), o.frame ?? FOOTER(['/impresszum', '/adatkezeles']));
  writeFileSync(join(dir, 'nav.hu.json'), o.menu ?? JSON.stringify({ entries: [{ label: 'Rólunk', href: '/rolunk', order: 1 }] }));
  if (o.ceg !== null) writeFileSync(join(dir, 'ceg.json'), JSON.stringify(o.ceg ?? { v: 1, telefon: '+36 1 234 5678', leiras: { hu: 'Kávépörkölő.' } }));
  return { store: createFileStore(dir), done: () => rmSync(dir, { recursive: true, force: true }) };
}

const futtat = async (
  t: ReturnType<typeof tar>,
  renderelt: { hol: string; ertek: string }[] = [],
  keret: { renderedFrame: RenderedFrameValue[]; ownLine: boolean } = { renderedFrame: articleFrameValues(KERET_KESZ), ownLine: true },
) => {
  try {
    return elesitesEllenorzes(await elesitesBemenet(t.store, { renderelt, nyelvek: ['hu'], alapNyelv: 'hu', link: { sajatHostok: [], headerResolvesContact: true }, ...keret }));
  } finally {
    t.done();
  }
};
const kodok = (l: readonly { kod: string }[]) => l.map((x) => x.kod).sort();

test('a finished site may go live', async () => {
  const e = await futtat(tar(), [{ hol: 'org.phone', ertek: '+36 1 234 5678' }]);
  assert.deepEqual([e.mehet, kodok(e.blokkolo), kodok(e.tanacs)], [true, [], []]);
});

test('no published landing blocks; a landing set to draft (publishAt null) is not published', async () => {
  assert.deepEqual(kodok((await futtat(tar({ landing: null }))).blokkolo), ['nincs_fooldal']);
  assert.deepEqual(kodok((await futtat(tar({ landing: LAP('Kávé', null) }))).blokkolo), ['nincs_fooldal']);
});

test('a sample line on a published page, in the menu, or in a rendered value blocks — and names where, never the text', async () => {
  const e = await futtat(tar({ rolunk: LAP('MINTA: rólunk szöveg'), menu: JSON.stringify({ entries: [{ label: 'SAMPLE: menu', order: 1, planned: true }] }) }), [
    { hol: 'org.taxNumber', ertek: 'MINTA: adószám' },
    { hol: 'llms.intro.hu', ertek: 'Kávépörkölő.' },
  ]);
  assert.equal(e.mehet, false);
  assert.deepEqual(kodok(e.blokkolo), ['minta_cegadatban', 'minta_lapon', 'minta_menuben']);
  assert.deepEqual(e.blokkolo.find((x) => x.kod === 'minta_lapon')!.hol, ['rolunk (hu) › block 1 (hero).cim']);
  assert.deepEqual(e.blokkolo.find((x) => x.kod === 'minta_cegadatban')!.hol, ['org.taxNumber']);
  assert.ok(!JSON.stringify(e).includes('rólunk szöveg') && !JSON.stringify(e).includes('adószám"'));
});

test('a sample line only in a DRAFT does not block', async () => {
  const t = tar({ piszkozat: true });
  const e = await futtat(t);
  assert.equal(e.mehet, true);
  assert.deepEqual(e.tanacs.map((x) => [x.kod, x.hol]), [['csak_piszkozat', ['arak/kave (hu)']]]);
});

test('no phone and no e-mail blocks; a missing description only advises', async () => {
  assert.deepEqual(kodok((await futtat(tar({ ceg: null }))).blokkolo), ['nincs_elerhetoseg']);
  const e = await futtat(tar({ ceg: { v: 1, email: 'info@kavezo.example' } }));
  assert.deepEqual([e.mehet, kodok(e.tanacs)], [true, ['nincs_leiras']]);
});

test('a fill-in placeholder on a published page blocks the go-live, named by page, never by its text', async () => {
  const e = await futtat(tar({ rolunk: LAP('Válaszolunk [KITÖLTENDŐ: mikor válaszoltok]') }), [{ hol: 'org.phone', ertek: '+36 1 234 5678' }]);
  assert.equal(e.mehet, false);
  assert.deepEqual(e.blokkolo.map((x) => [x.kod, x.hol]), [['placeholder_on_page', ['rolunk (hu)']]]);
  assert.ok(!JSON.stringify(e).includes('mikor válaszoltok'));
});

// ── studio-self-host-setup 2.2 (design D5): the article frame ──────────────────────────────

test('a sample left in the article frame blocks, names the frame fields, and never raises the company-data finding', async () => {
  const e = await futtat(tar(), [{ hol: 'org.phone', ertek: '+36 1 234 5678' }], { renderedFrame: articleFrameValues(KERET_MINTA), ownLine: true });
  assert.equal(e.mehet, false);
  assert.deepEqual(kodok(e.blokkolo), ['minta_cikk_keretben']);
  const b = e.blokkolo[0]!;
  assert.deepEqual(b.hol, ['kapcsolodo.cim', 'kolofon.ceg.nev']);
  assert.deepEqual(b.vars, { line: 'own' });
  assert.ok(!('uzenet' in b), 'the check returns a code, the sentence is the edge\'s');
  assert.ok(!JSON.stringify(e).includes('SAMPLE: related'), 'the finding names where, never the text');
});

test('on the hosted line the frame finding carries line: hosted', async () => {
  const e = await futtat(tar(), [{ hol: 'org.phone', ertek: '+36 1 234 5678' }], { renderedFrame: articleFrameValues(KERET_MINTA), ownLine: false });
  assert.deepEqual(kodok(e.blokkolo), ['minta_cikk_keretben']);
  assert.deepEqual(e.blokkolo[0]!.vars, { line: 'hosted' });
});

test('the empty frame (no links, no company line) renders no value for them and does not block', async () => {
  const v = articleFrameValues(KERET_URES);
  assert.ok(!v.some((x) => x.field.startsWith('kapcsolodo') || x.field === 'kolofon.cegLeiras'));
  const e = await futtat(tar(), [], { renderedFrame: v, ownLine: true });
  assert.deepEqual([e.mehet, kodok(e.blokkolo)], [true, []]);
});

test('the untouched template sample in the frame does not block: no article shows it', async () => {
  const e = await futtat(tar(), [], { renderedFrame: articleFrameValues(KERET_SABLON), ownLine: false });
  assert.deepEqual([e.mehet, kodok(e.blokkolo)], [true, []]);
});

test('the frame values never reach the company values: a frame sample alone leaves minta_cegadatban out, on both lines', async () => {
  for (const ownLine of [true, false]) {
    const e = await futtat(tar(), [{ hol: 'org.taxNumber', ertek: '12345678-1-23' }], { renderedFrame: articleFrameValues(KERET_MINTA), ownLine });
    assert.deepEqual(kodok(e.blokkolo), ['minta_cikk_keretben']);
  }
});

test('the sample finding names the field: the SEO title and description, a block prop, never the value', async () => {
  const lap = JSON.stringify({
    path: 'rolunk', template: 't',
    blocks: [{ type: 'hero', props: { heading: 'Rólunk' } }, { type: 'text', props: { body: 'MINTA: a cég története' } }],
    seo: { title: { hu: 'MINTA: Rólunk' }, description: { hu: 'Sample: leírás' } },
  });
  const e = await futtat(tar({ rolunk: lap }));
  assert.deepEqual(e.blokkolo.find((x) => x.kod === 'minta_lapon')!.hol, ['rolunk (hu) › block 2 (text).body, seo.title.hu, seo.description.hu']);
  assert.ok(!JSON.stringify(e).includes('története') && !JSON.stringify(e).includes('leírás'));
});

test('sampleFields: unreadable bytes name no field, so the finding names the page alone', () => {
  assert.deepEqual(sampleFields('MINTA: not json'), []);
  assert.deepEqual(sampleFields(JSON.stringify({ a: ['x', 'MINTA: y'] })), ['a.1']);
});

test('GL-CT-01 a top-level menu entry on the contact target advises (never blocks), named by file and path only', async () => {
  const menu = JSON.stringify({
    entries: [
      { label: 'Rólunk', href: '/rolunk', order: 1 },
      { label: 'Elérhetőség', href: '/kapcsolat#lablec', order: 2 },
      { label: 'Kapcsolat', href: '/kapcsolat', parent: '/rolunk', order: 1 },
    ],
  });
  const e = await futtat(tar({ menu }), [{ hol: 'org.phone', ertek: '+36 1 234 5678' }]);
  // No contact page in this store, so the dead-link check blocks on its own; the contact advice never does.
  assert.ok(!kodok(e.blokkolo).includes('contact_twice_in_menu'));
  assert.deepEqual(e.tanacs.map((x) => [x.kod, x.hol]), [['contact_twice_in_menu', ['nav.hu.json → /kapcsolat#lablec']]]);
  assert.ok(!JSON.stringify(e.tanacs).includes('Elérhetőség'), 'the label is a value and stays out');
});

test('GL-CT-02 a broken menu file raises no contact advice (other checks name it)', async () => {
  const e = await futtat(tar({ menu: '{ nem json' }), [{ hol: 'org.phone', ertek: '+36 1 234 5678' }]);
  assert.ok(!kodok(e.tanacs).includes('contact_twice_in_menu'));
});

// `legal-pages-and-registration-number` D5: the Impresszum and the privacy notice block until published.
test('a missing or hidden legal page blocks; the privacy notice only beside a form; jogi counts for both', async () => {
  const FORM = JSON.stringify({ path: 'kapcsolat', template: 't', blocks: [{ type: 'contact-section', props: { heading: 'Írj', urlap: { mezok: [] } } }] });
  // no form on the site: only the imprint is asked for
  assert.deepEqual(kodok((await futtat(tar({ frame: null, legal: {} }))).blokkolo), ['no_imprint']);
  assert.deepEqual(kodok((await futtat(tar({ frame: null, legal: { kapcsolat: FORM } }))).blokkolo), ['no_imprint', 'no_privacy_notice']);
  const hidden = await futtat(tar({ frame: null, legal: { impresszum: LAP('Impresszum', null), adatkezeles: LAP('Adatkezelés'), kapcsolat: FORM } }));
  assert.deepEqual(kodok(hidden.blokkolo), ['no_imprint']);
  assert.equal(hidden.mehet, false);
  assert.deepEqual(kodok((await futtat(tar({ frame: null, legal: { impresszum: LAP('Impresszum'), kapcsolat: FORM } }))).blokkolo), ['no_privacy_notice']);
  // a notice at another accepted path (privacy-page.ts) counts
  assert.deepEqual(kodok((await futtat(tar({ frame: null, legal: { impresszum: LAP('Impresszum'), adatvedelem: LAP('Adatvédelem'), kapcsolat: FORM } }))).blokkolo), []);
  const jogi = await futtat(tar({ frame: null, legal: { jogi: LAP('Jogi nyilatkozat'), kapcsolat: FORM } }));
  assert.deepEqual([jogi.mehet, kodok(jogi.blokkolo)], [true, []]);
});

const FORM_PAGE = JSON.stringify({ path: 'rolunk', template: 'l5-explainer', allow: ['contact-section'], blocks: [{ id: 'k', type: 'contact-section', props: { urlap: { adatkezeles: '/adatkezeles' } } }] });

async function withForm(answer: boolean | null, page = FORM_PAGE) {
  const t = tar({ rolunk: page });
  let asked = 0;
  try {
    const input = await elesitesBemenet(t.store, {
      renderelt: [], nyelvek: ['hu'], alapNyelv: 'hu', link: { sajatHostok: [], headerResolvesContact: true }, renderedFrame: [], ownLine: true,
      formMail: async () => { asked += 1; return answer; },
    });
    return { e: elesitesEllenorzes(input), asked };
  } finally {
    t.done();
  }
}

test('a published form the public site cannot mail blocks; the finding names the page', async () => {
  const { e } = await withForm(false);
  assert.deepEqual(e.blokkolo.filter((x) => x.kod === 'form_without_mail').map((x) => [x.hol, x.vars]), [[['rolunk (hu)'], { line: 'own' }]]);
});

test('with mail set there is no form finding; no answer is advice, not a block', async () => {
  const yes = await withForm(true);
  assert.ok(!kodok([...yes.e.blokkolo, ...yes.e.tanacs]).some((k) => k.startsWith('form_')));
  const unknown = await withForm(null);
  assert.ok(!kodok(unknown.e.blokkolo).includes('form_without_mail'));
  assert.ok(kodok(unknown.e.tanacs).includes('form_mail_unknown'));
});

test('a site without a published form never asks about mail', async () => {
  assert.equal((await withForm(false, LAP('Rólunk'))).asked, 0);
});

test('a published legal page the published footer does not link is advice, not a block; the menu or the footer clears it', async () => {
  const none = await futtat(tar({ frame: null }));
  assert.equal(none.mehet, true);
  const f = none.tanacs.find((x) => x.kod === 'legal_page_not_in_footer');
  assert.deepEqual(f?.hol, ['/impresszum', '/adatkezeles']);
  const half = await futtat(tar({ frame: FOOTER(['/impresszum']) }));
  assert.deepEqual(half.tanacs.find((x) => x.kod === 'legal_page_not_in_footer')?.hol, ['/adatkezeles']);
  const menu = JSON.stringify({ entries: [{ label: 'Adatkezelés', href: '/adatkezeles', order: 1 }] });
  assert.ok(!kodok((await futtat(tar({ frame: FOOTER(['/impresszum']), menu }))).tanacs).includes('legal_page_not_in_footer'));
  // a hidden legal page is the blocker's case, not this advice's
  const hidden = await futtat(tar({ frame: null, legal: { impresszum: LAP('Impresszum', null) } }));
  assert.ok(!kodok(hidden.tanacs).includes('legal_page_not_in_footer'));
});

test('a published article with MINTA: or [KITÖLTENDŐ] blocks go-live; hiding it clears the block', async () => {
  const sampleArt = (publishAt: string | null, title = 'MINTA: cím', body = 'MINTA: törzs') => JSON.stringify({
    slug: 'elso-cikk', title, summary: 'Összefoglaló', body, publishAt, updatedAt: null,
    type: 'article', tags: [], duration: '1 perc', audience: ['decision-maker'], lang: 'hu', heroImage: null,
  });
  const blocked = await futtat(tar({ articles: { 'elso-cikk': sampleArt('2026-01-01T00:00:00.000Z') } }));
  assert.equal(blocked.mehet, false);
  assert.ok(blocked.blokkolo.find((x) => x.kod === 'minta_lapon')?.hol?.some((h) => h.startsWith('articles/elso-cikk')));

  const ph = await futtat(tar({ articles: { 'elso-cikk': sampleArt('2026-01-01T00:00:00.000Z', 'Valódi cím', 'Valódi szöveg [KITÖLTENDŐ: napok]') } }));
  assert.equal(ph.mehet, false);
  assert.deepEqual(ph.blokkolo.find((x) => x.kod === 'placeholder_on_page')?.hol, ['articles/elso-cikk']);

  assert.equal((await futtat(tar({ articles: { 'elso-cikk': sampleArt(null) } }))).mehet, true);
});
