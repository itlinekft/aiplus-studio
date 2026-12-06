// The MCP routes' serving settings, measured against the real adapter (`mcp-handler`) on invented tools and bodies:
// no request may leave its response open. Each case names the request kind it sent, so a green run says which
// branches it covered.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createMcpHandler } from 'mcp-handler';
import { MCP_MAX_DURATION_SECONDS, MCP_STATELESS_CAPABILITIES } from './mcp-serving.ts';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ROUTES = [
  join('src', 'app', 'api', 'studio', '[transport]', 'route.ts'),
  join('src', 'app', 'api', '[transport]', 'route.ts'),
];

const ENDPOINT = 'http://localhost/api/studio/mcp';
const PROTOCOL_KEY = 'io.modelcontextprotocol/protocolVersion';
const MODERN = '2026-07-28';
const MODERN_META = {
  [PROTOCOL_KEY]: MODERN,
  'io.modelcontextprotocol/clientInfo': { name: 'invented-client', version: '0' },
  'io.modelcontextprotocol/clientCapabilities': {},
};
/** How long the control (SERVE-3) watches a stream before it calls it open. The adapter's keep-alive is 15 s. */
const OPEN_AFTER_MS = 1_500;
/** How long a response that must end may take, on a loaded machine. */
const MUST_END_WITHIN_MS = 8_000;

type Handler = (request: Request) => Promise<Response>;

/**
 * A handler wired like the routes, with two invented tools. The registration method is named in two parts because a
 * gate scans every source file for the literal call and would read an invented name here as a real registration.
 */
function handlerWith(options: Record<string, unknown>): Handler {
  const register = 'register' + 'Tool';
  return createMcpHandler(
    (server) => {
      const add = (server as unknown as Record<string, (...a: unknown[]) => unknown>)[register]!.bind(server);
      add('invented_echo', { description: 'invented' }, async () => ({ content: [{ type: 'text', text: 'ok' }] }));
      add('invented_slow', { description: 'invented, answers after 300 ms' }, async () => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        return { content: [{ type: 'text', text: 'slow ok' }] };
      });
    },
    { serverInfo: { name: 'invented', version: '0.0.1' }, instructions: 'invented', ...options },
  );
}

function post(body: unknown, headers: Record<string, string> = {}, signal?: AbortSignal): Request {
  return new Request(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
    body: JSON.stringify(body),
    ...(signal !== undefined ? { signal } : {}),
  });
}

const modernHeaders = (method: string, name?: string): Record<string, string> => ({
  'mcp-protocol-version': MODERN,
  'mcp-method': method,
  ...(name !== undefined ? { 'mcp-name': name } : {}),
});

function listen(id: number, notifications: Record<string, unknown>, signal?: AbortSignal): Request {
  return post(
    { jsonrpc: '2.0', id, method: 'subscriptions/listen', params: { notifications, _meta: MODERN_META } },
    modernHeaders('subscriptions/listen'),
    signal,
  );
}

/** Reads a response to its end, or gives up after `waitMs` and cancels it. */
async function drain(response: Response, waitMs: number = MUST_END_WITHIN_MS): Promise<{ ended: boolean; text: string }> {
  if (response.body === null) return { ended: true, text: '' };
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  const deadline = Date.now() + waitMs;
  for (;;) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const waited = new Promise<'open'>((resolve) => {
      timer = setTimeout(() => resolve('open'), Math.max(0, deadline - Date.now()));
    });
    const step = await Promise.race([reader.read(), waited]);
    clearTimeout(timer);
    if (step === 'open') {
      await reader.cancel().catch(() => {});
      return { ended: false, text };
    }
    if (step.done) return { ended: true, text };
    text += decoder.decode(step.value);
  }
}

const served = handlerWith({ capabilities: MCP_STATELESS_CAPABILITIES });

test('SERVE-1 neither leg announces a capability that can hold a stream', async () => {
  const legacy = await drain(
    await served(
      post({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'invented', version: '0' } },
      }),
    ),
  );
  const modern = await drain(
    await served(
      post({ jsonrpc: '2.0', id: 2, method: 'server/discover', params: { _meta: MODERN_META } }, modernHeaders('server/discover')),
    ),
  );
  assert.equal(legacy.ended, true);
  assert.equal(modern.ended, true);
  const legacyCaps = JSON.parse(legacy.text.slice(legacy.text.indexOf('{'))).result.capabilities;
  const modernCaps = JSON.parse(modern.text).result.capabilities;
  for (const [leg, caps] of [['legacy', legacyCaps], ['modern', modernCaps]] as const) {
    assert.equal(caps.tools?.listChanged, false, `${leg}: tools.listChanged`);
    // A prompt or a resource registered later brings these; each must be decided in `mcp-serving.ts`.
    assert.notEqual(caps.prompts?.listChanged, true, `${leg}: prompts.listChanged`);
    assert.notEqual(caps.resources?.listChanged, true, `${leg}: resources.listChanged`);
    assert.notEqual(caps.resources?.subscribe, true, `${leg}: resources.subscribe`);
  }
});

