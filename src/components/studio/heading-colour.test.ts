import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const CSS = readFileSync(new URL('./heading-colour.css', import.meta.url), 'utf8');
const FRAME = readFileSync(new URL('./studio-hatter.tsx', import.meta.url), 'utf8');

// A tenant's unlayered `h1..h4 { color }` rule must not recolour the Studio's headings.
test('the Studio frame has an unlayered, element-beating rule that hands headings back to the layers', () => {
  const m = CSS.match(/\[data-studio-ui-lang\]\s*:is\(h1,\s*h2,\s*h3,\s*h4\)\s*\{([^}]*)\}/);
  assert.ok(m, 'heading rule missing in heading-colour.css');
  assert.match(m[1], /color:\s*revert-layer/);
  // The rule must stay outside any @layer, or it would lose to the tenant's unlayered rule again.
  const before = CSS.slice(0, m.index);
  const opens = (before.match(/@layer[^{]*\{/g) ?? []).length;
  assert.equal(opens, 0, 'the heading rule must not sit inside @layer');
});

test('every Studio page frame carries the attribute the rule keys on', () => {
  assert.match(FRAME, /data-studio-ui-lang=\{lang\}/);
  assert.match(FRAME, /import '\.\/heading-colour\.css'/);
});
