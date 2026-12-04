/**
 * THE JWT BEARER GRANT — `studio-auto-connect` group 4 (D3, D5, D6, D7, D11).
 *
 * Claude's Enterprise Managed Auth: in a Team or Enterprise organisation whose Owner turned on auto-connect
 * („Claude-issued”), Claude exchanges an identity assertion it signed for the member (an ID-JAG, RFC 7523 bearer
 * grant) at this token endpoint, and the member is connected with no sign-in page. Anthropic's requirements:
 * https://claude.com/docs/connectors/building/enterprise-managed-auth.md (read 2026-12-03).
 *
 * ## The order (D3, Anthropic's order), every failure fails closed
 *
 * 0. The pinned origin (D11) exists and is the request's own origin, re-checked on EVERY grant. The request's
 *    `client_id` is a Claude client. Then every check below that needs no store and no key runs on the UNVERIFIED
 *    token as a cheap filter, so an unauthenticated request reads no store (review sac-g4 M1). Then auto-connect is
 *    on (`studio/auto-connect.json`, read from the store's source, never a cache), else `unsupported_grant_type`.
 *    No `aud_tenant` (D1).
 * 1. Issuer: `iss` is an exact string in the trusted list, before any key is fetched.
 * 2. Keys: `<iss>/.well-known/openid-configuration`, its `issuer` equal to `iss`, its `jwks_uri` https on
 *    `identity.anthropic.com` (else no request to it); both fetched by us, no redirects, 5 s, 64 KB; the key set built
 *    with `jose`'s `createLocalJWKSet`, never `createRemoteJWKSet` (it follows redirects and has no size cap).
 * 3. Signature: ES256 or RS256 only, by `jose` (Anthropic: "use the vendor's library, not your own").
 * 4. Type: `typ` is exactly `oauth-id-jag+jwt`.
 * 5. Audience: `aud` is the pinned origin (a string or a one-element list), compared as `URL.origin`.
 * 6. Client: the `client_id` claim equals the request's.
 * 7. Subject: `sub` is present.
 * 8. Time: `exp` not passed, `iat` not in the future, 60 s skew; and `exp - iat` at most 10 minutes (D5's ledger bound).
 * 9. Replay: `jti` present, unseen, recorded in the matched editor's record in the same write (D5).
 * 10. Resource: a `resource`, if any, names this Studio, else `invalid_target`.
 * Then the editor (D6): exactly one active human editor with the assertion's address, compared whole and case-
 * insensitively; else `access_denied` with ONE fixed description for unknown, invited and revoked alike.
 *
 * The token (D7) is the interactive access token (one hour, `tokenVersion`), with no refresh token.
 *
 * ⚠ Relative value imports (`./x.ts`): the node tests load it that way.
 */
import { compactVerify, createLocalJWKSet, decodeJwt, decodeProtectedHeader, type JSONWebKeySet, type JWSHeaderParameters, type FlattenedJWSInput } from 'jose';

import type { ContentStore } from '../content-store/contract.ts';
import { AutoConnectInvalidError, bareOrigin, isClaudeIssuer, pinnedOrigin, readAutoConnect } from './auto-connect.ts';
import { EMA_JTI_MAX_LENGTH, EMA_SEEN_MAX, type EditorStore, type MutateOptions } from './editors/store.ts';
import { issueAccessToken } from './oauth.ts';
import { cacheSeconds, CLAUDE_CIMD_URL, readCapped } from './oauth-cimd.ts';
import type { OAuthClient } from './oauth-clients.ts';
import type { Editor } from './types.ts';

export const JWT_BEARER_GRANT = 'urn:ietf:params:oauth:grant-type:jwt-bearer';
export const ID_JAG_TYP = 'oauth-id-jag+jwt';
/** Claude's callback: a typed client counts as Claude's only when this is its one registered redirect URI (D3 step 6). */
export const CLAUDE_CALLBACK = 'https://claude.ai/api/mcp/auth_callback';

