/**
 * studio-i18n-en 2.2 / design D8: the panels that render tenant values (page titles, menu labels, file names) wrap
 * them in an element marked `data-user-content`, so the English walk skips them instead of flagging the tenant's own
 * Hungarian text. This pins that the marker stays on those panels.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const PANELS: Record<string, number> = {
  'tartalom-jegyzek.tsx': 2,
  'archivum-lista.tsx': 1,
  'cikk-nezet.tsx': 1,
  'lap-keszlet-panel.tsx': 2,
};

for (const [file, min] of Object.entries(PANELS)) {
  test(`${file} marks the tenant values it renders with data-user-content`, () => {
    const src = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    const n = src.split('data-user-content').length - 1;
    assert.ok(n >= min, `${file}: ${n} marker(s), expected at least ${min}`);
  });
}
