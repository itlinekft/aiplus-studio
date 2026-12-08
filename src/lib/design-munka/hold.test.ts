import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ContentStoreConflictError, type ContentStore, type ContentWrite } from '../content-store/contract.ts';
import { createMemoryAuditBackend } from '../studio/audit/index.ts';
import type { EditorRole, Subject } from '../studio/types.ts';
import {
  HOLD_CHECK_MS,
  HOLD_DEFAULT_SECONDS,
  HOLD_MAX_SECONDS,
  HOLD_MIN_SECONDS,
  HOLD_RESERVE_MS,
  HOLD_STALE_SECONDS,
  awaitPack,
  designJobHeld,
  designSubmitHeld,
  holdSeconds,
  packNear,
  type HoldCall,
} from './hold.ts';
import { HELD_AGAIN_STEP, munkaValaszKi } from './mcp.ts';
import { MUNKA_HIBAK, POLL_AFTER_SECONDS, atmenet, munkaJson, munkaKulcs, ujMunka, type DesignMunka, type MunkaAllapot } from './munka.ts';
import { BATCH_CHARS, PART_CHARS, answerKey, designPackGet, designPackSubmit, packFlow, packKey } from './pack.ts';

// SELFTEST: the held call. `submit_design_pack` and `get_design_job` wait on the server for the worker's next pack and
// answer with it; no sleep in the client's Claude. Invented fixtures, a fake clock and a fake sleep: no real timer runs.

const NOW = new Date('2026-12-06T10:00:00.000Z');
const ID = 'dm-20261206-abc123';
const ORIGIN = 'https://x.pelda.hu';
const SECRET_TEXT = 'A pék kovászos kenyere hajnalban sül.';

function memoryStore() {
  const files = new Map<string, Uint8Array>();
  const changed = new Map<string, number>();
  let head = 0;
  let reads = 0;
  /** Throws on every read from this read count on (a store that went away mid-hold). */
  let failFrom = Number.POSITIVE_INFINITY;
  const afterCommit: (() => void)[] = [];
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
      reads += 1;
      if (reads >= failFrom) throw new Error('store unavailable');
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
      const v = apply(writes);
      for (const f of afterCommit.splice(0)) f();
      return v;
    },
  };
  const put = (path: string, text: string) => apply([{ op: 'put', path, bytes: new TextEncoder().encode(text) }]);
  const json = (path: string) => {
    const b = files.get(path);
    return b ? JSON.parse(new TextDecoder().decode(b)) : null;
  };
  return { store, put, json, afterCommit, reads: () => reads, failAfter: (n: number) => void (failFrom = reads + n + 1) };
}
type Mem = ReturnType<typeof memoryStore>;

const subject = (role: EditorRole = 'szerkeszto'): Subject => ({
  origin: 'machine',
  editor: { id: `machine-${role}`, kind: 'human', email: 'x@pelda.hu', displayName: 'X', role, status: 'active', tokenVersion: 1, secrets: [] },
});

const packDoc = (pack: string, inputs: Record<string, string>, outputs: string[]) =>
  JSON.stringify({ v: 1, job: ID, pack, model: 'claude-opus-5-5', instruction: `Write ${pack}. ${SECRET_TEXT}`, inputs, outputs, issued: NOW.toISOString() });

/** An answer closed `agoS` seconds before NOW (the worker has not published the next pack since). */
const closedAnswer = (pack: string, agoS: number) =>
  JSON.stringify({ v: 1, job: ID, pack, files: { 'tema.css': ':root{}' }, done: true, updated: new Date(NOW.getTime() - agoS * 1000).toISOString() });

const SKIN = () => packDoc('skin', { 'design/fejlec.html': '<header>Pék</header>' }, ['tema.css', 'Header.tsx']);
const SECTION = () => packDoc('section:0', { 'szakasz.html': `<section>${SECRET_TEXT}</section>` }, ['blokk/0.json']);

/** A job; `startedAgoS`: how long before NOW the worker took it up (the run's start). */
function job(allapot: 'varakozik' | 'fut' = 'fut', startedAgoS = 0): { s: Mem; m: DesignMunka } {
  const s = memoryStore();
  const start = new Date(NOW.getTime() - startedAgoS * 1000);
  const q = ujMunka({ id: ID, verzio: 1, kerte: 'e1', most: start });
  const m = allapot === 'fut' ? atmenet(q, 'fut', start) : q;
  s.put(munkaKulcs(ID), munkaJson(m));
  return { s, m };
}

