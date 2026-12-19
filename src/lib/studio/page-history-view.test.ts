import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { HISTORY_DEFAULT_LIMIT, HISTORY_MAX_LIMIT, HISTORY_WINDOW, type PageVersion } from './page-history.ts';
import {
  VIEW_HISTORY_WINDOW,
  diffKindKey,
  formatLocalTime,
  formatVersionRow,
  hasOlder,
  restoreAnswerToSaveAnswer,
  restoreConfirmParts,
} from './page-history-view.ts';

// `studio-ui-gaps` 1.2 — the dialog's pure helpers, on invented data. The time zone is always passed in.

const version = (over: Partial<PageVersion> = {}): PageVersion => ({
  oid: 'abc1234',
  at: '2026-12-01T10:30:00Z',
  kind: 'published',
  message: 'studio: draft KÖZZÉTÉVE',
  ...over,
});

test('a row shows the local time of the injected zone: Budapest and UTC differ, and the machine zone never decides', () => {
  const budapest = formatVersionRow(version(), 'Szerkesztő Anna', 'Europe/Budapest');
  assert.equal(budapest.time, '2026. 12. 01. 11:30');
  const utc = formatVersionRow(version(), 'Szerkesztő Anna', 'UTC');
  assert.equal(utc.time, '2026. 12. 01. 10:30');
  // summer time: UTC+2, and midnight is 00, not 24
  assert.equal(formatLocalTime('2026-07-01T22:05:00Z', 'Europe/Budapest'), '2026. 07. 02. 00:05');
  assert.equal(formatLocalTime('2026-07-01T22:05:00Z', 'UTC'), '2026. 07. 01. 22:05');
});

test('a row carries the badge kind, the operation line and the author name, or null when it is not recorded', () => {
  const named = formatVersionRow(version({ kind: 'draft' }), 'Szerkesztő Anna', 'UTC');
  assert.equal(named.kind, 'draft');
  assert.equal(named.authorName, 'Szerkesztő Anna');
  assert.equal(named.message, 'studio: draft KÖZZÉTÉVE');
  assert.equal(formatVersionRow(version(), null, 'UTC').authorName, null);
  assert.equal(formatVersionRow(version(), undefined, 'UTC').authorName, null);
  assert.equal(formatVersionRow(version(), 'x', 'UTC').oid, 'abc1234');
});

test('an unparsable time stays as it came instead of throwing', () => {
  assert.equal(formatLocalTime('nem-ido', 'UTC'), 'nem-ido');
});

test('the view repeats the server’s history window, and hasOlder is false on the last window page', () => {
  assert.equal(VIEW_HISTORY_WINDOW, HISTORY_WINDOW, 'the client copy follows the server constant');
  // 100 / 10 → ten pages
  assert.equal(hasOlder(1, HISTORY_DEFAULT_LIMIT), true);
  assert.equal(hasOlder(9, HISTORY_DEFAULT_LIMIT), true);
  assert.equal(hasOlder(10, HISTORY_DEFAULT_LIMIT), false);
  // 100 / 30 → three pages (the server refuses page 4)
  assert.equal(hasOlder(2, HISTORY_MAX_LIMIT), true);
  assert.equal(hasOlder(3, HISTORY_MAX_LIMIT), false);
  // a limit above the window leaves one page
  assert.equal(hasOlder(1, 500), false);
});

test('the restore answer becomes a save answer: ok keeps the server message, a refusal keeps its sentence', () => {
  assert.deepEqual(restoreAnswerToSaveAnswer({ ok: true, message: 'A abc1234 változat lett a lap piszkozata.' }), {
    ok: true,
    uzenet: 'A abc1234 változat lett a lap piszkozata.',
  });
  assert.deepEqual(restoreAnswerToSaveAnswer({ ok: false, error: 'regi_valtozat_ervenytelen', message: 'Nem állítható vissza.' }), {
    ok: false,
    hiba: 'mentes_sikertelen',
    uzenet: 'Nem állítható vissza.',
  });
  // a conflict keeps the name the action bar's reload offer reads
  const conflict = restoreAnswerToSaveAnswer({ ok: false, error: 'draft_conflict', message: 'Közben változott.' });
  assert.equal(!conflict.ok && conflict.hiba, 'konfliktus');
  const denied = restoreAnswerToSaveAnswer({ ok: false, error: 'nincs_jogosultsag', message: 'Nincs jogod.' });
  assert.equal(!denied.ok && denied.hiba, 'nincs_jogosultsag');
});

test('the confirm shows the replaced-draft part only when today is a draft, and the language part only with more languages', () => {
  assert.deepEqual(restoreConfirmParts('draft', 1), { base: true, replacesDraft: true, otherLanguages: false });
  assert.deepEqual(restoreConfirmParts('published', 1), { base: true, replacesDraft: false, otherLanguages: false });
  assert.deepEqual(restoreConfirmParts(null, 1), { base: true, replacesDraft: false, otherLanguages: false });
  assert.deepEqual(restoreConfirmParts('published', 2), { base: true, replacesDraft: false, otherLanguages: true });
  assert.deepEqual(restoreConfirmParts('draft', 2), { base: true, replacesDraft: true, otherLanguages: true });
});

test('every difference kind has its own key, and the key is in the Hungarian and the English catalogue', () => {
  const kinds = ['uj-lap', 'blokk-uj', 'blokk-torolt', 'sorrend', 'elem-uj', 'elem-torolt', 'mezo'] as const;
  assert.equal(new Set(kinds.map(diffKindKey)).size, kinds.length);
  for (const lang of ['hu', 'en']) {
    const history = (JSON.parse(readFileSync(new URL(`../../../messages/mag/${lang}.json`, import.meta.url), 'utf8')) as {
      studio: { pageHistory: Record<string, string> };
    }).studio.pageHistory;
    for (const kind of kinds) assert.equal(typeof history[diffKindKey(kind)], 'string', `${lang}: ${diffKindKey(kind)}`);
  }
});