export const EMA_CLOCK_SKEW_SECONDS = 60;
/** D5: one ledger slot is held for at most about 11 minutes. */
export const EMA_MAX_LIFETIME_SECONDS = 600;
export const EMA_KEY_REFETCH_COOLDOWN_SECONDS = 60;
export const EMA_KEY_CACHE_MAX_SECONDS = 3600;
export const EMA_FETCH_TIMEOUT_MS = 5000;
export const EMA_FETCH_MAX_BYTES = 64 * 1024;
/** An assertion is a few hundred bytes; anything far larger is refused before it is parsed. */
const MAX_ASSERTION_LENGTH = 8 * 1024;
const ISSUER_HOST = 'identity.anthropic.com';
const ALGORITHMS = ['ES256', 'RS256'] as const;

/**
 * The per-IP brake on the grant (review sac-g4 M1), per instance like the public MCP's. Generous on purpose: every
 * member's exchange comes from Claude's own servers, a few addresses for a whole organisation.
 */
export const EMA_THROTTLE = { mode: 'memory', limit: 120, windowSeconds: 60 } as const;

/** The exchange's own conflict budget (D5): five attempts, a 50–250 ms random pause between them. */
export const EMA_MUTATE_OPTIONS: MutateOptions = { maxAttempts: 5, pauseMs: [50, 250] };

/**
 * The one description for unknown, invited and revoked addresses (D6): a holder of a trusted issuer cannot probe which
 * addresses are invited or revoked. It never names the address.
 */
export const EMA_ACCESS_DENIED_DESCRIPTION = 'The signed-in Claude account is not an active editor of this Studio.';

/** The audit codes (task 4.5): codes and counts only, never an address or an issuer id (principle 8). */
export type EmaAuditCode =
  | 'accepted'
  | 'off'
  | 'setting_invalid'
  | 'no_pinned_origin'
  | 'origin_mismatch'
  | 'client'
  | 'malformed'
  | 'aud_tenant'
  | 'issuer'
  | 'keys'
  | 'signature'
  | 'typ'
  | 'aud'
  | 'client_claim'
  | 'sub'
  | 'time'
  | 'lifetime'
  | 'jti'
  | 'resource'
  | 'email'
  | 'unknown_editor'
  | 'not_active'
  | 'ambiguous'
  | 'replay'
  | 'ledger_full'
  | 'store'
  | 'rate_limited';

export type EmaError = 'invalid_grant' | 'invalid_target' | 'access_denied' | 'unsupported_grant_type';

export type EmaResult =
  | { readonly ok: true; readonly accessToken: string; readonly editorId: string; readonly audit: 'accepted' }
  | { readonly ok: false; readonly error: EmaError; readonly description: string; readonly audit: Exclude<EmaAuditCode, 'accepted'> };

/**
 * What an administrator sees in Claude's connection test (Anthropic: "the description is what administrators see").
 * Fixed sentences: none echoes a value from the request.
 */
export const EMA_REFUSAL_DESCRIPTIONS: Readonly<Record<Exclude<EmaAuditCode, 'accepted'>, string>> = {
  off: 'Auto-connect is not turned on for this Studio. A Studio admin turns it on in the Studio.',
  setting_invalid: 'The Studio’s auto-connect setting is unreadable. A Studio admin saves it again in the Studio.',
  no_pinned_origin: 'This Studio has no pinned public address (STUDIO_PUBLIC_ORIGIN), so it cannot check the assertion’s audience.',
  origin_mismatch: 'Auto-connect is served only on the Studio’s own public address.',
  client: 'The client is not Claude’s connector client.',
  malformed: 'The identity assertion is not a well-formed signed JWT.',
  aud_tenant: 'This Studio does not use a tenant ID; remove it from the auto-connect setup.',
  issuer: 'The assertion’s issuer is not a trusted issuer of this Studio.',
  keys: 'The issuer’s signing keys could not be loaded from identity.anthropic.com.',
  signature: 'The assertion’s signature does not verify with the issuer’s ES256 or RS256 keys.',
  typ: 'The assertion’s typ header is not oauth-id-jag+jwt.',
  aud: 'The assertion’s audience is not this Studio’s issuer.',
  client_claim: 'The assertion’s client_id does not match the requesting client.',
  sub: 'The assertion has no subject.',
  time: 'The assertion has expired or is dated in the future.',
  lifetime: 'The assertion’s lifetime is longer than this Studio accepts.',
  jti: 'The assertion has no usable jti.',
  resource: 'The requested resource is not this Studio’s MCP server.',
  email: 'The assertion carries no e-mail address.',
  unknown_editor: EMA_ACCESS_DENIED_DESCRIPTION,
  not_active: EMA_ACCESS_DENIED_DESCRIPTION,
  ambiguous: EMA_ACCESS_DENIED_DESCRIPTION,
  replay: 'The assertion was already used.',
  ledger_full: 'Too many sign-ins for this editor in a short time; Claude will ask for an ordinary sign-in.',
  store: 'The Studio could not record the sign-in; Claude will ask for an ordinary sign-in.',
  rate_limited: 'Too many sign-in attempts from this address in a short time; try again in a minute.',
};

