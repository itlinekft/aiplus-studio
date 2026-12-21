import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import { diffFieldWords, diffPage, diffSorHely, diffSorSzoveg, ertekSzoveg, kiemeles, tableColumnLabel } from './lap-diff.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { vanCimke } from './mezo-cimkek.ts';

/** ⚠ A `PageSeo` típusa `Localized`, a tárolt dokumentum sztringet visz (l. `store-page.ts`). */
const seo = (title: string) => ({ title, description: 'd' }) as unknown as PageDocument['seo'];

// SELFTEST — `page-draft-layer` 2.6 (D7). A változáslista a Közzététel review-artefaktja: ami
// itt néma, azt a szerkesztő látatlanul teszi közzé.

const LAP = (items: { key: string; q: string; a: string }[], extra: Partial<PageDocument> = {}): PageDocument => ({
  path: 'megoldasok/proba',
  template: 'l2-solution',
  allow: ['solution-faq', 'solution-prose'],
  blocks: [
    { id: 'faq', type: 'solution-faq', props: { items } },
    { id: 'prose', type: 'solution-prose', props: { title: 'T', paragraphs: ['P'] } },
  ],
  ...extra,
});
const KET = () => [
  { key: 'k1', q: 'K1', a: 'V1' },
  { key: 'k2', q: 'K2', a: 'V2' },
];

