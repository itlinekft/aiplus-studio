import assert from 'node:assert/strict';
import { test } from 'node:test';

import { RESTORE_MAX_CHANGES, SNAPSHOT_NAME_MAX, type RestoreAnswer, type RestorePlanAnswer, type SiteChange } from './site-snapshot.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { formatServerTime } from './page-history-view.ts';
import { siteDocKind } from './site-snapshot.ts';
import { EMPTY_RESTORE_STATE, PLAN_SHOWN, VIEW_SNAPSHOT_NAME_MAX, documentLabel, documentLabelText, nextPlanState, planView } from './site-snapshot-view.ts';

// `studio-ui-gaps` 1.3 — the card's plan view and its state machine, on invented plans.

const change = (n: number): SiteChange => ({ key: `pages/oldal-${String(n).padStart(3, '0')}.hu.json`, kind: 'page', change: 'restore', layer: 'live' });

const SNAP = { id: '20261201-100000-abc1234', name: 'karácsony előtt', at: '2026-12-01T10:00:00.000Z', kind: 'manual' as const, oid: 'abc1234' };

function plan(planId: string, total: number, warning = 'Figyelem: a visszaállítás azonnal megváltoztatja az élő oldalt.'): RestorePlanAnswer {
  return {
    ok: true,
    phase: 'plan',
    planId,
    snapshot: SNAP,
    changes: Array.from({ length: total }, (_, i) => change(i + 1)),
    counts: { restore: total, addBack: 0, remove: 0, goesLive: 0, goesHidden: 0, byKind: { page: total } },
    warning,
    message: `Ez a terv: ${total} dokumentum változna. Még semmi nem íródott.`,
  };
}

test('a plan of 100 changes shows the first 20 and counts the other 80; the warning is whole', () => {
  const p = plan('plan-1', 100);
  const v = planView(p);
  assert.equal(PLAN_SHOWN, 20);
  assert.equal(v.shown.length, 20);
  assert.equal(v.rest, 80);
  assert.equal(v.shown[0]!.key, 'pages/oldal-001.hu.json');
  assert.equal(v.shown[19]!.key, 'pages/oldal-020.hu.json');
  assert.equal(v.warning, p.warning, 'the server’s sentence, verbatim');
  assert.equal(v.message, p.message);
  assert.equal(v.snapshotName, 'karácsony előtt');
});

test('a short plan lists everything and has no rest; the limit is a parameter', () => {
  assert.deepEqual([planView(plan('p', 3)).shown.length, planView(plan('p', 3)).rest], [3, 0]);
  const five = planView(plan('p', 12), 5);
  assert.deepEqual([five.shown.length, five.rest], [5, 7]);
});

test('a plan answer is stored with its plan id', () => {
  const next = nextPlanState(EMPTY_RESTORE_STATE, plan('plan-1', 3));
  assert.equal(next.planId, 'plan-1');
  assert.equal(next.plan?.planId, 'plan-1');
  assert.equal(next.stale, null);
});

test('a stale answer replaces the stored plan id with the fresh one and carries the stale sentence', () => {
  const first = nextPlanState(EMPTY_RESTORE_STATE, plan('plan-old', 3));
  const stale: RestoreAnswer = {
    ok: false,
    error: 'elavult-terv',
    message: 'A terv elavult, mert az oldal közben változott. Semmi nem íródott, itt az új terv.',
    plan: plan('plan-fresh', 4),
  };
  const next = nextPlanState(first, stale);
  assert.equal(next.planId, 'plan-fresh', 'the next confirm sends the fresh id');
  assert.equal(next.plan?.changes.length, 4);
  assert.equal(next.stale, stale.message);
  assert.equal(next.refusal, null);
  assert.equal(next.applied, null);
});

test('an applied answer names the before-restore snapshot and clears the plan', () => {
  const first = nextPlanState(EMPTY_RESTORE_STATE, plan('plan-1', 3));
  const applied: RestoreAnswer = {
    ok: true,
    phase: 'applied',
    snapshot: SNAP,
    counts: { restore: 2, addBack: 1, remove: 0 },
    changes: [],
    beforeRestore: { id: '20261201-110000-def5678', name: 'Visszaállítás előtt: karácsony előtt', at: '2026-12-01T11:00:00.000Z', kind: 'before-restore', oid: 'def5678' },
    message: 'Az oldal visszaállt.',
  };
  const next = nextPlanState(first, applied);
  assert.equal(next.plan, null);
  assert.equal(next.planId, null);
  assert.deepEqual(next.applied, { restore: 2, addBack: 1, remove: 0, beforeName: 'Visszaállítás előtt: karácsony előtt', message: 'Az oldal visszaállt.' });
});

test('a refusal keeps the plan and its id, and carries the server’s sentence', () => {
  const first = nextPlanState(EMPTY_RESTORE_STATE, plan('plan-1', 3));
  const refused: RestoreAnswer = { ok: false, error: 'snapshot_too_large', message: 'Ekkora visszaállítást az üzemeltető végez el.' };
  const next = nextPlanState(first, refused);
  assert.equal(next.planId, 'plan-1');
  assert.equal(next.plan, first.plan);
  assert.equal(next.refusal, 'Ekkora visszaállítást az üzemeltető végez el.');
  // a stale refusal WITHOUT a fresh plan is just a refusal: the old id stays and nothing is invented
  const noPlan = nextPlanState(first, { ok: false, error: 'elavult-terv', message: 'Elavult.' });
  assert.equal(noPlan.planId, 'plan-1');
  assert.equal(noPlan.refusal, 'Elavult.');
});

