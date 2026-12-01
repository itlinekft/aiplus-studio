// studio-self-host-setup 12.1: the walk's GitHub calls (design D2, D3). An injected `gh` plays the CLI; the delivery
// shapes follow task 1.2's record (19-digit delivery ids, a ping sent on hook creation), with an invented owner.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { GithubError, ghWrite, hookUrl, parseJsonKeepIds, pingProbe, probeAnswer, readStoreFile, upsertHook } from './github.mjs';

const REPO = 'pelda-owner/pelda-tartalom';
const SECRET = 'CANARYwebhook-0123456789abcdefghijklmnopqrstuvwxyz';
const BIG = '9007199254740993123'; // 19 digits, above 2^53

/** A fake `gh`: `routes` maps `METHOD path` to a handler; every call is recorded. */
function fakeGh(routes) {
  const calls = [];
  const gh = async (args, opts = {}) => {
    calls.push({ args, input: opts.input });
    const method = args.includes('-X') ? args[args.indexOf('-X') + 1] : 'GET';
    const p = args.find((a, i) => i > 0 && !a.startsWith('-') && args[i - 1] !== '-X' && args[i - 1] !== '--input');
    const h = routes[`${method} ${p}`];
    if (!h) return { code: 1, stdout: '', stderr: 'gh: Not Found (HTTP 404)' };
    const out = h({ args, input: opts.input });
    return { code: 0, stdout: typeof out === 'string' ? out : JSON.stringify(out), stderr: '' };
  };
  return { gh, calls };
}

test('a 19-digit delivery id survives the read unrounded', () => {
  const text = `[{"id": ${BIG}, "event": "ping"}, {"id": 12, "guid": "x"}]`;
  assert.notEqual(String(JSON.parse(text)[0].id), BIG, 'a plain parse rounds it');
  const list = parseJsonKeepIds(text);
  assert.equal(list[0].id, BIG);
  assert.equal(list[1].id, '12');
});

test('the ping read: a fresh ping is sent and that delivery is read by its id, never an older one', async () => {
  let pinged = false;
  const old = '9007199254740993001';
  const { gh, calls } = fakeGh({
    [`GET repos/${REPO}/hooks/77/deliveries?per_page=50`]: () =>
      pinged
        ? `[{"id": ${BIG}, "event": "ping", "delivered_at": "2026-11-20T10:01:00Z"}, {"id": ${old}, "event": "ping"}]`
        : `[{"id": ${old}, "event": "ping"}]`,
    [`POST repos/${REPO}/hooks/77/pings`]: () => ((pinged = true), ''),
    [`GET repos/${REPO}/hooks/77/deliveries/${BIG}`]: () => `{"id": ${BIG}, "event": "ping", "status_code": 200, "response": {"payload": "{\\"probe\\":\\"pass\\",\\"code\\":\\"permission\\"}"}}`,
    [`GET repos/${REPO}/hooks/77/deliveries/${old}`]: () => `{"id": ${old}, "response": {"payload": "{\\"probe\\":\\"fail\\",\\"code\\":\\"token_invalid\\"}"}}`,
  });
  const r = await pingProbe(gh, REPO, '77', { sleep: async () => {}, maxPolls: 3 });
  assert.deepEqual(r, { probe: 'pass', code: 'permission', deliveryId: BIG });
  assert.ok(calls.some((c) => c.args.includes(`repos/${REPO}/hooks/77/deliveries/${BIG}`)));
  assert.ok(!calls.some((c) => c.args.includes(`repos/${REPO}/hooks/77/deliveries/${old}`)), 'the older delivery is never read');
});

test('no fresh delivery within the wait fails with its key', async () => {
  const { gh } = fakeGh({
    [`GET repos/${REPO}/hooks/77/deliveries?per_page=50`]: () => '[]',
    [`POST repos/${REPO}/hooks/77/pings`]: () => '',
  });
  await assert.rejects(pingProbe(gh, REPO, '77', { sleep: async () => {}, maxPolls: 2 }), (e) => e instanceof GithubError && e.key === 'setup.pingNotDelivered');
});

