import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// The sample page shows no technical value, so the browser spec (tests/e2e/studio-pane-width.spec.ts) cannot see this
// half of SSP-1: an uploaded image's address is one unbroken word and has to be allowed to break.
test('every technical value of the field tree may break', () => {
  const source = readFileSync(new URL('./lap-szerkeszto.tsx', import.meta.url), 'utf8');
  const spans = [...source.matchAll(/<span className="([^"]*)">\{n\.ertek\}<\/span>/g)];
  assert.equal(spans.length, 2);
  for (const [, classes] of spans) assert.match(classes, /\bbreak-all\b/);
});
