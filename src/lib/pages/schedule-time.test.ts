import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PageOpError } from './lifecycle.ts';
import { MAX_AHEAD_DAYS, ScheduleTimeError, formatScheduleTime, formatScheduleTimeNeutral, normaliseScheduleTime } from './schedule-time.ts';

// SELFTEST — `scheduled-publish` D2. Invented times only.
const NOW = new Date('2026-12-01T08:00:00.000Z');

const code = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof ScheduleTimeError && e instanceof PageOpError);
    return e.code;
  }
  return 'no error';
};

test('D2 a time with an offset is stored as UTC, seconds dropped', () => {
  assert.equal(normaliseScheduleTime('2026-12-02T09:30:45+01:00', NOW), '2026-12-02T08:30:00.000Z');
  assert.equal(normaliseScheduleTime('2026-12-02T08:30Z', NOW), '2026-12-02T08:30:00.000Z');
});

test('D2 a bare local time is refused: the zone would be guessed', () => {
  assert.equal(code(() => normaliseScheduleTime('2026-12-02T09:30', NOW)), 'rossz_argumentum');
  assert.equal(code(() => normaliseScheduleTime('holnap 9', NOW)), 'rossz_argumentum');
});

test('D2 the past and under a minute ahead are idopont_mult', () => {
  assert.equal(code(() => normaliseScheduleTime('2026-12-01T07:59:00Z', NOW)), 'idopont_mult');
  assert.equal(code(() => normaliseScheduleTime('2026-12-01T08:00:30Z', NOW)), 'idopont_mult');
  assert.equal(normaliseScheduleTime('2026-12-01T08:01:00Z', NOW), '2026-12-01T08:01:00.000Z');
});

test('D2 more than the limit ahead is idopont_tul_messze', () => {
  const far = new Date(NOW.getTime() + (MAX_AHEAD_DAYS + 1) * 86_400_000).toISOString();
  assert.equal(code(() => normaliseScheduleTime(far, NOW)), 'idopont_tul_messze');
  const edge = new Date(NOW.getTime() + MAX_AHEAD_DAYS * 86_400_000).toISOString();
  assert.equal(normaliseScheduleTime(edge, NOW), edge);
});

test('D2 the person reads Budapest time with the zone named (winter: UTC+1)', () => {
  const hu = formatScheduleTime('2026-12-02T08:30:00.000Z', 'hu');
  assert.match(hu, /09:30/);
  assert.match(hu, /budapesti idő/);
  assert.match(formatScheduleTime('2026-07-02T07:30:00.000Z', 'en'), /09:30.*Budapest time/);
});

test('D2 the neutral form is digits with the zone named, both seasons', () => {
  assert.equal(formatScheduleTimeNeutral('2026-12-02T08:30:00.000Z'), '2026-12-02 09:30 (Europe/Budapest)');
  assert.equal(formatScheduleTimeNeutral('2026-07-02T22:05:00.000Z'), '2026-07-03 00:05 (Europe/Budapest)');
});

test('D2 a Budapest wall time from the pane field gets its own offset, winter and summer, whatever the browser zone', async () => {
  const { budapestWallToIso, isoToBudapestWall } = await import('./schedule-time.ts');
  assert.equal(budapestWallToIso('2026-12-02T09:30'), '2026-12-02T09:30:00+01:00');
  assert.equal(budapestWallToIso('2026-07-02T09:30'), '2026-07-02T09:30:00+02:00');
  assert.equal(budapestWallToIso('2026-12-02 09:30'), null);
  assert.equal(isoToBudapestWall('2026-12-02T08:30:00.000Z'), '2026-12-02T09:30');
  // the round trip through the stored UTC value
  const iso = budapestWallToIso('2026-07-02T09:30')!;
  assert.equal(isoToBudapestWall(new Date(iso).toISOString()), '2026-07-02T09:30');
});
