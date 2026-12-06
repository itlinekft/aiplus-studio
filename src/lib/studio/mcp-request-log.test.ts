// The MCP request log on invented bodies: every value on the line is a code from a closed list, the line is written
// once per request, a stuck request gets its `slow=` line, and the response passes through unchanged.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MCP_LOG_MAX_BODY_BYTES,
  MCP_LOG_METHODS,
  MCP_SLOW_MS,
  mcpBodyCodes,
  mcpDurationBucket,
  mcpRequestCodes,
  withMcpRequestLog,
  type McpRequestLogDeps,
} from './mcp-request-log.ts';

const TOOLS: ReadonlySet<string> = new Set(['invented_read', 'invented_write']);
const ENDPOINT = 'http://localhost/api/studio/mcp';
/** Appears in every invented argument, name and header a line must never carry. */
const MARKER = 'INVENTED-PRIVATE-7f3a';

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

/** A log sink, a clock and a timer the test drives by hand. */
function harness(slowMs = MCP_SLOW_MS) {
  const lines: string[] = [];
  let now = 0;
  let pending: (() => void) | null = null;
  let cleared = 0;
  const deps: McpRequestLogDeps = {
    log: (line) => lines.push(line),
    now: () => now,
    slowMs,
    setTimer: (run) => {
      pending = run;
      return 1;
    },
    clearTimer: () => {
      pending = null;
      cleared += 1;
    },
  };
  return {
    deps,
    lines,
    advance: (ms: number) => {
      now += ms;
    },
    /** Fires the slow timer if it is still armed; says whether it was. */
    fireSlow: () => {
      const run = pending;
      if (run === null) return false;
      run();
      return true;
    },
    cleared: () => cleared,
  };
}

function sse(chunks: string[], hooks: { onCancel?: () => void; failAfter?: number } = {}): Response {
  const encoder = new TextEncoder();
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (hooks.failAfter !== undefined && sent >= hooks.failAfter) {
        controller.error(new Error('invented stream failure'));
        return;
      }
      if (sent >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(chunks[sent]));
      sent += 1;
    },
    cancel() {
      hooks.onCancel?.();
    },
  });
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

test('LOG-1 the body codes: a listed method, a catalogue tool, the protocol from the header or the envelope', () => {
  assert.deepEqual(mcpBodyCodes({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, null, TOOLS), {
    method: 'tools/list',
    tool: '-',
    proto: '-',
  });
  assert.deepEqual(
    mcpBodyCodes({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'invented_write', arguments: { text: MARKER } } }, '2025-06-18', TOOLS),
    { method: 'tools/call', tool: 'invented_write', proto: '2025-06-18' },
  );
  assert.deepEqual(
    mcpBodyCodes(
      { jsonrpc: '2.0', id: 3, method: 'subscriptions/listen', params: { notifications: {}, _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } } },
      null,
      TOOLS,
    ),
    { method: 'subscriptions/listen', tool: '-', proto: '2026-07-28' },
  );
  for (const method of MCP_LOG_METHODS) assert.equal(mcpBodyCodes({ method }, null, TOOLS).method, method);
});

