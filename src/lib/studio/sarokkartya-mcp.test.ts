import assert from 'node:assert/strict';
import { test } from 'node:test';

import { setPageCornerCardValasz } from './sarokkartya-mcp.ts';
import { STUDIO_TOOLS } from './tool-katalogus.ts';

// SELFTEST — `sarokkartya` 4.3: a válasz-alak és a katalógus-sorok.

test('SK-4.3 siker → draft, nem élő, a MÁSIK nyelvre külön hívás', () => {
  const v = setPageCornerCardValasz({ ok: true, path: 'termekek/erp', locale: 'hu', valasztas: { kulcs: 'excel' }, megjelenik: 'excel' });
  assert.equal(v.savedTo, 'draft');
  assert.equal(v.pendingPublish, true);
  assert.equal(v.live, false);
  assert.match(String(v.nextStep), /MÁSIK nyelvre/);
});

test('SK-4.3 ismeretlen kártya → a lista marad, és a lépés a list_corner_cards-ra mutat', () => {
  const v = setPageCornerCardValasz({ ok: false, error: 'ismeretlen_kartya', message: 'x', kartyak: ['excel', 'none', 'default'] });
  assert.deepEqual(v.kartyak, ['excel', 'none', 'default']);
  assert.equal('savedTo' in v, false);
  assert.match(String(v.nextStep), /list_corner_cards/);
});

test('SK-4.3 katalógus: a lista olvasó, a beállító író és nem destruktív', () => {
  const lista = STUDIO_TOOLS.find((t) => t.name === 'list_corner_cards');
  const beallit = STUDIO_TOOLS.find((t) => t.name === 'set_page_corner_card');
  assert.equal(lista?.annotations.readOnlyHint, true);
  assert.equal(beallit?.annotations.readOnlyHint, false);
  assert.equal(beallit?.annotations.destructiveHint, false);
});
