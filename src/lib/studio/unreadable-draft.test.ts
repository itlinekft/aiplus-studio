import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { contentStore, resetContentStoreForTests } from '../content-store/server.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { documentKey, draftDocumentKey, readDocument, resolveEditorPage, resolvePage } from '../blocks/read.ts';
import { allowFor } from '../blocks/templates.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { jegyzekSorok } from './jegyzek.ts';
import { elvetDraftot, type MentesFuggosegek } from './lap-mentes.ts';
import { lapSzerkezetOlvas } from './lap-olvasas.ts';
import { readPageSource, readPickerRows } from './page-sources.ts';
import type { Subject } from './types.ts';

// A draft a discarded design left behind: its block type is gone from the registry, so the draft no longer validates.
// Measured 2026-12-08 on a demo tenant: the Studio read every page draft-first and one such draft answered a server
// error on the whole Menü tab and on that page's editor, with no button left to drop it.
//
// What this file proves: the list and the editor read survive it, the page carries a named state, the person's own
// discard drops it, and the connector's page read answers a fixed sentence with the way out.

const madeTmpDirs: string[] = [];
after(() => {
  for (const dir of madeTmpDirs) rmSync(dir, { recursive: true, force: true });
});

// a type no design declares: the test must hold in every tenant tree, whatever its own block types are
const GONE_TYPE = 'tenant-left-by-a-discarded-design';

const page = (path: string, over: Partial<PageDocument> = {}): PageDocument => ({
  path,
  template: 'l2-solution',
  allow: [...allowFor('l2-solution')],
  seo: { title: `title of ${path}`, description: 'd' } as unknown as PageDocument['seo'],
  blocks: [{ id: 'faq', type: 'solution-faq', props: { items: [{ q: 'Q?', a: 'A.', key: 'k' }] } }],
  ...over,
});

const leftover = (path: string): PageDocument =>
  page(path, { allow: [...allowFor('l2-solution'), GONE_TYPE], blocks: [{ id: 'table', type: GONE_TYPE, props: { rows: [] } }] });

const bytes = (d: unknown) => new TextEncoder().encode(`${JSON.stringify(d, null, 2)}\n`);

/** Three pages: a live one with a leftover draft, a live one with a healthy draft, and one that exists only as a leftover draft. */
async function seededStore() {
  const dir = mkdtempSync(join(tmpdir(), 'unreadable-draft-'));
  madeTmpDirs.push(dir);
  process.env.STUDIO_CONTENT_BACKEND = 'file';
  process.env.STUDIO_CONTENT_DIR = dir;
  resetContentStoreForTests();
  const { store } = contentStore();
  await store.commit(
    [
      { op: 'put', path: documentKey('kapcsolat', 'hu'), bytes: bytes(page('kapcsolat')) },
      { op: 'put', path: draftDocumentKey('kapcsolat', 'hu'), bytes: bytes(leftover('kapcsolat')) },
      { op: 'put', path: documentKey('rolunk', 'hu'), bytes: bytes(page('rolunk')) },
      { op: 'put', path: draftDocumentKey('rolunk', 'hu'), bytes: bytes(page('rolunk', { seo: { title: 'draft title', description: 'd' } as unknown as PageDocument['seo'] })) },
      { op: 'put', path: draftDocumentKey('uj-lap', 'hu'), bytes: bytes(leftover('uj-lap')) },
    ],
    { message: 'seed' },
  );
  return store;
}

