/** The language store request: the origin check, the content type, the body cap, the closed body, and the store's replies. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { OperationDeps } from './editors/operations.ts';
import { createThrottle } from './login-throttle.ts';
import type { Editor, Subject } from './types.ts';
import { UI_LANG_MAX_BODY, uiLangRequest } from './ui-lang-route.ts';
import type { StoreOwnUiLangDeps } from './ui-lang-store.ts';

const HOST = 'studio.example.test';
const URL_ = `https://${HOST}/api/studio/ui-lang/`;
const JSON_TYPE = { 'content-type': 'application/json' };
/** What a browser's own `fetch` from a Studio page sends. */
const SAME_ORIGIN = { ...JSON_TYPE, host: HOST, 'sec-fetch-site': 'same-origin', origin: `https://${HOST}` };

const ed: Editor = {
  id: 'ed-1',
  kind: 'human',
  email: 'ed@pelda.hu',
  displayName: 'Ed',
  role: 'olvaso',
  status: 'active',
  tokenVersion: 2,
  secrets: [],
};

function harness(opts: { subject?: Subject | null; limit?: number } = {}) {
  const writes: string[] = [];
  const logs: string[] = [];
  let subjectCalls = 0;
  let doc: Editor[] = [ed];
  const editors = {
    async list() {
      return doc;
    },
    async get(id: string) {
      return doc.find((e) => e.id === id) ?? null;
    },
    async mutate(message: string, fn: (l: readonly Editor[]) => readonly Editor[]) {
      doc = [...fn(doc)];
      writes.push(message);
      return { oid: `h${writes.length}` };
    },
  };
  const operationDeps = (): OperationDeps =>
    ({ editors, audit: { backend: { append: async () => {} }, now: () => new Date(0), newId: () => 'c' } }) as unknown as OperationDeps;
  const deps: StoreOwnUiLangDeps = {
    subject: async () => {
      subjectCalls += 1;
      return opts.subject === undefined ? { editor: ed, origin: 'human' } : opts.subject;
    },
    operationDeps,
    throttle: createThrottle({ mode: 'memory', limit: opts.limit ?? 10, windowSeconds: 300 }),
    log: (l) => logs.push(l),
  };
  return { deps, writes, logs, doc: () => doc, subjectCalls: () => subjectCalls };
}

function post(headers: Record<string, string>, body: string | ReadableStream<Uint8Array> | null = '{"lang":"en"}'): Request {
  return new Request(URL_, { method: 'POST', headers, body, duplex: 'half' } as RequestInit);
}

/** A body of `size` bytes sent as a stream, so no length is declared; `pulls` counts how often it was read. */
function streamed(size: number) {
  const state = { pulls: 0 };
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        state.pulls += 1;
        controller.enqueue(new TextEncoder().encode('x'.repeat(size)));
        controller.close();
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, state };
}

/** A refusal: the status, the store's closed reply shape, nothing written; `check` is named in the log line only. */
async function refused(res: Response, status: number, check: string, h: ReturnType<typeof harness>): Promise<void> {
  assert.equal(res.status, status);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { ok: false, stored: false });
  assert.equal(h.subjectCalls(), 0, 'the session is not looked at');
  assert.deepEqual(h.writes, [], 'nothing is written');
  assert.equal(h.doc()[0]?.uiLang, undefined);
  assert.deepEqual(h.logs, [`[studio.uiLang] refused — ${check}`]);
}

// ── (1) origin ───────────────────────────────────────────────────────────────────────────────────────────────────────

for (const site of ['cross-site', 'same-site', 'none', 'Same-Origin', '']) {
  test(`Sec-Fetch-Site "${site}" is refused with 403 and the store is not called`, async () => {
    const h = harness();
    // The Origin matches on purpose: a present mark decides alone.
    const res = await uiLangRequest(post({ ...SAME_ORIGIN, 'sec-fetch-site': site }), h.deps);
    await refused(res, 403, 'origin', h);
  });
}

test('no Sec-Fetch-Site and no Origin is refused with 403', async () => {
  const h = harness();
  await refused(await uiLangRequest(post({ ...JSON_TYPE, host: HOST }), h.deps), 403, 'origin', h);
});

test('no Sec-Fetch-Site and "Origin: null" is refused with 403', async () => {
  const h = harness();
  await refused(await uiLangRequest(post({ ...JSON_TYPE, host: HOST, origin: 'null' }), h.deps), 403, 'origin', h);
});

for (const origin of ['not a url', `//${HOST}`, HOST, `https://${HOST}/`, `https://${HOST}:444`, '']) {
  test(`no Sec-Fetch-Site and the unparsable or inexact Origin "${origin}" is refused with 403`, async () => {
    const h = harness();
    await refused(await uiLangRequest(post({ ...JSON_TYPE, host: HOST, origin }), h.deps), 403, 'origin', h);
  });
}

