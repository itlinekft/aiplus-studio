/**
 * The Cowork side pane opens the agent view's overview, not the full view's tabs (memory `pane-opens-agent-view`).
 * A person-step panel mounted only in the full view's `panelek` is invisible in the pane. Rendering the page needs a
 * live store, so these assertions read the page's source and check the overview branch itself.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const page = readFileSync(fileURLToPath(new URL('../../app/[locale]/(studio)/studio/page.tsx', import.meta.url)), 'utf8');

/** The overview branch: from its `data-studio-attekintes` root to the page-list card that closes it. */
function overview(): string {
  const start = page.indexOf('<div data-studio-attekintes="1">');
  assert.ok(start >= 0, 'the agent overview root is in page.tsx');
  const end = page.indexOf('{lapValaszto}', start);
  assert.ok(end > start, 'the overview ends with the page list');
  return page.slice(start, end);
}

test('AOP-01: the agent overview mounts the Search Console panel, streamed under Suspense', () => {
  const o = overview();
  assert.match(o, /<Suspense fallback=\{[^\n]*studio\.home\.searchConsoleReading[^\n]*\}>\s*<KeresoKonzolPanel \/>\s*<\/Suspense>/);
});

test('AOP-02: every person-step panel of the full view\'s „Indulás” tab is in the agent overview too', () => {
  const o = overview();
  for (const panel of ['IndulasPanel', 'KinezetPanel', 'MarkaPanel', 'KeresoKonzolPanel', 'MeresPanel']) {
    assert.match(o, new RegExp(`<${panel}[\\s/]`), panel);
  }
});