test('LOG-2 what is not on a list becomes a fixed word, never the caller\'s text', () => {
  const unknownMethod = mcpBodyCodes({ method: `x/${MARKER}` }, MARKER, TOOLS);
  assert.deepEqual(unknownMethod, { method: 'other', tool: '-', proto: 'other' });
  const unknownTool = mcpBodyCodes({ method: 'tools/call', params: { name: MARKER } }, null, TOOLS);
  assert.deepEqual(unknownTool, { method: 'tools/call', tool: 'other', proto: '-' });
  assert.equal(mcpBodyCodes({ method: 'tools/call' }, null, TOOLS).tool, 'other', 'a call with no name');
  assert.equal(mcpBodyCodes({ method: 'tools/call', params: { name: 42 } }, null, TOOLS).tool, 'other', 'a non-string name');
  assert.equal(mcpBodyCodes([{ method: 'tools/list' }, { method: MARKER }], null, TOOLS).method, 'batch');
  assert.equal(mcpBodyCodes({ jsonrpc: '2.0', id: 1, result: { text: MARKER } }, null, TOOLS).method, 'response');
  assert.equal(mcpBodyCodes({ jsonrpc: '2.0', id: 1, error: { code: 1 } }, null, TOOLS).method, 'response');
  assert.equal(mcpBodyCodes({ id: 1 }, null, TOOLS).method, 'unparsed');
  assert.equal(mcpBodyCodes(MARKER, null, TOOLS).method, 'unparsed');
  assert.equal(mcpBodyCodes(null, null, TOOLS).method, 'unparsed');
  assert.equal(
    mcpBodyCodes({ method: 'ping', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': MARKER } } }, null, TOOLS).proto,
    'other',
  );
});

test('LOG-3 reading a request: GET, a non-JSON body, broken JSON; the request itself stays readable', async () => {
  const get = new Request(ENDPOINT, { method: 'GET', headers: { 'mcp-protocol-version': '2025-11-25' } });
  assert.deepEqual(await mcpRequestCodes(get, TOOLS), { method: '-', tool: '-', proto: '2025-11-25' });
  const form = new Request(ENDPOINT, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: MARKER });
  assert.equal((await mcpRequestCodes(form, TOOLS)).method, 'not_json');
  assert.equal((await mcpRequestCodes(post(`{"method": "${MARKER}`), TOOLS)).method, 'unparsed');
  const request = post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'invented_read' } });
  assert.equal((await mcpRequestCodes(request, TOOLS)).tool, 'invented_read');
  assert.equal(request.bodyUsed, false);
  assert.equal((await request.json()).method, 'tools/call', 'the handler can still read the body');
});

test('LOG-3b a body declared above the cap is not parsed for the log; one at the cap is', async () => {
  const body = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'invented_read' } };
  const large = post(body, { 'content-length': String(MCP_LOG_MAX_BODY_BYTES + 1), 'mcp-protocol-version': '2026-07-28' });
  assert.deepEqual(await mcpRequestCodes(large, TOOLS), { method: 'large', tool: '-', proto: '2026-07-28' });
  assert.equal(large.bodyUsed, false, 'the body was not touched');
  const atCap = post(body, { 'content-length': String(MCP_LOG_MAX_BODY_BYTES) });
  assert.equal((await mcpRequestCodes(atCap, TOOLS)).method, 'tools/call');
  const undeclared = post(body);
  undeclared.headers.delete('content-length');
  assert.equal((await mcpRequestCodes(undeclared, TOOLS)).method, 'tools/call', 'no declared length: parsed');
});

test('LOG-4 the duration buckets at their edges', () => {
  const cases: [number, string][] = [
    [0, 'lt1s'],
    [999, 'lt1s'],
    [1_000, 'lt5s'],
    [4_999, 'lt5s'],
    [5_000, 'lt30s'],
    [29_999, 'lt30s'],
    [30_000, 'lt60s'],
    [59_999, 'lt60s'],
    [60_000, 'ge60s'],
    [299_000, 'ge60s'],
  ];
  for (const [ms, bucket] of cases) assert.equal(mcpDurationBucket(ms), bucket, `${ms} ms`);
});

test('LOG-5 a JSON answer writes one line of codes and nothing the caller sent', async () => {
  const h = harness();
  const request = post(
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'invented_write', arguments: { text: MARKER } } },
    { 'mcp-protocol-version': '2026-07-28', authorization: `Bearer ${MARKER}` },
  );
  const response = await withMcpRequestLog(
    'studio',
    async (entry) => {
      await entry.identify(request, TOOLS);
      h.advance(1_200);
      return Response.json({ result: { text: MARKER } });
    },
    h.deps,
  );
  assert.equal((await response.json()).result.text, MARKER, 'the response is the handler\'s own');
  assert.deepEqual(h.lines, [
    '[mcp/request] surface=studio method=tools/call tool=invented_write proto=2026-07-28 status=200 body=json ms=lt5s outcome=ok',
  ]);
  assert.equal(h.fireSlow(), false, 'the slow timer is cleared once the request ended');
  assert.equal(h.cleared(), 1);
});

