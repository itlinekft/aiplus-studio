import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readFileSync } from 'node:fs';

import {
  offersSecondLanguageHint,
  afterCreateUrl,
  createBlockedReason,
  keepFormOnRefusal,
  menuParentOptions,
  menuPlanOps,
  newPageRequest,
  noPageToStartFrom,
  normalisePath,
  pagesMissingLocale,
  pathFromTitle,
  prepareNewPage,
  studioPathFor,
  variantLocalesOf,
  type NewPageForm,
} from './new-page-form.ts';
import { MENU_TERV_KULCS, menuTervOlvas } from './studio-tab.ts';

const form = (over: Partial<NewPageForm> = {}): NewPageForm => ({
  title: 'Új szolgáltatás',
  path: 'uj-szolgaltatas',
  start: 'layout',
  sourcePath: '',
  pages: ['landing', 'megoldasok/becsles'],
  menu: { kind: 'none' },
  ...over,
});

test('pathFromTitle folds accents, spaces and punctuation into single hyphens', () => {
  assert.equal(pathFromTitle('Új szolgáltatás'), 'uj-szolgaltatas');
  assert.equal(pathFromTitle('  Árvíztűrő tükörfúrógép!  '), 'arvizturo-tukorfurogep');
  assert.equal(pathFromTitle('Ár & Díj – 2027'), 'ar-dij-2027');
  assert.equal(pathFromTitle('???'), '');
});

test('from a layout: empty texts and the title as the header title; the chosen page is the source', () => {
  const r = newPageRequest(form({ sourcePath: 'megoldasok/becsles', title: '  Cím  ' }));
  assert.deepEqual(r, {
    start: 'layout',
    source: 'megoldasok/becsles',
    path: 'uj-szolgaltatas',
    options: { uresSzovegekkel: true, mezok: { 'header/title': 'Cím' } },
  });
});

test('no chosen page: the first page of the list is the source', () => {
  assert.equal(newPageRequest(form({ sourcePath: 'nincs-ilyen' }))?.source, 'landing');
});

test('empty: every source block dropped, one content-section, the title as a field', () => {
  const r = newPageRequest(form({ start: 'empty', path: '/uj/' }), ['hero', 'cta']);
  assert.deepEqual(r, {
    start: 'empty',
    source: 'landing',
    path: 'uj',
    template: 'l4-content',
    options: {
      uresSzovegekkel: true,
      eltres: { elhagy: ['hero', 'cta'], felvesz: [{ type: 'content-section', id: 'section-1' }] },
      fields: { 'header/title': 'Új szolgáltatás' },
    },
  });
});

test('a site with no page: both starts give null', () => {
  assert.equal(newPageRequest(form({ pages: [] })), null);
  assert.equal(newPageRequest(form({ pages: [], start: 'empty' })), null);
});

test('no menu place: no operations', () => {
  assert.deepEqual(menuPlanOps(form()), []);
});

test('top level: one beszur with a null parent, the title as the label and the address as the href', () => {
  assert.deepEqual(menuPlanOps(form({ menu: { kind: 'top' } })), [
    { fajta: 'beszur', szulo: null, label: 'Új szolgáltatás', href: '/uj-szolgaltatas' },
  ]);
});

test('under a parent: the parent address is the szulo', () => {
  const ops = menuPlanOps(form({ menu: { kind: 'under', parentHref: '/megoldasok' } }));
  assert.deepEqual(ops, [{ fajta: 'beszur', szulo: '/megoldasok', label: 'Új szolgáltatás', href: '/uj-szolgaltatas' }]);
});

test('only top-level entries with an address are offered as parents; a planned one is not', () => {
  const options = menuParentOptions([
    { href: '/megoldasok', label: 'Megoldások' },
    { label: 'Tervezett', planned: true },
    { href: '/rolunk', label: 'Rólunk', planned: true },
    { href: '/megoldasok/becsles', label: 'Becslés', parent: '/megoldasok' },
    { label: 'Cím nélkül' },
  ]);
  assert.deepEqual(options, [{ href: '/megoldasok', label: 'Megoldások' }]);
});

