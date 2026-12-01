/**
 * The pane's lost update (the gallery whose trim came back), replayed on `pane-snapshot.ts` with the real editor store,
 * the real structural autosave (`vazlatErtesito`) and a compare-and-swap server.
 *
 * Measured on a demo tenant, 2026-11-28 21:12:31–21:13:08Z: the gallery block's items went 6 → 1 → 6 in three draft
 * saves by the same editor. The fix is one invariant: a store's document and its CAS anchor come from one snapshot,
 * and only that store's own save moves its anchor. The harness below does only what `lap-szerkeszto.tsx` does around
 * the module: build a store from a snapshot (`storeSession` inside it), and on each commit retire the replaced store
 * and weigh the prop (`onCommittedProp`). A rebuild asked for during a render is built in the next commit, as there.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import { letrehozSzerkesztoTar, type SzerkesztoTar } from './ajto-allapot.ts';
import {
  initialPane,
  onCommittedProp,
  onReread,
  onResolved,
  onSaveAnswer,
  storeSession,
  type PaneState,
  type Snapshot,
  type StoreSession,
} from './pane-snapshot.ts';
import { RETIRED_STORE_REFUSAL } from './reload-anchor.ts';
import { vazlatErtesito } from './vazlat-ertesito.ts';

type SaveAnswer = { ok: true; verzio: string } | { ok: false; hiba: 'konfliktus'; uzenet: string };

const ITEMS = Array.from({ length: 6 }, (_, i) => ({ q: `Q${i}`, a: `A${i}`, id: `k${i}` }));
const MINTAK = { 'solution-faq': { items: ITEMS } };
const PUBLISHED = (): PageDocument => ({ path: 'proba', template: 'l2-solution', allow: ['solution-faq'], blocks: [] });
/** A page with one FAQ block of `n` items: a draft written from outside the pane, say. */
const withItems = (n: number, id = 'kint'): PageDocument => ({
  ...PUBLISHED(),
  blocks: [{ id, type: 'solution-faq', props: { items: ITEMS.slice(0, n) } }],
});
const items = (p: PageDocument) => ((p.blocks[0]?.props as { items?: unknown[] } | undefined)?.items ?? []).length;

/** A content store with a compare-and-swap head; each write waits until the test releases it. */
function casServer() {
  let n = 0;
  const server = {
    head: 'p0',
    published: PUBLISHED(),
    docs: new Map<string, PageDocument>([['p0', PUBLISHED()]]),
    /** The item count of each accepted pane save, in commit order. */
    history: [] as number[],
    /** The anchor each pane save was sent with, in send order. */
    sentWith: [] as string[],
    pending: [] as (() => void)[],
    commit(doc: PageDocument, prefix = 's'): string {
      const oid = `${prefix}${++n}`;
      server.head = oid;
      server.docs.set(oid, structuredClone(doc));
      return oid;
    },
    save(doc: PageDocument, anchor: string): Promise<SaveAnswer> {
      server.sentWith.push(anchor);
      return new Promise((resolve) => {
        server.pending.push(() => {
          if (anchor !== server.head) return resolve({ ok: false, hiba: 'konfliktus', uzenet: 'conflict' });
          server.history.push(items(doc));
          resolve({ ok: true, verzio: server.commit(doc) });
        });
      });
    },
    /** A write from outside the pane (Claude's MCP save, another editor): a new head, at once. */
    outside(doc: PageDocument): string {
      return server.commit(doc, 'x');
    },
    /** The discard: CAS on the anchor, the page goes back to the published one. */
    discard(anchor: string): SaveAnswer {
      if (anchor !== server.head) return { ok: false, hiba: 'konfliktus', uzenet: 'conflict' };
      return { ok: true, verzio: server.commit(server.published, 'd') };
    },
    reread(): Snapshot<PageDocument> {
      return { doc: structuredClone(server.docs.get(server.head)!), anchor: { oid: server.head } };
    },
    /** Commits the oldest save in flight. */
    release() {
      server.pending.shift()?.();
    },
  };
  return server;
}

type Built = { store: SzerkesztoTar; session: StoreSession<PageDocument, SaveAnswer>; snapshot: Snapshot<PageDocument> };

