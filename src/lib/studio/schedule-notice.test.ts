import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { CommitOptions, ContentDoc, ContentStore, ContentWrite } from '../content-store/contract.ts';
import { documentKey } from '../blocks/document-key.ts';
import { allowForBerlo } from '../blocks/berlo-tipusok.ts';
import { defaultLocale } from '../../tenant/nyelvek.ts';
import type { Locale } from '../../i18n/routing.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { formatScheduleTime } from '../pages/schedule-time.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { deriveBlocks } from '../cms/blocks.ts';
import { irCikkBlokkot, setArticleFields, setArticleTags } from './cikk-mentes.ts';
import { mentLapot, type MentesFuggosegek } from './lap-mentes.ts';
import type { Subject } from './types.ts';

// golive-waits-for-draft, the second review's finding 4: a schedule still puts the PUBLISHED version live, and every
// answer to a draft write says so while the schedule waits.

const ALANY: Subject = {
  origin: 'human',
  editor: { id: 'ember-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};
const enc = new TextEncoder();
const HU = defaultLocale as Locale;
const AT = '2999-01-02T08:00:00.000Z';
const SENTENCE = resolveCopy('studio.save.scheduleKeepsPublished', { ido: formatScheduleTime(AT, 'hu') }, 'hu');

function memory(initial: Record<string, string>) {
  const files = new Map(Object.entries(initial));
  const store: ContentStore = {
    async read(path) {
      const raw = files.get(path);
      return raw === undefined ? null : ({ bytes: enc.encode(raw), version: { oid: '1' } } as ContentDoc);
    },
    async list(prefix) {
      return [...files.keys()].filter((p) => p.startsWith(prefix)).sort();
    },
    async head() {
      return { oid: '1' };
    },
    async commit(writes: readonly ContentWrite[], _o: CommitOptions) {
      for (const w of writes) {
        if (w.op === 'delete') files.delete(w.path);
        else files.set(w.path, new TextDecoder().decode(w.bytes));
      }
      return { oid: '2' };
    },
  };
  const f: MentesFuggosegek = { store, subject: ALANY, audit: { backend: createMemoryAuditBackend() } };
  return f;
}

const page = (publishAt: string | null) => ({ path: 'proba', template: 'l2-solution', allow: [...allowForBerlo('l2-solution')], blocks: [], publishAt, seo: { title: 'T', description: 'D' } });
const article = (publishAt: string | null) =>
  JSON.stringify({ slug: 'proba-cikk', title: 'Próba cikk', summary: 'Egy mondat.', body: 'Szöveg.\n', publishAt, updatedAt: null });

test('SCHEDULE-NOTE-01 a page draft saved while a schedule waits is answered with the sentence', async () => {
  for (const [publishAt, expected] of [[AT, true], [null, false]] as const) {
    const f = memory({ [documentKey('proba', HU)]: JSON.stringify(page(publishAt)) });
    const v = await mentLapot(f, { lap: page(publishAt) as never, locale: HU, expectedVersion: await f.store.head() });
    assert.ok(v.ok, JSON.stringify(v));
    if (!v.ok) continue;
    assert.equal(v.uzenet?.includes(SENTENCE), expected, v.uzenet);
    assert.equal(v.scheduleNotice, expected ? SENTENCE : undefined);
  }
  assert.ok(SENTENCE.includes('Publikálás…'), SENTENCE);
});

test('SCHEDULE-NOTE-02 an article draft write while a schedule waits is answered with the sentence', async () => {
  for (const [publishAt, expected] of [[AT, true], [null, false], ['2026-01-01T00:00:00.000Z', false]] as const) {
    const block = await irCikkBlokkot(memory({ 'articles/proba-cikk.json': article(publishAt) }), { slug: 'proba-cikk', blokkId: deriveBlocks('Szöveg.\n')[0]!.id, szoveg: 'Új szöveg.' });
    assert.ok(block.ok, JSON.stringify(block));
    if (block.ok) assert.equal(block.uzenet?.includes(SENTENCE), expected, block.uzenet);
    const tags = await setArticleTags(memory({ 'articles/proba-cikk.json': article(publishAt) }), { slug: 'proba-cikk', tags: ['kert'] });
    assert.ok(tags.ok, JSON.stringify(tags));
    if (tags.ok) assert.equal(tags.message.includes(SENTENCE), expected, tags.message);
  }
});

test('SCHEDULE-NOTE-03 a read that fails after the write does not turn a saved draft into a failure', async () => {
  const base = memory({ [documentKey('proba', HU)]: JSON.stringify(page(AT)) });
  let written = false;
  const store: ContentStore = {
    ...base.store,
    async read(path) {
      if (written) throw new Error('the store is away');
      return base.store.read(path);
    },
    async commit(writes, options) {
      const version = await base.store.commit(writes, options);
      written = true;
      return version;
    },
  };
  const v = await mentLapot({ ...base, store }, { lap: page(AT) as never, locale: HU, expectedVersion: await store.head() });
  assert.ok(v.ok, JSON.stringify(v));
  assert.equal(v.ok && v.scheduleNotice, undefined);
});

test('SCHEDULE-NOTE-04 a title write on a scheduled article carries the sentence too', async () => {
  const v = await setArticleFields(memory({ 'articles/proba-cikk.json': article(AT) }), { slug: 'proba-cikk', title: 'Új cím' });
  assert.ok(v.ok, JSON.stringify(v));
  if (v.ok) assert.ok(v.message.includes(SENTENCE), v.message);
});