const ERROR_OF: Partial<Record<EmaAuditCode, EmaError>> = {
  off: 'unsupported_grant_type',
  setting_invalid: 'unsupported_grant_type',
  resource: 'invalid_target',
  unknown_editor: 'access_denied',
  not_active: 'access_denied',
  ambiguous: 'access_denied',
};

function refuse(audit: Exclude<EmaAuditCode, 'accepted'>): EmaResult {
  return { ok: false, error: ERROR_OF[audit] ?? 'invalid_grant', description: EMA_REFUSAL_DESCRIPTIONS[audit], audit };
}

type Env = Readonly<Record<string, string | undefined>>;

// ── D11: where the grant is offered ──────────────────────────────────────────────────────────────────────────────

/**
 * Does the metadata served on `requestOrigin` list the JWT bearer grant? Only on the pinned origin (or, unpinned, on
 * Vercel): an old host kept for installed plugins after a base migration never offers auto-connect, so Claude never
 * tries a grant there that would be refused.
 */
export function emaAdvertised(env: Env, requestOrigin: string): boolean {
  const pin = pinnedOrigin(env, requestOrigin);
  return pin !== null && bareOrigin(requestOrigin) === pin;
}

/** D3 step 6: Claude's metadata document URL, or a typed client whose only redirect URI is Claude's callback. */
export function isClaudeClient(clientId: string, typed: readonly OAuthClient[]): boolean {
  if (clientId === CLAUDE_CIMD_URL) return true;
  const c = typed.find((t) => t.clientId === clientId);
  return c !== undefined && c.redirectUris.length === 1 && c.redirectUris[0] === CLAUDE_CALLBACK;
}

/**
 * D3 step 10: the resource forms this Studio publishes: the origin (the protected-resource metadata's `resource`) and
 * the MCP endpoint's two paths, each with a trailing slash, host letter case and a default port ignored.
 */
export function resourceMatches(resource: string, origin: string): boolean {
  let u: URL;
  try {
    u = new URL(resource);
  } catch {
    return false;
  }
  if (u.username || u.password || u.search || u.hash || resource.includes('?') || resource.includes('#')) return false;
  if (u.origin !== origin) return false;
  const path = u.pathname.replace(/\/$/, '');
  return path === '' || path === '/api/studio/mcp' || path === '/api/mcp';
}

// ── D3 step 2: the issuer's keys ─────────────────────────────────────────────────────────────────────────────────

type KeyGetter = (header: JWSHeaderParameters, token: FlattenedJWSInput) => Promise<CryptoKey>;

export type IssuerKeys = {
  /** The key for this header from `iss`'s published key set; throws `IssuerKeysUnavailable` or a `jose` error. */
  keyFor(iss: string, header: JWSHeaderParameters, token: FlattenedJWSInput): Promise<CryptoKey>;
};

/** The issuer's documents could not be loaded (a network failure, a refusal, a foreign `jwks_uri`). */
export class IssuerKeysUnavailable extends Error {
  constructor() {
    super('[studio/oauth] the issuer keys are unavailable');
    this.name = 'IssuerKeysUnavailable';
  }
}

export type IssuerKeysDeps = {
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
  readonly timeoutMs?: number;
};

type KeyEntry = {
  readonly keys: KeyGetter | null;
  /** Until when the key set is used without a fetch. */
  readonly until: number;
  /** When the last fetch, good or bad, started: the 60 s cooldown counts from here. */
  readonly fetchedAt: number;
  /** Unknown `kid`s, remembered until the cooldown ends (a flood of random `kid`s costs no fetch). */
  readonly unknownKids: Map<string, number>;
};

const MAX_UNKNOWN_KIDS = 64;

