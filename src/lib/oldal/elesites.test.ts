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
const KERET_MINTA: BerloCikkKeret = {
  ...KERET_KESZ,
  kapcsolodo: { cim: 'SAMPLE: related', linkek: [{ href: '/', cimke: 'SAMPLE: home' }] },
  kolofon: { ...KERET_KESZ.kolofon, cegLeiras: 'SAMPLE: one line on what the company does.' },
};
const KERET_URES: BerloCikkKeret = { ...KERET_KESZ, kapcsolodo: { cim: '', linkek: [] }, kolofon: { ...KERET_KESZ.kolofon, cegLeiras: '' } };

// SELFTEST — `first-run-in-desktop` 4.1: the go-live checks, from a real (file) store.

const LAP = (cim: string, publishAt?: string | null) => JSON.stringify({ path: 'x', template: 't', blocks: [{ type: 'hero', cim }], ...(publishAt !== undefined ? { publishAt } : {}) });

function tar(o: { landing?: string | null; rolunk?: string; piszkozat?: boolean; menu?: string; ceg?: object | null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'elesites-'));
  mkdirSync(join(dir, 'pages'));
  mkdirSync(join(dir, 'pages-draft'));
  if (o.landing !== null) writeFileSync(join(dir, 'pages', 'landing.hu.json'), o.landing ?? LAP('Kávé, frissen pörkölve'));
  writeFileSync(join(dir, 'pages', 'rolunk.hu.json'), o.rolunk ?? LAP('Rólunk'));
  if (o.piszkozat) writeFileSync(join(dir, 'pages-draft', 'arak__kave.hu.json'), LAP('Árak'));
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
  assert.deepEqual(b.hol, ['kapcsolodo.cim', 'kapcsolodo.linkek.0.cimke', 'kolofon.cegLeiras']);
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