test('LOG-6 the outcomes by status: refused, failed, an empty body, and silence on a 401', async () => {
  const run = async (surface: 'studio' | 'public', response: Response) => {
    const h = harness();
    await withMcpRequestLog(surface, async () => response, h.deps);
    return h;
  };
  assert.deepEqual((await run('public', new Response('{}', { status: 404 }))).lines, [
    '[mcp/request] surface=public method=- tool=- proto=- status=404 body=json ms=lt1s outcome=refused',
  ]);
  assert.deepEqual((await run('studio', new Response('{}', { status: 500 }))).lines, [
    '[mcp/request] surface=studio method=- tool=- proto=- status=500 body=json ms=lt1s outcome=failed',
  ]);
  assert.deepEqual((await run('studio', new Response(null, { status: 202 }))).lines, [
    '[mcp/request] surface=studio method=- tool=- proto=- status=202 body=none ms=lt1s outcome=ok',
  ]);
  const unauthenticated = await run('studio', new Response('{}', { status: 401 }));
  assert.deepEqual(unauthenticated.lines, [], 'the sign-in gate logs a 401 with its reason');
  assert.equal(unauthenticated.fireSlow(), false, 'and the timer is cleared all the same');
});

test('LOG-7 a handler that throws: the line says so, and the error reaches the caller unchanged', async () => {
  const h = harness();
  const failure = new Error(MARKER);
  await assert.rejects(
    withMcpRequestLog(
      'studio',
      async (entry) => {
        await entry.identify(post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), TOOLS);
        throw failure;
      },
      h.deps,
    ),
    (err) => err === failure,
  );
  assert.deepEqual(h.lines, ['[mcp/request] surface=studio method=tools/list tool=- proto=- status=- body=- ms=lt1s outcome=threw']);
  assert.equal(h.fireSlow(), false);
});

test('LOG-8 an event stream: nothing is written until it ends, the chunks pass through, the duration is the stream\'s', async () => {
  const h = harness();
  const chunks = ['event: message\ndata: {"a":1}\n\n', ': keepalive\n\n', 'event: message\ndata: {"b":2}\n\n'];
  const response = await withMcpRequestLog(
    'studio',
    async (entry) => {
      await entry.identify(post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'invented_read' } }), TOOLS);
      return sse(chunks);
    },
    h.deps,
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/event-stream');
  assert.deepEqual(h.lines, [], 'no line while the stream is open');
  h.advance(31_000);
  assert.equal(await response.text(), chunks.join(''));
  assert.deepEqual(h.lines, [
    '[mcp/request] surface=studio method=tools/call tool=invented_read proto=- status=200 body=sse ms=lt60s outcome=stream_end',
  ]);
  assert.equal(h.fireSlow(), false);
});

