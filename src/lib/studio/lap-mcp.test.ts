import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { ajtoOpciokbol } from './lap-letrehozas.ts';
import { createPageKeres, createPageTemplateValasz, createPageValasz } from './lap-mcp.ts';

// SELFTEST — `page-read-create` 5.1–5.2.

const ROUTE = readFileSync(new URL('../../app/api/studio/[transport]/route.ts', import.meta.url), 'utf8');
const ACTIONS = readFileSync(new URL('../../app/[locale]/(studio)/studio/actions.ts', import.meta.url), 'utf8');

test('LAPMCP-KERES a create_page alapból üres szöveggel ÉS menü-tervvel kér; az MCP és az ajtó ugyanarra a kérésre képez', () => {
  assert.deepEqual(createPageKeres({ sourcePath: 'a', path: 'b' }), { forras: 'a', ujUt: 'b', uresSzovegekkel: true, menu: {} });
  assert.deepEqual(createPageKeres({ sourcePath: 'a', path: 'b', keepText: true, addToMenu: false }), { forras: 'a', ujUt: 'b', uresSzovegekkel: false });
  // A két belépő azonos szándékra azonos magot kérjen — a fejléc-sáv (`null`) is átmegy.
  assert.deepEqual(
    createPageKeres({ sourcePath: 'a', path: 'b', menuParent: null, menuLabel: 'X', fields: { 'header/title': 'T' } }),
    ajtoOpciokbol('a', 'b', { uresSzovegekkel: true, menuSzulo: null, menuFelirat: 'X', mezok: { 'header/title': 'T' } }),
  );
  // Az ajtón menüpont CSAK kérésre (a referencia-ajtó szabálya).
  assert.equal('menu' in ajtoOpciokbol('a', 'b', {}), false);
  assert.equal('menu' in ajtoOpciokbol('a', 'b', { menuponttal: true }), true);
});

test('LAPMCP-VALASZ a siker kimondja: nem publikált, nem élő, SEO hiányzik; a hiba page_create_failed kiúttal', () => {
  const ok = createPageValasz({
    ok: true,
    ut: 'megoldasok/uj',
    url: '/megoldasok/uj',
    nyelvek: ['hu', 'en'],
    szovegUritve: true,
    irtMezok: ['header/title (hu)'],
    elutasitottMezok: [{ mezo: 'x/y', ok: 'nincs' }],
    seoHianyzik: true,
    uzenet: 'Létrejött',
  });
  assert.equal(ok.published, false);
  assert.equal(ok.live, false);
  assert.deepEqual(ok.content, { written: ['header/title (hu)'], rejected: [{ mezo: 'x/y', ok: 'nincs' }] });
  assert.match(String(ok.nextStep), /SEO/);
  assert.match(String(ok.nextStep), /REJTETT/);
  const hiba = createPageValasz({ ok: false, hiba: 'ervenytelen_ut', uzenet: 'foglalt' });
  assert.equal(hiba.error, 'page_create_failed');
  assert.ok(String(hiba.nextStep).length > 0);
  const sabl = createPageTemplateValasz({ ok: false, error: 'template_create_failed', message: 'x', missingBlockTypes: ['a'] });
  assert.match(String(sabl.nextStep), /elhagy/);
});

test('LAPMCP-REG a lap-toolok regisztrálva; az írók a KÖZÖS sorosítón (`iroValasz`) mennek ki, az olvasó nem ír', () => {
  const HIVAS = `server.register${'Tool('}`;
  const szakasz = (nev: string) => {
    const k = ROUTE.indexOf(`${HIVAS}\n      '${nev}'`);
    assert.ok(k > 0, `${nev} nincs regisztrálva`);
    const v = ROUTE.indexOf(HIVAS, k + 10);
    return ROUTE.slice(k, v === -1 ? undefined : v);
  };
  assert.ok(szakasz('create_page').includes('iroValasz({ lap: { ...createPageValasz('));
  assert.ok(szakasz('create_page').includes('letrehozLapot('));
  assert.ok(szakasz('create_language_variant').includes('iroValasz({ lap: { ...createLanguageVariantValasz('));
  assert.ok(szakasz('create_language_variant').includes('nyelviValtozat('));
  assert.ok(szakasz('create_page_template').includes('iroValasz({ lap: { ...createPageTemplateValasz('));
  assert.ok(szakasz('create_page_template').includes('generaljSablont('));
  // ⚠ `hosted-tenants` 3.3: minden lap-író a megírt lapra méri a mező-keretet (`guidelineWarnings`).
  for (const nev of ['create_page', 'create_language_variant', 'create_page_template']) {
    assert.ok(szakasz(nev).includes('berloGuidelineResz(') && szakasz(nev).includes('figyelmeztet: true'), `${nev}: nincs guidelineWarnings`);
  }
  const olvaso = szakasz('get_page_layout');
  assert.ok(olvaso.includes('berloOlvasoGuideline('), 'get_page_layout: nincs guideline');
  assert.ok(olvaso.includes('lapSzerkezetOlvas(') && olvaso.includes('lapLista('));
  assert.ok(!/letrehozLapot|nyelviValtozat\(|generaljSablont|commit\(/.test(olvaso), 'az olvasó tool írót hív');
});

test('LAPMCP-AJTO az ajtó server actionjei UGYANAZOKAT a magokat hívják, mint az MCP', () => {
  const action = (nev: string) => {
    const k = ACTIONS.indexOf(`export async function ${nev}(`);
    assert.ok(k > 0, `nincs ${nev}`);
    const v = ACTIONS.indexOf('\nexport async function', k + 10);
    return ACTIONS.slice(k, v === -1 ? undefined : v);
  };
  assert.ok(action('lapSzerkezetAjtonAction').includes('lapSzerkezetOlvas('));
  assert.ok(action('lapLetrehozAjtonAction').includes('letrehozLapot(f, ajtoOpciokbol('));
  assert.ok(action('nyelviValtozatAjtonAction').includes('nyelviValtozat(f,'));
  assert.ok(action('sablonLetrehozAjtonAction').includes('generaljSablont(f,'));
});