/** The pane around the module, as `lap-szerkeszto.tsx` wires it. */
function pane(server: ReturnType<typeof casServer>) {
  let state: PaneState = initialPane('p0');
  let lastProp: Snapshot<PageDocument> = { doc: PUBLISHED(), anchor: { oid: 'p0' } };
  let buildFrom: Snapshot<PageDocument> = lastProp;
  let built!: Built;
  let committed: Built | null = null;
  /** The structural autosaves armed and not yet fired (the debounce of `vazlatErtesito`). */
  const armed: (() => void)[] = [];
  /** The `useMemo` factory: a store and its session from one snapshot. */
  const build = (snapshot: Snapshot<PageDocument>): Built => {
    const session = storeSession<PageDocument, SaveAnswer>({
      anchor: snapshot.anchor,
      send: (doc, anchor) => server.save(doc, anchor.oid),
      onOwnSave: (oid) => {
        state = onSaveAnswer(state, oid);
      },
    });
    const alap = letrehozSzerkesztoTar({
      lap: structuredClone(snapshot.doc),
      mintaPropsok: MINTAK,
      ment: async (doc) => {
        const v = await session.save(doc);
        if (v === RETIRED_STORE_REFUSAL || ('stale' in v && v.stale)) return { ok: false, hiba: 'konfliktus', uzenet: 'retired' };
        return v;
      },
    });
    const store = vazlatErtesito(alap, () => void alap.ment(), (fn) => void armed.push(fn));
    return { store, session, snapshot };
  };
  /** A render and its layout effect: the memo builds when asked, the effect retires and weighs the prop. */
  const commit = (prop?: Snapshot<PageDocument>) => {
    if (prop) lastProp = prop;
    for (let guard = 0; guard < 5; guard++) {
      if (built.snapshot !== buildFrom) built = build(buildFrom);
      if (committed !== built) {
        committed?.session.retire();
        committed = built;
      }
      const r = onCommittedProp(state, lastProp, { anchor: built.session.anchor(), unsaved: built.store.allapot().mentetlen });
      state = r.state;
      if (!r.build) return;
      buildFrom = r.build; // `rebuild()`: the next render builds it
    }
  };
  built = build(buildFrom);
  commit();
  const ed = {
    store: () => built.store,
    anchor: () => (committed ?? built).session.anchor().oid,
    /** A server render lands with the page at `oid` (the router refresh a write's `revalidatePath` brings). */
    render(oid: string) {
      commit({ doc: structuredClone(server.docs.get(oid)!), anchor: { oid } });
    },
    /** A re-read's answer is in; its rebuild renders with `withProp` when a prop lands in the same commit. */
    reread(answer = server.reread(), withProp?: string) {
      committed?.session.retire();
      const out = onReread(state, answer, lastProp);
      state = out.state;
      if (out.build) buildFrom = out.build;
      if (withProp === undefined) commit();
      else ed.render(withProp);
    },
    /** A publish, discard, withdraw or revert of the open page answered ok: retire at once, re-read, build. */
    resolve() {
      state = onResolved(state);
      committed?.session.retire();
    },
    /** Fires the armed structural autosaves. */
    fire() {
      while (armed.length) armed.shift()!();
    },
  };
  return ed;
}

const addFaq = (store: SzerkesztoTar): string => {
  const add = store.blokkFelvesz('solution-faq');
  assert.equal(add.ok, true);
  return add.ok ? add.blokkId : '';
};
const flush = () => new Promise((r) => setImmediate(r));

test('LU-01 the first draft save\'s late render does not bring back the items a save in flight removed (6 → 1 → 6)', async () => {
  const server = casServer();
  const ed = pane(server);
  const blokkId = addFaq(ed.store());
  const save1 = ed.store().ment();
  await flush(); // the queue sends in a microtask
  server.release();
  assert.equal((await save1).ok, true);

  // the trim, and its save in flight
  for (let i = 0; i < 5; i++) assert.equal(ed.store().elemTorol(blokkId, ['items'], 0).ok, true);
  const save2 = ed.store().ment();
  await flush();
  // meanwhile the first save's render lands: published → draft, the page as save 1 left it
  ed.render('s1');
  server.release();
  await save2;
  const save3 = ed.store().ment();
  await flush();
  server.release();
  await save3;

  assert.deepEqual(server.history.slice(0, 2), [6, 1]);
  assert.ok(!server.history.slice(2).includes(6), `an older snapshot was saved over the trim: ${server.history.join(' → ')}`);
  assert.equal(items(server.docs.get(server.head)!), 1, 'the server keeps the trim');
  assert.equal(items(ed.store().lapMost()), 1, 'the pane shows the trimmed block');
});

test('LU-02 two saves of one store at once (autosave and the door\'s ment()) go out in order: the newer lands last', async () => {
  const server = casServer();
  const ed = pane(server);
  const blokkId = addFaq(ed.store());
  const older = ed.store().ment(); // 6 items
  for (let i = 0; i < 5; i++) ed.store().elemTorol(blokkId, ['items'], 0);
  const newer = ed.store().ment(); // 1 item
  await flush();
  assert.equal(server.pending.length, 1, 'the second save waits for the first answer');
  server.release();
  await flush();
  server.release();
  const [a, b] = await Promise.all([older, newer]);
  assert.equal(a.ok && b.ok, true);
  assert.deepEqual(server.history, [6, 1]);
  assert.equal(items(server.docs.get(server.head)!), 1);
  assert.equal(ed.store().allapot().mentetlen, false);
});

