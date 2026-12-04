/**
 * EXPRESS ADMIN SETUP — `studio-auto-connect` group 5 (D0, D8, D11).
 *
 * The Claude organisation's Owner clicks Connect in Claude's auto-connect setup. Claude starts an authorization request
 * for the scope `ema_issuer:manage`; a Studio admin approves one consent page; Claude exchanges the code for a
 * five-minute setup token and PUTs its organisation's issuer once to the setup endpoint. The Studio then trusts that
 * issuer alone and auto-connect is on. Anthropic's requirements:
 * https://claude.com/docs/connectors/building/enterprise-managed-auth.md, "Support express admin setup" (read
 * 2026-12-03).
 *
 * ## Every check fails closed
 *
 * - The scope (`setupDecision`): only when the request asks for it, the client is Claude's (D3 step 6: the metadata
 *   document URL or a typed client whose one redirect URI is Claude's callback), the redirect URI is exactly Claude's
 *   callback, the request's origin is the pinned one (D11), and the signed-in approver is a person who holds
 *   `editors.manage`. Another client or redirect URI gets the ordinary consent, never the scope; a non-admin approver
 *   or a foreign origin is refused. It is recomputed on the consent POST from the request and the approver's FRESH
 *   session, never taken from a hidden field.
 * - The exchange (`setupTokenResponse`): a setup code yields only the setup token (`oauth.ts`), and only on the pinned
 *   origin for a Claude client.
 * - The setup endpoint (`applyEmaIssuer`), in this order: the pin; the bearer setup token (`verifySetupToken`, which no
 *   other kind passes) for a Claude client; only then the body is read, with a byte cap (`{ema_issuer}` only, a Claude issuer, D4); then ONE editor write
 *   that re-reads the approver (active, same `tokenVersion`, `editors.manage` by `requireCapability` on a Subject built
 *   from that record) and records the token's `jti` in their ledger (D5) FIRST; only then the setting is written. A
 *   later failure has burned the token: a retry is refused, nothing half-done is trusted.
 *
 * ⚠ Relative value imports (`./x.ts`): the node tests load it that way. This module never commits to the content
 * store itself: the ledger goes through the editor store and the setting through `auto-connect.ts`.
 */
import type { ContentStore } from '../content-store/contract.ts';
import { AutoConnectWriteError, isClaudeIssuer, pinnedOrigin, writeExpressIssuer } from './auto-connect.ts';
import { MissingCapabilityError, requireCapability } from './authz.ts';
import { EMA_SEEN_MAX, type EditorStore, type MutateOptions } from './editors/store.ts';
import { EMA_SETUP_SCOPE, SETUP_TOKEN_TTL_SECONDS, verifySetupToken, type CodeGrant } from './oauth.ts';
import type { OAuthClient } from './oauth-clients.ts';
import { CLAUDE_CALLBACK, EMA_CLOCK_SKEW_SECONDS, emaAdvertised, isClaudeClient } from './oauth-ema.ts';
import type { Editor, Subject } from './types.ts';

/** The setup endpoint's path, with the canonical trailing slash; the slash-less form is served too (`hoszt-csatolas.ts`). */
export const EMA_SETUP_PATH = '/api/studio/oauth/ema-issuer/';
/** The PUT body is `{"ema_issuer": "<url>"}`: a few hundred bytes. Anything far larger is refused unread. */
export const EMA_SETUP_MAX_BODY = 4096;

type Env = Readonly<Record<string, string | undefined>>;

/** Does a `scope` parameter (space-separated, RFC 6749 §3.3) ask for the setup scope? An exact token, not a prefix. */
export function asksForSetup(scope: string | null): boolean {
  return scope !== null && scope.split(' ').includes(EMA_SETUP_SCOPE);
}

export type SetupDecision = { readonly kind: 'ordinary' } | { readonly kind: 'setup' } | { readonly kind: 'refused'; readonly reason: 'not_admin' | 'origin' };

