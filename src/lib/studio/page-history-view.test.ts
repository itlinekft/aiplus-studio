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
  restoreBlocked,
  restoreConfirmParts,
  versionActionLabel,
  versionStateKey,
  type VersionActionKey,
} from './page-history-view.ts';
import { resolveCopy } from '../copy-resolver.ts';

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

test('a row carries the badge kind, the action key and the author name, or null when it is not recorded', () => {
  const named = formatVersionRow(version({ kind: 'draft' }), 'Szerkesztő Anna', 'UTC');
  assert.equal(named.kind, 'draft');
  assert.equal(named.authorName, 'Szerkesztő Anna');
  assert.equal(named.action, 'actionPublished');
  assert.ok(!('message' in named), 'the raw commit message is not part of what the row prints');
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

test('the restore guard: each of the three conditions blocks alone, none does not', () => {
  const none = { unsaved: false, offerPending: false, storedDraft: false };
  assert.equal(restoreBlocked(none), false);
  assert.equal(restoreBlocked({ ...none, unsaved: true }), true);
  assert.equal(restoreBlocked({ ...none, offerPending: true }), true);
  assert.equal(restoreBlocked({ ...none, storedDraft: true }), true);
});

// ── studio-ui-gaps-minors 4.2: the „Művelet” column names the action in the person's words ─────────────────────────

/** The sentence a row shows for a commit message, in one UI language. */
const action = (message: string, lang: 'hu' | 'en' = 'hu'): string => resolveCopy(`studio.pageHistory.${versionActionLabel(message)}`, {}, lang);

// The REAL messages `lap-mentes.ts` writes (the closed list `commit-messages.test.ts` pins), with invented pages.
const REAL: readonly (readonly [string, VersionActionKey, string])[] = [
  ['studio: szolgaltatasok/teli-faultetes (hu) mentve a draftba', 'actionSaved', 'Mentve a piszkozatba'],
  ['studio: szolgaltatasok/teli-faultetes (hu) korábbi változat abc1234 a draftba', 'actionRestored', 'Korábbi változat visszaállítva a piszkozatba'],
  ['studio: draft KÖZZÉTÉVE — teli-faultetes (hu)', 'actionPublished', 'Közzétéve'],
  ['studio: draft KÖZZÉTÉVE és ÉLESÍTVE — teli-faultetes (hu, en)', 'actionPublishedLive', 'Közzétéve és élesítve'],
  ['studio: draft ELVETVE — teli-faultetes (hu)', 'actionDiscarded', 'Piszkozat elvetve'],
  ['studio: KÖTEGES elrejtes — teli-faultetes, rolunk', 'actionBatch', 'Több lap együtt módosítva'],
  ['studio: menü-kivétel (kampany-lap) — teli-faultetes, döntött: szerkeszto-1', 'actionMenuException', 'Menü-kivétel'],
  ['studio: menü-kivétel VISSZAVONVA — teli-faultetes', 'actionMenuExceptionUndone', 'Menü-kivétel visszavonva'],
];

test('each real commit message maps to its own sentence, and the raw message is never returned', () => {
  for (const [message, key, hu] of REAL) {
    assert.equal(versionActionLabel(message), key, message);
    assert.equal(action(message), hu, message);
    assert.notEqual(action(message), message);
    assert.ok(!action(message).includes('studio:'), message);
    assert.ok(action(message, 'en').length > 0 && action(message, 'en') !== hu, `${message}: the English catalogue has its own sentence`);
  }
  // Every key has one sentence of its own.
  assert.equal(new Set(REAL.map(([m]) => action(m))).size, REAL.length);
});

test('the longer KÖZZÉTÉVE és ÉLESÍTVE and the menu-exception undo are not read as their shorter neighbours', () => {
  assert.equal(action('studio: draft KÖZZÉTÉVE és ÉLESÍTVE — teli-faultetes (hu)'), 'Közzétéve és élesítve');
  assert.equal(action('studio: draft KÖZZÉTÉVE — teli-faultetes (hu)'), 'Közzétéve');
  assert.equal(action('studio: menü-kivétel VISSZAVONVA — teli-faultetes'), 'Menü-kivétel visszavonva');
});

test('a save or a restore that also healed the structure shows the same sentence as without the suffix', () => {
  const suffix = '; szerkezet igazítva: hero, cta';
  assert.equal(action(`studio: teli-faultetes (hu) mentve a draftba${suffix}`), 'Mentve a piszkozatba');
  assert.equal(action(`studio: teli-faultetes (en) korábbi változat 0f9e8d7 a draftba${suffix}`), 'Korábbi változat visszaállítva a piszkozatba');
});

test('a message outside the closed list is „Módosítás”, never the raw text', () => {
  for (const message of ['mai', 'm', '', 'oldal: élesítve (Studio, Indulás)', 'studio: lap ÁTNEVEZVE — a (hu)', 'Merge branch main', 'studio: teli-faultetes (hu) mentve']) {
    assert.equal(versionActionLabel(message), 'actionOther', message);
    assert.equal(action(message), 'Módosítás');
    assert.equal(action(message, 'en'), 'Change');
  }
});

// ── studio-ui-gaps-minors 6.6 (SM-4): the page lifecycle's messages, and the state badge of a hidden page ──────────

// The REAL message shapes `pages/lifecycle.ts` and `nyelvi-valtozat.ts` write, with invented pages.
const LIFECYCLE: readonly (readonly [string, VersionActionKey, string, string])[] = [
  ['studio: új lap rolunk/csapat (rolunk klónja, hu)', 'actionPageCreated', 'Lap létrehozva', 'Page created'],
  ['studio: új lap rolunk/csapat (rolunk klónja, hu, en)', 'actionPageCreated', 'Lap létrehozva', 'Page created'],
  ['studio: lap ARCHIVÁLVA — teli-faultetes (hu, en)', 'actionArchived', 'Archiválva', 'Archived'],
  ['studio: lap VISSZAÁLLÍTVA — teli-faultetes (hu), nem láthatóan', 'actionRestoredFromArchive', 'Visszaállítva az archívumból', 'Restored from the archive'],
  ['studio: nyelvi változat teli-faultetes (hu → en)', 'actionVariantCreated', 'Nyelvi változat létrehozva', 'Language variant created'],
  ['studio: nyelvi változat teli-faultetes (en), rolunk (en)', 'actionVariantCreated', 'Nyelvi változat létrehozva', 'Language variant created'],
];

test('SM-4 the page lifecycle messages have their own sentences: a page creation is not „Módosítás”', () => {
  for (const [message, key, hu, en] of LIFECYCLE) {
    assert.equal(versionActionLabel(message), key, message);
    assert.equal(action(message), hu, message);
    assert.equal(action(message, 'en'), en, message);
    assert.notEqual(action(message), 'Módosítás', message);
    assert.ok(!action(message).includes('studio:'), message);
  }
  // The archive restore is not the version restore, and neither is read as the other.
  assert.equal(action('studio: lap VISSZAÁLLÍTVA — a (hu), nem láthatóan'), 'Visszaállítva az archívumból');
  assert.equal(action('studio: a (hu) korábbi változat abc1234 a draftba'), 'Korábbi változat visszaállítva a piszkozatba');
  // The sentences of the whole column stay distinct.
  const all = [...REAL.map(([m]) => action(m)), ...new Set(LIFECYCLE.map(([m]) => action(m)))];
  assert.equal(new Set(all).size, all.length);
});

test('SM-4 the lifecycle patterns in the source are the messages `lifecycle.ts` writes', () => {
  const lifecycle = readFileSync(new URL('../pages/lifecycle.ts', import.meta.url), 'utf8');
  for (const start of ['`studio: lap ARCHIVÁLVA — ${page}', '`studio: lap VISSZAÁLLÍTVA — ${page}', '`studio: új lap ${spec.to}', '`studio: nyelvi változat ${spec.page}']) {
    assert.ok(lifecycle.includes(start), `lifecycle.ts no longer writes ${start}`);
  }
  const variants = readFileSync(new URL('./nyelvi-valtozat.ts', import.meta.url), 'utf8');
  assert.ok(variants.includes('`studio: nyelvi változat ${sorok.map('), 'nyelvi-valtozat.ts no longer writes the variant line');
});

test('SM-4 the state badge: a published version of a hidden or scheduled page says so, a draft never does', () => {
  const state = (kind: 'draft' | 'published', visibility: 'live' | 'hidden' | 'scheduled' | null | undefined, lang: 'hu' | 'en' = 'hu') =>
    resolveCopy(`studio.pageHistory.${versionStateKey(kind, visibility)}`, {}, lang);
  assert.equal(state('published', 'hidden'), 'publikált, rejtett');
  assert.equal(state('published', 'scheduled'), 'publikált, ütemezett');
  assert.equal(state('published', 'live'), 'publikált');
  // not read (an older row, a failed read): the plain word, nothing is claimed about the visitor
  assert.equal(state('published', null), 'publikált');
  assert.equal(state('published', undefined), 'publikált');
  for (const v of ['live', 'hidden', 'scheduled', null] as const) assert.equal(state('draft', v), 'piszkozat');
  assert.equal(state('published', 'hidden', 'en'), 'published, hidden');
  assert.equal(state('published', 'scheduled', 'en'), 'published, scheduled');

  // the row carries the key, from the visibility the list answer sends
  assert.equal(formatVersionRow(version(), 'Anna', 'UTC', 'hidden').state, 'badgePublishedHidden');
  assert.equal(formatVersionRow(version(), 'Anna', 'UTC').state, 'badgePublished');
  assert.equal(formatVersionRow(version({ kind: 'draft' }), 'Anna', 'UTC', 'hidden').state, 'badgeDraft');
});
