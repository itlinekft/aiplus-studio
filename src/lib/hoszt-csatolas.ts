/**
 * EXTRA HOSTS ON ONE DEPLOYMENT — the core seam for host-mounted route trees
 * (licensing-portal 1.2–1.4, design D2 and D13).
 *
 * A tenant may serve more than its marketing site from the same Vercel project: another host
 * name, rewritten onto an internal route tree, with its own response headers. Core knows only
 * this shape; the host names, prefixes and header sets are tenant data (`src/tenant/hosztok.ts`).
 *
 * Pure functions, no Next import: `src/proxy.ts` and `next.config.ts` call them, and the tests
 * run them under plain Node.
 */

export type Fejlec = { key: string; value: string };

export type HosztCsatolas = {
  /** A label for logs and tests. */
  nev: string;
  /** Exact host names, lower case, without port. */
  hosztok: readonly string[];
  /** The internal route tree the requests are rewritten under, e.g. `/portal`. */
  elotag: `/${string}`;
  /**
   * When set, only these exact public paths are served; everything else is a 404. When absent,
   * every path is rewritten under `elotag`.
   */
  utak?: readonly string[];
  /** Response headers for this host. They REPLACE the marketing host's security headers. */
  fejlecek: readonly Fejlec[];
  /**
   * A per-request CSP with a nonce. When set, the proxy generates the nonce, puts it on the
   * request (so Next stamps its own inline scripts) and on the response. Do not also list a
   * Content-Security-Policy in `fejlecek`: two CSP headers are intersected by the browser.
   */
  csp?: (nonce: string) => string;
};

export type HosztDontes =
  | { kind: 'fo' }
  | { kind: 'nincs' }
  | { kind: 'atir'; csatolas: HosztCsatolas; ut: string };

/**
 * The requested host name, lower case, without port.
 *
 * ⚠ From the `Host` header, not `request.url`: under `next start` the proxy's request URL
 * carries the server's own `localhost:<port>`, so a URL-based check never sees the mounted host
 * (measured 2026-10-04 — every licence-host request fell through to the marketing site).
 */
export function hosztNev(hostFejlec: string | null, url: URL): string {
  const h = (hostFejlec ?? url.host).toLowerCase();
  return h.startsWith('[') ? h.slice(0, h.indexOf(']') + 1) : h.replace(/:\d+$/, '');
}

/**
 * Which tree serves this request. On a mounted host: a rewrite under its prefix, or a 404 for a
 * path outside its allow-list. On any other host: the marketing site — except the internal
 * prefixes themselves, which are a 404 there so the mounted trees are reachable only by host.
 */
export function hosztDontes(hoszt: string, ut: string, csatolasok: readonly HosztCsatolas[]): HosztDontes {
  const cs = csatolasok.find((c) => c.hosztok.includes(hoszt));
  if (cs) {
    if (cs.utak && !cs.utak.includes(ut)) return { kind: 'nincs' };
    return { kind: 'atir', csatolas: cs, ut: ut === '/' ? `${cs.elotag}/` : `${cs.elotag}${ut}` };
  }
  // The v0.14 compatibility rewrite (`next.config.ts`, english-public-names D5) serves `/api/berlo/<p>` as
  // `/api/tenant/<p>` AFTER this decision, so the old spelling is judged as the path it becomes: a mount under
  // `/api/tenant/` stays unreachable on this host by either spelling. Next matches a custom route case-insensitively
  // (no `caseSensitiveRoutes`), so the old segment is compared case-folded; the rest of the path is kept as sent.
  // Removed in v0.15 with the rewrite.
  const lower = ut.toLowerCase();
  const served = lower === OLD_TENANT_API || lower.startsWith(`${OLD_TENANT_API}/`) ? `${NEW_TENANT_API}${ut.slice(OLD_TENANT_API.length)}` : ut;
  if (csatolasok.some((c) => served === c.elotag || served.startsWith(`${c.elotag}/`))) return { kind: 'nincs' };
  return { kind: 'fo' };
}

const OLD_TENANT_API = '/api/berlo';
const NEW_TENANT_API = '/api/tenant';

// Next 16's own `trailingSlash: true` redirects, verbatim
// (node_modules/next/dist/lib/load-custom-routes.js:532 and :546). With
// `skipTrailingSlashRedirect` they no longer run, so the proxy reproduces them for the marketing
// host only — a mounted API must answer `POST /v1/refresh` itself, never with a 308 (design D2).
const FAJL_PERJELLEL = /^\/((?!\.well-known(?:\/.*)?)(?:[^/]+\/)*[^/]+\.\w+)\/$/;
const NEM_FAJL = /^\/((?!\.well-known(?:\/.*)?)(?:[^/]+\/)*[^/.]+)$/;

/**
 * The trailing-slash redirect target Next would have issued for this path, or `null`.
 * `nextData`: the request carries `x-nextjs-data` (Next skips the file rule for those).
 */
export function perjelCel(ut: string, nextData = false): string | null {
  const f = nextData ? null : FAJL_PERJELLEL.exec(ut);
  if (f) return `/${f[1]}`;
  const n = NEM_FAJL.exec(ut);
  if (n) return `/${n[1]}/`;
  return null;
}

/**
 * The MCP and OAuth endpoints a client may call without the trailing slash (`mcp-url-no-redirect` D1). Exact paths
 * only: `/api/studio/mcpx` keeps the ordinary slash redirect. An MCP client is not a browser, and not every client
 * re-sends a POST after a 308, so these are rewritten to the slashed route instead of redirected. The `.well-known`
 * metadata paths never redirected (the two regexes above exclude them) and are not listed.
 */
