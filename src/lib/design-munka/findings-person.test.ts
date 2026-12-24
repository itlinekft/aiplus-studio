import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findingSummary } from './findings-person.ts';
import { FINDING_CAUSES, findingFromGate, type JobFinding } from './findings.ts';

const from = (kapu: string, uzenet: string, detail?: string[]) => findingFromGate({ kapu, uzenet }, detail ? { detail } : {});

const OVERFLOW = () => from('T5', '/kapcsolat @390: vízszintes túlcsordulás (576 px)');
const COLOUR = () => from('T6', 'Fooldal.dc.html 7. cta: a háttér #efe4d3 a terv #a84f2e helyett (Δ 0.404 > 0.05)');

const finding = (over: Partial<JobFinding>): JobFinding => ({
  gate: 'T8',
  message: 'invented line',
  page: null,
  section: null,
  file: null,
  cause: 'steps',
  detail: [],
  ...over,
});

test('FP-01 an overflow on a route and a section colour on a design page, in the person\'s terms', () => {
  assert.deepEqual(findingSummary([OVERFLOW(), COLOUR()]), [
    { where: 'route', path: '/kapcsolat', kind: 'overflow' },
    { where: 'design', kind: 'colour' },
  ]);
});

test('FP-02 a row carries no gate, message, file, section or detail', () => {
  const rows = findingSummary([OVERFLOW(), COLOUR(), from('T2', 'a típusellenőrzés elbukott', ['src/tenant/x.ts(1,1): error'])]);
  for (const row of rows) {
    for (const key of Object.keys(row)) assert.ok(['where', 'path', 'kind'].includes(key), key);
  }
  assert.doesNotMatch(JSON.stringify(rows), /T\d|\.dc\.html|#[0-9a-f]{6}|cta|src\//);
});

test('FP-03 a build finding names no page', () => {
  assert.deepEqual(findingSummary([from('T1', 'határon kívüli módosítás: src/lib/ceg.ts')]), [{ where: 'none', kind: 'steps' }]);
});

test('FP-04 findings of one place and kind merge, the order found is kept', () => {
  const rows = findingSummary([
    COLOUR(),
    OVERFLOW(),
    from('T6', 'Rolunk.dc.html 1. hero: a háttér #ffffff a terv #000000 helyett (Δ 0.9 > 0.05)'),
    OVERFLOW(),
    from('T5', '/arak @390: vízszintes túlcsordulás (400 px)'),
  ]);
  assert.deepEqual(rows, [
    { where: 'design', kind: 'colour' },
    { where: 'route', path: '/kapcsolat', kind: 'overflow' },
    { where: 'route', path: '/arak', kind: 'overflow' },
  ]);
});

test('FP-05 every other finding takes its cause, the render and comparison gates\' other lines too', () => {
  for (const cause of FINDING_CAUSES) assert.deepEqual(findingSummary([finding({ cause })]), [{ where: 'none', kind: cause }]);
  assert.deepEqual(findingSummary([from('T5', '/kapcsolat @390: HTTP 500')]), [{ where: 'route', path: '/kapcsolat', kind: 'steps' }]);
  assert.deepEqual(findingSummary([from('T6', 'Fooldal.dc.html 2. kartyak: magasság 900 px a terv 400 px-éhez (× 2.25, sáv 0.7–1.4)')]), [
    { where: 'design', kind: 'design' },
  ]);
  // the colour words count only on the comparison gate
  assert.deepEqual(findingSummary([finding({ gate: 'T7', cause: 'design', message: 'x: a háttér #000000 a terv #ffffff helyett' })]), [
    { where: 'none', kind: 'design' },
  ]);
});

test('FP-06 more than twenty findings are all summarised', () => {
  const many = Array.from({ length: 25 }, (_, i) => from('T5', `/lap-${i} @390: vízszintes túlcsordulás (500 px)`));
  assert.equal(findingSummary(many).length, 25);
});

test('FP-07 no finding, no row', () => {
  assert.deepEqual(findingSummary([]), []);
});
