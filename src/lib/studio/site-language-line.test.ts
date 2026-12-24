/**
 * `site-second-language-guided` 6.2: the overview's line, in hu and en.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { siteLanguageLine } from './site-language-line.ts';

const state = (notice: 'prepared' | 'incomplete' | 'unreadable') => ({ locale: 'en' as const, notice });

test('SLG-LINE each state has a readable sentence in both languages, the prepared one with the hosting line\'s step', () => {
  for (const lang of ['hu', 'en'] as const) {
    for (const notice of ['prepared', 'incomplete', 'unreadable'] as const) {
      for (const ownLine of [true, false]) {
        const line = siteLanguageLine(state(notice), ownLine, lang);
        assert.equal(line.kind, notice === 'prepared' ? 'ok' : 'figyelem');
        assert.equal(line.badge, lang === 'hu' ? 'angol' : 'English');
        // no raw key, placeholder, path or file
        assert.doesNotMatch(`${line.badge} ${line.text}`, /\[|[{}]|studio\.|\.json|\.ts\b|pages\//, line.text);
      }
    }
    assert.match(siteLanguageLine(state('prepared'), true, lang).text, /Claude Code|Code/);
    assert.match(siteLanguageLine(state('prepared'), false, lang).text, lang === 'hu' ? /üzemeltetőjének/ : /operator/);
  }
});

test('SLG-LINE the card shows the lines with its own classes and no button, and the overview passes them', () => {
  const card = readFileSync(new URL('../../components/studio/agent-attekintes-fej.tsx', import.meta.url), 'utf8');
  assert.match(card, /<span className="studio-jelveny" data-jelveny=\{line\.kind\}>/);
  assert.doesNotMatch(card, /<button|<a /);
  const page = readFileSync(new URL('../../app/[locale]/(studio)/studio/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /<AgentAttekintesFej [^\n]*languages=\{\(await readSiteLanguages\(\)\)\.map\(/);
});