/** The worker's side of the store: what it writes while the client's call is held. */
const worker = (s: Mem, m: DesignMunka) => ({
  publish: (doc: string) => void s.put(packKey(ID), doc),
  move: (hova: MunkaAllapot, extra: Parameters<typeof atmenet>[3] = {}) => {
    const next = atmenet(m, hova, NOW, extra);
    s.put(munkaKulcs(ID), munkaJson(next));
    return next;
  },
});

/** A fake clock; `sleep` advances it and runs what the worker does during that pause (keyed by the sleep's number). */
function clock(during: Record<number, () => void> = {}) {
  let t = NOW.getTime();
  let sleeps = 0;
  return {
    now: () => t,
    sleep: async (ms: number) => {
      sleeps += 1;
      t += ms;
      during[sleeps]?.();
    },
    sleeps: () => sleeps,
    seconds: () => (t - NOW.getTime()) / 1000,
  };
}

/** The hold switched on with the planned value. The tests name it, so they hold whatever `HOLD_DEFAULT_SECONDS` is. */
const ON = 50;
const call = (seconds = ON): HoldCall => ({ started: NOW.getTime(), seconds, eredet: ORIGIN });
const writer = (store: ContentStore) => ({ store, subject: subject(), audit: { backend: createMemoryAuditBackend() }, most: () => NOW });

/** The skin pack answered and closed, exactly as the tool does it. */
async function closeSkin(s: Mem): Promise<Record<string, unknown>> {
  const v = (await designPackSubmit(writer(s.store), { pack: 'skin', files: [{ file: 'tema.css', content: ':root{}' }], done: true })) as Record<string, unknown>;
  assert.equal(v.ok, true);
  return v;
}

const NO_WAIT_WORDS = /másodperc múlva|perc múlva|Nézz vissza/;
/** Checks of a held call that runs out: at 0, 3, … s, the last one starting no later than the budget minus the reserve. */
const SLEEPS_TO_BOUND = Math.floor((ON * 1000 - HOLD_RESERVE_MS) / HOLD_CHECK_MS);

test('DH-01 the hold time is one setting with one default: unset is HOLD_DEFAULT_SECONDS, 0 is off, a bad value is off with a warning that names the fix', () => {
  // the default lives in one constant; it is 50 (on) or 0 (off until the Cowork proof), and both are tested below
  assert.ok([0, ON].includes(HOLD_DEFAULT_SECONDS));
  assert.equal(holdSeconds({}), HOLD_DEFAULT_SECONDS);
  assert.equal(holdSeconds({ STUDIO_DESIGN_HOLD_SECONDS: '' }), HOLD_DEFAULT_SECONDS);
  assert.equal(holdSeconds({ STUDIO_DESIGN_HOLD_SECONDS: '0' }), 0);
  assert.equal(holdSeconds({ STUDIO_DESIGN_HOLD_SECONDS: ' 50 ' }), 50);
  assert.equal(holdSeconds({ STUDIO_DESIGN_HOLD_SECONDS: String(HOLD_MIN_SECONDS) }), HOLD_MIN_SECONDS);
  assert.equal(holdSeconds({ STUDIO_DESIGN_HOLD_SECONDS: String(HOLD_MAX_SECONDS) }), HOLD_MAX_SECONDS);
  const warned: string[] = [];
  const warn = console.warn;
  console.warn = (...a: unknown[]) => void warned.push(a.join(' '));
  try {
    for (const bad of ['abc', '-1', '500', '12.5', '50s', '5']) assert.equal(holdSeconds({ STUDIO_DESIGN_HOLD_SECONDS: bad }), 0, bad);
  } finally {
    console.warn = warn;
  }
  assert.equal(warned.length, 6);
  assert.match(warned[0]!, /STUDIO_DESIGN_HOLD_SECONDS is not 0 or a whole number of 15–100: the hold is off\. Set it to a number in that range/);
  assert.ok(HOLD_CHECK_MS > 2000, 'a check must come after the git store\'s head cache (2 s) ran out');
  assert.ok(HOLD_MIN_SECONDS * 1000 >= HOLD_RESERVE_MS + HOLD_CHECK_MS, 'the smallest hold still has one pause in it');
  assert.ok(ON * 1000 + 2 * HOLD_CHECK_MS < 60_000, 'a call of the planned value ends under a client limit of 60 s');
});

