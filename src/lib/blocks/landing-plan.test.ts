import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { BlockInstance } from './block-model.ts';
import { LANDING_SURFACE, planLanding } from './landing-plan.ts';
import { L1_LANDING_ALLOW } from './templates.ts';

// SELFTEST — `landing-page-blocks` 2.1.
//
// ⚠ A MÉRCE A MIGRÁCIÓ ELŐTTI FŐOLDAL (`homeSections.ts` `defaultHomeOrder` + `homeSurface`,
// 2026-09-26, `dev` `40cf1ad`): a mai sorrenden két varrat áll — a `persona` ELŐTT (gép →
// ember) és az `about` ELŐTT (ember → gép).

const blk = (type: string, i: number): BlockInstance => ({ id: `b${i}`, type, props: {} });
const MAI_SORREND = [
  'landing-hero',
  'landing-metrics',
  'landing-evidence',
  'landing-workflow',
  'landing-persona',
  'landing-solutions',
  'landing-not-for-you',
  'landing-faq',
  'landing-about',
  'landing-contact',
];

test('2.1 a mai sorrend két varrata: a persona és az about előtt', () => {
  const { sections } = planLanding(MAI_SORREND.map(blk));
  const varratok = sections.filter((s) => s.seamBefore).map((s) => s.block.type);
  assert.deepEqual(varratok, ['landing-persona', 'landing-about']);
  assert.deepEqual(
    sections.map((s) => s.surface),
    ['machine', 'machine', 'machine', 'human', 'human', 'human', 'human', 'machine', 'machine'],
  );
});

test('2.1 a hero az első blokk — máshol DOB', () => {
  const csere = [...MAI_SORREND];
  [csere[0], csere[1]] = [csere[1], csere[0]];
  assert.throws(() => planLanding(csere.map(blk)), /első blokkja "landing-hero"/);
  assert.throws(() => planLanding([]), /\(nincs blokk\)/);
});

test('a page without any hero keeps its document order, the first block leading', () => {
  const alone = planLanding([blk('landing-contact', 0)]);
  assert.equal(alone.hero.type, 'landing-contact');
  assert.deepEqual(alone.sections, []);
  const two = planLanding(['landing-faq', 'landing-contact'].map(blk));
  assert.equal(two.hero.type, 'landing-faq');
  assert.deepEqual(two.sections.map((s) => s.block.type), ['landing-contact']);
});

test('2.1 két hero DOB, a második azonosítójával', () => {
  assert.throws(() => planLanding([...MAI_SORREND, 'landing-hero'].map(blk)), /második "landing-hero" blokkja: "b10"/);
});

test('2.1 minden engedett típusnak van felülete, és fölös bejegyzés nincs', () => {
  assert.deepEqual(Object.keys(LANDING_SURFACE).sort(), [...L1_LANDING_ALLOW].sort());
});