test('AC-12 a megváltozott mező sora megnevezi a lapot, a nyelvet, a blokkot és a mezőt', () => {
  const draft = LAP([KET()[0], { ...KET()[1], a: 'Új válasz' }]);
  const sorok = diffPage(LAP(KET()), draft, 'hu');
  assert.deepEqual(sorok, [
    { lap: 'megoldasok/proba', nyelv: 'hu', blokk: 'faq', mezo: 'props.items[k2].a', fajta: 'mezo', regi: 'V2', uj: 'Új válasz' },
  ]);
  assert.match(diffSorSzoveg(sorok[0]), /\/megoldasok\/proba \(hu\) · blokk „faq" · props\.items\[k2\]\.a: \[-V2-\]\{\+Új válasz\+\}/);
});

test('AC-13 a draftból HIÁNYZÓ blokk saját sort kap — nem néma', () => {
  const draft = LAP(KET());
  draft.blocks = draft.blocks.filter((b) => b.id !== 'prose');
  const sorok = diffPage(LAP(KET()), draft, 'en');
  assert.deepEqual(sorok.map((s) => [s.fajta, s.blokk, s.nyelv]), [['blokk-torolt', 'prose', 'en']]);
  assert.match(diffSorSzoveg(sorok[0]), /TÖRÖLT blokk \(solution-prose\)/);
});

test('a törölt KULCSOS elem a kulcsa szerint jelenik meg, és a többi elem NEM látszik változottnak', () => {
  const sorok = diffPage(LAP(KET()), LAP([KET()[1]]), 'hu');
  assert.deepEqual(sorok.map((s) => [s.fajta, s.mezo]), [['elem-torolt', 'props.items[k1]']]);
});

test('AC-14 azonos draft és publikált: üres lista; a szerző-nyom és a `publishAt` nem számít változásnak', () => {
  assert.deepEqual(diffPage(LAP(KET()), LAP(KET(), { updatedBy: 'mas', publishAt: null }), 'hu'), []);
});

test('a sorrend-változás és a dokumentum-szintű mező (`seo`) is sort kap', () => {
  const draft = LAP(KET(), { seo: seo('Új') });
  draft.blocks = [...draft.blocks].reverse();
  const sorok = diffPage(LAP(KET(), { seo: seo('Régi') }), draft, 'hu');
  assert.deepEqual(sorok.map((s) => [s.fajta, s.mezo]), [
    ['mezo', 'seo.title'],
    ['sorrend', 'blocks'],
  ]);
});

test('publikált változat nélküli lap: EGY „új lap" sor', () => {
  assert.deepEqual(diffPage(null, LAP(KET()), 'hu').map((s) => s.fajta), ['uj-lap']);
});

test('⚠ a kiemelés a KÜLÖNBSÉGET mutatja két hosszú, azonos elejű szövegben — nem a vágott elejüket', () => {
  // A tulajdonosi képernyőkép esete (2026-09-25): 80 karakteren túl volt az egyetlen eltérés.
  const eleje = 'Attól függ, hány ismétlődő kézi lépés van a terv és a gép között, és milyen formában ';
  const k = kiemeles(`${eleje}érkezik a rajz.`, `${eleje}jön a műhelyből a rajz.`);
  assert.equal(k.regi, 'érkezik');
  assert.equal(k.uj, 'jön a műhelyből');
  assert.equal(k.utotag, ' a rajz.');
  assert.ok(k.elotag.startsWith('…'), 'a hosszú közös eleje nincs rövidítve');
  assert.ok(k.elotag.endsWith('formában '), 'a kontextus nem a változás előtt áll');
  assert.match(k.elotag, /^…\S/, 'a kontextus szó közepén kezdődik');
  const kezd = eleje.lastIndexOf(k.elotag.slice(1));
  assert.match(eleje[kezd - 1] ?? ' ', /\s/, 'a kontextus első szava csonka');
});

test('a kiemelés szóhatárra igazodik, és a nem-szöveg értéket JSON-ként veti össze', () => {
  assert.deepEqual(kiemeles('a macska alszik', 'a macskák alszanak'), { elotag: 'a ', regi: 'macska alszik', uj: 'macskák alszanak', utotag: '' });
  assert.deepEqual(kiemeles(undefined, 'új'), { elotag: '', regi: '', uj: 'új', utotag: '' });
});

test('DIFF-PLACE-EN: the block part of a row place is translated with a translator, Hungarian pinned', () => {
  const sor = { fajta: 'mezo', lap: 'p', nyelv: 'hu', blokk: 'faq', mezo: 'props.a' } as never;
  assert.equal(diffSorHely(sor), '/p (hu) · blokk „faq" · a');
  // `a` has a field label in the block editor (`studio.fieldLabel.a`): the place says it in words
  assert.equal(diffSorHely(sor, (key, vars) => resolveCopy(key, vars ?? {}, 'en')), '/p (hu) · block “faq” · Answer');
  assert.equal(diffSorHely(sor, (key, vars) => resolveCopy(key, vars ?? {}, 'hu')), '/p (hu) · blokk „faq" · Válasz');
});

test('DIFF-FIELD-UNKNOWN: a leaf with no field label is „egy mező” in hu and en, never the raw segment', () => {
  const sor = { fajta: 'mezo', lap: 'p', nyelv: 'hu', blokk: 'faq', mezo: 'props.xyzzy' } as never;
  assert.equal(diffSorHely(sor, (key, vars) => resolveCopy(key, vars ?? {}, 'hu')), '/p (hu) · blokk „faq" · egy mező');
  assert.equal(diffSorHely(sor, (key, vars) => resolveCopy(key, vars ?? {}, 'en')), '/p (hu) · block “faq” · a field');
  assert.equal(diffSorHely(sor), '/p (hu) · blokk „faq" · xyzzy', 'without a translator today’s text stays');
});

test('DIFF-FIELD-WORDS: header, seo and list-item fields print no dots or brackets with the real translator, hu and en', () => {
  const at = (lang: 'hu' | 'en', mezo: string, blokk?: string) =>
    diffSorHely({ fajta: 'mezo', lap: 'p', nyelv: 'hu', ...(blokk ? { blokk } : {}), mezo } as never, (key, vars) => resolveCopy(key, vars ?? {}, lang));
  for (const lang of ['hu', 'en'] as const) {
    for (const mezo of ['header.title', 'header.lede', 'seo', 'seo.title', 'seo.description']) {
      const text = at(lang, mezo);
      assert.doesNotMatch(text.slice('/p (hu)'.length), /[.[\]]|header|seo\b/, `${lang} ${mezo}: ${text}`);
    }
    for (const mezo of ['rows[row-1].name', 'rows[row-1].what', 'items[k2].a', 'props.title']) {
      const text = at(lang, mezo, 'tab');
      assert.doesNotMatch(text.slice('/p (hu) · '.length).replace(/^[^·]*·/, ''), /[.[\]]/, `${lang} ${mezo}: ${text}`);
    }
  }
  assert.equal(at('hu', 'header.title'), '/p (hu) · cím');
  assert.equal(at('hu', 'header.lede'), '/p (hu) · bevezető');
  assert.equal(at('hu', 'seo'), '/p (hu) · keresőoptimalizálás');
  assert.equal(at('hu', 'seo.title'), '/p (hu) · keresőcím');
  assert.equal(at('hu', 'seo.description'), '/p (hu) · keresőleírás');
  assert.equal(at('hu', 'rows[row-1].name', 'tab'), '/p (hu) · blokk „tab" · Név (egy elem mezője)');
  // `what` has a field label too (`studio.fieldLabel.what`), so it is named by it
  assert.equal(vanCimke('what'), true);
  assert.equal(at('hu', 'rows[row-1].what', 'tab'), '/p (hu) · blokk „tab" · Mit csinál (egy elem mezője)');
  assert.match(at('en', 'rows[row-1].name', 'tab'), /^\/p \(hu\) · block “tab” · Name \(/);
  assert.equal(at('en', 'rows[row-1].xyzzy', 'tab').includes('xyzzy'), false);
});

test('DIFF-FIELD-AGENT: Claude’s exact text keeps the raw path', () => {
  const sor = { fajta: 'mezo', lap: 'p', nyelv: 'hu', blokk: 'tab', mezo: 'rows[row-1].name', regi: 'a', uj: 'b' } as never;
  assert.match(diffSorSzoveg(sor), /rows\[row-1\]\.name/);
  assert.match(diffSorSzoveg({ fajta: 'mezo', lap: 'p', nyelv: 'hu', mezo: 'header.title', regi: 'a', uj: 'b' } as never), /header\.title/);
});

test('DIFF-PLACE-ITEM: a bare list-item address is dropped from the place, a field under an item keeps its key', () => {
  const at = (mezo: string) => ({ fajta: 'elem-uj', lap: 'p', nyelv: 'hu', blokk: 'faq', mezo }) as never;
  assert.equal(diffSorHely(at('props.items[uj-elem]')), '/p (hu) · blokk „faq"');
  assert.equal(diffSorHely(at('items[uj-elem]')), '/p (hu) · blokk „faq"');
  assert.equal(diffSorHely(at('faq.items[k2]')), '/p (hu) · blokk „faq"');
  assert.equal(diffSorHely(at('items[k2].a')), '/p (hu) · blokk „faq" · items[k2].a');
  assert.equal(diffSorHely(at('props.title')), '/p (hu) · blokk „faq" · title');
  assert.match(diffSorSzoveg(at('items[k2]')), /items\[k2\]/, 'the agent door keeps the address');
});

test('the pane shows a new form field as its texts, not as raw JSON', () => {
  assert.equal(ertekSzoveg({ key: 'datum', fajta: 'datum', cimke: 'Mikorra kéri a felmérést?' }), 'datum · Mikorra kéri a felmérést?');
  assert.equal(ertekSzoveg({ key: 'r1', fajta: 'radio', cimke: 'Mikor?', kotelezo: true, opciok: ['Reggel', 'Este'] }), 'radio · Mikor? · Reggel, Este');
  assert.equal(ertekSzoveg('szöveg'), 'szöveg');
  assert.equal(ertekSzoveg(3), '3');
  assert.equal(ertekSzoveg(true), 'true', 'a changed flag on its own still shows');
  assert.equal(ertekSzoveg(undefined), '');
});

test('DIFF-FIELD-DOC-ONLY: a block prop named seo or constructor is not a document field', () => {
  const words = (mezo: string) => diffFieldWords(mezo)?.key;
  assert.equal(words('seo'), 'studio.actionBar.diffField.seo');
  assert.notEqual(words('props.seo'), 'studio.actionBar.diffField.seo');
  assert.equal(words('props.constructor'), 'studio.actionBar.diffField.unknown');
  assert.equal(words('constructor'), 'studio.actionBar.diffField.unknown');
});

// `studio-copy-tail` 2.3 (PL-6): a table row field is named by its column header, not by a generic label.

const TABLE_DOC = (columns: unknown, rows: Array<Record<string, string>>): PageDocument =>
  ({
    path: 'p',
    template: 'l2-solution',
    allow: ['content-table'],
    blocks: [{ id: 't', type: 'content-table', props: { label: 'L', ...(columns === undefined ? {} : { columns }), rows } }],
  }) as unknown as PageDocument;
const ROW = (over: Record<string, string> = {}) => ({ key: 'r1', name: 'N', what: 'W', ...over });
const placeOf = (columns: unknown, change: Record<string, string>, lang: 'hu' | 'en' = 'hu') => {
  const sorok = diffPage(TABLE_DOC(columns, [ROW()]), TABLE_DOC(columns, [ROW(change)]), 'hu');
  assert.equal(sorok.length, 1);
  return diffSorHely(sorok[0], (key, vars) => resolveCopy(key, vars ?? {}, lang));
};

test('PL-6 the helper names the column of `props.rows[r1].what` from the block’s own columns', () => {
  const block = { type: 'content-table', props: { columns: ['Szolgáltatás', ' Ár '] } };
  assert.equal(tableColumnLabel(block, 'props.rows[r1].what'), 'Ár');
  assert.equal(tableColumnLabel(block, 'rows[r1].what'), 'Ár');
  assert.equal(tableColumnLabel(block, 'props.rows[r1].name'), 'Szolgáltatás');
  assert.equal(tableColumnLabel(block, 'props.rows[r1].note'), undefined);
  assert.equal(tableColumnLabel({ type: 'solution-faq', props: { columns: ['a', 'b'] } }, 'props.rows[r1].what'), undefined);
});

test('PL-6 through diffPage the place line ends with the column header, hu and en', () => {
  const columns = ['Szolgáltatás', 'Ár'];
  const hu = placeOf(columns, { what: 'W2' });
  assert.ok(hu.endsWith('· Ár oszlop'), hu);
  assert.ok(!hu.includes('Mit csinál'), hu);
  assert.ok(placeOf(columns, { what: 'W2' }, 'en').endsWith('· Ár column'));
  assert.ok(placeOf(columns, { name: 'N2' }).endsWith('· Szolgáltatás oszlop'));
});

test('PL-6 an empty, missing or non-array columns is „egy mező” and never throws', () => {
  assert.ok(placeOf(['', ''], { what: 'W2' }).endsWith('· egy mező'));
  assert.ok(placeOf(undefined, { what: 'W2' }).endsWith('· egy mező'));
  assert.ok(placeOf('Szolgáltatás', { what: 'W2' }).endsWith('· egy mező'));
  assert.equal(tableColumnLabel({ type: 'content-table' }, 'props.rows[r1].what'), null);
});

test('PL-6 other table fields keep their label word, and a non-table field is unchanged', () => {
  const note = placeOf(['Szolgáltatás', 'Ár'], { note: 'új' });
  assert.ok(!note.includes('oszlop'), note);
  const sor = { fajta: 'mezo', lap: 'p', nyelv: 'hu', blokk: 'faq', mezo: 'props.a' } as never;
  assert.equal(diffSorHely(sor, (key, vars) => resolveCopy(key, vars ?? {}, 'hu')), '/p (hu) · blokk „faq" · Válasz');
});

test('PL-6 Claude’s own diff text keeps the raw path', () => {
  const sorok = diffPage(TABLE_DOC(['A', 'B'], [ROW()]), TABLE_DOC(['A', 'B'], [ROW({ what: 'W2' })]), 'hu');
  assert.equal(sorok[0].tableColumn, 'B');
  assert.ok(diffSorSzoveg(sorok[0]).includes('props.rows[r1].what'), diffSorSzoveg(sorok[0]));
});