test('DH-02 pack ready at once: the next pack is already there on the first check, so the answer carries it with no pause', async () => {
  // submit: the worker publishes the next pack before the first check after the commit
  const { s, m } = job();
  s.put(packKey(ID), SKIN());
  s.afterCommit.push(() => worker(s, m).publish(SECTION()));
  const c = clock();
  const v = await designSubmitHeld({ store: s.store, ...c }, await closeSkin(s), call());
  assert.equal(c.sleeps(), 0);
  assert.equal(v.pack, 'skin', 'the answered pack stays where an older client reads it');
  assert.equal((v.next as { pack: string }).pack, 'section:0');
  assert.equal(v.pollAfterSeconds, 0);
  assert.equal('job' in v, false);

  // get_design_job: a pack waits, the answer carries it beside the `pack` summary an older client reads
  const g = await designJobHeld({ store: s.store, ...c }, m, call());
  assert.equal(c.sleeps(), 0);
  assert.deepEqual(g.pack, { waiting: true, id: 'section:0', outputs: 1, received: 0 });
  const overview = (await designPackGet({ store: s.store }, {})) as Record<string, unknown>;
  const expected: Record<string, unknown> = { ...overview };
  for (const k of ['ok', 'id', 'nextStep']) delete expected[k];
  assert.deepEqual(g.next, expected, '`next` is what get_design_pack gives without parameters');
  assert.equal(g.pollAfterSeconds, 0);
  assert.match(String(g.nextStep), /a `next` mezőben/);
  assert.match(String(g.nextStep), /ne hívd a get_design_pack-ot és a get_design_job-ot/);
});

test('DH-03 pack ready during the hold: the call waits two checks, then answers with the pack and its first batch', async () => {
  const { s, m } = job();
  s.put(packKey(ID), SKIN());
  const c = clock({ 2: () => worker(s, m).publish(SECTION()) });
  const v = await designSubmitHeld({ store: s.store, ...c }, await closeSkin(s), call());
  assert.equal(c.sleeps(), 2);
  assert.equal(c.seconds(), 6);
  const next = v.next as { pack: string; instruction: string; outputs: string[]; batch: number; batches: number; files: { file: string; text: string }[]; received: string[] };
  assert.equal(next.pack, 'section:0');
  assert.deepEqual(next.outputs, ['blokk/0.json']);
  assert.deepEqual([next.batch, next.batches], [1, 1]);
  assert.equal(next.files[0]!.file, 'szakasz.html');
  assert.match(next.files[0]!.text, /kovászos/);
  assert.deepEqual(next.received, [], 'the closed answer of the earlier pack is not this pack\'s');
  assert.equal('nextStep' in next, false);
  // every field of the answer before the hold is still there
  assert.deepEqual([v.ok, v.id, v.pack, v.received, v.missing, v.done], [true, ID, 'skin', ['tema.css'], ['Header.tsx'], true]);
  assert.equal(v.pollAfterSeconds, 0);
  assert.match(String(v.nextStep), /^A válaszod megérkezett\. A következő lépés ebben a válaszban van/);
  assert.match(String(v.nextStep), /a `pack` értéke a `next\.pack`/);
  assert.doesNotMatch(String(v.nextStep), NO_WAIT_WORDS);
  // the pack that came in the answer is answered without a get_design_pack call
  const done = (await designPackSubmit(writer(s.store), { pack: next.pack, files: [{ file: 'blokk/0.json', content: '{}' }], done: true })) as Record<string, unknown>;
  assert.equal(done.ok, true);

  // the same on get_design_job: held from an answered pack to the next one
  const again = job();
  again.s.put(packKey(ID), SKIN());
  await closeSkin(again.s);
  const c2 = clock({ 3: () => worker(again.s, again.m).publish(SECTION()) });
  const g = await designJobHeld({ store: again.s.store, ...c2 }, again.m, call());
  assert.equal(c2.sleeps(), 3);
  assert.equal((g.next as { pack: string }).pack, 'section:0');
  assert.equal(g.pollAfterSeconds, 0);
});

