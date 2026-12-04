import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { scheduleSuggestion } from './schedule-suggestion.ts';
import { dialogStartWall, isoToBudapestWall } from './schedule-time-format.ts';

const NOW = new Date('2026-12-01T10:00:00Z');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

test('SS-01 accepts a future ISO time with an offset and returns it as UTC', () => {
  assert.equal(scheduleSuggestion('2026-12-02T09:00:00+01:00', NOW), '2026-12-02T08:00:00.000Z');
});
test('SS-02 repairs an unencoded + offset that arrived as a space', () => {
  assert.equal(scheduleSuggestion('2026-12-02T09:00:00 01:00', NOW), '2026-12-02T08:00:00.000Z');
});
test('SS-03 ignores absent, empty, zoneless, past and too-far times', () => {
  for (const bad of [null, undefined, '', '2026-12-02T09:00', 'tomorrow', '2026-11-30T09:00:00Z', '2030-01-01T09:00:00Z']) {
    assert.equal(scheduleSuggestion(bad, NOW), null);
  }
});

test('SS-04 the scheduled time wins, then the suggestion, then tomorrow at the current time', () => {
  assert.equal(dialogStartWall('2026-12-05T08:00:00.000Z', '2026-12-02T08:00:00.000Z', NOW), isoToBudapestWall('2026-12-05T08:00:00.000Z'));
  assert.equal(dialogStartWall(null, '2026-12-02T08:00:00.000Z', NOW), isoToBudapestWall('2026-12-02T08:00:00.000Z'));
  assert.equal(dialogStartWall(null, null, NOW), isoToBudapestWall('2026-12-02T10:00:00.000Z'));
});

/**
 * SS-05 — opening with a suggestion writes nothing; the dialog's confirm („Időzítés”, `idozit`) is the only write path.
 * The pane is a client component with no test renderer here, so the flow is pinned in the source: the planned time is
 * read in the Studio page, handed down as a prop, and used in exactly one place, the dialog's start value.
 */
test('SS-05 the planned time only fills the dialog: it reaches no write, and opening the dialog only sets state', () => {
  const src = (p: string) => readFileSync(join(ROOT, p), 'utf8');
  const lines = (p: string, re: RegExp) => src(p).split('\n').filter((l) => re.test(l)).map((l) => l.trim());

  // The page reads `?idopont=` only through the checking function, only as a prop value.
  const page = lines('src/app/[locale]/(studio)/studio/page.tsx', /scheduleSuggestion\(|idopontAjanlat/);
  assert.ok(page.length >= 1 && page.every((l) => l === "idopontAjanlat={scheduleSuggestion(egyErtek('idopont'))}"), page.join('\n'));

  // The page editor and the article view only pass it on.
  for (const p of ['src/components/studio/lap-szerkeszto.tsx', 'src/components/studio/cikk-nezet.tsx']) {
    const l = lines(p, /idopontAjanlat/).filter((x) => !x.startsWith('/**') && !x.startsWith('*'));
    assert.ok(l.every((x) => /^idopontAjanlat\?: string \| null;$|idopontAjanlat = null,|^idopontAjanlat=\{idopontAjanlat\}$/.test(x)), `${p}\n${l.join('\n')}`);
  }

  // The action bar uses it once: the dialog's start value, set by the opener, which touches state only.
  const sav = src('src/components/studio/muvelet-sav.tsx');
  const uses = sav.split('\n').filter((l) => /idopontAjanlat/.test(l) && !/^\s*(\/\*\*|\*)/.test(l)).map((l) => l.trim());
  assert.deepEqual(uses.filter((l) => !/^idopontAjanlat\?: string \| null;$|^idopontAjanlat = null,$/.test(l)), ['setIdoMezo(dialogStartWall(utemezettIdo, idopontAjanlat));']);
  const opener = /const idozitesNyit = \(\) => \{([\s\S]*?)\n {2}\};/.exec(sav);
  assert.ok(opener, 'the dialog opener is found');
  const calls = [...opener![1]!.matchAll(/([A-Za-z_$][\w$]*)\(/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(calls)].sort(), ['dialogStartWall', 'setIdoMezo', 'setNyitott'], opener![1]);

  // The checking function itself does no I/O: its only import is the pure time rules.
  const imports = lines('src/lib/pages/schedule-suggestion.ts', /^import /);
  assert.deepEqual(imports, ["import { normaliseScheduleTime } from './schedule-time.ts';"]);
});