/**
 * The per-instance key cache. The issuer URL is public, so anyone can send unsigned tokens naming a trusted `iss`:
 * - a key set is used for its `Cache-Control` max-age, at least 60 s (the cooldown) and at most one hour;
 * - an unknown `kid` triggers at most one refetch per 60 s per issuer, and is then remembered as unknown for that window;
 * - a failed fetch is also not retried for 60 s; one fetch in flight per issuer, shared.
 */
export function createIssuerKeys(deps: IssuerKeysDeps = {}): IssuerKeys {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now;
  const timeoutMs = deps.timeoutMs ?? EMA_FETCH_TIMEOUT_MS;
  const cooldownMs = EMA_KEY_REFETCH_COOLDOWN_SECONDS * 1000;
  const entries = new Map<string, KeyEntry>();
  const inFlight = new Map<string, Promise<KeyEntry>>();

  function refetch(iss: string): Promise<KeyEntry> {
    let pending = inFlight.get(iss);
    if (pending === undefined) {
      const started = now();
      pending = loadIssuerKeys(fetchImpl, iss, timeoutMs)
        .then((loaded): KeyEntry => {
          const seconds = loaded === null ? 0 : Math.min(Math.max(loaded.maxAgeSeconds, EMA_KEY_REFETCH_COOLDOWN_SECONDS), EMA_KEY_CACHE_MAX_SECONDS);
          return { keys: loaded?.keys ?? null, until: started + seconds * 1000, fetchedAt: started, unknownKids: new Map() };
        })
        .then((entry) => {
          entries.set(iss, entry);
          return entry;
        })
        .finally(() => inFlight.delete(iss));
      inFlight.set(iss, pending);
    }
    return pending;
  }

  const coolingDown = (e: KeyEntry) => now() - e.fetchedAt < cooldownMs;

  async function current(iss: string): Promise<KeyEntry> {
    const e = entries.get(iss);
    if (e !== undefined && (e.until > now() || coolingDown(e))) return e;
    return refetch(iss);
  }

  return {
    async keyFor(iss, header, token) {
      const e = await current(iss);
      if (e.keys === null) throw new IssuerKeysUnavailable();
      try {
        return await e.keys(header, token);
      } catch (err) {
        if (!isNoMatchingKey(err)) throw err;
      }
      // An unknown `kid`: perhaps a rotation. One refetch per cooldown window per issuer, never more.
      const kid = typeof header.kid === 'string' ? header.kid : '';
      const t = now();
      for (const [k, until] of e.unknownKids) if (until <= t) e.unknownKids.delete(k);
      const remembered = e.unknownKids.get(kid);
      if ((remembered !== undefined && remembered > t) || coolingDown(e)) {
        if (e.unknownKids.size < MAX_UNKNOWN_KIDS) e.unknownKids.set(kid, e.fetchedAt + cooldownMs);
        throw new NoMatchingKey();
      }
      const fresh = await refetch(iss);
      if (fresh.keys === null) throw new IssuerKeysUnavailable();
      try {
        return await fresh.keys(header, token);
      } catch (err) {
        if (isNoMatchingKey(err) && fresh.unknownKids.size < MAX_UNKNOWN_KIDS) fresh.unknownKids.set(kid, fresh.fetchedAt + cooldownMs);
        throw err;
      }
    },
  };
}

class NoMatchingKey extends Error {
  readonly code = 'ERR_JWKS_NO_MATCHING_KEY';
}

const isNoMatchingKey = (err: unknown): boolean => (err as { code?: unknown } | null)?.code === 'ERR_JWKS_NO_MATCHING_KEY';

/** The process-wide key cache the token route uses; it lives as long as the instance. */
let sharedKeys: IssuerKeys | null = null;
export function sharedIssuerKeys(): IssuerKeys {
  sharedKeys ??= createIssuerKeys();
  return sharedKeys;
}

/** `https` on `identity.anthropic.com`, no port, no credentials: the only place a Claude issuer's documents live. */
function onIssuerHost(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && u.hostname === ISSUER_HOST && u.port === '' && !u.username && !u.password;
  } catch {
    return false;
  }
}

