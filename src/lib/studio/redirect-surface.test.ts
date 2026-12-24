import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { notFound } from 'next/navigation.js';

import { PROXY_SKIPPED_PREFIXES, redirectSurfaceFaults, redirectsShadowed, type RedirectSurface } from './redirect-surface.ts';

// SELFTEST — `page-redirects` 2.2, design D1/D3: a row that could never fire is refused at the save.

const surface: RedirectSurface = {
  publishedPaths: new Set(['/', '/arak', '/rolunk/csapat']),
  codeRoutes: ['/kereses', '/mcp'],
  dynamicPrefixes: ['/kamara'],
  localeCodes: ['hu', 'en'],
};

test('RS-01 a row whose old address is free and whose target is a site path passes', () => {
  assert.deepEqual(redirectSurfaceFaults([{ from: '/regi-arak', to: '/arak' }, { from: '/blog/regi', to: '/arak#csomagok' }], surface), []);
});

test('RS-02 each reason is named with its row', () => {
  const faults = redirectSurfaceFaults(
    [
      { from: '/arak', to: '/rolunk' }, // a live page
      { from: '/kereses', to: '/arak' }, // a code route
      { from: '/kamara/tag', to: '/arak' }, // under a dynamic code prefix
      { from: '/studio', to: '/arak' }, // a reserved first segment
      { from: '/apiary', to: '/arak' }, // the proxy's look-ahead has no segment boundary
      { from: '/en/regi', to: '/arak' }, // a locale code
      { from: '/regi', to: '/en/arak' }, // a target with a locale prefix
    ],
    surface,
  );
  assert.deepEqual(
    faults.map((f) => `${f.row}:${f.field}:${f.reason}`),
    ['0:from:live_page', '1:from:code_route', '2:from:code_route', '3:from:reserved', '4:from:reserved', '5:from:locale_prefix', '6:to:to_locale_prefix'],
  );
});

test('RS-03 a hidden page path is not published, so a row from it passes (the use case)', () => {
  assert.deepEqual(redirectSurfaceFaults([{ from: '/rolunk', to: '/rolunk/csapat' }], surface), []);
});

test('RS-04 the shadowed rows are exactly those whose old address is published now', () => {
  const list = [
    { from: '/arak', to: '/uj-arak' },
    { from: '/regi', to: '/arak' },
  ];
  assert.deepEqual(redirectsShadowed(list, surface.publishedPaths), [{ from: '/arak', to: '/uj-arak' }]);
  assert.deepEqual(redirectsShadowed(undefined, surface.publishedPaths), []);
});

test('RS-05 every prefix the proxy keeps from next-intl is in PROXY_SKIPPED_PREFIXES (drift guard)', () => {
  const proxy = readFileSync(new URL('../../proxy.ts', import.meta.url), 'utf8');
  const m = /const INTL_UT =\s*\/\^\\\/\(\(\?!([^)]*)\)/.exec(proxy);
  assert.ok(m, 'INTL_UT not found in src/proxy.ts');
  const inProxy = m[1]!.split('|').filter((p) => /^[a-z_][a-z0-9_-]*$/.test(p));
  for (const p of inProxy) assert.ok(PROXY_SKIPPED_PREFIXES.includes(p), `proxy prefix ${p} missing from PROXY_SKIPPED_PREFIXES`);
});

test('RS-06 the catch-all redirects where it would 404: the page and the metadata both call the helper, outside any try (review R1)', () => {
  const route = readFileSync(new URL('../../app/[locale]/[...rest]/page.tsx', import.meta.url), 'utf8');
  assert.match(route, /if \(meta === null\) return redirectOrNotFound\(locale, rest\);/, 'generateMetadata');
  assert.match(route, /if \(doc === null\) return redirectOrNotFound\(locale, rest\);/, 'the page');
  assert.match(route, /permanentRedirect\(to\)/);
  assert.doesNotMatch(route, /\btry\s*\{/, 'permanentRedirect throws Next\'s signal: no try may catch it');
});

// `site-second-language-guided` D7: a landing link to a page with no variant in the new language. The route reads the
// asked language only (no base-language fallback) and, without a redirect row, ends in Next's `notFound()`, a 404.
test('RS-07 a path without a document in a routed language answers 404, never the base language\'s page', () => {
  const route = readFileSync(new URL('../../app/[locale]/[...rest]/page.tsx', import.meta.url), 'utf8');
  assert.match(route, /const doc = await readPublishedDocument\(storePath\(rest\), locale\);/);
  assert.match(route, /permanentRedirect\(to\);\s*\}\s*notFound\(\);\s*\}/, 'no redirect row: notFound() is what is left');
  assert.doesNotMatch(route, /defaultLocale/);
  assert.throws(notFound, (e: unknown) => (e as { digest?: string }).digest === 'NEXT_HTTP_ERROR_FALLBACK;404');
});