test('DH-04 the hold runs out while a pack is near: the call ends inside its time budget and says to call again now, never to wait', async () => {
  const { s, m } = job();
  s.put(packKey(ID), SKIN());
  const c = clock();
  const v = await designSubmitHeld({ store: s.store, ...c }, await closeSkin(s), call());
  assert.equal(c.sleeps(), SLEEPS_TO_BOUND, 'checks at 0, 3, … 39 s of a 50 s budget');
  assert.ok(c.seconds() * 1000 <= ON * 1000 - HOLD_RESERVE_MS, 'the last check starts with the reserve still free');
  assert.equal('next' in v, false);
  assert.equal('job' in v, false);
  assert.equal(v.pollAfterSeconds, 0);
  assert.equal(v.nextStep, `A válaszod megérkezett. ${HELD_AGAIN_STEP}`);
  assert.doesNotMatch(String(v.nextStep), NO_WAIT_WORDS);
  assert.match(String(v.nextStep), /ne futtass sleep parancsot/);

  // the next get_design_job is held the same way, and the pack that arrives in it comes back
  const c2 = clock({ 5: () => worker(s, m).publish(SECTION()) });
  const g = await designJobHeld({ store: s.store, ...c2 }, m, call());
  assert.equal(c2.sleeps(), 5);
  assert.equal((g.next as { pack: string }).pack, 'section:0');

  // a run that just started and has no pack yet: held, and at the bound "call again now"
  const fresh = job('fut', 20);
  const c3 = clock();
  const b = await designJobHeld({ store: fresh.s.store, ...c3 }, fresh.m, call());
  assert.equal(c3.sleeps(), SLEEPS_TO_BOUND);
  assert.equal(b.allapot, 'fut');
  assert.equal(b.pollAfterSeconds, POLL_AFTER_SECONDS.heldAgain);
  assert.equal(b.nextStep, HELD_AGAIN_STEP);
  assert.equal('next' in b, false);
});

test('DH-05 the long last wait: a look is still held, but at its bound the answer is the long round, not a call every minute', async () => {
  // the last answer was closed over two minutes ago: the gates, the install, the preview build
  const { s, m } = job('fut', 900);
  s.put(packKey(ID), SKIN());
  s.put(answerKey(ID), closedAnswer('skin', POLL_AFTER_SECONDS.packFlowWindow + 5));
  const c = clock();
  const late = await designJobHeld({ store: s.store, ...c }, m, call());
  assert.equal(c.sleeps(), SLEEPS_TO_BOUND, 'the look is held: the preview may land in it');
  assert.equal(late.pollAfterSeconds, POLL_AFTER_SECONDS.working);
  assert.match(String(late.nextStep), /3 perc múlva/);
  assert.equal(packNear(m, c.now(), new Date(NOW.getTime() - 125_000).toISOString()), false);

  // right after an answer the pack is near; the window is counted at the bound, not at the call's start
  const near = job('fut', 900);
  near.s.put(packKey(ID), SKIN());
  near.s.put(answerKey(ID), closedAnswer('skin', POLL_AFTER_SECONDS.packFlowWindow - 20));
  const edge = await designJobHeld({ store: near.s.store, ...clock() }, near.m, call());
  assert.equal(edge.pollAfterSeconds, POLL_AFTER_SECONDS.working, '100 s at the start, 139 s at the bound: the window is over');
  const justIn = job('fut', 900);
  justIn.s.put(packKey(ID), SKIN());
  justIn.s.put(answerKey(ID), closedAnswer('skin', 30));
  assert.equal((await designJobHeld({ store: justIn.s.store, ...clock() }, justIn.m, call())).pollAfterSeconds, POLL_AFTER_SECONDS.heldAgain, '30 s + 39 s: a pack is near');

  // a run with no pack long after its start (the operator runs the model step): the long round
  const noPacks = job('fut', POLL_AFTER_SECONDS.firstPackWindow + 60);
  const c2 = clock();
  const op = await designJobHeld({ store: noPacks.s.store, ...c2 }, noPacks.m, call());
  assert.equal(c2.sleeps(), SLEEPS_TO_BOUND);
  assert.equal(op.pollAfterSeconds, POLL_AFTER_SECONDS.working);

  // a running job with no sign of life for half an hour is not held at all: its worker may be gone
  const dead = job('fut', HOLD_STALE_SECONDS + 1);
  const c3 = clock();
  const gone = await designJobHeld({ store: dead.s.store, ...c3 }, dead.m, call());
  assert.equal(c3.sleeps(), 0);
  assert.deepEqual(gone, munkaValaszKi(dead.m, ORIGIN, NOW), 'the answer before the hold');
  assert.equal(gone.pollAfterSeconds, POLL_AFTER_SECONDS.working);
});