async function loadIssuerKeys(fetchImpl: typeof fetch, iss: string, timeoutMs: number): Promise<{ keys: KeyGetter; maxAgeSeconds: number } | null> {
  const config = await fetchJson(fetchImpl, `${iss}/.well-known/openid-configuration`, timeoutMs);
  if (config === null) return null;
  const doc = config.json as Record<string, unknown> | null;
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc) || doc.issuer !== iss) {
    console.warn('[studio/oauth] issuer configuration refused reason=issuer');
    return null;
  }
  // No request is made to a key URL off the issuer host (D3 step 2).
  if (!onIssuerHost(doc.jwks_uri)) {
    console.warn('[studio/oauth] issuer configuration refused reason=jwks_uri');
    return null;
  }
  const jwks = await fetchJson(fetchImpl, doc.jwks_uri, timeoutMs);
  if (jwks === null) return null;
  const set = jwks.json as JSONWebKeySet;
  if (typeof set !== 'object' || set === null || !Array.isArray((set as { keys?: unknown }).keys)) {
    console.warn('[studio/oauth] issuer key set refused reason=shape');
    return null;
  }
  let keys: KeyGetter;
  try {
    keys = createLocalJWKSet(set) as KeyGetter;
  } catch {
    console.warn('[studio/oauth] issuer key set refused reason=jwks');
    return null;
  }
  return { keys, maxAgeSeconds: Math.min(config.maxAgeSeconds, jwks.maxAgeSeconds) };
}