/**
 * Which consent an authorize request gets (D8). `ordinary`: the scope was not asked for, or by a client or redirect URI
 * that is not Claude's (the scope is then ignored, as any other scope is). `setup`: the setup consent, and the code
 * carries the scope. `refused`: Claude asked for the setup, but off the pinned origin or with an approver who cannot
 * administer the Studio; nothing is issued.
 */
export function setupDecision(input: {
  readonly scope: string | null;
  readonly clientId: string;
  readonly redirectUri: string;
  readonly subject: Subject;
  readonly typedClients: readonly OAuthClient[];
  readonly env: Env;
  readonly requestOrigin: string;
}): SetupDecision {
  if (!asksForSetup(input.scope)) return { kind: 'ordinary' };
  if (!isClaudeClient(input.clientId, input.typedClients) || input.redirectUri !== CLAUDE_CALLBACK) return { kind: 'ordinary' };
  if (!emaAdvertised(input.env, input.requestOrigin)) return { kind: 'refused', reason: 'origin' };
  if (!holdsManage(input.subject)) return { kind: 'refused', reason: 'not_admin' };
  return { kind: 'setup' };
}

/** A person (never an agent secret or a machine token) who holds `editors.manage`, by `requireCapability`. */
function holdsManage(subject: Subject): boolean {
  if (subject.origin !== 'human' || subject.editor.kind !== 'human') return false;
  try {
    requireCapability(subject, 'editors.manage');
    return true;
  } catch (err) {
    if (err instanceof MissingCapabilityError) return false;
    throw err;
  }
}

// ── The code exchange (D0) ───────────────────────────────────────────────────────────────────────────────────────

export type SetupTokenBody = {
  readonly access_token: string;
  readonly token_type: 'Bearer';
  readonly expires_in: number;
  readonly scope: typeof EMA_SETUP_SCOPE;
  readonly ema_setup_endpoint: string;
};

export type SetupTokenResult =
  | { readonly ok: true; readonly body: SetupTokenBody }
  | { readonly ok: false; readonly error: 'invalid_grant'; readonly description: string; readonly audit: 'origin' | 'client' };

/**
 * The token endpoint's answer to a setup code: Anthropic's shape (`access_token` holds the setup token, `expires_in`
 * 300, the scope, `ema_setup_endpoint` on the pinned origin) and NO refresh token. Refused off the pin and for a code
 * that was not issued to Claude's client with Claude's callback (the consent never issues one, so this is a second lock).
 */
export function setupTokenResponse(
  grant: Extract<CodeGrant, { kind: 'setup' }>,
  ctx: { readonly env: Env; readonly requestOrigin: string; readonly typedClients: readonly OAuthClient[] },
): SetupTokenResult {
  const pin = pinnedOrigin(ctx.env, ctx.requestOrigin);
  if (pin === null || !emaAdvertised(ctx.env, ctx.requestOrigin)) {
    return { ok: false, error: 'invalid_grant', description: SETUP_REFUSAL_DESCRIPTIONS.origin, audit: 'origin' };
  }
  if (!isClaudeClient(grant.clientId, ctx.typedClients) || grant.redirectUri !== CLAUDE_CALLBACK) {
    return { ok: false, error: 'invalid_grant', description: 'The code cannot be redeemed.', audit: 'client' };
  }
  return {
    ok: true,
    body: { access_token: grant.setupToken, token_type: 'Bearer', expires_in: SETUP_TOKEN_TTL_SECONDS, scope: EMA_SETUP_SCOPE, ema_setup_endpoint: `${pin}${EMA_SETUP_PATH}` },
  };
}

// ── The setup endpoint (D8) ──────────────────────────────────────────────────────────────────────────────────────

export type SetupAuditCode =
  | 'accepted'
  | 'origin'
  | 'no_token'
  | 'token'
  | 'client'
  | 'body'
  | 'issuer'
  | 'approver'
  | 'not_admin'
  | 'used'
  | 'ledger_full'
  | 'ledger_store'
  | 'setting_store';

export type SetupError = 'invalid_token' | 'access_denied' | 'invalid_request' | 'server_error';