test('DH-06 the job ends red or reaches the preview during the hold: the answer carries the job\'s state and its way out', async () => {
  const { s, m } = job();
  s.put(packKey(ID), SKIN());
  const c = clock({ 2: () => void worker(s, m).move('hiba', { hiba: { kod: 'kapu_piros', leletek: 3 } }) });
  const v = await designSubmitHeld({ store: s.store, ...c }, await closeSkin(s), call());
  assert.equal(c.sleeps(), 2);
  const red = v.job as { allapot: string; hiba: { kod: string; leletek: number }; pollAfterSeconds: null };
  assert.equal(red.allapot, 'hiba');
  assert.deepEqual([red.hiba.kod, red.hiba.leletek], ['kapu_piros', 3]);
  assert.equal(v.pollAfterSeconds, null, 'nothing more comes without the person');
  assert.equal(v.nextStep, `A válaszod megérkezett. ${MUNKA_HIBAK.kapu_piros.nextStep} Új munkát csak a szerkesztő igenje után indíts: az egy teljes újabb futás.`);
  assert.equal('next' in v, false);
  assert.deepEqual(v.job, munkaValaszKi(atmenet(m, 'hiba', NOW, { hiba: { kod: 'kapu_piros', leletek: 3 } }), ORIGIN, new Date(c.now())), 'the same object get_design_job gives');

  // a pack file left beside a job that went red is not offered: packs count only while the run is alive
  const left = job();
  left.s.put(packKey(ID), SECTION());
  const redJob = worker(left.s, left.m).move('hiba', { hiba: { kod: 'pack_not_answered' } });
  const c1 = clock();
  const after = await designJobHeld({ store: left.s.store, ...c1 }, redJob, call());
  assert.equal(c1.sleeps(), 0);
  assert.equal('next' in after, false);
  assert.equal('pack' in after, false);

  const p = job();
  p.s.put(packKey(ID), SKIN());
  await closeSkin(p.s);
  const atvetel = { lapok: 1, szovegek: 4, seo: 1, beallitas: 0, nemAtvitt: [] };
  const c2 = clock({ 4: () => void worker(p.s, p.m).move('elonezeten', { futas: 'futas-1', elonezet: 'https://elo.pelda.hu', atvetel }) });
  const g = await designJobHeld({ store: p.s.store, ...c2 }, p.m, call());
  assert.equal(c2.sleeps(), 4);
  assert.equal(g.allapot, 'elonezeten');
  assert.equal(g.elonezet, 'https://elo.pelda.hu');
  assert.ok(g.elesitesTerv, 'the go-live plan comes with the preview');
  assert.equal(g.pollAfterSeconds, null);
  assert.match(String(g.nextStep), /Az előnézet kész/);
});

