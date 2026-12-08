import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { createElement, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createTranslator } from 'use-intl/core';

import { BODY_NOTE_VALUES } from './article-body-note.ts';

for (const locale of ['hu', 'en'] as const) {
  test(`the article view's note names the writing tool (${locale})`, () => {
    const messages = JSON.parse(readFileSync(new URL(`../../../messages/mag/${locale}.json`, import.meta.url), 'utf8'));
    // Typed loosely on purpose: a site's tree narrows the translator's locale to the site's own languages, and this
    // test reads both core catalogues.
    const translator = createTranslator as unknown as (config: {
      locale: string;
      messages: unknown;
      onError: (e: Error) => void;
    }) => { rich: (key: string, values: unknown) => ReactNode };
    const t = translator({ locale, messages, onError: (e) => assert.fail(e.message) });
    const html = renderToStaticMarkup(
      createElement(Fragment, null, t.rich('studio.article.bodyNote', BODY_NOTE_VALUES)),
    );
    assert.match(html, /<code class="font-mono">cikk_blokk_ir<\/code>/);
  });
}

test('the article view renders the note with these values', () => {
  const view = readFileSync(new URL('./cikk-nezet.tsx', import.meta.url), 'utf8');
  assert.ok(/t\.rich\('studio\.article\.bodyNote',\s*BODY_NOTE_VALUES\b/.test(view));
});
