import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  afterCreateUrl,
  menuParentOptions,
  menuPlanOps,
  newPageRequest,
  pagesMissingLocale,
  pathFromTitle,
  studioPathFor,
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