test('DH-07 two calls held at once for one job: both get the same pack, and its second answer is refused whatever came since', async () => {
  const { s, m } = job();
  s.put(packKey(ID), SKIN());
  await closeSkin(s);
  let pauses = 0;
  const shared = () => {
    pauses += 1;
    if (pauses === 3) worker(s, m).publish(SECTION());
  };
  const a = clock({ 1: shared, 2: shared, 3: shared, 4: shared });
  const b = clock({ 1: shared, 2: shared, 3: shared, 4: shared });
  const [ga, gb] = await Promise.all([designJobHeld({ store: s.store, ...a }, m, call()), designJobHeld({ store: s.store, ...b }, m, call())]);
  assert.equal((ga.next as { pack: string }).pack, 'section:0');
  assert.deepEqual(gb.next, ga.next);
  assert.ok(a.sleeps() >= 1 && b.sleeps() >= 1, 'both calls were held');

  const answer = { pack: 'section:0', files: [{ file: 'blokk/0.json', content: '{"b":2}' }], done: true };
  const first = (await designPackSubmit(writer(s.store), { pack: 'section:0', files: [{ file: 'blokk/0.json', content: '{"a":1}' }], done: true })) as Record<string, unknown>;
  assert.equal(first.ok, true);
  // (1) the pack is still the current one: the answer is closed
  const second = (await designPackSubmit(writer(s.store), answer)) as Record<string, unknown>;
  assert.deepEqual([second.ok, second.error], [false, 'pack_done']);
  assert.deepEqual(s.json(answerKey(ID)).files, { 'blokk/0.json': '{"a":1}' }, 'the first answer stands');
  // a refusal is not held: it passes through as it is
  const c = clock();
  assert.equal(await designSubmitHeld({ store: s.store, ...c }, second, call()), second);
  assert.equal(c.sleeps(), 0);
  // (2) the worker already published the next pack: the late answer is not this pack's, and is not to be sent again
  worker(s, m).publish(packDoc('section:1', { 'szakasz.html': '<section>Két</section>' }, ['blokk/0.json']));
  const late = (await designPackSubmit(writer(s.store), answer)) as Record<string, unknown>;
  assert.deepEqual([late.ok, late.error], [false, 'pack_mismatch']);
  assert.match(String(late.nextStep), /^Ezt a választ ne küldd be újra\./);
  // (3) the job left the theme run: nothing waits
  worker(s, m).move('hiba', { hiba: { kod: 'kapu_piros', leletek: 1 } });
  const ended = (await designPackSubmit(writer(s.store), answer)) as Record<string, unknown>;
  assert.deepEqual([ended.ok, ended.error], [false, 'no_pack']);
  assert.deepEqual(s.json(answerKey(ID)).files, { 'blokk/0.json': '{"a":1}' }, 'nothing was written by the three refusals');
});

test('DH-08 an older client loses nothing: every field it reads keeps its name and type, and with the hold off the answers are the ones before', async () => {
  const { s, m } = job();
  s.put(packKey(ID), SKIN());
  const flow = await packFlow(s.store, m);
  const before = munkaValaszKi(m, ORIGIN, NOW, flow.waiting, flow.answeredAt);

  // hold on: the old fields are all there, with the same values except the sentence
  const held = await designJobHeld({ store: s.store, ...clock() }, m, call());
  for (const [k, v] of Object.entries(before)) {
    assert.ok(k in held, `get_design_job lost ${k}`);
    assert.equal(typeof held[k], typeof v, `get_design_job changed the type of ${k}`);
    if (k !== 'nextStep') assert.deepEqual(held[k], v, k);
  }
  assert.deepEqual(Object.keys(held).filter((k) => !(k in before)), ['next'], 'the only new field');

  // hold off (the setting or the default at 0): field for field the answer before the hold
  const off = clock();
  assert.deepEqual(await designJobHeld({ store: s.store, ...off }, m, call(0)), before);
  const submitted = await closeSkin(s);
  assert.equal(await designSubmitHeld({ store: s.store, ...off }, submitted, call(0)), submitted, 'the very object designPackSubmit returned');
  assert.equal(submitted.pollAfterSeconds, POLL_AFTER_SECONDS.afterAnswer);
  const answered = await packFlow(s.store, m);
  assert.deepEqual(await designJobHeld({ store: s.store, ...off }, m, call(0)), munkaValaszKi(m, ORIGIN, NOW, answered.waiting, answered.answeredAt));
  assert.equal((await designJobHeld({ store: s.store, ...off }, m, call(0))).pollAfterSeconds, POLL_AFTER_SECONDS.packFlow);
  assert.equal(off.sleeps(), 0);

  // a held submit keeps the old submit fields and their types
  const again = job();
  again.s.put(packKey(ID), SKIN());
  const plain = await closeSkin(again.s);
  const withHold = await designSubmitHeld({ store: again.s.store, ...clock({ 1: () => worker(again.s, again.m).publish(SECTION()) }) }, plain, call());
  for (const [k, v] of Object.entries(plain)) {
    assert.ok(k in withHold, `submit_design_pack lost ${k}`);
    assert.equal(typeof withHold[k], typeof v, `submit_design_pack changed the type of ${k}`);
  }
  assert.deepEqual(Object.keys(withHold).filter((k) => !(k in plain)), ['next']);
});