test('an unchanged answer carries the server’s sentence and no plan', () => {
  const next = nextPlanState(EMPTY_RESTORE_STATE, { ok: true, phase: 'unchanged', snapshot: SNAP, message: 'Az oldal most is olyan.' });
  assert.equal(next.unchanged, 'Az oldal most is olyan.');
  assert.equal(next.plan, null);
});

test('the view repeats the name limit of the server, and shows fewer changes than the server allows in one plan', () => {
  assert.equal(VIEW_SNAPSHOT_NAME_MAX, SNAPSHOT_NAME_MAX);
  assert.ok(PLAN_SHOWN < RESTORE_MAX_CHANGES);
});

// ── studio-ui-gaps-minors 4.4: the plan names documents in the person's words, and times are Budapest's ─────────────

/** A plan line's label for a content key, as the panel shows it; the kind is the server's own (`siteDocKind`). */
const label = (key: string, multiLocale: boolean, lang: 'hu' | 'en' = 'hu'): string => {
  const kind = siteDocKind(key);
  assert.ok(kind !== null, `${key} is in the snapshot scope`);
  return documentLabelText(documentLabel({ key, kind }, multiLocale), (k, vars) => resolveCopy(k, vars ?? {}, lang));
};

/** One key of every shape the snapshot scope holds (`SITE_SNAPSHOT_SCOPE`). */
const KEYS = [
  'nav.hu.json',
  'nav.en.json',
  'ceg.json',
  'oldal-keret.hu.json',
  'oldal-keret-draft.en.json',
  'sarokkartya.json',
  'sarokkartyak/akcio.hu.json',
  'media/hero-kert.jpg.json',
  'pages/landing.hu.json',
  'pages/rolunk__csapat.hu.json',
  'pages-draft/rolunk__csapat.en.json',
  'pages-archive/regi-lap.hu.json',
  'pages-archive/regi-lap.hu.draft.json',
  'articles/teli-faultetes.json',
  'articles-draft/teli-faultetes.json',
];

test('4.4 a plan line names the document in the person’s words, on a one-language site without a language', () => {
  assert.equal(label('nav.hu.json', false), 'a menü');
  assert.equal(label('ceg.json', false), 'a cég adatai');
  assert.equal(label('oldal-keret.hu.json', false), 'az oldalkeret');
  assert.equal(label('oldal-keret-draft.hu.json', false), 'az oldalkeret');
  assert.equal(label('sarokkartya.json', false), 'a sarokkártya');
  assert.equal(label('sarokkartyak/akcio.hu.json', false), 'a sarokkártya akcio');
  assert.equal(label('media/hero-kert.jpg.json', false), 'a kép hero-kert.jpg');
  assert.equal(label('pages/landing.hu.json', false), 'a főoldal');
  assert.equal(label('pages/rolunk__csapat.hu.json', false), 'a lap /rolunk/csapat');
  assert.equal(label('pages-archive/regi-lap.hu.draft.json', false), 'a lap /regi-lap');
  assert.equal(label('articles/teli-faultetes.json', false), 'a cikk teli-faultetes');
  assert.equal(label('nav.hu.json', false, 'en'), 'the menu');
});

test('4.4 on a site with more languages a per-language document carries its language; a shared one does not', () => {
  assert.equal(label('nav.hu.json', true), 'a menü (magyar)');
  assert.equal(label('nav.en.json', true), 'a menü (angol)');
  assert.equal(label('oldal-keret-draft.en.json', true), 'az oldalkeret (angol)');
  assert.equal(label('pages-draft/rolunk__csapat.en.json', true), 'a lap /rolunk/csapat (angol)');
  assert.equal(label('pages/landing.hu.json', true), 'a főoldal (magyar)');
  assert.equal(label('sarokkartyak/akcio.en.json', true), 'a sarokkártya akcio (angol)');
  assert.equal(label('nav.en.json', true, 'en'), 'the menu (English)');
  // Shared documents have no language; an image's own name is never split for one.
  assert.equal(label('ceg.json', true), 'a cég adatai');
  assert.equal(label('sarokkartya.json', true), 'a sarokkártya');
  assert.equal(label('media/hero-kert.jpg.json', true), 'a kép hero-kert.jpg');
  assert.equal(label('media/logo.ai.json', true), 'a kép logo.ai');
  assert.equal(label('articles/teli-faultetes.json', true), 'a cikk teli-faultetes');
});

test('4.4 no label shows a file name: no „.json”, no folder, no double underscore', () => {
  for (const key of KEYS) {
    for (const multi of [false, true]) {
      for (const lang of ['hu', 'en'] as const) {
        const text = label(key, multi, lang);
        assert.doesNotMatch(text, /\.json|__|pages|articles|media\/|sarokkartyak|nav\.|\{/, `${key} → ${text}`);
        assert.ok(text.length > 0);
      }
    }
  }
});

test('4.4 a server-side time is Budapest’s full date and time: 19:37 UTC shows 20:37 in winter, 21:37 in summer', () => {
  assert.equal(formatServerTime('2026-12-19T19:37:00Z'), '2026. 12. 19. 20:37');
  assert.equal(formatServerTime('2026-07-19T19:37:00.000Z'), '2026. 07. 19. 21:37');
  const created = resolveCopy('mcp.siteSnapshot.created', { name: 'este', at: formatServerTime('2026-12-19T19:37:00Z') }, 'hu');
  assert.match(created, /ideje 2026\. 12\. 19\. 20:37\./);
  assert.doesNotMatch(created, /T19:37|Z\b/);
});