const person: Subject = {
  origin: 'human',
  editor: { id: 'person-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Test Editor', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};

const NOW = new Date('2026-12-08T12:00:00Z');

test('UD-01 the page list reads every page although one draft holds a block type the registry no longer has', async () => {
  await seededStore();
  const sources = await Promise.all(
    ['kapcsolat', 'rolunk', 'uj-lap'].map(async (key) => ({ ...(await readPageSource(key, 'hu', NOW, true)), url: `/${key}` })),
  );
  const rows = jegyzekSorok(sources, []);
  const row = (key: string) => {
    const r = rows.find((x) => x.tipus === 'lap' && x.kulcs === key);
    assert.ok(r && r.tipus === 'lap', `${key} is missing from the list`);
    return r;
  };
  // the page with the leftover draft is listed from its published version, with the named state
  assert.equal(row('kapcsolat').draftUnreadable, true);
  assert.equal(row('kapcsolat').cim, 'title of kapcsolat');
  assert.equal(row('kapcsolat').draftVan, true);
  // another page is untouched by it
  assert.equal(row('rolunk').draftUnreadable, false);
  assert.equal(row('rolunk').allapot, 'el');
  // a page that exists only as such a draft is still listed, by its key
  assert.equal(row('uj-lap').draftUnreadable, true);
  assert.equal(row('uj-lap').vanNyelven, false);
});

test('UD-02 the editor read names the state and keeps the published version; the loud reader still throws', async () => {
  await seededStore();
  const kept = await resolveEditorPage('kapcsolat', 'hu');
  assert.equal(kept.draftUnreadable, true);
  assert.equal(kept.page?.source, 'published');
  assert.equal(kept.page?.doc.blocks[0]?.type, 'solution-faq');

  const healthy = await resolveEditorPage('rolunk', 'hu');
  assert.equal(healthy.draftUnreadable, false);
  assert.equal(healthy.page?.source, 'draft');

  const draftOnly = await resolveEditorPage('uj-lap', 'hu');
  assert.deepEqual(draftOnly, { page: null, draftUnreadable: true });

  assert.deepEqual(await resolveEditorPage('nincs-ilyen', 'hu'), { page: null, draftUnreadable: false });
  // the save path and the strict readers stay loud: nothing validates less than before
  await assert.rejects(resolvePage('kapcsolat', 'hu', { draft: true }), new RegExp(GONE_TYPE));
});

test('UD-03 a draft that is not JSON is the same named state, not a crash', async () => {
  const store = await seededStore();
  await store.commit([{ op: 'put', path: draftDocumentKey('rolunk', 'hu'), bytes: new TextEncoder().encode('{ not json') }], { message: 'break' });
  const r = await resolveEditorPage('rolunk', 'hu');
  assert.equal(r.draftUnreadable, true);
  assert.equal(r.page?.source, 'published');
});

test('UD-04 the person drops the leftover draft with the Studio own discard; the published page is untouched', async () => {
  const store = await seededStore();
  const before = (await store.read(documentKey('kapcsolat', 'hu')))!.bytes;
  const f: MentesFuggosegek = { store, subject: person, audit: { backend: createMemoryAuditBackend() } };
  const answer = await elvetDraftot(f, { page: 'kapcsolat', expectedVersion: await store.head() });
  assert.equal(answer.ok, true, answer.ok ? '' : answer.uzenet);
  assert.equal(await store.read(draftDocumentKey('kapcsolat', 'hu')), null);
  assert.deepEqual((await store.read(documentKey('kapcsolat', 'hu')))!.bytes, before);
  // the state is gone with the draft
  assert.deepEqual(
    { ...(await resolveEditorPage('kapcsolat', 'hu')), page: undefined },
    { page: undefined, draftUnreadable: false },
  );
  assert.equal((await readDocument('kapcsolat', 'hu'))?.path, 'kapcsolat');
});

test('UD-05 the connector page read answers a fixed sentence with the way out, never the developer text', async () => {
  const store = await seededStore();
  for (const path of ['kapcsolat', 'uj-lap']) {
    const r = await lapSzerkezetOlvas(store, { ut: path });
    assert.equal(r.ok, false);
    if (r.ok) continue;
    assert.equal(r.error, 'hibas_dokumentum');
    const text = `${r.message} ${r.nextStep}`;
    assert.doesNotMatch(text, /blocks\.model|registry\.ts|BlockPropsByType|KNOWN_TYPES/, `${path}: the developer text reached the answer`);
    assert.doesNotMatch(text, new RegExp(GONE_TYPE), `${path}: the answer echoes the stored type`);
    // the way out is named: the page editor in the Studio, where the person drops the draft
    assert.match(r.nextStep, /studio\/\?lap=/);
  }
  // a healthy page still reads, draft-first
  const ok = await lapSzerkezetOlvas(store, { ut: 'rolunk' });
  assert.equal(ok.ok && ok.lap.source, 'draft');
});

test('UD-06 the Studio page and the draft preview read drafts only through the tolerant reader', () => {
  const root = join(import.meta.dirname, '..', '..', 'app', '[locale]', '(studio)', 'studio');
  for (const file of [join(root, 'page.tsx'), join(root, 'elonezet', '[...ut]', 'page.tsx')]) {
    const source = readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /resolvePage\(/, `${file} calls the throwing draft-first reader`);
    assert.match(source, /resolveEditorPage\(/, `${file} does not use the tolerant reader`);
  }
});

test('UD-07 the page picker (the agent overview list) names the same state, in key order', async () => {
  const store = await seededStore();
  // a page that exists only as a healthy draft, and one whose published file is not JSON
  await store.commit(
    [
      { op: 'put', path: draftDocumentKey('vazlat', 'hu'), bytes: bytes(page('vazlat')) },
      { op: 'put', path: documentKey('torott', 'hu'), bytes: new TextEncoder().encode('{ not json') },
    ],
    { message: 'picker cases' },
  );
  const drafted = new Set(['kapcsolat', 'rolunk', 'uj-lap', 'vazlat']);
  const rows = await readPickerRows(['vazlat', 'uj-lap', 'torott', 'rolunk', 'kapcsolat', 'arak'], 'hu', (key) => drafted.has(key));
  assert.deepEqual(rows, [
    { key: 'arak', title: null, draftUnreadable: false },
    { key: 'kapcsolat', title: 'title of kapcsolat', draftUnreadable: true },
    // the published title, not the waiting draft's
    { key: 'rolunk', title: 'title of rolunk', draftUnreadable: false },
    { key: 'torott', title: null, draftUnreadable: false },
    { key: 'uj-lap', title: null, draftUnreadable: true },
    { key: 'vazlat', title: 'title of vazlat', draftUnreadable: false },
  ]);
  // the pane draws these rows and the full list's own mark
  const source = readFileSync(join(import.meta.dirname, '..', '..', 'app', '[locale]', '(studio)', 'studio', 'page.tsx'), 'utf8');
  assert.match(source, /readPickerRows\(/);
  assert.match(source, /studio\.contents\.draftUnreadable/);
});
