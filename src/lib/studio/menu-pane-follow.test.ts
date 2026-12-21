import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import type { NavDocs } from '../nav/menu-ops.ts';
import {
  forgetDiscardedPlan,
  isDiscardedPlan,
  keepDiscardedPlan,
  keepSavedNote,
  menuFollow,
  menuUnsaved,
  planBanner,
  planParamKey,
  savedMenu,
  takeSavedNote,
} from './menu-pane-follow.ts';

const docs = (...labels: string[]): NavDocs => ({ hu: { entries: labels.map((label, order) => ({ label, href: `/${label}`, order })) } }) as unknown as NavDocs;
const before = docs('rolunk', 'teli-metszes');
const saved = docs('rolunk', 'kampany');

// q290, the rehearsal of 2026-12-07: edit_menu saved the plan; the tab kept it as unsaved, and „Elvetés" brought back
// the menu from before the save.
test('MPF-01 the plan saved through the connector: the tab takes the saved menu and says the plan is saved', () => {
  assert.deepEqual(menuFollow({ shown: saved, base: before, plan: saved, saved }), { kind: 'adopt', note: 'planSaved' });
});

test('MPF-02 a view or a plan nobody touched takes the menu somebody else saved', () => {
  assert.deepEqual(menuFollow({ shown: before, base: before, plan: null, saved }), { kind: 'adopt', note: 'changedElsewhere' });
  assert.deepEqual(menuFollow({ shown: docs('rolunk'), base: before, plan: docs('rolunk'), saved }), { kind: 'adopt', note: 'changedElsewhere' });
  assert.deepEqual(menuFollow({ shown: before, base: before, plan: saved, saved }), { kind: 'adopt', note: 'planSaved' }, 'discarded, then saved by Claude');
});

test('MPF-03 hand edits are kept: the tab neither drops them nor moves its save anchor', () => {
  assert.deepEqual(menuFollow({ shown: docs('sajat'), base: before, plan: null, saved }), { kind: 'keep', note: 'changedKeptEdits' });
});

test('MPF-04 a store write that left the menu alone only moves the anchor; key order is not a change', () => {
  assert.deepEqual(menuFollow({ shown: docs('sajat'), base: before, plan: null, saved: before }), { kind: 'same' });
  const reordered = { hu: { entries: before.hu!.entries.map((e) => Object.fromEntries(Object.entries(e).reverse())) } } as unknown as NavDocs;
  assert.deepEqual(menuFollow({ shown: before, base: before, plan: null, saved: reordered }), { kind: 'same' });
});

