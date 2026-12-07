import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import type { NavDocs } from '../nav/menu-ops.ts';
import { menuFollow } from './menu-pane-follow.ts';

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
    for (const note of ['planSaved', 'changedElsewhere', 'changedKeptEdits']) assert.ok(nav[note], `${lang} ${note}`);
  }
  const tab = readFileSync(join(root, 'src', 'components', 'studio', 'nav-szerkeszto.tsx'), 'utf8');
  assert.match(tab, /headWatch\(/);
  assert.match(tab, /menuStateAction/);
  assert.doesNotMatch(tab, /setDocs\(kezdeti\)/, '„Elvetés" must not go back to the menu the page was opened with');
});
