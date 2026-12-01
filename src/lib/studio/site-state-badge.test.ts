import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SITE_STATE_BADGE } from './site-state-badge.ts';

// `studio-agent-view-light` 6.1 — the spec's two site-card scenarios.

test('BADGE-01: a site under construction shows „Épül” as a warning', () => {
  assert.deepEqual(SITE_STATE_BADGE.epul, {
    text: 'Épül',
    kind: 'figyelem',
    explanation: 'A látogatók még az „Épül” oldalt látják.',
  });
});

test('BADGE-02: a live site shows „Él” as ok', () => {
  assert.deepEqual(SITE_STATE_BADGE.elo, { text: 'Él', kind: 'ok', explanation: 'A látogatók az oldalt látják.' });
});