test('DH-09 a store error during the hold ends it: the committed answer stands, the call still answers, and it never says "call again now"', async () => {
  const { s, m } = job();
  s.put(packKey(ID), SKIN());
  const submitted = await closeSkin(s);
  const c = clock({ 2: () => s.failAfter(0) });
  const warned: string[] = [];
  const warn = console.warn;
  console.warn = (...a: unknown[]) => void warned.push(a.join(' '));
  let v: Record<string, unknown>;
  let first: Record<string, unknown>;
  try {
    v = await designSubmitHeld({ store: s.store, ...c }, submitted, call());
    // the store is still away: the first read of the next hold fails too, and the call still answers
    first = await designSubmitHeld({ store: s.store, ...clock() }, submitted, call());
    // get_design_job's first read error is thrown, as before the hold
    await assert.rejects(designJobHeld({ store: s.store, ...clock() }, m, call()), /store unavailable/);
  } finally {
    console.warn = warn;
  }
  assert.equal(c.sleeps(), 2);
  assert.equal(v, submitted, 'the answer before the hold, with its 20 s');
  assert.equal(first, submitted);
  assert.equal(v.pollAfterSeconds, POLL_AFTER_SECONDS.afterAnswer);
  assert.equal(s.json(answerKey(ID)).done, true, 'the answer was committed before the hold');
  assert.ok(warned.length >= 2 && warned.every((w) => /^\[design-hold\] dm-20261206-abc123/.test(w) && /\(Error\)/.test(w)), 'the error is logged by name only');
  assert.equal(warned.some((w) => w.includes('store unavailable')), false);

  // get_design_job: an error on a later check gives the answer before the hold with its suggested wait
  const g = job();
  g.s.put(packKey(ID), SKIN());
  await closeSkin(g.s);
  const c2 = clock({ 3: () => g.s.failAfter(0) });
  console.warn = () => {};
  let a: Record<string, unknown>;
  try {
    a = await designJobHeld({ store: g.s.store, ...c2 }, g.m, call());
  } finally {
    console.warn = warn;
  }
  assert.equal(c2.sleeps(), 3);
  assert.equal(a.pollAfterSeconds, POLL_AFTER_SECONDS.packFlow);
  assert.match(String(a.nextStep), /30 másodperc múlva/);
});

test('DH-10 not held: the queue, a repair pass, a requested go-live or discard, a finished job, a partial or refused submit', async () => {
  const q = job('varakozik');
  const c = clock();
  const waiting = await designJobHeld({ store: q.s.store, ...c }, q.m, call());
  assert.deepEqual(waiting, munkaValaszKi(q.m, ORIGIN, NOW), 'the queue: the answer before the hold');
  assert.match(String(waiting.nextStep), /sorban áll/);

  const fut = atmenet(q.m, 'fut', NOW);
  const base = atmenet(fut, 'elonezeten', NOW, { futas: 'f', elonezet: 'https://elo.pelda.hu' });
  const states: [DesignMunka, number | null][] = [
    [atmenet(fut, 'javit', NOW, { futas: 'f' }), POLL_AFTER_SECONDS.working],
    [base, null],
    [atmenet(base, 'elesites-kerve', NOW, { elesites: { kerte: 'e1', kerve: NOW.toISOString() } }), POLL_AFTER_SECONDS.queued],
    [atmenet(base, 'elvetes-kerve', NOW), POLL_AFTER_SECONDS.queued],
    [atmenet(base, 'lecserelve', NOW), null],
    [atmenet(fut, 'hiba', NOW, { hiba: { kod: 'futtato_hiba' } }), null],
  ];
  for (const [m, poll] of states) {
    const s = memoryStore();
    s.put(munkaKulcs(ID), munkaJson(m));
    const a = await designJobHeld({ store: s.store, ...c }, m, call());
    assert.equal(a.pollAfterSeconds, poll, m.allapot);
    assert.deepEqual(a, munkaValaszKi(m, ORIGIN, NOW), `${m.allapot}: the answer before the hold`);
  }

  // a submit that does not close the answer is not held
  const f = job();
  f.s.put(packKey(ID), SKIN());
  const part = (await designPackSubmit(writer(f.s.store), { pack: 'skin', file: 'tema.css', content: ':root{}' })) as Record<string, unknown>;
  assert.equal(part.done, false);
  assert.equal(await designSubmitHeld({ store: f.s.store, ...c }, part, call()), part);
  const refused = (await designPackSubmit(writer(f.s.store), { pack: 'other', done: true })) as Record<string, unknown>;
  assert.equal(refused.error, 'pack_mismatch');
  assert.equal(await designSubmitHeld({ store: f.s.store, ...c }, refused, call()), refused);
  assert.equal(c.sleeps(), 0, 'none of these paused');
});

