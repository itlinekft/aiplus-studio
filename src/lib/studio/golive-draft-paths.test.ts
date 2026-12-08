import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ContentStore } from '../content-store/contract.ts';
import { draftDocumentKey, documentKey } from '../blocks/document-key.ts';
import { allowForBerlo } from '../blocks/berlo-tipusok.ts';
import { defaultLocale, locales } from '../../tenant/nyelvek.ts';
import type { Locale } from '../../i18n/routing.ts';
import { kozzetetelElesitesIrasok } from './lap-mentes.ts';

// golive-waits-for-draft, the paths the first fix missed (review 2026-12-08). 04 and 05: `golive-draft-review2.test.ts`.

const OTHER = (locales as readonly string[]).find((l) => l !== defaultLocale) as Locale | undefined;

test('GOLIVE-DRAFT-06 publish-and-go-live carries a language that exists only as a draft', { skip: OTHER === undefined ? 'one-language tenant' : false }, async () => {
  const doc = JSON.stringify({ path: 'proba', template: 'l2-solution', allow: [...allowForBerlo('l2-solution')], blocks: [], publishAt: null, seo: { title: 'T', description: 'D' } });
  const files = new Map([
    [documentKey('proba', defaultLocale as Locale), doc],
    [draftDocumentKey('proba', OTHER as Locale), doc],
  ]);
  const store = {
    read: async (p: string) => (files.has(p) ? { bytes: new TextEncoder().encode(files.get(p)), version: { oid: '1' } } : null),
    list: async (prefix: string) => [...files.keys()].filter((k) => k.startsWith(prefix)),
    head: async () => ({ oid: '1' }),
  } as unknown as ContentStore;
  const r = await kozzetetelElesitesIrasok(store, 'proba');
  assert.ok(r.ok, JSON.stringify(r));
  const written = r.ok ? r.irasok.map((w) => `${w.op} ${w.path}`) : [];
  assert.ok(written.includes(`put ${documentKey('proba', OTHER as Locale)}`), written.join(', '));
  assert.ok(written.includes(`delete ${draftDocumentKey('proba', OTHER as Locale)}`), written.join(', '));
});