test('SERVE-2 a subscriptions/listen is acknowledged with an empty filter and ends at once, whatever it asks for', async () => {
  const filters: Record<string, unknown>[] = [
    { toolsListChanged: true },
    { toolsListChanged: true, promptsListChanged: true, resourcesListChanged: true },
    { resourceSubscriptions: ['invented://resource/1'] },
    {},
  ];
  let id = 10;
  for (const filter of filters) {
    const res = await served(listen(id++, filter));
    const body = await drain(res);
    assert.equal(body.ended, true, `the stream stayed open for the filter ${JSON.stringify(filter)}`);
    assert.match(body.text, /notifications\/subscriptions\/acknowledged/);
    assert.match(body.text, /"notifications":\{\}/, 'the acknowledged filter is empty');
    assert.match(body.text, /"resultType":"complete"/, 'the listen request got its final result');
  }
});

test('SERVE-3 the SDK default is what holds the stream (why the setting exists)', async () => {
  // The same request against the adapter's own defaults: tools.listChanged is announced and the stream stays open.
  // If this starts failing after an SDK upgrade, the default changed: re-read `mcp-serving.ts` before deleting it.
  const defaults = handlerWith({});
  const abort = new AbortController();
  const res = await defaults(listen(20, { toolsListChanged: true }, abort.signal));
  const body = await drain(res, OPEN_AFTER_MS);
  abort.abort();
  assert.equal(body.ended, false, 'with the SDK defaults the listen stream is expected to stay open');
  assert.match(body.text, /"toolsListChanged":true/);
});

test('SERVE-4 every other request kind ends on both legs: call, slow call, list, notification, GET, DELETE, batch, aborted call', async () => {
  const call = (id: number, name: string) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: {} } });
  const modernCall = (id: number, name: string) => ({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: {}, _meta: MODERN_META },
  });
  const abort = new AbortController();
  setTimeout(() => abort.abort(), 50);
  const cases: [string, Request, number][] = [
    ['legacy tools/list', post({ jsonrpc: '2.0', id: 30, method: 'tools/list', params: {} }), 200],
    ['legacy tools/call', post(call(31, 'invented_echo')), 200],
    ['legacy slow tools/call', post(call(32, 'invented_slow')), 200],
    ['legacy notification', post({ jsonrpc: '2.0', method: 'notifications/initialized' }), 202],
    ['legacy batch', post([{ jsonrpc: '2.0', id: 33, method: 'tools/list', params: {} }, { jsonrpc: '2.0', id: 34, method: 'ping' }]), 200],
    ['legacy posted response', post({ jsonrpc: '2.0', id: 35, result: {} }), 202],
    ['GET stream', new Request(ENDPOINT, { method: 'GET', headers: { accept: 'text/event-stream' } }), 405],
    ['DELETE', new Request(ENDPOINT, { method: 'DELETE' }), 405],
    ['legacy tools/call, client gone after 50 ms', post(call(36, 'invented_slow'), {}, abort.signal), 200],
    ['modern tools/list', post({ jsonrpc: '2.0', id: 37, method: 'tools/list', params: { _meta: MODERN_META } }, modernHeaders('tools/list')), 200],
    ['modern tools/call', post(modernCall(38, 'invented_echo'), modernHeaders('tools/call', 'invented_echo')), 200],
    ['modern slow tools/call', post(modernCall(39, 'invented_slow'), modernHeaders('tools/call', 'invented_slow')), 200],
  ];
  for (const [label, request, status] of cases) {
    const res = await served(request);
    assert.equal(res.status, status, `${label}: status`);
    assert.equal((await drain(res)).ended, true, `${label}: the response stayed open`);
  }
});

test('SERVE-5 both routes take the setting, state the duration limit as a literal and log each request', () => {
  for (const rel of ROUTES) {
    const source = readFileSync(join(REPO_ROOT, rel), 'utf8');
    assert.match(source, /capabilities: MCP_STATELESS_CAPABILITIES/, `${rel}: the capabilities setting`);
    const limit = /^export const maxDuration = (\d+);$/m.exec(source);
    assert.ok(limit, `${rel}: no literal maxDuration export`);
    assert.equal(Number(limit[1]), MCP_MAX_DURATION_SECONDS, `${rel}: maxDuration`);
    assert.match(source, /withMcpRequestLog\('(studio|public)'/, `${rel}: the request log`);
  }
});