for (const when of ['before the retire', 'after the rebuild'] as const) {
  test(`LU-03 a discard rebuilds the store; the old store's armed autosave (${when}) does not bring the discarded draft back`, async () => {
    const server = casServer();
    const ed = pane(server);
    const blokkId = addFaq(ed.store());
    const s = ed.store().ment();
    await flush(); // the queue sends in a microtask
    server.release();
    await s;
    const old = ed.store();
    old.elemTorol(blokkId, ['items'], 0); // a structural edit: its autosave is armed
    if (when === 'before the retire') {
      ed.fire(); // it goes out while the discard is in flight, with the store's own anchor
      await flush();
    }
    const d = server.discard('s1');
    assert.equal(d.ok, true);
    ed.resolve();
    ed.reread();
    ed.render(d.ok ? d.verzio : '');
    if (when === 'after the rebuild') ed.fire();
    await flush();
    server.release();
    await flush();
    assert.deepEqual(server.history, [6], `the discarded draft came back: ${server.history.join(' → ')}`);
    assert.equal(items(server.docs.get(server.head)!), 0, 'the server keeps the published page');
    assert.equal(items(ed.store().lapMost()), 0, 'the pane shows the published page');
  });
}

test('LU-04 the first manual Save on a published page is the pane\'s own: what was typed during the round trip stays', async () => {
  const server = casServer();
  const ed = pane(server);
  const blokkId = addFaq(ed.store());
  const save = ed.store().ment(); // the Save button goes through the store
  await flush();
  assert.equal(ed.store().mezoIr(blokkId, ['items', 0, 'q'], 'typed meanwhile').ok, true);
  server.release();
  const v = await save;
  ed.render(v.ok ? (v as unknown as { verzio: string }).verzio : ''); // published → draft, the echo of the Save
  const q = (ed.store().lapMost().blocks[0]?.props as { items: { q: string }[] }).items[0]?.q;
  assert.equal(q, 'typed meanwhile', 'the echo did not rebuild the store over the typing');
  assert.equal(ed.store().allapot().mentetlen, true);
});

test('LU-05 a render that still carries the old prop rebuilds nothing and leaves the store\'s own anchor', async () => {
  const server = casServer();
  const ed = pane(server);
  const before = ed.store();
  addFaq(ed.store());
  const s = ed.store().ment();
  await flush(); // the queue sends in a microtask
  server.release();
  await s;
  ed.render('p0'); // an urgent render with the props of before the save
  assert.equal(ed.store(), before, 'no rebuild');
  assert.equal(ed.anchor(), 's1', 'the old prop does not put its anchor back');
});

test('LU-06 a discard, then a render with the stale draft prop: no rebuild from it, the old store\'s autosave stays refused', async () => {
  const server = casServer();
  const ed = pane(server);
  const blokkId = addFaq(ed.store());
  const s = ed.store().ment();
  await flush(); // the queue sends in a microtask
  server.release();
  await s;
  const sentBefore = server.sentWith.length;
  ed.store().elemTorol(blokkId, ['items'], 0);
  const d = server.discard(ed.anchor());
  ed.resolve();
  server.docs.set('s0-stale', withItems(6, blokkId));
  ed.render('s0-stale'); // a render carrying an older draft prop lands while the re-read runs
  ed.fire();
  await flush();
  assert.equal(server.sentWith.length, sentBefore, 'the retired store sent nothing');
  ed.reread();
  ed.render(d.ok ? d.verzio : '');
  assert.equal(items(ed.store().lapMost()), 0, 'built from the re-read, not from the stale prop');
});

test('LU-07 an outside write lands during a discard call; the old store\'s autosave after the answer is refused', async () => {
  const server = casServer();
  const ed = pane(server);
  const blokkId = addFaq(ed.store());
  const s = ed.store().ment();
  await flush(); // the queue sends in a microtask
  server.release();
  await s;
  ed.store().elemTorol(blokkId, ['items'], 0);
  const d = server.discard(ed.anchor());
  const x = server.outside(withItems(2)); // committed before the discard's answer is handled
  ed.render(x); // the store has unsaved work: it stays
  ed.resolve();
  ed.fire();
  ed.reread();
  await flush();
  server.release();
  await flush();
  assert.equal(d.ok, true);
  assert.deepEqual(server.history, [6], 'only the first save landed');
  assert.equal(items(ed.store().lapMost()), 2, 'the re-read shows the outside write');
  assert.equal(ed.anchor(), x);
});