for (const origin of ['https://other.example.test', `https://${HOST}.other.example.test`, `https://sub.${HOST}`]) {
  test(`no Sec-Fetch-Site and another host's Origin "${origin}" is refused with 403`, async () => {
    const h = harness();
    await refused(await uiLangRequest(post({ ...JSON_TYPE, host: HOST, origin }), h.deps), 403, 'origin', h);
    const viaForwarded = harness();
    await refused(
      await uiLangRequest(post({ ...JSON_TYPE, host: 'internal.example.test', 'x-forwarded-host': HOST, origin }), viaForwarded.deps),
      403,
      'origin',
      viaForwarded,
    );
  });
}

test('no Sec-Fetch-Site and a plain-http Origin on a public host is refused with 403 (the scheme counts)', async () => {
  const h = harness();
  await refused(await uiLangRequest(post({ ...JSON_TYPE, host: HOST, origin: `http://${HOST}` }), h.deps), 403, 'origin', h);
});

test('no Sec-Fetch-Site and a matching Origin is accepted: the side pane, by `host`', async () => {
  const h = harness();
  const res = await uiLangRequest(post({ ...JSON_TYPE, host: HOST, origin: `https://${HOST}` }), h.deps);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { ok: true, stored: true });
  assert.equal(h.doc()[0]?.uiLang, 'en');
});

test('no Sec-Fetch-Site and a matching Origin is accepted: the side pane, by `x-forwarded-host`', async () => {
  const h = harness();
  const res = await uiLangRequest(
    post({ ...JSON_TYPE, host: 'internal.example.test', 'x-forwarded-host': HOST, origin: `https://${HOST}` }),
    h.deps,
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { ok: true, stored: true });
  assert.equal(h.writes.length, 1);
});

test('no Sec-Fetch-Site and a loopback dev host accepts its own plain-http Origin', async () => {
  const h = harness();
  const res = await uiLangRequest(post({ ...JSON_TYPE, host: 'localhost:3000', origin: 'http://localhost:3000' }), h.deps);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, stored: true });
});

// ── (2) content type ─────────────────────────────────────────────────────────────────────────────────────────────────

for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'application/jsonx', 'text/plain; application/json']) {
  test(`the content type "${type}" is refused with 403`, async () => {
    const h = harness();
    await refused(await uiLangRequest(post({ ...SAME_ORIGIN, 'content-type': type }), h.deps), 403, 'content_type', h);
  });
}

test('a request with no content type is refused with 403', async () => {
  const h = harness();
  // A stream body: a string body would make the runtime add `text/plain` itself.
  const { stream } = streamed(13);
  const noType = { host: HOST, 'sec-fetch-site': 'same-origin', origin: `https://${HOST}` };
  await refused(await uiLangRequest(post(noType, stream), h.deps), 403, 'content_type', h);
});

test('a JSON content type with a parameter, in any case, is accepted', async () => {
  const h = harness();
  const res = await uiLangRequest(post({ ...SAME_ORIGIN, 'content-type': 'Application/JSON; charset=utf-8' }), h.deps);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, stored: true });
});

test('the origin is judged before the content type and the body', async () => {
  const h = harness();
  const { stream, state } = streamed(UI_LANG_MAX_BODY + 1);
  const res = await uiLangRequest(post({ host: HOST, 'sec-fetch-site': 'cross-site', 'content-type': 'text/plain' }, stream), h.deps);
  await refused(res, 403, 'origin', h);
  assert.equal(state.pulls, 0);
});

// ── (3) body cap ─────────────────────────────────────────────────────────────────────────────────────────────────────

test('a declared content-length of 65 is refused with 400 without reading the body', async () => {
  const h = harness();
  const { stream, state } = streamed(13);
  const request = post({ ...SAME_ORIGIN, 'content-length': String(UI_LANG_MAX_BODY + 1) }, stream);
  await refused(await uiLangRequest(request, h.deps), 400, 'body', h);
  assert.equal(state.pulls, 0, 'the stream was never read');
  assert.equal(request.bodyUsed, false);
});

test('a content-length that is not a number is refused with 400 without reading the body', async () => {
  const h = harness();
  const { stream, state } = streamed(13);
  await refused(await uiLangRequest(post({ ...SAME_ORIGIN, 'content-length': 'many' }, stream), h.deps), 400, 'body', h);
  assert.equal(state.pulls, 0);
});

