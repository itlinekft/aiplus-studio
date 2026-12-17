import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const CSS = readFileSync(new URL('./studio-scroll.css', import.meta.url), 'utf8');
const FRAME = readFileSync(new URL('./studio-hatter.tsx', import.meta.url), 'utf8');

test('the Studio page keeps its scrollbar room, so the preview column never changes width', () => {
  assert.match(FRAME, /import '\.\/studio-scroll\.css'/);
  assert.match(CSS, /html:has\(\[data-studio-tema\], \[data-studio-look\], \[data-studio-ui-lang\]\)\s*\{\s*scrollbar-gutter:\s*stable;/);
});
