import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

// Every Studio link an agent is given, or told to build, opens the agent view. Measured 2026-11-19 (a Windows test machine, own-line
// demo): Claude built `/studio?cikk=<szlug>` from the tool description, the side pane had just signed in (no agent
// cookie), and the article opened in the full view with every tab. The Cowork pane only ever shows the agent view.
const GYOKER = join(import.meta.dirname, '..', '..', '..');
const FAJLOK = [
  'src/lib/ai-keszultseg/pontozas.ts',
  'src/lib/studio/keret-mcp.ts',
  // The „Indulás” and frame tab links of the go-live tool and the computed next step are built here.
  'src/lib/studio/studio-url.ts',
  'src/lib/studio/szemely-eles.ts',
  'src/lib/studio/ceg-beallitas.ts',
];

for (const fajl of FAJLOK) {
  test(`AGENT-LINK ${fajl}: every /studio? link carries mod=agent`, () => {
    const forras = readFileSync(join(GYOKER, fajl), 'utf8');
    const linkek = forras.match(/\/studio\?[^\s`'")]*/g) ?? [];
    assert.ok(linkek.length > 0, `AGENT-LINK-HIANY ${fajl}: no /studio? link found — the test would measure nothing`);
    for (const l of linkek) assert.match(l, /mod=agent/, `AGENT-LINK ${fajl}: ${l} opens the full view in the Cowork pane`);
  });
}

// studio-i18n-en D6: the tool descriptions, the instructions and the nextStep sentences live in the catalogue's `mcp`
// namespace now, so the links an agent is told to build are read there, in both languages.
for (const nyelv of ['hu', 'en']) {
  test(`AGENT-LINK messages/mag/${nyelv}.json mcp: every /studio? link carries mod=agent`, () => {
    const nyers = JSON.stringify((JSON.parse(readFileSync(join(GYOKER, 'messages', 'mag', `${nyelv}.json`), 'utf8')) as { mcp: unknown }).mcp);
    // The ICU escapes undone (`'<'szlug>` is `<szlug>` in the text the agent reads).
    const mcp = nyers.replace(/'([{}<]+)'/g, '$1').replace(/''/g, "'");
    const linkek = mcp.match(/\/studio\?[^\s`'")\\]*/g) ?? [];
    assert.ok(linkek.length > 0, `AGENT-LINK-HIANY ${nyelv}.json mcp: no /studio? link found — the test would measure nothing`);
    for (const l of linkek) assert.match(l, /mod=agent/, `AGENT-LINK ${nyelv}.json mcp: ${l} opens the full view in the Cowork pane`);
  });
}
