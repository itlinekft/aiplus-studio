import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ContentStoreConflictError, type ContentStore, type ContentWrite } from '../content-store/contract.ts';
import { createMemoryAuditBackend } from '../studio/audit/index.ts';
import type { EditorRole, Subject } from '../studio/types.ts';
import { munkaValaszKi } from './mcp.ts';
import { atmenet, munkaJson, munkaKulcs, ujMunka, type DesignMunka } from './munka.ts';
import { BATCH_CHARS, FILE_MAX, PART_CHARS, SUBMIT_FILES_MAX, answerKey, designPackGet, designPackSubmit, inputBatches, packKey, packWaiting, readPack } from './pack.ts';

// SELFTEST: the design job's model step answered by the client's own Claude. The pack is read in parts, the
// answer is taken file by file, only the pack's output paths, size-capped, and a finished answer is not reopened.

function memoryStore() {
  const files = new Map<string, Uint8Array>();
  const changed = new Map<string, number>();
  let head = 0;
  const apply = (writes: readonly ContentWrite[]) => {
    head += 1;
    for (const w of writes) {
      if (w.op === 'put') files.set(w.path, w.bytes);
      else files.delete(w.path);
      changed.set(w.path, head);
    }
    return { oid: String(head) };
  };
  const store: ContentStore = {
    async read(path) {
      const bytes = files.get(path);
      return bytes ? { bytes, version: { oid: String(head) } } : null;
    },
    async list(prefix) {
      return [...files.keys()].filter((k) => k.startsWith(prefix)).sort();
    },
    async head() {
      return { oid: String(head) };
    },
    async commit(writes, o) {
      if (o.expectedVersion) {
        const anchor = Number(o.expectedVersion.oid);
        const clash = writes.map((w) => w.path).filter((p) => (changed.get(p) ?? -1) > anchor);
        if (clash.length > 0) throw new ContentStoreConflictError(clash);
      }
      return apply(writes);
    },
  };
  const put = (path: string, text: string) => apply([{ op: 'put', path, bytes: new TextEncoder().encode(text) }]);
  const json = (path: string) => {
    const b = files.get(path);
    return b ? JSON.parse(new TextDecoder().decode(b)) : null;
  };
  return { store, put, json };
}

const subject = (role: EditorRole = 'szerkeszto'): Subject => ({
  origin: 'machine',
  editor: { id: `machine-${role}`, kind: 'human', email: 'x@pelda.hu', displayName: 'X', role, status: 'active', tokenVersion: 1, secrets: [] },
});

const NOW = new Date('2026-11-08T10:00:00.000Z');
const ID = 'dm-20261108-abc123';
const LONG = 'a'.repeat(PART_CHARS + 10);

function running(): { s: ReturnType<typeof memoryStore>; m: DesignMunka } {
  const s = memoryStore();
  const m = atmenet(ujMunka({ id: ID, verzio: 1, kerte: 'e1', most: NOW }), 'fut', NOW);
  s.put(munkaKulcs(ID), munkaJson(m));
  s.put(
    packKey(ID),
    JSON.stringify({ v: 1, job: ID, pack: 'skin', model: 'claude-opus-5-5', instruction: 'Restyle it.', inputs: { 'design/fejlec.html': '<header>Pék</header>', 'kit.css': LONG }, outputs: ['tema.css', 'Header.tsx'], issued: NOW.toISOString() }),
  );
  return { s, m };
}

const deps = (store: ContentStore, role: EditorRole = 'szerkeszto') => ({ store, subject: subject(role), audit: { backend: createMemoryAuditBackend() }, most: () => NOW });

test('DP-01 the pack is a closed shape; get_design_job names a waiting pack and points to get_design_pack', async () => {
  const { s, m } = running();
  assert.equal(readPack(ID, { ...s.json(packKey(ID)), extra: 1 }), null, 'an unknown field');
  assert.equal(readPack('dm-20261108-000000', s.json(packKey(ID))), null, 'the job id must match');
  assert.equal(readPack(ID, { ...s.json(packKey(ID)), outputs: [] }), null, 'a pack asks for at least one file');
  const waiting = await packWaiting(s.store, m);
  assert.deepEqual(waiting, { pack: 'skin', outputs: 2, received: 0 });
  const answer = munkaValaszKi(m, 'https://x.pelda.hu', NOW, waiting);
  assert.deepEqual(answer.pack, { waiting: true, id: 'skin', outputs: 2, received: 0 });
  assert.match(String(answer.nextStep), /get_design_pack/);
  assert.equal(munkaValaszKi(m, 'https://x.pelda.hu', NOW).pack, undefined, 'no pack, no field');
});