test('LU-08 a re-read replaces the store; the old store\'s armed autosave is refused and the new one saves', async () => {
  const server = casServer();
  const ed = pane(server);
  const blokkId = addFaq(ed.store());
  const s = ed.store().ment();
  await flush(); // the queue sends in a microtask
  server.release();
  await s;
  ed.store().elemTorol(blokkId, ['items'], 0);
  const x = server.outside(withItems(3));
  ed.reread({ doc: withItems(3), anchor: { oid: x } });
  ed.fire();
  await flush();
  assert.equal(server.pending.length, 0, 'the old store sent nothing');
  ed.store().elemTorol('kint', ['items'], 0);
  const v = ed.store().ment();
  await flush();
  server.release();
  assert.equal((await v).ok, true, 'the new store saves with the re-read anchor');
  assert.deepEqual(server.history, [6, 2]);
});

test('LU-09 a re-read finds a draft, the person discards it: the structural autosave never writes the discarded draft', async () => {
  const server = casServer();
  const ed = pane(server);
  const m = server.outside(withItems(4)); // Claude writes a draft through MCP; the prop still says published
  ed.reread(); // the pane follows it (paneFollows)
  assert.equal(items(ed.store().lapMost()), 4);
  const draftStore = ed.store();
  draftStore.elemTorol('kint', ['items'], 0); // armed on the draft's store
  const d = server.discard(ed.anchor());
  assert.equal(d.ok, true, `the discard is sent with the re-read anchor ${m}`);
  ed.resolve();
  ed.reread();
  ed.render(d.ok ? d.verzio : ''); // the discard's render: published, the store's anchor already
  ed.fire();
  await flush();
  assert.equal(server.pending.length, 0, 'the draft store sent nothing');
  addFaq(ed.store()); // a structural edit on the rebuilt store: its autosave goes out
  ed.fire();
  await flush();
  server.release();
  await flush();
  assert.deepEqual(server.history, [6], `the discarded draft was written: ${server.history.join(' → ')}`);
  assert.equal(server.sentWith.at(-1), d.ok ? d.verzio : '');
});

test('LU-10 a re-read and a newer prop in one commit: the store never pairs the re-read document with the newer anchor', async () => {
  const server = casServer();
  const ed = pane(server);
  const m = server.outside(withItems(4));
  const answer = server.reread(); // the re-read reads m …
  const n = server.outside(withItems(2)); // … and a newer write lands before its rebuild renders
  ed.reread(answer, n); // the rebuild and the prop n in the same commit
  const doc = ed.store().lapMost();
  assert.equal(ed.anchor(), n);
  assert.equal(items(doc), 2, `the store holds ${items(doc)} items with anchor ${ed.anchor()} (the re-read read ${m})`);
  ed.store().elemTorol('kint', ['items'], 0);
  const v = ed.store().ment();
  await flush();
  server.release();
  assert.equal((await v).ok, true);
  assert.deepEqual(server.history, [1], 'the save is the newer page minus one item, not the re-read page');
});

for (const when of ['before the retire', 'after the rebuild'] as const) {
  test(`LU-11 a door revert of the open page while a draft is open: the old store's save (${when}) never overwrites it`, async () => {
    const server = casServer();
    const ed = pane(server);
    const blokkId = addFaq(ed.store());
    const s = ed.store().ment();
    await flush(); // the queue sends in a microtask
    server.release();
    await s;
    ed.store().elemTorol(blokkId, ['items'], 0); // armed
    if (when === 'before the retire') {
      ed.fire(); // it goes out while the revert is in flight
      await flush();
    }
    const r = server.outside(withItems(3)); // the revert writes the open page's draft (no source flip)
    ed.resolve();
    ed.reread();
    ed.render(r);
    if (when === 'after the rebuild') ed.fire();
    await flush();
    server.release();
    await flush();
    assert.deepEqual(server.history, [6], 'the old store wrote nothing over the revert');
    assert.equal(items(server.docs.get(server.head)!), 3);
    assert.equal(items(ed.store().lapMost()), 3, 'the pane shows the reverted draft');
  });
}

test('LU-12 the Save button and an armed autosave at once: sent one after the other, the second with the first\'s answer', async () => {
  const server = casServer();
  const ed = pane(server);
  const blokkId = addFaq(ed.store());
  ed.store().elemTorol(blokkId, ['items'], 0); // the autosave is armed
  const button = ed.store().ment();
  ed.fire();
  await flush();
  server.release();
  await flush();
  server.release();
  assert.equal((await button).ok, true);
  await flush();
  assert.deepEqual(server.sentWith, ['p0', 's1']);
  assert.deepEqual(server.history, [5, 5]);
  assert.equal(ed.anchor(), 's2');
});