test('the Studio prefix is kept: an /en Studio stays on /en/studio/', () => {
  assert.equal(studioPathFor('', 'uj-lap'), '/studio/?lap=uj-lap&mod=agent');
  assert.equal(studioPathFor('/en', 'uj-lap'), '/en/studio/?lap=uj-lap&mod=agent');
  assert.equal(studioPathFor('/en/', '/a/b'), '/en/studio/?lap=a%2Fb&mod=agent');
  const menuUrl = afterCreateUrl('/en', form({ menu: { kind: 'top' } }));
  assert.ok(menuUrl.startsWith('/en/studio/?tab=menu&mod=agent&'), menuUrl);
  const param = new URL(menuUrl, 'http://x').searchParams.get(MENU_TERV_KULCS);
  assert.deepEqual(menuTervOlvas(param), menuPlanOps(form({ menu: { kind: 'top' } })));
});

test('afterCreateUrl without a menu place opens the page', () => {
  assert.equal(afterCreateUrl('', form()), '/studio/?lap=uj-szolgaltatas&mod=agent');
});

test('pagesMissingLocale keeps only pages that lack a wanted locale, with those locales', () => {
  const pages = [
    { path: 'a', missing: ['en'] },
    { path: 'b', missing: [] },
    { path: 'c', missing: ['hu', 'en'] },
  ];
  assert.deepEqual(pagesMissingLocale(pages, ['en']), [
    { path: 'a', missing: ['en'] },
    { path: 'c', missing: ['en'] },
  ]);
  assert.deepEqual(pagesMissingLocale(pages, []), []);
});

test('normalisePath folds each segment and keeps the slash between segments', () => {
  assert.equal(normalisePath('Rólunk / Csapat'), 'rolunk/csapat');
  assert.equal(normalisePath('/Ár & Díj/2027/'), 'ar-dij/2027');
  assert.equal(normalisePath('a//b'), 'a/b');
  assert.equal(normalisePath('???'), '');
  assert.equal(normalisePath('/ ! /'), '');
});

test('a path typed and submitted without a blur: the request, the menu plan and the continue link carry the normalised path', () => {
  const typed = form({ path: 'Rólunk / Csapat', title: 'Csapat', menu: { kind: 'top' } });
  const prepared = prepareNewPage(typed);
  assert.equal(prepared.ok, true);
  assert.equal(newPageRequest(typed)?.path, 'rolunk/csapat');
  assert.equal(newPageRequest(typed, ['a'])?.path, 'rolunk/csapat');
  assert.equal((menuPlanOps(typed)[0] as { href?: string }).href, '/rolunk/csapat');
  const url = afterCreateUrl('', typed);
  assert.equal((menuTervOlvas(new URL(url, 'https://x.test').searchParams.get(MENU_TERV_KULCS) ?? '')?.[0] as { href?: string } | undefined)?.href, '/rolunk/csapat');
  assert.equal(afterCreateUrl('/en', form({ path: 'Rólunk / Csapat' })), '/en/studio/?lap=rolunk%2Fcsapat&mod=agent');
  if (prepared.ok) assert.equal(prepared.form.path, 'rolunk/csapat');
});

test('an all-symbol path is the pathEmpty result and no request; no source stays a distinct result', () => {
  const symbols = form({ path: '?! / ***' });
  assert.deepEqual(prepareNewPage(symbols), { ok: false, reason: 'pathEmpty' });
  assert.equal(newPageRequest(symbols), null);
  assert.deepEqual(prepareNewPage(form({ pages: [] })), { ok: false, reason: 'noSource' });
});

test('variantLocalesOf: every locale but the base one', () => {
  assert.deepEqual(variantLocalesOf(['hu', 'en'], 'hu'), ['en']);
  assert.deepEqual(variantLocalesOf(['hu'], 'hu'), []);
});