test('DP-02 get_design_pack: the overview, an input file, a long file in parts; no pack outside a running job', async () => {
  const { s } = running();
  const o = (await designPackGet({ store: s.store }, {})) as Record<string, unknown>;
  assert.equal(o.pack, 'skin');
  assert.deepEqual(o.inputs, [
    { file: 'design/fejlec.html', chars: 20, parts: 1 },
    { file: 'kit.css', chars: PART_CHARS + 10, parts: 2 },
  ]);
  assert.deepEqual(o.outputs, ['tema.css', 'Header.tsx']);
  const second = (await designPackGet({ store: s.store }, { file: 'kit.css', part: 2 })) as Record<string, unknown>;
  assert.equal(second.text, 'a'.repeat(10));
  assert.equal(((await designPackGet({ store: s.store }, { file: 'nincs.css' })) as { error: string }).error, 'no_such_file');
  assert.equal(((await designPackGet({ store: s.store }, { file: 'kit.css', part: 3 })) as { error: string }).error, 'no_such_part');

  const done = memoryStore();
  done.put(munkaKulcs(ID), munkaJson(ujMunka({ id: ID, verzio: 1, kerte: 'e1', most: NOW })));
  assert.equal(((await designPackGet({ store: done.store }, {})) as { error: string }).error, 'no_pack', 'a queued job has no pack');
});

test('DP-03 submit_design_pack: file by file, only the outputs, size-capped, then done; a done answer is closed', async () => {
  const { s, m } = running();
  const f = deps(s.store);
  assert.equal(((await designPackSubmit(f, { pack: 'other', file: 'tema.css', content: 'x' })) as { error: string }).error, 'pack_mismatch');
  assert.equal(((await designPackSubmit(f, { pack: 'skin', file: 'src/app/page.tsx', content: 'x' })) as { error: string }).error, 'not_an_output');
  assert.equal(((await designPackSubmit(f, { pack: 'skin', file: 'tema.css', content: '  ' })) as { error: string }).error, 'empty_content');
  assert.equal(((await designPackSubmit(f, { pack: 'skin', file: 'tema.css', content: 'x'.repeat(FILE_MAX + 1) })) as { error: string }).error, 'file_too_large');
  assert.equal(((await designPackSubmit(f, { pack: 'skin', done: true })) as { error: string }).error, 'nothing_received');
  assert.equal(s.json(answerKey(ID)), null, 'every refusal wrote nothing');

  const one = (await designPackSubmit(f, { pack: 'skin', file: 'tema.css', content: ':root{}' })) as Record<string, unknown>;
  assert.deepEqual([one.received, one.missing, one.done], [['tema.css'], ['Header.tsx'], false]);
  assert.deepEqual(await packWaiting(s.store, m), { pack: 'skin', outputs: 2, received: 1 });
  const closed = (await designPackSubmit(f, { pack: 'skin', done: true })) as Record<string, unknown>;
  assert.equal(closed.done, true);
  assert.deepEqual(s.json(answerKey(ID)).files, { 'tema.css': ':root{}' });
  assert.equal(await packWaiting(s.store, m), null, 'a done answer: nothing waits');
  assert.equal(((await designPackSubmit(f, { pack: 'skin', file: 'Header.tsx', content: 'x' })) as { error: string }).error, 'pack_done');
  assert.equal(((await designPackGet({ store: s.store }, {})) as { error: string }).error, 'pack_done');
});