test('MPF-05 each note has its sentence in both catalogues, and the tab follows the head and re-reads on discard', () => {
  const root = join(import.meta.dirname, '..', '..', '..');
  for (const lang of ['hu', 'en']) {
    const nav = (JSON.parse(readFileSync(join(root, 'messages', 'mag', `${lang}.json`), 'utf8')) as { studio: { navEditor: Record<string, string> } }).studio.navEditor;
    for (const note of ['planSaved', 'changedElsewhere', 'changedKeptEdits', 'planDiscarded']) assert.ok(nav[note], `${lang} ${note}`);
  }
  const tab = readFileSync(join(root, 'src', 'components', 'studio', 'nav-szerkeszto.tsx'), 'utf8');
  assert.match(tab, /headWatch\(/);
  assert.match(tab, /menuStateAction/);
  assert.doesNotMatch(tab, /setDocs\(kezdeti\)/, '„Elvetés" must not go back to the menu the page was opened with');
});

// q354, 2026-12-08: „A menü mentve.” stood beside the unsaved badge, the save button enabled. The tab compared the form
// with the menu from before the save and left that to a reload.
test('MPF-06 after the save answer the form is not unsaved, with no reload and in any key order', () => {
  const next = savedMenu(saved, 'new-head', { oid: 'old-head' });
  assert.deepEqual(next, { docs: saved, verzio: { oid: 'new-head' } });
  assert.equal(menuUnsaved(saved, next.docs), false);
  assert.equal(menuUnsaved(docs('sajat'), next.docs), true, 'an edit typed during the save stays unsaved');
  const reordered = { hu: { entries: saved.hu!.entries.map((e) => Object.fromEntries(Object.entries(e).reverse())) } } as unknown as NavDocs;
  assert.equal(menuUnsaved(saved, reordered), false);
  assert.deepEqual(savedMenu(saved, undefined, { oid: 'old-head' }).verzio, { oid: 'old-head' });
});

test('MPF-07 the tab takes the saved state from the save answer', () => {
  const tab = readFileSync(join(import.meta.dirname, '..', '..', 'components', 'studio', 'nav-szerkeszto.tsx'), 'utf8');
  assert.match(tab, /savedMenu\(/);
  assert.match(tab, /const mentetlen = menuUnsaved\(docs, stored\.docs\)/);
});

test('MPF-08 the save\'s confirmation survives the reload and shows once', () => {
  const kept = new Map<string, string>();
  const store = () => ({
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
  keepSavedNote(store, 'A menü mentve.');
  assert.equal(takeSavedNote(store), 'A menü mentve.');
  assert.equal(takeSavedNote(store), null);
  // storage refused (private mode, a sandboxed pane): no throw, no sentence
  const refused = () => {
    throw new Error('denied');
  };
  assert.doesNotThrow(() => keepSavedNote(refused, 'x'));
  assert.equal(takeSavedNote(refused), null);

  const source = readFileSync(join(import.meta.dirname, '..', '..', 'components', 'studio', 'nav-szerkeszto.tsx'), 'utf8');
  assert.ok(source.indexOf('keepSavedNote(') < source.indexOf('ujratoltesTervNelkul();'), 'the note is kept before the reload');
  assert.match(source, /takeSavedNote\(/);
  assert.match(source, /\{VAN_ANGOL && <span>\{t\('studio\.navEditor\.headerEn'\)\}<\/span>\}/, 'EN header column is hidden on single-locale sites');
});

test('MPF-09 the plan banner: none when hidden or without a plan, saved for a no-op plan, else prepared', () => {
  assert.equal(planBanner({ shown: false, plan: saved, stored: before }), null);
  assert.equal(planBanner({ shown: true, plan: null, stored: before }), null);
  assert.equal(planBanner({ shown: true, plan: saved, stored: saved }), 'planSaved');
  const reordered = { hu: { entries: saved.hu!.entries.map((e) => Object.fromEntries(Object.entries(e).reverse())) } } as unknown as NavDocs;
  assert.equal(planBanner({ shown: true, plan: reordered, stored: saved }), 'planSaved', 'key order is not a change');
  assert.equal(planBanner({ shown: true, plan: saved, stored: before }), 'prepared');
});

test('MPF-10 a discarded plan is remembered by its link value until another plan opens', () => {
  const kept = new Map<string, string>();
  const store = () => ({
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
  assert.equal(isDiscardedPlan(store, 'plan-a'), false);
  keepDiscardedPlan(store, 'plan-a');
  assert.equal(isDiscardedPlan(store, 'plan-a'), true);
  assert.equal(isDiscardedPlan(store, 'plan-b'), false);
  forgetDiscardedPlan(store);
  assert.equal(isDiscardedPlan(store, 'plan-a'), false);

  assert.equal(planParamKey('plan-a'), planParamKey('plan-a'));
  assert.notEqual(planParamKey('plan-a'), planParamKey('plan-b'));
  assert.match(planParamKey('plan-a'), /^[0-9a-f]{8}$/);

  const refused = () => {
    throw new Error('denied');
  };
  assert.doesNotThrow(() => keepDiscardedPlan(refused, 'plan-a'));
  assert.doesNotThrow(() => forgetDiscardedPlan(refused));
  assert.equal(isDiscardedPlan(refused, 'plan-a'), false);
});

test('MPF-11 the tab clears the plan banner and link on discard and save', () => {
  const tab = readFileSync(join(import.meta.dirname, '..', '..', 'components', 'studio', 'nav-szerkeszto.tsx'), 'utf8').replace(/\r\n/g, '\n');
  /** The source from `start` to the first `end` after it. */
  const block = (start: string, end: string): string => {
    const from = tab.indexOf(start);
    const to = tab.indexOf(end, from);
    assert.ok(from >= 0 && to > from, start);
    return tab.slice(from, to);
  };

  const discard = block('const discard = async', '\n  };');
  for (const call of ['setPlanShown(false)', 'dropPlanParam()', 'keepDiscardedPlan(', "t('studio.navEditor.planDiscarded')"]) {
    assert.ok(discard.includes(call), `discard: ${call}`);
  }

  const afterSave = block('if (answer.ok) {', 'return answer;');
  for (const call of ['setPlanShown(false)', 'dropPlanParam();']) assert.ok(afterSave.includes(call), `save: ${call}`);

  const reload = block('function ujratoltesTervNelkul', '\n}');
  assert.match(reload, /location\.replace\(/);
  assert.doesNotMatch(reload, /location\.reload\(/);
  assert.match(block('function dropPlanParam', '\n}'), /history\.replaceState\(/);

  assert.match(tab, /planBanner\(\{/);
  assert.match(tab, /data-menu-plan-state="planSaved"/);
  assert.match(block('useEffect(() => {\n    if (planParam === null)', '[planParam]'), /isDiscardedPlan\(/);
});

test('PB-4 dropPlanParam hands Next a null state, so the router URL drops menuTerv too', () => {
  const src = readFileSync(new URL('../../components/studio/nav-szerkeszto.tsx', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('function dropPlanParam()'), src.indexOf('function dropPlanParam()') + 900);
  assert.match(fn, /window\.history\.replaceState\(null, '', uj\)/);
  assert.doesNotMatch(fn, /replaceState\(window\.history\.state/);
});