test('DH-11 a pack of several batches rides as one batch and says where the later ones come from; the largest answer stays under the client\'s cap', async () => {
  const big = job();
  // text full of quotes and line breaks, the costly case for a JSON answer; three files of one part each
  const dense = '<p class="a">"Kenyér"</p>\n'.repeat(Math.ceil(PART_CHARS / 26)).slice(0, PART_CHARS);
  big.s.put(packKey(ID), packDoc('keep:x', { 'kit.tsx': dense, 'tema.css': dense, 'minta.tsx': dense }, ['kept.tsx']));
  const g = await designJobHeld({ store: big.s.store, ...clock() }, big.m, call());
  const next = g.next as { batches: number; files: { text: string }[] };
  assert.equal(next.batches, 2);
  assert.equal(next.files.reduce((n, f) => n + f.text.length, 0), BATCH_CHARS, 'the answer carries one full batch, never the whole pack');
  assert.match(String(g.nextStep), /A többit a get_design_pack adja, `batch: 2`-től `batch: 2`-ig/);
  // as the tool sends it (pretty-printed JSON): under the 150 000 characters a Claude client takes in one tool result
  assert.ok(JSON.stringify(g, null, 2).length < 150_000, `get_design_job: ${JSON.stringify(g, null, 2).length}`);
  const sub = job();
  sub.s.put(packKey(ID), SKIN());
  const plain = await closeSkin(sub.s);
  const v = await designSubmitHeld(
    { store: sub.s.store, ...clock({ 1: () => worker(sub.s, sub.m).publish(packDoc('keep:x', { 'kit.tsx': dense, 'tema.css': dense, 'minta.tsx': dense }, ['kept.tsx'])) }) },
    plain,
    call(),
  );
  assert.equal((v.next as { batches: number }).batches, 2);
  assert.ok(JSON.stringify({ design: v }, null, 2).length < 150_000, `submit_design_pack: ${JSON.stringify({ design: v }, null, 2).length}`);
});

test('DH-12 a held call logs the job id, seconds and counts, never the pack\'s text; a call that did not wait logs nothing', async () => {
  const { s, m } = job();
  s.put(packKey(ID), SKIN());
  const lines: string[] = [];
  const info = console.info;
  console.info = (...a: unknown[]) => void lines.push(a.join(' '));
  try {
    await designJobHeld({ store: s.store, ...clock() }, m, call()); // the pack waits: no hold, no line
    const submitted = await closeSkin(s);
    lines.length = 0;
    await designSubmitHeld({ store: s.store, ...clock({ 2: () => worker(s, m).publish(SECTION()) }) }, submitted, call());
    await designJobHeld({ store: s.store, ...clock() }, m, call()); // the pack waits again: no line
    const idle = job();
    await designJobHeld({ store: idle.s.store, ...clock() }, idle.m, call(19));
  } finally {
    console.info = info;
  }
  assert.deepEqual(lines, [
    '[design-hold] dm-20261206-abc123 submit_design_pack: held 6 s, 3 check(s), end=pack',
    '[design-hold] dm-20261206-abc123 get_design_job: held 9 s, 4 check(s), end=bound',
  ]);
  assert.equal(lines.some((l) => l.includes('kovász')), false);
});

test('DH-13 the hold reads the job by its id: a job that cannot be read any more ends the hold with the last state', async () => {
  const { s, m } = job();
  const c = clock({ 1: () => void s.put(munkaKulcs(ID), '{"v":2}') });
  const warn = console.warn;
  console.warn = () => {};
  let r: Awaited<ReturnType<typeof awaitPack>>;
  try {
    r = await awaitPack({ store: s.store, ...c }, m, NOW.getTime() + 50_000);
  } finally {
    console.warn = warn;
  }
  assert.deepEqual([r.end, r.checks, r.munka.allapot], ['error', 2, 'fut']);
});
