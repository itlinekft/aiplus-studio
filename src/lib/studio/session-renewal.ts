/**
 * SLIDING RENEWAL OF THE STUDIO SESSION — `studio-session-sliding-renewal` D1–D6, D8.
 *
 * The proxy (`src/proxy.ts`) calls `renewSessionCookie` on a Studio page request. A session token that verifies and
 * has under half its lifetime left is re-signed with the same editor, `tokenVersion` and `authAt`, and a new
 * `expiresAt = min(now + lifetime, authAt + SESSION_MAX_AGE_SECONDS)`. The declared idle and absolute times are in the
 * comment beside the constants in `session.ts`.
 *
 * ## It runs in the proxy's bundle
 *
 * So it imports only `./session.ts`, `./gate.ts` and `../../i18n/routing.ts`, and uses Web APIs. It must never import
 * the sign-in modules (`login.ts` pulls in `password.ts`, which imports the Node crypto module) and never reads the
 * store. A source guard in `session-renewal.test.ts` holds this.
 *
 * ## It can never widen access
 *
 * - The lifetime can only be shortened by configuration (`sessionLifetimeSeconds`): any other value means 12 h.
 * - A renewal copies `authAt` and never writes an `expiresAt` past `authAt + SESSION_MAX_AGE_SECONDS`.
 * - It reads no store, so it may re-sign a revoked editor's cookie. That token carries the same stale `tokenVersion`
 *   and the route refuses it as before; a `renewed` log line says a cookie was re-signed, not that the editor is valid.
 * - It fails open: renewal is availability (principle 2). Any throw leaves the response as it was, and the route
 *   decides about the request exactly as it does without this step.
 */
import { routing } from '../../i18n/routing.ts';
import { MEGHIVO_SEGMENT, STUDIO_SEGMENT } from './gate.ts';
import {
  SESSION_MAX_AGE_SECONDS,
  SESSION_TTL_SECONDS,
  readSessionCookie,
  sessionCookieHeader,
  signSession,
  type SessionClaims,
} from './session.ts';

export type SessionEnv = Readonly<Record<string, string | undefined>>;

/** The shortest lifetime the env value may set: a typo (`30`) must not make the Studio unusable. */
export const SESSION_TTL_MIN_SECONDS = 300;

/** The sign-in page's segment under the Studio tree. `gate.ts` has no constant for it; the rule that needs it is here. */
export const BELEPES_SEGMENT = 'belepes';

// Once-per-process flags on `globalThis`: the proxy and the route layer are bundled separately, so a module-level
// variable would be one flag per bundle. A `Symbol.for` key is the same in both.
const TTL_IGNORED_FLAG = Symbol.for('studio.sessionTtlIgnored');
const RENEW_FAILED_FLAG = Symbol.for('studio.sessionRenewFailed');

function warnOncePerProcess(flag: symbol, line: string): void {
  const g = globalThis as { [key: symbol]: unknown };
  if (g[flag] === true) return;
  g[flag] = true;
  console.warn(line);
}

/**
 * The session lifetime in seconds: 43200 (12 h), or the shorter value of `STUDIO_SESSION_TTL_SECONDS` (D6).
 *
 * The value is trimmed; empty or unset means the default, silently. Otherwise it must be decimal digits only and a
 * safe integer (else `not-integer`) from 300 to 43200 (else `out-of-range`). A refused value keeps the default and
 * writes one log line per process with the code, never the value. The knob is safe because of its direction: a
 * shorter lifetime only signs people out sooner, and no value here lengthens a session or moves the cap.
 */
export function sessionLifetimeSeconds(env: SessionEnv): number {
  const raw = (env.STUDIO_SESSION_TTL_SECONDS ?? '').trim();
  if (raw === '') return SESSION_TTL_SECONDS;

  const value = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  let code: 'not-integer' | 'out-of-range' | null = null;
  if (!Number.isSafeInteger(value)) code = 'not-integer';
  else if (value < SESSION_TTL_MIN_SECONDS || value > SESSION_TTL_SECONDS) code = 'out-of-range';
  if (code === null) return value;

  warnOncePerProcess(TTL_IGNORED_FLAG, `[studio.session] ttl ignored — code=${code}`);
  return SESSION_TTL_SECONDS;
}

