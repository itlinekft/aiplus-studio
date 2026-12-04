/**
 * CLIENT ID METADATA DOCUMENT — `studio-auto-connect` D2.
 *
 * Claude adds a connector with the address alone when the authorization server advertises
 * `client_id_metadata_document_supported` and the `none` auth method: its `client_id` is then the https URL of a JSON
 * document that lists its redirect URIs. This module accepts such a `client_id` only from a closed list held in code
 * (principle 12), so `authorize` never becomes a fetcher of a host a request names (SSRF).
 *
 * ## The fetch
 *
 * - Only a URL on the list, and only `https` on host `claude.ai` (checked again on the parsed URL).
 * - No redirect followed (`redirect: 'error'`, and a `redirected` response refused), a 5 s timeout, a 64 KB cap on
 *   the body (by its declared length and while streaming), no credentials.
 * - The document's `client_id` must equal the URL, its `token_endpoint_auth_method` must be `none` (the only method
 *   the Studio lists), and the request's `redirect_uri` must equal one of its `redirect_uris` exactly.
 * - Cached for its `Cache-Control` max-age less its `Age`, never longer than one hour; `no-store`, `no-cache` or no
 *   max-age means no cache.
 * - The fetch is unauthenticated to trigger (an `authorize` link), so it is bounded (security review of group 2, M1):
 *   one fetch in flight per URL, shared by every concurrent request; a refusal is remembered for 30 s, so a loop of
 *   requests reaches `claude.ai` at most twice a minute; and a `redirect_uri` that is not an https URL is refused
 *   before any fetch. A passing outage at `claude.ai` costs at most those 30 s.
 *
 * A failed fetch refuses only this client: the typed `STUDIO_OAUTH_CLIENTS` clients need no fetch and keep working.
 * The code exchange does no fetch at all: the signed code already carries the client ID and the redirect URI.
 *
 * ⚠ Relative value imports (`./x.ts`): the node tests load it that way.
 */
import { resolveOAuthClient, type OAuthClient } from './oauth-clients.ts';

/** Claude's document, measured 2026-12-03 (`docs/beta/2026-12-03-cimd-measure.md`). */
export const CLAUDE_CIMD_URL = 'https://claude.ai/oauth/mcp-oauth-client-metadata';

/**
 * The closed list: document URL → the name the consent page shows. The name comes from here, never from the fetched
 * document's `client_name`, which is foreign text.
 */
const CIMD_CLIENTS: ReadonlyMap<string, string> = new Map([[CLAUDE_CIMD_URL, 'Claude']]);

const ALLOWED_HOST = 'claude.ai';
export const CIMD_FETCH_TIMEOUT_MS = 5000;
export const CIMD_FETCH_MAX_BYTES = 64 * 1024;
export const CIMD_CACHE_MAX_SECONDS = 3600;
/** How long a refused fetch is remembered, so a request loop cannot drive a fetch per request (review M1). */
export const CIMD_NEGATIVE_CACHE_SECONDS = 30;

/** True only for a URL on the closed list, compared as an exact string. */
export function isCimdClientId(clientId: string): boolean {
  return CIMD_CLIENTS.has(clientId);
}

type CachedDoc = { readonly redirectUris: readonly string[]; readonly until: number };

export type CimdResolver = {
  /** The client for this `client_id` and `redirect_uri`, or `null`; refusal reasons are not told apart. */
  resolve(clientId: string, redirectUri: string): Promise<OAuthClient | null>;
};

export type CimdResolverDeps = {
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
  readonly timeoutMs?: number;
};

export function createCimdResolver(deps: CimdResolverDeps = {}): CimdResolver {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now;
  const timeoutMs = deps.timeoutMs ?? CIMD_FETCH_TIMEOUT_MS;
  const cache = new Map<string, CachedDoc>();
  const refusedUntil = new Map<string, number>();
  const inFlight = new Map<string, Promise<readonly string[] | null>>();

  async function fetchAndStore(url: string): Promise<readonly string[] | null> {
    const fetched = await fetchDocument(fetchImpl, url, timeoutMs);
    if (fetched === null) {
      refusedUntil.set(url, now() + CIMD_NEGATIVE_CACHE_SECONDS * 1000);
      return null;
    }
    refusedUntil.delete(url);
    if (fetched.maxAgeSeconds > 0) {
      cache.set(url, { redirectUris: fetched.redirectUris, until: now() + fetched.maxAgeSeconds * 1000 });
    }
    return fetched.redirectUris;
  }

  async function load(url: string): Promise<readonly string[] | null> {
    const hit = cache.get(url);
    if (hit !== undefined && hit.until > now()) return hit.redirectUris;
    cache.delete(url);
    const refused = refusedUntil.get(url);
    if (refused !== undefined && refused > now()) return null;

    // Single flight: concurrent cold requests share one fetch.
    let pending = inFlight.get(url);
    if (pending === undefined) {
      pending = fetchAndStore(url).finally(() => inFlight.delete(url));
      inFlight.set(url, pending);
    }
    return pending;
  }

  return {
    async resolve(clientId, redirectUri) {
      const displayName = CIMD_CLIENTS.get(clientId);
      if (displayName === undefined) return null;
      // A cheap refusal before any fetch: the document lists https redirect URIs only.
      if (!isHttpsUrl(redirectUri)) return null;
      const redirectUris = await load(clientId);
      if (redirectUris === null || !redirectUris.includes(redirectUri)) return null;
      return { clientId, redirectUris, displayName };
    },
  };
}