export const SLASHLESS_API_PATHS: readonly string[] = [
  '/api/studio/mcp',
  '/api/mcp',
  '/api/studio/sse',
  '/api/studio/oauth/token',
  '/api/studio/oauth/authorize',
  // `studio-auto-connect` D8: Claude PUTs the express setup's issuer once and does not follow a redirect.
  '/api/studio/oauth/ema-issuer',
];

/** The slashed route a slash-less MCP/OAuth path is served by, or `null` (D1). */
export function slashlessApiTarget(ut: string): string | null {
  return SLASHLESS_API_PATHS.includes(ut) ? `${ut}/` : null;
}

/**
 * The person-facing Studio addresses an editor may paste into Claude's "Add custom connector" box instead of the MCP
 * address. Measured 2026-12-04 on a client tenant: a connector saved with `/studio/belepes` finished the OAuth flow
 * (the protected-resource metadata's `resource` is the origin, so the prefix check passed), then sent every MCP call to
 * the sign-in page, got HTML back and retried in a loop. Exact paths only.
 */
export const PASTED_STUDIO_PATHS: readonly string[] = ['/', '/studio', '/studio/', '/studio/belepes', '/studio/belepes/'];

/** The MCP route a pasted Studio address is served by, for an MCP client's request only. */
export const PASTED_STUDIO_MCP_TARGET = '/api/studio/mcp/';

/** What the proxy reads of a request to tell an MCP client from a browser. */
export type McpProbe = { readonly method: string; readonly accept: string | null };

/**
 * True for an MCP Streamable HTTP request: the transport requires `Accept` to list `text/event-stream` (POST lists it
 * with `application/json`, the stream GET alone). A browser's page load or form post lists `text/html` or `*\/*` and
 * never `text/event-stream` without it, so the Studio pages stay the Studio pages for a person.
 */
export function isMcpClientRequest(p: McpProbe): boolean {
  const accept = (p.accept ?? '').toLowerCase();
  if (!accept.includes('text/event-stream') || accept.includes('text/html')) return false;
  return p.method === 'POST' || p.method === 'GET' || p.method === 'DELETE';
}

/** The MCP route for an MCP client that calls a pasted Studio address, or `null`. */
export function pastedStudioMcpTarget(ut: string, probe: McpProbe | undefined): string | null {
  if (!probe || !PASTED_STUDIO_PATHS.includes(ut)) return null;
  return isMcpClientRequest(probe) ? PASTED_STUDIO_MCP_TARGET : null;
}

export type ProxyPathStep =
  | { kind: 'mounted'; decision: Exclude<HosztDontes, { kind: 'fo' }> }
  | { kind: 'rewrite'; to: string }
  | { kind: 'redirect'; to: string }
  | { kind: 'continue' };

/**
 * The proxy's path steps, in their order (`src/proxy.ts`): the host decision first, so a mounted host never serves
 * the MCP path (it answers 404 there as before); then the slash-less MCP/OAuth rewrite; then Next's slash redirect.
 * The rewrite reaches the same route, and so the same per-route `requireStudioGate`, as the slashed URL.
 * `probe` (method and `Accept`) lets an MCP client that was given a pasted Studio address reach the MCP route; without
 * it the step behaves as before.
 */
export function proxyPathStep(
  hoszt: string,
  ut: string,
  nextData: boolean,
  csatolasok: readonly HosztCsatolas[],
  probe?: McpProbe,
): ProxyPathStep {
  const d = hosztDontes(hoszt, ut, csatolasok);
  if (d.kind !== 'fo') return { kind: 'mounted', decision: d };
  const pasted = pastedStudioMcpTarget(ut, probe);
  if (pasted) return { kind: 'rewrite', to: pasted };
  const rewrite = slashlessApiTarget(ut);
  if (rewrite) return { kind: 'rewrite', to: rewrite };
  const cel = perjelCel(ut, nextData);
  if (cel) return { kind: 'redirect', to: cel };
  return { kind: 'continue' };
}

/** A host name as an anchored regex, the form Next's `has`/`missing` host matchers take. */
export function hosztMinta(h: string): string {
  return `^${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
}

/** Next's `headers()` entries for the mounted hosts plus the marketing host's set, unchanged. */
export function hosztFejlecSzabalyok(
  csatolasok: readonly HosztCsatolas[],
  foFejlecek: readonly Fejlec[],
): { source: string; has?: { type: 'host'; value: string }[]; missing?: { type: 'host'; value: string }[]; headers: Fejlec[] }[] {
  const minden = csatolasok.flatMap((c) => c.hosztok);
  return [
    {
      source: '/:path*',
      ...(minden.length ? { missing: minden.map((h) => ({ type: 'host' as const, value: hosztMinta(h) })) } : {}),
      headers: [...foFejlecek],
    },
    ...csatolasok.flatMap((c) =>
      c.hosztok.map((h) => ({ source: '/:path*', has: [{ type: 'host' as const, value: hosztMinta(h) }], headers: [...c.fejlecek] })),
    ),
  ];
}

/**
 * A tenant-owned, non-localized route tree on the MAIN host (e.g. `/cron` for scheduled jobs,
 * which Vercel calls on the production host). Such a path gets the trailing-slash rule but never
 * next-intl — without this, next-intl would rewrite it under a locale and 404 it.
 */
export function nyersFoUt(ut: string, elotagok: readonly string[]): boolean {
  return elotagok.some((e) => ut === e || ut.startsWith(`${e}/`));
}

/** A base64 nonce from 16 random bytes; Web Crypto, so it runs in any proxy runtime. */
export function ujNonce(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...b));
}