test('noPageToStartFrom: true only for a site with no page', () => {
  assert.equal(noPageToStartFrom([]), true);
  assert.equal(noPageToStartFrom(['landing']), false);
  assert.equal(newPageRequest(form({ pages: [] })), null);
});

test('keepFormOnRefusal: a refused answer keeps title, path and start and shows the sentence; an accepted one is no refusal', () => {
  const f = form({ title: 'Cím', path: 'cim', start: 'empty' });
  const before = structuredClone(f);
  assert.deepEqual(keepFormOnRefusal({ ok: false, uzenet: 'Ez az út foglalt.' } as { ok: boolean }), { keepForm: true, error: 'Ez az út foglalt.' });
  assert.deepEqual(keepFormOnRefusal({ ok: false, message: 'Refused.' } as { ok: boolean }), { keepForm: true, error: 'Refused.' });
  assert.equal(keepFormOnRefusal({ ok: true }), null);
  assert.deepEqual(f, before);
});

test('the catalogue: pathEmpty exists in hu and en, pathHint mentions the slash', async () => {
  for (const lang of ['hu', 'en']) {
    const cat = (await import(`../../../messages/mag/${lang}.json`, { with: { type: 'json' } })).default as {
      studio: { newPage: Record<string, string> };
    };
    assert.ok((cat.studio.newPage.pathEmpty ?? '').length > 0, lang);
    assert.ok((cat.studio.newPage.pathHint ?? '').includes('/'), lang);
  }
});

// `studio-ui-gaps-minors` 4.1 (box 13): the button renders its own plus icon, so the text carries none.
test('the catalogue: the new-page button text has no plus of its own, in hu and en', async () => {
  for (const [lang, text] of [['hu', 'Új lap'], ['en', 'New page']] as const) {
    const cat = (await import(`../../../messages/mag/${lang}.json`, { with: { type: 'json' } })).default as {
      studio: { newPage: Record<string, string> };
    };
    assert.equal(cat.studio.newPage.button, text, lang);
    assert.ok(!cat.studio.newPage.button.trimStart().startsWith('+'), lang);
  }
});

test('createBlockedReason: no pages, then an empty title, then an empty or all-symbol path; a usable form is not blocked', () => {
  assert.equal(createBlockedReason(form({ pages: [], title: '', path: '' })), 'noSource');
  assert.equal(createBlockedReason(form({ title: '   ', path: '' })), 'titleEmpty');
  assert.equal(createBlockedReason(form({ path: '' })), 'pathEmpty');
  assert.equal(createBlockedReason(form({ path: '   ' })), 'pathEmpty');
  assert.equal(createBlockedReason(form({ path: '???' })), 'pathEmpty');
  assert.equal(createBlockedReason(form()), null);
  // the same rule as `prepareNewPage`
  assert.deepEqual(prepareNewPage(form({ path: '???' })), { ok: false, reason: 'pathEmpty' });
});

test('the path input keeps its hint in `aria-describedby` and adds the reason sentence while the path is empty', () => {
  const src = readFileSync(new URL('../../components/studio/new-page-form.tsx', import.meta.url), 'utf8');
  assert.match(src, /aria-describedby=\{pathEmpty \? 'new-page-path-hint new-page-path-why' : 'new-page-path-hint'\}/);
  assert.match(src, /id="new-page-path-why" role="status"/);
  assert.match(src, /const canCreate = !busy && createBlockedReason\(form\) === null;/);
});

test('the second-language line shows on a one-language site and not on a two-language one', () => {
  assert.equal(offersSecondLanguageHint(variantLocalesOf(['hu'], 'hu')), true);
  assert.equal(offersSecondLanguageHint(variantLocalesOf(['hu', 'en'], 'hu')), false);
  const src = readFileSync(new URL('../../components/studio/new-page-form.tsx', import.meta.url), 'utf8');
  assert.match(src, /\{offersSecondLanguageHint\(variantLocales\) \? \(\s*<p className="studio-label mt-2" data-new-page-language-hint="">\s*\{t\('studio\.siteLanguage\.newPageHint'\)\}/);
});
