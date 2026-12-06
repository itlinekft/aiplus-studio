/**
 * ONE LOG LINE PER MCP REQUEST — codes only, so a stuck call can be named.
 *
 * The host's request log shows the path, the status and that a call timed out, but not which JSON-RPC method it was.
 * This module writes one line when a request ends, and one extra line when it is still running after `slowMs`:
 *
 *     [mcp/request] surface=studio method=tools/call tool=get_page_layout proto=2026-07-28 status=200 body=json ms=lt1s outcome=ok
 *     [mcp/request] surface=studio slow=60s method=subscriptions/listen tool=- proto=2026-07-28 phase=streaming
 *
 * ## ⚠ Every value is a code from a closed list
 *
 * The method, the protocol version and the tool name come from the caller, so each is matched against a whitelist and
 * written as `other` when it is not on it. Arguments, results, the URL, headers and the caller's identity are never
 * read into the line. A tool name counts as a code only because it is matched against the surface's own catalogue.
 *
 * ## ⚠ Logging never breaks the request
 *
 * Reading the method uses a clone of the request and swallows every failure (the line then says `method=unparsed`).
 * The response body of an event stream is passed through unchanged; the wrapper only notices when it ends.
 *
 * The sign-in gate writes its own line with the reason of a 401, so this one stays silent on a 401.
 */

/** The JSON-RPC methods a line may name. Anything else is written as `other`. */
export const MCP_LOG_METHODS = [
  'initialize',
  'notifications/initialized',
  'notifications/cancelled',
  'notifications/progress',
  'notifications/roots/list_changed',
  'ping',
  'server/discover',
  'subscriptions/listen',
  'tools/list',
  'tools/call',
  'resources/list',
  'resources/templates/list',
  'resources/read',
  'resources/subscribe',
  'resources/unsubscribe',
  'prompts/list',
  'prompts/get',
  'completion/complete',
  'logging/setLevel',
  'tasks/get',
  'tasks/list',
  'tasks/result',
  'tasks/cancel',
] as const;

/** The protocol versions a line may name. Anything else is written as `other`. */
export const MCP_LOG_PROTOCOLS = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25', '2026-07-28'] as const;

export type McpLogSurface = 'studio' | 'public';
export type McpDurationBucket = 'lt1s' | 'lt5s' | 'lt30s' | 'lt60s' | 'ge60s';
export type McpLogOutcome = 'ok' | 'refused' | 'failed' | 'threw' | 'stream_end' | 'stream_cancel' | 'stream_error';

/** What a request is, in codes. `-` means "does not apply" (a GET has no method, a `tools/list` has no tool). */
export interface McpRequestCodes {
  readonly method: string;
  readonly tool: string;
  readonly proto: string;
}

const PROTOCOL_META_KEY = 'io.modelcontextprotocol/protocolVersion';

/**
 * A body declared larger than this is not parsed for the log (`method=large`). Reading the method costs a second copy
 * of the body in memory until the handler has read its own; the method and the tool name sit in the first few hundred
 * bytes, but JSON gives no way to stop there, so a large body simply goes unnamed.
 */
