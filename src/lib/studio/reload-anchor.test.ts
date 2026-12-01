import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  OWN_SAVES_KEPT,
  initialPane,
  onCommittedProp,
  onReread,
  onResolved,
  onSaveAnswer,
  storeSession,
  writesOpenPage,
} from './pane-snapshot.ts';
import { RETIRED_STORE_REFUSAL, paneFollows } from './reload-anchor.ts';

const prop = (oid: string, doc = oid) => ({ doc, anchor: { oid } });
const clean = (oid: string) => ({ anchor: { oid }, unsaved: false });

test('DR-06 a render that still carries the old prop decides nothing; a changed foreign prop builds from itself', () => {
  const s = initialPane('h1');
  assert.deepEqual(onCommittedProp(s, prop('h1'), clean('h2')), { state: s, build: null }, 'the old prop again changes nothing');
  const r = onCommittedProp(s, prop('h3'), clean('h2'));
  assert.equal(r.state.lastPropOid, 'h3');
  assert.deepEqual(r.build, prop('h3'), 'document and anchor from the same prop');
});

test('DR-07 a retired store\'s save is refused without a server call', async () => {
  let calls = 0;
  const g = storeSession({ anchor: { oid: 'h1' }, send: async (_d: string) => (calls++, { ok: true, verzio: 'h9' }) });
  assert.deepEqual(await g.save('a'), { ok: true, verzio: 'h9' });
  g.retire();
  assert.deepEqual(await g.save('old'), RETIRED_STORE_REFUSAL);
  assert.equal(calls, 1);
});

test('DR-08 a save in flight when the store is retired comes back stale and moves nothing', async () => {
  let release = () => {};
  const own: string[] = [];
  const g = storeSession({
    anchor: { oid: 'h1' },
    send: (_d: string) => new Promise<{ ok: boolean; verzio: string }>((r) => (release = () => r({ ok: true, verzio: 'h5' }))),
    onOwnSave: (oid) => own.push(oid),
  });
  const p = g.save('doc');
  await new Promise((r) => setImmediate(r));
  g.retire();
  release();
  assert.deepEqual(await p, { ok: true, verzio: 'h5', stale: true });
  assert.equal(g.anchor().oid, 'h1');
  assert.deepEqual(own, []);
});

test('DR-09 saves of one store are sent one after the other, each with the anchor the previous answer gave', async () => {
  const sent: string[] = [];
  let n = 0;
  const g = storeSession({
    anchor: { oid: 'h1' },
    send: async (doc: string, a) => (sent.push(`${doc}@${a.oid}`), n++ === 1 ? { ok: false } : { ok: true, verzio: `v${n}` }),
  });
  await Promise.all([g.save('a'), g.save('b'), g.save('c')]);
  assert.deepEqual(sent, ['a@h1', 'b@v1', 'c@v1'], 'a refused save does not move the anchor');
  const failing = storeSession({ anchor: { oid: 'h1' }, send: async (d: string) => { if (d === 'x') throw new Error('net'); return { ok: true, verzio: 'v9' }; } });
  await assert.rejects(failing.save('x'));
  assert.deepEqual(await failing.save('y'), { ok: true, verzio: 'v9' }, 'a failed send does not stop the queue');
});

test('DR-10 an own save\'s echo, the store\'s own anchor or unsaved work keep the store; a resolved action waits for its re-read', () => {
  let s = onSaveAnswer(initialPane('p0'), 's1');
  assert.equal(onCommittedProp(s, prop('s1'), clean('s2')).build, null, 'the echo of an own save');
  assert.equal(onCommittedProp(s, prop('s2'), clean('s2')).build, null, 'the store\'s own anchor');
  assert.equal(onCommittedProp(s, prop('x9'), { anchor: { oid: 's2' }, unsaved: true }).build, null, 'unsaved work stays; its next save conflicts');
  s = onResolved(s);
  const during = onCommittedProp(s, prop('d1'), clean('s2'));
  assert.equal(during.build, null, 'while the re-read runs');
  const after = onReread(during.state, prop('d1', 'reread'), prop('d1'));
  assert.deepEqual(after, { state: { ...during.state, resolving: false }, build: prop('d1', 'reread') });
  assert.deepEqual(onReread(s, null, prop('p7')).build, prop('p7'), 'a failed re-read after an action falls back to the last prop');
  assert.equal(onReread(initialPane('p0'), null, prop('p7')).build, null, 'a failed plain re-read keeps the store');
  for (let i = 0; i < OWN_SAVES_KEPT + 5; i++) s = onSaveAnswer(s, `o${i}`);
  assert.equal(s.ownSaves.length, OWN_SAVES_KEPT);
});

test('writesOpenPage: the door\'s page writes on the open page rebuild it; the menu exception and other pages do not', () => {
  assert.equal(writesOpenPage('visszaallitas', '/kapcsolat/', 'kapcsolat'), true);
  assert.equal(writesOpenPage('kozzetetel', 'kapcsolat', 'kapcsolat'), true);
  assert.equal(writesOpenPage('visszaallitas', 'rolunk', 'kapcsolat'), false);
  assert.equal(writesOpenPage('menu-kivetel', 'kapcsolat', 'kapcsolat'), false);
});

test('paneFollows: a draft written from the chat reloads the pane; unsaved work, an unmoved head or an equal page do not', () => {
  const pane = { path: 'kapcsolat', blocks: [{ id: 'hero', type: 'hero', props: { title: 'Régi' } }] };
  const server = { path: 'kapcsolat', blocks: [{ id: 'hero', type: 'hero', props: { title: 'Új' } }] };
  const base = { unsavedWork: false, paneOid: 'h1', serverOid: 'h2', panePage: pane, serverPage: server };
  assert.equal(paneFollows(base), true);
  assert.equal(paneFollows({ ...base, unsavedWork: true }), false, 'unsaved work is never thrown away');
  assert.equal(paneFollows({ ...base, serverOid: 'h1' }), false, 'nothing was committed');
  // another page's commit moved the head; this page is the same, only its keys come back in another order
  const sameReordered = { blocks: [{ props: { title: 'Régi' }, type: 'hero', id: 'hero' }], path: 'kapcsolat' };
  assert.equal(paneFollows({ ...base, serverPage: sameReordered }), false, 'an equal page does not rebuild the editor');
});
