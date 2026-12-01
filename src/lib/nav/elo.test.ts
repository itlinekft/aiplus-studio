import assert from 'node:assert/strict';
import { test } from 'node:test';

import { menuEloSzuro } from './elo.ts';
import { menuFor, type NavDocument } from './nav-model.ts';

// SELFTEST — the live menu's filter. `site-search` task 6.3: a saved menu item to the search page was dropped from the
// live header, because the filter knew only published store pages.

test('EL-1 a public code route is live; the editor routes and an unknown path are not', async () => {
  const elo = await menuEloSzuro('hu', { entries: [] }, new Set());
  assert.equal(elo('/kereses'), true);
  assert.equal(elo('/studio/meghivo'), false);
  assert.equal(elo('/nincs-ilyen-lap'), false);
});

test('EL-2 a menu item to the search page renders as a link, not as planned', async () => {
  const doc: NavDocument = { entries: [{ href: '/kereses', label: 'Keresés', order: 1 }] };
  const elo = await menuEloSzuro('hu', doc, new Set());
  const item = menuFor(doc, 'nav', { elo }).find((i) => i.label === 'Keresés');
  assert.ok(item, JSON.stringify(menuFor(doc, 'nav', { elo })));
  assert.notEqual((item as { planned?: boolean }).planned, true, 'the search item is shown as planned (no link)');
});