export const MCP_LOG_MAX_BODY_BYTES = 1024 * 1024;
const UNIDENTIFIED: McpRequestCodes = { method: '-', tool: '-', proto: '-' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function protocolCode(value: unknown): string {
  if (typeof value !== 'string' || value === '') return '-';
  return (MCP_LOG_PROTOCOLS as readonly string[]).includes(value) ? value : 'other';
}

/**
 * The codes of one parsed JSON-RPC body. `knownTools` is the surface's own catalogue: a `tools/call` naming anything
 * else is written as `tool=other`.
 */
export function mcpBodyCodes(
  body: unknown,
  protocolHeader: string | null,
  knownTools: ReadonlySet<string>,
): McpRequestCodes {
  const headerProto = protocolCode(protocolHeader);
  if (Array.isArray(body)) return { method: 'batch', tool: '-', proto: headerProto };
  if (!isRecord(body)) return { method: 'unparsed', tool: '-', proto: headerProto };
  const params = isRecord(body.params) ? body.params : undefined;
  const meta = params !== undefined && isRecord(params._meta) ? params._meta : undefined;
  const proto = headerProto !== '-' ? headerProto : protocolCode(meta?.[PROTOCOL_META_KEY]);
  if (typeof body.method !== 'string') {
    return { method: 'result' in body || 'error' in body ? 'response' : 'unparsed', tool: '-', proto };
  }
  const method = (MCP_LOG_METHODS as readonly string[]).includes(body.method) ? body.method : 'other';
  let tool = '-';
  if (method === 'tools/call') {
    const name = params?.name;
    tool = typeof name === 'string' && knownTools.has(name) ? name : 'other';
  }
  return { method, tool, proto };
}

/** Reads the codes of a request from a clone of it; the request itself stays unread. Never throws. */
export async function mcpRequestCodes(request: Request, knownTools: ReadonlySet<string>): Promise<McpRequestCodes> {
  const protocolHeader = request.headers.get('mcp-protocol-version');
  if (request.method.toUpperCase() !== 'POST') return { ...UNIDENTIFIED, proto: protocolCode(protocolHeader) };
  if (!(request.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) {
    return { method: 'not_json', tool: '-', proto: protocolCode(protocolHeader) };
  }
  const declared = Number(request.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > MCP_LOG_MAX_BODY_BYTES) {
    return { method: 'large', tool: '-', proto: protocolCode(protocolHeader) };
  }
  try {
    return mcpBodyCodes(await request.clone().json(), protocolHeader, knownTools);
  } catch {
    return { method: 'unparsed', tool: '-', proto: protocolCode(protocolHeader) };
  }
}

export function mcpDurationBucket(ms: number): McpDurationBucket {
  if (ms < 1_000) return 'lt1s';
  if (ms < 5_000) return 'lt5s';
  if (ms < 30_000) return 'lt30s';
  if (ms < 60_000) return 'lt60s';
  return 'ge60s';
}

function statusOutcome(status: number): McpLogOutcome {
  if (status >= 500) return 'failed';
  if (status >= 400) return 'refused';
  return 'ok';
}

function isEventStream(response: Response): boolean {
  return response.body !== null && (response.headers.get('content-type') ?? '').toLowerCase().startsWith('text/event-stream');
}

/** What the wrapper needs from outside; tests replace each of them. */
export interface McpRequestLogDeps {
  readonly log: (line: string) => void;
  readonly now: () => number;
  /** A request still running after this long gets the extra `slow=` line. */
  readonly slowMs: number;
  readonly setTimer: (run: () => void, ms: number) => unknown;
  readonly clearTimer: (timer: unknown) => void;
}

/** Above the longest call we hold on purpose (about 50 s), below the routes' duration limit. */
export const MCP_SLOW_MS = 60_000;

const DEFAULT_DEPS: McpRequestLogDeps = {
  log: (line) => console.info(line),
  now: () => Date.now(),
  slowMs: MCP_SLOW_MS,
  setTimer: (run, ms) => {
    const timer = setTimeout(run, ms);
    // The timer must not keep a finished function alive.
    timer.unref?.();
    return timer;
  },
  clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
};

/** Handed to the route's own code inside `withMcpRequestLog`. */
export interface McpRequestLogEntry {
  /**
   * Reads the method, tool and protocol codes from a clone of the request. Call it once the caller may be served:
   * the Studio route calls it after its sign-in gate, so an unauthenticated body is never parsed for the log.
   */
  identify(request: Request, knownTools: ReadonlySet<string>): Promise<void>;
}

/**
 * Runs one MCP request and writes its line when it ends: when the response is returned, or, for an event stream, when
 * the stream ends. A request still running after `slowMs` gets one `slow=` line, so a call the host later kills still
 * leaves its name in the log.
 */
export async function withMcpRequestLog(
  surface: McpLogSurface,
  run: (entry: McpRequestLogEntry) => Promise<Response>,
  overrides: Partial<McpRequestLogDeps> = {},
): Promise<Response> {
  const deps = { ...DEFAULT_DEPS, ...overrides };
  const started = deps.now();
  let codes = UNIDENTIFIED;
  let phase: 'waiting' | 'streaming' = 'waiting';
  let done = false;

  const head = () => `[mcp/request] surface=${surface}`;
  const what = () => `method=${codes.method} tool=${codes.tool} proto=${codes.proto}`;
  const write = (line: string) => {
    try {
      deps.log(line);
    } catch {
      // A failing log sink never reaches the caller.
    }
  };

  const timer = deps.setTimer(() => {
    if (done) return;
    write(`${head()} slow=${Math.round(deps.slowMs / 1000)}s ${what()} phase=${phase}`);
  }, deps.slowMs);

  const finish = (status: number | '-', body: 'json' | 'sse' | 'none' | '-', outcome: McpLogOutcome) => {
    if (done) return;
    done = true;
    deps.clearTimer(timer);
    // The sign-in gate logs a 401 with its reason; a second line would only repeat the status.
    if (status === 401) return;
    write(`${head()} ${what()} status=${status} body=${body} ms=${mcpDurationBucket(deps.now() - started)} outcome=${outcome}`);
  };

  const entry: McpRequestLogEntry = {
    async identify(request, knownTools) {
      codes = await mcpRequestCodes(request, knownTools);
    },
  };

  let response: Response;
  try {
    response = await run(entry);
  } catch (err) {
    finish('-', '-', 'threw');
    throw err;
  }

  if (!isEventStream(response)) {
    finish(response.status, response.body === null ? 'none' : 'json', statusOutcome(response.status));
    return response;
  }

  // An event stream is answered now and ends later: pass every chunk through unchanged and write the line at its end.
  phase = 'streaming';
  const status = response.status;
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  // Set by `cancel`: a read that was in flight then resolves as ended, and the controller must not be touched again.
  let cancelled = false;
  const watched = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done: ended, value } = await reader.read();
        if (cancelled) return;
        if (ended) {
          finish(status, 'sse', 'stream_end');
          controller.close();
          return;
        }
        if (value !== undefined) controller.enqueue(value);
      } catch (err) {
        if (cancelled) return;
        finish(status, 'sse', 'stream_error');
        controller.error(err);
      }
    },
    cancel(reason) {
      cancelled = true;
      finish(status, 'sse', 'stream_cancel');
      return reader.cancel(reason).catch(() => {});
    },
  });
  return new Response(watched, { status, statusText: response.statusText, headers: response.headers });
}