test('the probe answer is read into the closed shape', () => {
  assert.deepEqual(probeAnswer({ response: { payload: '{"probe":"fail","code":"stale_head"}' } }), { probe: 'fail', code: 'stale_head' });
  assert.deepEqual(probeAnswer({ status_code: 401, response: { payload: 'unauthorized' } }), { probe: 'fail', code: 'unexpected' });
  assert.deepEqual(probeAnswer({ response: { payload: '{"probe":"fail","code":"made-up"}' } }), { probe: 'fail', code: 'unexpected' });
  assert.deepEqual(probeAnswer({}), { probe: 'fail', code: 'unreachable' });
});

test('a hook is created with its body on stdin; the secret is in no argument', async () => {
  let hooks = [];
  const { gh, calls } = fakeGh({
    [`GET repos/${REPO}/hooks?per_page=100`]: () => JSON.stringify(hooks),
    [`POST repos/${REPO}/hooks`]: ({ input }) => {
      const b = JSON.parse(input);
      hooks = [{ id: 501, config: { url: b.config.url } }];
      return '{}';
    },
  });
  const url = hookUrl('pelda-oldal.vercel.app');
  const r = await upsertHook(gh, REPO, url, SECRET);
  assert.deepEqual(r, { id: '501', created: true });
  const write = calls.find((c) => c.args.includes('POST'));
  assert.ok(write.args.includes('--input') && write.args.includes('-'));
  assert.equal(JSON.parse(write.input).config.secret, SECRET);
  for (const c of calls) assert.ok(!c.args.some((a) => a.includes(SECRET)), 'no argument holds the secret');
});

test('a hook already aimed at the URL is patched, never added twice', async () => {
  const { gh, calls } = fakeGh({
    [`GET repos/${REPO}/hooks?per_page=100`]: () => '[{"id": 501, "config": {"url": "https://pelda-oldal.vercel.app/api/cms/revalidate"}}]',
    [`PATCH repos/${REPO}/hooks/501`]: () => '{}',
  });
  const r = await upsertHook(gh, REPO, hookUrl('pelda-oldal.vercel.app'), SECRET);
  assert.deepEqual(r, { id: '501', created: false });
  assert.ok(!calls.some((c) => c.args.includes('POST')));
});

test('the argv form of a hook body is refused before gh runs', async () => {
  const { gh, calls } = fakeGh({});
  await assert.rejects(
    ghWrite(gh, 'POST', `repos/${REPO}/hooks`, undefined, { extraArgs: ['-f', `config[secret]=${SECRET}`], secrets: [SECRET] }),
    (e) => e instanceof GithubError && e.key === 'setup.secretInArgv',
  );
  await assert.rejects(ghWrite(gh, 'POST', `repos/${REPO}/hooks`, undefined, { extraArgs: ['--raw-field=config[url]=x'] }), (e) => e.key === 'setup.secretInArgv');
  await assert.rejects(ghWrite(gh, 'POST', `repos/${REPO}/hooks/${SECRET}`, { a: 1 }, { secrets: [SECRET] }), (e) => e.key === 'setup.secretInArgv');
  assert.equal(calls.length, 0);
});

test('store reads go to content/oldal.json and content/editors.json; an absent file is null', async () => {
  const body = (o) => JSON.stringify({ encoding: 'base64', content: Buffer.from(JSON.stringify(o)).toString('base64') });
  const { gh, calls } = fakeGh({
    [`GET repos/${REPO}/contents/content/oldal.json?ref=main`]: () => body({ allapot: 'epul' }),
  });
  assert.deepEqual(await readStoreFile(gh, REPO, 'site', { branch: 'main' }), { allapot: 'epul' });
  assert.equal(await readStoreFile(gh, REPO, 'editors', { branch: 'main' }), null);
  assert.ok(calls.some((c) => c.args.includes(`repos/${REPO}/contents/content/editors.json?ref=main`)));
});

// studio-self-host-setup 13.7: the walk's copy of the probe's codes is the probe's own list.
test('PROBE_CODES equals the code list of the deployment\'s token probe', async () => {
  const { PROBE_CODES: deployed } = await import('../../src/lib/content-store/token-probe.ts');
  const { PROBE_CODES: walk } = await import('./github.mjs');
  assert.deepEqual([...walk], [...deployed]);
});