export type SetupResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly status: number; readonly error: SetupError; readonly description: string; readonly audit: Exclude<SetupAuditCode, 'accepted'> };

/**
 * What the administrator sees in Claude (Anthropic: "a 4xx status with error and error_description, which Claude shows
 * to the administrator"). Fixed sentences: none echoes the issuer, the token or an address.
 */
export const SETUP_REFUSAL_DESCRIPTIONS: Readonly<Record<Exclude<SetupAuditCode, 'accepted'>, string>> = {
  origin: 'Auto-connect is set up only on the Studio’s own public address (STUDIO_PUBLIC_ORIGIN).',
  no_token: 'The request carries no setup token.',
  token: 'The setup token is not valid: it has expired, was already used, or was not issued for the setup.',
  client: 'The setup token is not valid: it has expired, was already used, or was not issued for the setup.',
  body: 'The request body must be JSON with one field, ema_issuer.',
  issuer: 'The issuer is not a Claude issuer (https://identity.anthropic.com/issuers/<id>).',
  approver: 'The setup token is not valid: the approving admin was signed out or removed since the approval.',
  not_admin: 'The approver no longer administers this Studio; a Studio admin approves the setup again.',
  used: 'The setup token is not valid: it has expired, was already used, or was not issued for the setup.',
  ledger_full: 'Too many sign-ins for this admin in a short time; try the setup again in ten minutes.',
  ledger_store: 'The Studio could not record the setup; try again.',
  setting_store: 'The Studio could not save the trusted issuer; a Studio admin starts the setup again.',
};

const SETUP_STATUS: Record<SetupError, number> = { invalid_token: 401, access_denied: 403, invalid_request: 400, server_error: 503 };

const SETUP_ERROR_OF: Record<Exclude<SetupAuditCode, 'accepted'>, SetupError> = {
  origin: 'invalid_request',
  no_token: 'invalid_token',
  token: 'invalid_token',
  client: 'invalid_token',
  body: 'invalid_request',
  issuer: 'invalid_request',
  approver: 'invalid_token',
  not_admin: 'access_denied',
  used: 'invalid_token',
  ledger_full: 'invalid_request',
  ledger_store: 'server_error',
  setting_store: 'server_error',
};

function refuse(audit: Exclude<SetupAuditCode, 'accepted'>): SetupResult {
  const error = SETUP_ERROR_OF[audit];
  return { ok: false, status: SETUP_STATUS[error], error, description: SETUP_REFUSAL_DESCRIPTIONS[audit], audit };
}

export type SetupRequest = {
  /** The `Authorization` header. */
  readonly authorization: string | null;
  readonly contentType: string | null;
  /**
   * Reads the body, with the route's byte cap; `null` when it is larger or unreadable. Called only AFTER the setup
   * token has passed (review sac-g5 m1), so an anonymous caller makes the Studio read no body.
   */
  readonly readBody: () => Promise<string | null>;
  /** The request's own public origin: compared with the pin, never trusted alone. */
  readonly requestOrigin: string;
};

export type SetupDeps = {
  /** The content store's SOURCE: the setting is written there. */
  readonly store: ContentStore;
  readonly editors: EditorStore;
  readonly typedClients: readonly OAuthClient[];
  readonly secret: string;
  readonly env?: Env;
  readonly now?: () => Date;
  readonly mutateOptions?: MutateOptions;
};

/** Thrown inside the editor write to stop it with no commit. */
class Refusal extends Error {
  readonly audit: Exclude<SetupAuditCode, 'accepted'>;
  constructor(audit: Exclude<SetupAuditCode, 'accepted'>) {
    super(`[studio/oauth] express setup refused: ${audit}`);
    this.audit = audit;
  }
}