test('DP-04 an answer to an earlier pack is not the waiting one; a reader cannot submit', async () => {
  const { s, m } = running();
  s.put(answerKey(ID), JSON.stringify({ v: 1, job: ID, pack: 'section:x', files: { 'blokk.json': '{}' }, done: true, updated: NOW.toISOString() }));
  assert.deepEqual(await packWaiting(s.store, m), { pack: 'skin', outputs: 2, received: 0 });
  const r = (await designPackSubmit(deps(s.store, 'olvaso'), { pack: 'skin', file: 'tema.css', content: 'x' })) as { error: string };
  assert.equal(r.error, 'nincs_jogosultsag');
});

test('DP-05 (batches): the overview carries the input files in batches; `batch` reads the next one', async () => {
  const { s } = running();
  const o = (await designPackGet({ store: s.store }, {})) as Record<string, unknown>;
  assert.equal(o.batches, 1, 'the small pack is one batch: one call reads everything');
  assert.deepEqual(
    (o.files as { file: string; part: number; parts: number; text: string }[]).map((p) => [p.file, p.part, p.parts, p.text.length]),
    [
      ['design/fejlec.html', 1, 1, 20],
      ['kit.css', 1, 2, PART_CHARS],
      ['kit.css', 2, 2, 10],
    ],
  );
  assert.match(String(o.nextStep), /egyetlen submit_design_pack/);

  const big = { a: 'x'.repeat(BATCH_CHARS - 5), b: 'y'.repeat(10), c: 'z'.repeat(BATCH_CHARS + 1) };
  const batches = inputBatches(big);
  assert.ok(batches.every((b) => b.reduce((n, p) => n + p.text.length, 0) <= BATCH_CHARS), 'no batch is over the cap');
  assert.equal(batches.flat().map((p) => p.text).join(''), Object.values(big).join(''), 'nothing lost, nothing doubled, in order');
  assert.deepEqual(batches.map((b) => b.map((p) => `${p.file}${p.part}`)), [['a1', 'a2'], ['b1', 'c1'], ['c2', 'c3']], 'pieces in order, a batch closes before it would overflow');
  assert.equal(((await designPackGet({ store: s.store }, { batch: 2 })) as { error: string }).error, 'no_such_batch');
  assert.equal(((await designPackGet({ store: s.store }, { batch: 1, file: 'kit.css' })) as { error: string }).error, 'batch_and_file');
  const one = (await designPackGet({ store: s.store }, { batch: 1 })) as Record<string, unknown>;
  assert.deepEqual(one.files, o.files);
});

test('DP-06 (batches): every output file and the close in one call; a bad file in the list writes nothing', async () => {
  const { s, m } = running();
  const f = deps(s.store);
  const bad = (await designPackSubmit(f, { pack: 'skin', files: [{ file: 'tema.css', content: ':root{}' }, { file: 'src/app/page.tsx', content: 'x' }], done: true })) as { error: string };
  assert.equal(bad.error, 'not_an_output');
  assert.equal(((await designPackSubmit(f, { pack: 'skin', files: [{ file: 'tema.css', content: 'a' }, { file: 'tema.css', content: 'b' }] })) as { error: string }).error, 'duplicate_file');
  assert.equal(((await designPackSubmit(f, { pack: 'skin', files: [{ file: 'tema.css', content: ' ' }] })) as { error: string }).error, 'empty_content');
  const many = Array.from({ length: SUBMIT_FILES_MAX + 1 }, (_, i) => ({ file: `f${i}`, content: 'x' }));
  assert.equal(((await designPackSubmit(f, { pack: 'skin', files: many })) as { error: string }).error, 'too_many_files');
  assert.equal(s.json(answerKey(ID)), null, 'every refusal wrote nothing');

  const r = (await designPackSubmit(f, { pack: 'skin', files: [{ file: 'tema.css', content: ':root{}' }, { file: 'Header.tsx', content: 'export {}' }], done: true })) as Record<string, unknown>;
  assert.deepEqual([r.received, r.missing, r.done], [['tema.css', 'Header.tsx'], [], true]);
  assert.deepEqual(s.json(answerKey(ID)).files, { 'tema.css': ':root{}', 'Header.tsx': 'export {}' });
  assert.equal(await packWaiting(s.store, m), null, 'one call answered and closed the step');
});
