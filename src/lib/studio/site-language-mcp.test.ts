/**
 * `site-second-language-guided` 6.1: the tool's input schema and the dispatch by `mode`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';

import type { SiteLanguageDeps } from './site-language.ts';
import { PrepareSiteLanguageSchema, runSiteLanguage, withLegalContextWhenNamed } from './site-language-mcp.ts';

const parses = (value: unknown) => PrepareSiteLanguageSchema.safeParse(value).success;

test('SLG-MCP the client reads one flat object with the catalogue parameters, no union at its root', () => {
  const json = z.toJSONSchema(PrepareSiteLanguageSchema, { io: 'input' }) as Record<string, unknown>;
  assert.equal(json.type, 'object');
  for (const key of ['oneOf', 'anyOf', 'allOf']) assert.equal(json[key], undefined, key);
  const properties = json.properties as Record<string, { description?: string }>;
  assert.deepEqual(Object.keys(properties).sort(), ['landingFields', 'locale', 'menuLabels', 'mode', 'planId', 'privacyPages']);
  for (const [name, p] of Object.entries(properties)) assert.doesNotMatch(p.description ?? '[', /\[mcp\.|^\[$/, name);
  assert.deepEqual(json.required, ['locale']);
});

test('SLG-MCP each mode takes its own arguments: a mixed request fails the schema', () => {
  const prepare = { locale: 'en', landingFields: { 'header/title': 'T' }, menuLabels: [{ entry: { href: '/a' }, label: 'A' }] };
  assert.ok(parses(prepare));
  assert.ok(parses({ ...prepare, mode: 'prepare', privacyPages: ['/jogi'], planId: 'p' }));
  assert.ok(parses({ locale: 'en', menuLabels: [{ entry: { order: 2 }, label: 'A', allLabel: 'All' }] }));

  const publish = { locale: 'en', mode: 'publish-privacy-page', privacyPages: ['/jogi'] };
  assert.ok(parses(publish));
  assert.ok(parses({ ...publish, planId: 'p' }));
  assert.equal(parses({ ...publish, landingFields: {} }), false);
  assert.equal(parses({ ...publish, menuLabels: [] }), false);
  assert.equal(parses({ locale: 'en', mode: 'publish-privacy-page' }), false);

  const refused = PrepareSiteLanguageSchema.safeParse({ ...publish, landingFields: { secret: 'value' } });
  assert.equal(refused.success, false);
  assert.doesNotMatch(JSON.stringify(refused.error?.issues), /secret|value/, 'the request is not repeated');
});

test('SLG-MCP the mode picks the door: the publish mode refuses a language that is on, before any store read', async () => {
  const f = {
    store: {},
    subject: { origin: 'human', editor: { id: 'e', kind: 'human', email: 'a@example.com', displayName: 'A', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] } },
    audit: {},
    routedLocales: ['hu', 'en'],
  } as unknown as SiteLanguageDeps;
  const published = await runSiteLanguage(f, { locale: 'en', mode: 'publish-privacy-page', privacyPages: ['/jogi'] });
  assert.ok(!published.ok && published.error === 'language-already-on', JSON.stringify(published));
  const unsupported = await runSiteLanguage(f, { locale: 'de' });
  assert.ok(!unsupported.ok && unsupported.error === 'unsupported-language', JSON.stringify(unsupported));
});

test('SLG-MCP-12.3 the legal context is read only when the request names privacyPages', async () => {
  let reads = 0;
  const read = async () => {
    reads += 1;
    return { marker: 'ctx' } as never;
  };
  const throwing = async (): Promise<never> => {
    throw new Error('context must not be read');
  };
  const base = { store: 'S' } as never;
  const without = await withLegalContextWhenNamed(base, { locale: 'en' } as never, throwing);
  assert.equal(without, base);
  const withPages = await withLegalContextWhenNamed(base, { privacyPages: ['/jogi'] } as never, read);
  assert.equal(reads, 1);
  assert.deepEqual((withPages as { legalContext?: unknown }).legalContext, { marker: 'ctx' });
});

test('SLG-MCP-12.8 the bounds: at the bound is accepted, one over is refused', () => {
  const base = { locale: 'en' };
  const text = (n: number) => 'x'.repeat(n);
  // landingFields: key 300, value 20000
  assert.ok(parses({ ...base, landingFields: { [text(300)]: text(20000) } }));
  assert.ok(!parses({ ...base, landingFields: { [text(301)]: 'v' } }));
  assert.ok(!parses({ ...base, landingFields: { k: text(20001) } }));
  // menuLabels: 500 entries, label 20000
  const entry = { entry: { href: '/a' }, label: 'A' };
  assert.ok(parses({ ...base, menuLabels: Array.from({ length: 500 }, () => entry) }));
  assert.ok(!parses({ ...base, menuLabels: Array.from({ length: 501 }, () => entry) }));
  assert.ok(parses({ ...base, menuLabels: [{ entry: { href: '/a' }, label: text(20000) }] }));
  assert.ok(!parses({ ...base, menuLabels: [{ entry: { href: '/a' }, label: text(20001) }] }));
  // privacyPages: 500 items, item 300
  assert.ok(parses({ ...base, privacyPages: Array.from({ length: 500 }, () => '/p') }));
  assert.ok(!parses({ ...base, privacyPages: Array.from({ length: 501 }, () => '/p') }));
  assert.ok(parses({ ...base, privacyPages: [text(300)] }));
  assert.ok(!parses({ ...base, privacyPages: [text(301)] }));
});