/** One of our own fetches (D2's rules): the issuer host only, no redirects, a timeout, a size cap, no credentials. */
async function fetchJson(fetchImpl: typeof fetch, url: string, timeoutMs: number): Promise<{ json: unknown; maxAgeSeconds: number } | null> {
  if (!onIssuerHost(url)) return null;
  let res: Response;
  try {
    res = await fetchImpl(url, { method: 'GET', redirect: 'error', credentials: 'omit', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    console.warn('[studio/oauth] issuer fetch failed reason=network');
    return null;
  }
  if (res.status !== 200 || res.redirected) {
    console.warn(`[studio/oauth] issuer fetch refused reason=status status=${res.status}`);
    await res.body?.cancel().catch(() => {});
    return null;
  }
  const text = await readCapped(res, EMA_FETCH_MAX_BYTES, timeoutMs);
  if (typeof text !== 'string') {
    console.warn(`[studio/oauth] issuer fetch refused reason=${text.refused}`);
    return null;
  }
  try {
    return { json: JSON.parse(text), maxAgeSeconds: cacheSeconds(res.headers.get('cache-control'), res.headers.get('age')) };
  } catch {
    console.warn('[studio/oauth] issuer fetch refused reason=json');
    return null;
  }
}

// ── The exchange ─────────────────────────────────────────────────────────────────────────────────────────────────

export type EmaRequest = {
  /** The `assertion` parameter. */
  readonly assertion: string;
  /** The `client_id` parameter. */
  readonly clientId: string;
  /** Every `resource` parameter (RFC 8707), in order. */
  readonly resources: readonly string[];
  /** The request's own public origin (`getPublicOrigin(request)`): compared with the pin, never trusted alone. */
  readonly requestOrigin: string;
};

export type EmaDeps = {
  /** The content store's SOURCE (never a cache): a removed issuer must stop working on the next request. */
  readonly store: ContentStore;
  readonly editors: EditorStore;
  readonly keys: IssuerKeys;
  readonly typedClients: readonly OAuthClient[];
  readonly secret: string;
  readonly env?: Env;
  readonly now?: () => Date;
  readonly mutateOptions?: MutateOptions;
};

/** Thrown inside the editor write to stop it with no commit; carries the refusal. */
class Refusal extends Error {
  readonly audit: Exclude<EmaAuditCode, 'accepted'>;
  constructor(audit: Exclude<EmaAuditCode, 'accepted'>) {
    super(`[studio/oauth] identity assertion refused: ${audit}`);
    this.audit = audit;
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

type ClaimContext = { readonly pin: string; readonly clientId: string; readonly resources: readonly string[]; readonly nowSec: number };

/** Lower-cases `A`–`Z` only: Unicode case mapping folds distinct addresses together (KELVIN SIGN → `k`, review sac-g4 L1). */
const asciiLower = (s: string): string => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
/** A plain ASCII address with no space or control character; anything else is refused, never folded. */
const ASCII_EMAIL = /^[\x21-\x7e]+@[\x21-\x7e]+$/;

/**
 * Every check that needs no store and no key, in D3's order: run first on the UNVERIFIED token as a cheap filter (an
 * unauthenticated request that fails one never reads the store, review sac-g4 M1), and again, authoritatively, on the
 * verified header and payload. `iss` here is only its Claude form; the exact trusted match needs the setting.
 */
function claimRefusal(header: JWSHeaderParameters, payload: Record<string, unknown>, ctx: ClaimContext): Exclude<EmaAuditCode, 'accepted'> | null {
  if ('aud_tenant' in payload) return 'aud_tenant';
  // 1 (form only). 3: a disallowed `alg` never reaches a key fetch.
  if (!isClaudeIssuer(payload.iss)) return 'issuer';
  if (!(ALGORITHMS as readonly unknown[]).includes(header.alg)) return 'signature';
  // 4. Type, exactly (no `application/` prefix, no letter-case folding).
  if (header.typ !== ID_JAG_TYP) return 'typ';
  // 5. Audience: the pinned origin, as a string or a one-element list.
  const aud = typeof payload.aud === 'string' ? payload.aud : Array.isArray(payload.aud) && payload.aud.length === 1 ? payload.aud[0] : null;
  if (typeof aud !== 'string' || bareOrigin(aud) !== ctx.pin) return 'aud';
  // 6. Client. 7. Subject.
  if (payload.client_id !== ctx.clientId) return 'client_claim';
  if (typeof payload.sub !== 'string' || payload.sub === '') return 'sub';
  // 8. Time: 60 s skew both ways (and `nbf` when present); a lifetime over 10 minutes would hold a ledger slot too long.
  const { exp, iat, nbf } = payload;
  if (!isTime(exp) || !isTime(iat) || exp < iat) return 'time';
  if (ctx.nowSec >= exp + EMA_CLOCK_SKEW_SECONDS || iat > ctx.nowSec + EMA_CLOCK_SKEW_SECONDS) return 'time';
  if (nbf !== undefined && (!isTime(nbf) || nbf > ctx.nowSec + EMA_CLOCK_SKEW_SECONDS)) return 'time';
  if (exp - iat > EMA_MAX_LIFETIME_SECONDS) return 'lifetime';
  // 9a. The replay id is present; the unseen check and the record are in the editor write.
  if (typeof payload.jti !== 'string' || payload.jti === '' || payload.jti.length > EMA_JTI_MAX_LENGTH) return 'jti';
  // 10. Resource: before the write, so a refused resource burns no ledger slot.
  if (ctx.resources.length > 1 || (ctx.resources.length === 1 && !resourceMatches(ctx.resources[0]!, ctx.pin))) return 'resource';
  // D6: an ASCII address.
  if (typeof payload.email !== 'string' || !ASCII_EMAIL.test(payload.email)) return 'email';
  return null;
}

export async function exchangeIdentityAssertion(req: EmaRequest, deps: EmaDeps): Promise<EmaResult> {
  const env = deps.env ?? process.env;
  const nowDate = deps.now?.() ?? new Date();
  const nowSec = Math.floor(nowDate.getTime() / 1000);

  // 0. The pin, re-checked on EVERY grant (review sac-g3 (a)), then the client and the shape: no store read yet.
  const pin = pinnedOrigin(env, req.requestOrigin);
  if (pin === null) return refuse('no_pinned_origin');
  if (bareOrigin(req.requestOrigin) !== pin) return refuse('origin_mismatch');
  if (!isClaudeClient(req.clientId, deps.typedClients)) return refuse('client');

  if (req.assertion === '' || req.assertion.length > MAX_ASSERTION_LENGTH) return refuse('malformed');
  let header: JWSHeaderParameters;
  let unverified: Record<string, unknown>;
  try {
    header = decodeProtectedHeader(req.assertion) as JWSHeaderParameters;
    unverified = decodeJwt(req.assertion) as Record<string, unknown>;
  } catch {
    return refuse('malformed');
  }
  const ctx: ClaimContext = { pin, clientId: req.clientId, resources: req.resources, nowSec };
  const early = claimRefusal(header, unverified, ctx);
  if (early !== null) return refuse(early);

  // The setting, from the store's source: off, unreadable, or the trusted list.
  let trusted: readonly string[];
  try {
    const setting = await readAutoConnect(deps.store);
    if (!setting.enabled) return refuse('off');
    trusted = setting.issuers;
  } catch (err) {
    if (err instanceof AutoConnectInvalidError) return refuse('setting_invalid');
    throw err;
  }

  // 1. Issuer: an exact string, the whole URL with its path, before any key is fetched.
  const iss = unverified.iss as string;
  if (!trusted.includes(iss)) return refuse('issuer');

  // 2–3. Keys and signature by `jose`.
  let payload: Record<string, unknown>;
  let verifiedHeader: JWSHeaderParameters;
  try {
    const verified = await compactVerify(req.assertion, (h, t) => deps.keys.keyFor(iss, h, t), { algorithms: [...ALGORITHMS] });
    verifiedHeader = verified.protectedHeader;
    const parsed: unknown = JSON.parse(new TextDecoder().decode(verified.payload));
    if (!isRecord(parsed)) return refuse('malformed');
    payload = parsed;
  } catch (err) {
    return refuse(err instanceof IssuerKeysUnavailable ? 'keys' : 'signature');
  }
  // 4–10 again, authoritatively, on the signed header and bytes.
  if (payload.iss !== iss) return refuse('issuer');
  const late = claimRefusal(verifiedHeader, payload, ctx);
  if (late !== null) return refuse(late);
  const exp = payload.exp as number;
  const jti = payload.jti as string;
  const wanted = asciiLower(payload.email as string);

  // 9b. D5: find the editor and record the `jti` in ONE compare-and-swap write. The check runs on the list the write
  // is given, so a retry after a conflict checks the fresh list again (a parallel use, a revocation in between).
  const expSeconds = Math.floor(exp);
  let issued: { id: string; tokenVersion: number } | null = null;
  try {
    await deps.editors.mutate(
      'Studio: auto-connect sign-in',
      (list) => {
        issued = null;
        const same = list.filter((e) => e.kind === 'human' && asciiLower(e.email.trim()) === wanted);
        const active = same.filter((e) => e.status === 'active');
        if (active.length === 0) throw new Refusal(same.length === 0 ? 'unknown_editor' : 'not_active');
        if (active.length > 1) throw new Refusal('ambiguous');
        const match = active[0]!;
        const kept = (match.emaSeen ?? []).filter((s) => s.exp + EMA_CLOCK_SKEW_SECONDS > nowSec);
        if (kept.some((s) => s.jti === jti)) throw new Refusal('replay');
        if (kept.length >= EMA_SEEN_MAX) throw new Refusal('ledger_full');
        const next: Editor = { ...match, emaSeen: [...kept, { jti, exp: expSeconds }] };
        issued = { id: match.id, tokenVersion: match.tokenVersion };
        return list.map((e) => (e.id === match.id ? next : e));
      },
      deps.mutateOptions ?? EMA_MUTATE_OPTIONS,
    );
  } catch (err) {
    if (err instanceof Refusal) return refuse(err.audit);
    // A failed write, exhausted attempts, a missing or broken editor store: the replay cannot be checked (check 9).
    console.warn(`[studio/oauth] identity assertion not recorded reason=${(err as Error)?.name ?? 'unknown'}`);
    return refuse('store');
  }
  const who = issued as { id: string; tokenVersion: number } | null;
  if (who === null) return refuse('store');

  // D7: the interactive access token, bound to the fresh record's `tokenVersion`; no refresh token.
  return { ok: true, accessToken: await issueAccessToken(who.id, who.tokenVersion, deps.secret, nowDate), editorId: who.id, audit: 'accepted' };
}

// ── Audit (task 4.5) ─────────────────────────────────────────────────────────────────────────────────────────────

const counts = new Map<EmaAuditCode, number>();

/**
 * One log line per exchange: the outcome code and how many times this instance has seen it. Codes and counts only:
 * never the address, the issuer id, the `jti` or the token (principle 8).
 */
export function emaLogLine(code: EmaAuditCode): string {
  const n = (counts.get(code) ?? 0) + 1;
  counts.set(code, n);
  return `[studio/oauth] ema-grant outcome=${code === 'accepted' ? 'accepted' : 'refused'} code=${code} count=${n}`;
}

/** The per-instance counts, for a diagnostics view; a copy. */
export function emaAuditCounts(): Readonly<Record<string, number>> {
  return Object.fromEntries(counts);
}