test('LOG-9 an event stream the reader gives up on, and one that breaks: each is named, the cancel reaches the source', async () => {
  const cancelled = harness();
  let sourceCancelled = false;
  const open = await withMcpRequestLog('studio', async () => sse(['a', 'b', 'c'], { onCancel: () => (sourceCancelled = true) }), cancelled.deps);
  const reader = (open.body as ReadableStream<Uint8Array>).getReader();
  await reader.read();
  await reader.cancel();
  assert.equal(sourceCancelled, true);
  assert.deepEqual(cancelled.lines, ['[mcp/request] surface=studio method=- tool=- proto=- status=200 body=sse ms=lt1s outcome=stream_cancel']);

  // The reader gives up while a read is in flight: the source never delivers, the cancel still ends it cleanly.
  const stalled = harness();
  let stalledCancelled = false;
  const never = new Response(
    new ReadableStream<Uint8Array>({
      pull: () => new Promise<void>(() => {}),
      cancel() {
        stalledCancelled = true;
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );
  const stalledResponse = await withMcpRequestLog('studio', async () => never, stalled.deps);
  const stalledReader = (stalledResponse.body as ReadableStream<Uint8Array>).getReader();
  const inFlight = stalledReader.read();
  await new Promise((resolve) => setImmediate(resolve));
  await stalledReader.cancel();
  assert.deepEqual(await inFlight, { done: true, value: undefined });
  assert.equal(stalledCancelled, true);
  assert.deepEqual(stalled.lines, ['[mcp/request] surface=studio method=- tool=- proto=- status=200 body=sse ms=lt1s outcome=stream_cancel']);
  assert.equal(stalled.fireSlow(), false);

  const broken = harness();
  const failing = await withMcpRequestLog('public', async () => sse(['a'], { failAfter: 1 }), broken.deps);
  await assert.rejects(failing.text(), /invented stream failure/);
  assert.deepEqual(broken.lines, ['[mcp/request] surface=public method=- tool=- proto=- status=200 body=sse ms=lt1s outcome=stream_error']);
});

test('LOG-10 a request still running after the slow limit is named once, before its answer and while it streams', async () => {
  // Before the answer: the handler has not returned when the timer fires.
  const waiting = harness();
  let release: (r: Response) => void = () => {};
  const held = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const request = post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'invented_write', arguments: { text: MARKER } } });
  const answered = withMcpRequestLog(
    'studio',
    async (entry) => {
      await entry.identify(request, TOOLS);
      return held;
    },
    waiting.deps,
  );
  await new Promise((resolve) => setImmediate(resolve));
  waiting.advance(60_000);
  assert.equal(waiting.fireSlow(), true);
  assert.deepEqual(waiting.lines, ['[mcp/request] surface=studio slow=60s method=tools/call tool=invented_write proto=- phase=waiting']);
  release(Response.json({}));
  await answered;
  assert.equal(waiting.lines.length, 2);
  assert.match(waiting.lines[1] as string, /ms=ge60s outcome=ok$/);

  // While it streams: the answer went out as an event stream that has not ended.
  const streaming = harness();
  const listenRequest = post(
    { jsonrpc: '2.0', id: 2, method: 'subscriptions/listen', params: { notifications: { toolsListChanged: true } } },
    { 'mcp-protocol-version': '2026-07-28' },
  );
  const stream = await withMcpRequestLog(
    'studio',
    async (entry) => {
      await entry.identify(listenRequest, TOOLS);
      return sse(['event: message\ndata: {}\n\n']);
    },
    streaming.deps,
  );
  assert.equal(streaming.fireSlow(), true);
  assert.deepEqual(streaming.lines, [
    '[mcp/request] surface=studio slow=60s method=subscriptions/listen tool=- proto=2026-07-28 phase=streaming',
  ]);
  await stream.text();
  assert.equal(streaming.lines.length, 2);

  // No line anywhere carries what the caller sent.
  for (const line of [...waiting.lines, ...streaming.lines]) assert.equal(line.includes(MARKER), false);
});

test('LOG-11 a log sink that throws never reaches the caller', async () => {
  const h = harness();
  const response = await withMcpRequestLog('studio', async () => Response.json({ ok: true }), {
    ...h.deps,
    log: () => {
      throw new Error('invented sink failure');
    },
  });
  assert.deepEqual(await response.json(), { ok: true });
});

test('LOG-12 with the real clock and timer a finished request leaves nothing armed', async () => {
  const lines: string[] = [];
  const response = await withMcpRequestLog('public', async () => Response.json({}), { log: (line) => lines.push(line), slowMs: 20 });
  assert.equal(response.status, 200);
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(lines.length, 1, 'no slow line after the request ended');
  assert.match(lines[0] as string, /^\[mcp\/request\] surface=public method=- tool=- proto=- status=200 body=json ms=lt1s outcome=ok$/);
});
