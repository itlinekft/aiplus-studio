import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { createTranslator } from 'use-intl/core';

/** What the person reads in the article view and the page heading: person words, no tool name, no door (SSP-2, SSP-3). */
for (const locale of ['hu', 'en'] as const) {
  const messages = JSON.parse(readFileSync(new URL(`../../../messages/mag/${locale}.json`, import.meta.url), 'utf8'));
  // Typed loosely on purpose: a site's tree narrows the translator's locale to the site's own languages, and this
  // test reads both core catalogues.
  const translator = createTranslator as unknown as (config: {
    locale: string;
    messages: unknown;
    onError: (e: Error) => void;
  }) => (key: string, values?: Record<string, number>) => string;
  const t = translator({ locale, messages, onError: (e) => assert.fail(e.message) });

  test(`the article view's lines send the person to Claude, not to a tool (${locale})`, () => {
    for (const key of ['studio.article.bodyNote', 'studio.article.noSaveMessage']) {
      assert.match(t(key), /Claude/);
      assert.doesNotMatch(t(key), /cikk_|MCP/);
    }
  });

  test(`the block count line has no door word and agrees in number (${locale})`, () => {
    for (const key of ['studio.editor.blockCountDoor', 'studio.editor.agentSummary']) {
      for (const n of [1, 2]) {
        const line = t(key, { blokkSzam: n });
        assert.doesNotMatch(line, /ajtó|door/);
        const word = locale === 'hu' ? 'blokk' : n === 1 ? 'block' : 'blocks';
        assert.match(line, new RegExp(`^${n} ${word}($| ·)`));
      }
    }
  });
}