/**
 * The `authorize` client: a typed client from `STUDIO_OAUTH_CLIENTS` first (no fetch), else a document URL from the
 * closed list. Anything else is `null` with no request made.
 */
export async function resolveAuthorizeClient(
  typed: readonly OAuthClient[],
  clientId: string,
  redirectUri: string,
  cimd: CimdResolver,
): Promise<OAuthClient | null> {
  const client = resolveOAuthClient(typed, clientId, redirectUri);
  if (client !== null) return client;
  if (!isCimdClientId(clientId)) return null;
  return cimd.resolve(clientId, redirectUri);
}

/** The process-wide resolver the `authorize` route uses; its cache lives as long as the instance. */
let shared: CimdResolver | null = null;
export function sharedCimdResolver(): CimdResolver {
  shared ??= createCimdResolver();
  return shared;
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

type FetchedDoc = { readonly redirectUris: readonly string[]; readonly maxAgeSeconds: number };

async function fetchDocument(fetchImpl: typeof fetch, url: string, timeoutMs: number): Promise<FetchedDoc | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== ALLOWED_HOST || parsed.port !== '') return null;

  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'GET',
      redirect: 'error',
      credentials: 'omit',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    // Codes only in the log (principle 8): a timeout, a redirect or a network failure.
    console.warn('[studio/oauth] client metadata fetch failed reason=network');
    return null;
  }
  if (res.status !== 200 || res.redirected) {
    console.warn(`[studio/oauth] client metadata fetch refused reason=status status=${res.status}`);
    await res.body?.cancel().catch(() => {});
    return null;
  }

  const read = await readCapped(res, CIMD_FETCH_MAX_BYTES, timeoutMs);
  if (typeof read !== 'string') {
    console.warn(`[studio/oauth] client metadata fetch refused reason=${read.refused}`);
    return null;
  }
  const text = read;

  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    console.warn('[studio/oauth] client metadata refused reason=json');
    return null;
  }
  const redirectUris = validDocument(doc, url);
  if (redirectUris === null) {
    console.warn('[studio/oauth] client metadata refused reason=shape');
    return null;
  }
  return { redirectUris, maxAgeSeconds: cacheSeconds(res.headers.get('cache-control'), res.headers.get('age')) };
}

/** The document's redirect URIs when it is well formed for this URL, else `null`. */
function validDocument(doc: unknown, url: string): readonly string[] | null {
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) return null;
  const d = doc as Record<string, unknown>;
  if (d.client_id !== url) return null;
  // The Studio lists only `none`; a document asking for another method is not a client this server can serve.
  if (d.token_endpoint_auth_method !== undefined && d.token_endpoint_auth_method !== 'none') return null;
  const uris = d.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0) return null;
  const out: string[] = [];
  for (const u of uris) {
    if (typeof u !== 'string') return null;
    let p: URL;
    try {
      p = new URL(u);
    } catch {
      return null;
    }
    if (p.protocol !== 'https:') return null;
    out.push(u);
  }
  return out;
}

export type ReadRefusal = { readonly refused: 'size' | 'timeout' | 'stream' | 'encoding' };

/** The body as text, or why it was refused (shared with the issuer-key fetch, `oauth-ema.ts`): past `max` bytes (declared or streamed), past the deadline, a failed stream. */
export async function readCapped(res: Response, max: number, timeoutMs: number): Promise<string | ReadRefusal> {
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) {
    await res.body?.cancel().catch(() => {});
    return { refused: 'size' };
  }
  if (res.body === null) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  // A stalled read is cut by its own timer, not only by the fetch's signal (review m3).
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), timeoutMs);
  });
  try {
    for (;;) {
      const step = await Promise.race([reader.read(), deadline]);
      if (step === 'timeout') {
        await reader.cancel().catch(() => {});
        return { refused: 'timeout' };
      }
      if (step.done) break;
      total += step.value.byteLength;
      if (total > max) {
        await reader.cancel().catch(() => {});
        return { refused: 'size' };
      }
      chunks.push(step.value);
    }
  } catch {
    return { refused: 'stream' };
  } finally {
    clearTimeout(timer);
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(all);
  } catch {
    return { refused: 'encoding' };
  }
}

/**
 * Seconds to cache: `max-age` less a numeric `Age` (an intermediary's copy is that old already), capped at one hour;
 * 0 for `no-store`, `no-cache` (also its `no-cache="field"` form) or no usable max-age.
 */
export function cacheSeconds(header: string | null, age: string | null): number {
  if (header === null) return 0;
  const directives = header.toLowerCase().split(',').map((d) => d.trim());
  if (directives.some((d) => d === 'no-store' || /^no-cache(=|$)/.test(d))) return 0;
  const already = age !== null && /^\d+$/.test(age.trim()) ? Number(age.trim()) : 0;
  for (const d of directives) {
    const m = /^max-age=(\d+)$/.exec(d);
    if (m !== null) return Math.max(0, Math.min(Number(m[1]) - already, CIMD_CACHE_MAX_SECONDS));
  }
  return 0;
}