/**
 * Is this a path whose request may renew the session (D3)?
 *
 * `true` only for a Studio page path that is neither the sign-in nor the invitation page: those two write their own
 * session cookie in a server action, and a renewal of the old cookie on the same response would contest that write.
 * An `api` path is `false` (its first segment is not the Studio's).
 *
 * The path is decoded first, so a percent-encoded segment cannot slip past the exclusion if the router decodes it to
 * the sign-in page; a malformed escape means no renewal. Empty segments are dropped (`/studio//belepes`), and one
 * leading locale from `routing.locales` is stripped. This is its own split, not `gate.ts`'s `isStudioPath`: the gate
 * reads the raw path and one segment, and its verdict must stay as it is.
 */
export function isSessionRenewalPath(pathname: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return false;
  }
  const segments = decoded.split('/').filter((s) => s !== '');
  const locales: readonly string[] = routing.locales;
  const rest = locales.includes(segments[0] ?? '') ? segments.slice(1) : segments;
  return rest[0] === STUDIO_SEGMENT && rest[1] !== BELEPES_SEGMENT && rest[1] !== MEGHIVO_SEGMENT;
}

/**
 * The renewal rule, pure (D1, D4): the claims of the renewed token, or `null` when nothing is to be written.
 *
 * `claims` are the result of `verifySession`, so they are live and their `authAt`, when present, is already checked.
 * - Renewed only when under half the lifetime is left.
 * - `authAt` is copied; a token from before this change has none and gets `expiresAt − 43200`: every sign-in path
 *   wrote the fixed 12-hour lifetime then, so that is its issue time (a bound, not a measurement, for other tokens).
 * - `expiresAt' = min(now + lifetime, authAt + SESSION_MAX_AGE_SECONDS)`, written only when later than the current
 *   one: at the cap nothing is written and the token ends at its own time.
 */
export function renewedSessionClaims(claims: SessionClaims, now: Date, lifetime: number): SessionClaims | null {
  if (claims.purpose !== 'session') return null;
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const remaining = claims.expiresAt - nowSeconds;
  // An expired token is never brought back, whoever the caller is.
  if (remaining <= 0) return null;
  if (remaining >= lifetime / 2) return null;

  const authAt = claims.authAt ?? Math.floor(claims.expiresAt) - SESSION_TTL_SECONDS;
  const expiresAt = Math.min(nowSeconds + lifetime, authAt + SESSION_MAX_AGE_SECONDS);
  if (expiresAt <= claims.expiresAt) return null;

  return { purpose: 'session', editorId: claims.editorId, tokenVersion: claims.tokenVersion, authAt, expiresAt };
}

/**
 * The renewal step of one request: appends at most one `Set-Cookie` to `headers`, and never throws.
 *
 * - A router prefetch is skipped (D8): any `Next-Router-Prefetch` value, or any `Next-Router-Segment-Prefetch`
 *   header. Prefetches are fired in the background, several at once, so they are the widest window in which a stale
 *   response could land after a newer sign-in; the next real request renews instead.
 * - **Append, never set:** the response may already carry a `Set-Cookie` of its own (next-intl's locale cookie).
 * - The cookie is written with `sessionCookieHeader`, the sign-in's own attributes; `Max-Age` is the new remaining life.
 * - Any throw (a missing secret, a signing fault) is caught: nothing is appended, and one log line per process names
 *   the error's class, never its message.
 */
export async function renewSessionCookie(request: Request, headers: Headers, env: SessionEnv, now: Date): Promise<void> {
  try {
    if (request.headers.has('next-router-prefetch') || request.headers.has('next-router-segment-prefetch')) return;

    // Trimmed, as the sign-in's config reads it (`readStudioLoginConfig`): the renewal signs like a sign-in does.
    const secret = (env.STUDIO_SESSION_SECRET ?? '').trim();
    const claims = await readSessionCookie(request, secret, now);
    if (claims === null) return;

    const renewed = renewedSessionClaims(claims, now, sessionLifetimeSeconds(env));
    if (renewed === null) return;

    const token = await signSession(renewed, secret);
    headers.append('Set-Cookie', sessionCookieHeader(token, renewed.expiresAt - Math.floor(now.getTime() / 1000)));
    console.log(`[studio.session] renewed — ${renewed.editorId}`);
  } catch (err) {
    const name = err instanceof Error && /^[A-Za-z]{1,40}$/.test(err.name) ? err.name : 'error';
    warnOncePerProcess(RENEW_FAILED_FLAG, `[studio.session] renew failed — code=${name}`);
  }
}