/** `{"ema_issuer": "<string>"}` and nothing else (principle 12, a closed body), or `null`. */
function issuerFromBody(contentType: string | null, body: string): string | null {
  if (!(contentType ?? '').toLowerCase().startsWith('application/json')) return null;
  if (body.length > EMA_SETUP_MAX_BODY) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const keys = Object.keys(parsed);
  if (keys.length !== 1 || keys[0] !== 'ema_issuer') return null;
  const v = (parsed as { ema_issuer: unknown }).ema_issuer;
  return typeof v === 'string' ? v : null;
}

/** The `Bearer` token of an `Authorization` header (scheme case-insensitive, RFC 6750 §2.1), or `null`. */
function bearer(header: string | null): string | null {
  const m = /^Bearer +([A-Za-z0-9\-._~+/]+=*)$/i.exec(header?.trim() ?? '');
  return m === null ? null : m[1]!;
}

/** The PUT of the setup endpoint. See the file header for the order; a refusal writes nothing. */
export async function applyEmaIssuer(req: SetupRequest, deps: SetupDeps): Promise<SetupResult> {
  const env = deps.env ?? process.env;
  const now = deps.now?.() ?? new Date();
  const nowSec = Math.floor(now.getTime() / 1000);

  // D11: only on the pinned origin.
  if (!emaAdvertised(env, req.requestOrigin)) return refuse('origin');

  // The setup token: no other kind passes `verifySetupToken`; then it must be Claude's.
  const raw = bearer(req.authorization);
  if (raw === null) return refuse('no_token');
  const claims = await verifySetupToken(raw, deps.secret, now);
  if (claims === null) return refuse('token');
  if (!isClaudeClient(claims.clientId, deps.typedClients)) return refuse('client');

  // The body, before anything is written: a refused body does not burn the token.
  const body = await req.readBody();
  const issuer = body === null ? null : issuerFromBody(req.contentType, body);
  if (issuer === null) return refuse('body');
  if (!isClaudeIssuer(issuer)) return refuse('issuer');

  // ONE editor write: the fresh approver, their capability, and the `jti` recorded FIRST (D8, D5).
  try {
    await deps.editors.mutate(
      'Studio: auto-connect express setup approved',
      (list) => {
        const fresh = list.find((e) => e.id === claims.editorId);
        if (fresh === undefined || fresh.kind !== 'human' || fresh.status !== 'active' || fresh.tokenVersion !== claims.tokenVersion) {
          throw new Refusal('approver');
        }
        if (!holdsManage({ editor: fresh, origin: 'human' })) throw new Refusal('not_admin');
        const kept = (fresh.emaSeen ?? []).filter((s) => s.exp + EMA_CLOCK_SKEW_SECONDS > nowSec);
        if (kept.some((s) => s.jti === claims.jti)) throw new Refusal('used');
        if (kept.length >= EMA_SEEN_MAX) throw new Refusal('ledger_full');
        const next: Editor = { ...fresh, emaSeen: [...kept, { jti: claims.jti, exp: Math.floor(claims.expiresAt) }] };
        return list.map((e) => (e.id === fresh.id ? next : e));
      },
      deps.mutateOptions,
    );
  } catch (err) {
    if (err instanceof Refusal) return refuse(err.audit);
    console.warn(`[studio/oauth] express setup not recorded reason=${(err as Error)?.name ?? 'unknown'}`);
    return refuse('ledger_store');
  }

  // Only now the trust anchor: the token is already used, so a failure here is not retried with the same token.
  try {
    await writeExpressIssuer(deps.store, issuer, claims.editorId, now);
  } catch (err) {
    console.warn(`[studio/oauth] express setup setting not written reason=${err instanceof AutoConnectWriteError ? 'write' : ((err as Error)?.name ?? 'unknown')}`);
    return refuse('setting_store');
  }
  return { ok: true };
}

const counts = new Map<SetupAuditCode, number>();

/** One log line per setup call: the outcome code and this instance's count. Never the issuer, the token or an address. */
export function setupLogLine(code: SetupAuditCode): string {
  const n = (counts.get(code) ?? 0) + 1;
  counts.set(code, n);
  return `[studio/oauth] ema-setup outcome=${code === 'accepted' ? 'accepted' : 'refused'} code=${code} count=${n}`;
}