test('a 65-byte streamed body without content-length is refused with 400', async () => {
  const h = harness();
  const { stream, state } = streamed(UI_LANG_MAX_BODY + 1);
  await refused(await uiLangRequest(post(SAME_ORIGIN, stream), h.deps), 400, 'body', h);
  assert.equal(state.pulls, 1);
});

test('a streamed body that under-declares its length is still cut at the cap', async () => {
  const h = harness();
  const { stream } = streamed(UI_LANG_MAX_BODY + 1);
  await refused(await uiLangRequest(post({ ...SAME_ORIGIN, 'content-length': '13' }, stream), h.deps), 400, 'body', h);
});

test('a 64-byte body is read: the cap is inclusive', async () => {
  const h = harness();
  const body = '{"lang":"en"}'.padEnd(UI_LANG_MAX_BODY, ' ');
  const res = await uiLangRequest(post({ ...SAME_ORIGIN, 'content-length': String(UI_LANG_MAX_BODY) }, body), h.deps);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, stored: true });
});

test('a missing body is refused with 400', async () => {
  const h = harness();
  await refused(await uiLangRequest(post(SAME_ORIGIN, null), h.deps), 400, 'body', h);
});

test('a body that is not UTF-8 is refused with 400', async () => {
  const h = harness();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([0xff, 0xfe, 0xfd]));
      controller.close();
    },
  });
  await refused(await uiLangRequest(post(SAME_ORIGIN, stream), h.deps), 400, 'body', h);
});

// ── (4) the closed body ──────────────────────────────────────────────────────────────────────────────────────────────

for (const body of ['', '{', 'lang=en', '{"lang":"en"', "{'lang':'en'}"]) {
  test(`bad JSON ${JSON.stringify(body)} is refused with 400`, async () => {
    const h = harness();
    await refused(await uiLangRequest(post(SAME_ORIGIN, body), h.deps), 400, 'value', h);
  });
}

for (const body of [
  '{"lang":"xx"}',
  '{"lang":"EN"}',
  '{"lang":""}',
  '{"lang":null}',
  '{"lang":1}',
  '{"lang":["en"]}',
  '{}',
  '{"language":"en"}',
  '{"lang":"en","id":"ed-2"}',
  '"en"',
  '["en"]',
  'null',
]) {
  test(`the body ${body} is refused with 400`, async () => {
    const h = harness();
    await refused(await uiLangRequest(post(SAME_ORIGIN, body), h.deps), 400, 'value', h);
  });
}

test('a refusal never echoes the request', async () => {
  const h = harness();
  const res = await uiLangRequest(post({ ...SAME_ORIGIN, origin: 'https://marker-origin.example.test' }, '{"lang":"marker-value"}'), h.deps);
  assert.equal(res.status, 400);
  const text = await res.text();
  assert.ok(!text.includes('marker'), text);
  assert.ok(!h.logs.join('\n').includes('marker'));
});

// ── (5) the store's replies ──────────────────────────────────────────────────────────────────────────────────────────

test('a same-origin {"lang":"en"} answers 200 and writes the editor\'s own record once', async () => {
  const h = harness();
  const res = await uiLangRequest(post(SAME_ORIGIN), h.deps);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(res.headers.get('content-type') ?? '', /^application\/json/);
  assert.deepEqual(await res.json(), { ok: true, stored: true });
  assert.equal(h.subjectCalls(), 1);
  assert.equal(h.writes.length, 1, 'one write through setOwnUiLang');
  assert.equal(h.doc()[0]?.uiLang, 'en');
  assert.equal(h.doc()[0]?.tokenVersion, 2);
  assert.deepEqual(h.logs, []);
});

test('a pick equal to the stored language answers 200 and writes nothing', async () => {
  const h = harness();
  const res = await uiLangRequest(post(SAME_ORIGIN, '{"lang":"hu"}'), h.deps);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, stored: true });
  assert.deepEqual(h.writes, []);
});

test('without a session it answers 200 {ok:true, stored:false} and writes nothing', async () => {
  const h = harness({ subject: null });
  const res = await uiLangRequest(post(SAME_ORIGIN), h.deps);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { ok: true, stored: false });
  assert.deepEqual(h.writes, []);
});

test('a throttled editor gets the store\'s reply as a 200, and nothing more is written', async () => {
  const h = harness({ limit: 1 });
  assert.deepEqual(await (await uiLangRequest(post(SAME_ORIGIN), h.deps)).json(), { ok: true, stored: true });
  const res = await uiLangRequest(post(SAME_ORIGIN, '{"lang":"hu"}'), h.deps);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { ok: false, stored: false });
  assert.equal(h.writes.length, 1);
  assert.equal(h.doc()[0]?.uiLang, 'en');
});
