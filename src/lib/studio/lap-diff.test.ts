import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import { diffPage, diffSorHely, diffSorSzoveg, ertekSzoveg, kiemeles } from './lap-diff.ts';
import { resolveCopy } from '../copy-resolver.ts';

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
  assert.equal(diffSorHely(sor, (key, vars) => resolveCopy(key, vars ?? {}, 'en')), '/p (hu) · block “faq” · a');
  assert.equal(diffSorHely(sor, (key, vars) => resolveCopy(key, vars ?? {}, 'hu')), '/p (hu) · blokk „faq" · a');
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
