/**
 * THE CONTENT TOKEN'S STATE.
 *
 * A content read that GitHub refuses with HTTP 401 or 403 means the deployment's content token lapsed or lost its
 * scope. That is NOT an unfinished site: the public site must keep its last good render and `/api/health` must say
 * why it is unhealthy (principle 2: fail closed where silence would act wrongly — here the wrong act would be
 * replacing a finished site with the „épül” page).
 *
 * The state is per process and one flag: set when a read is refused for authentication, cleared by the next read
 * that succeeds. It carries no message, status text or token (principle 3 and 8); the health body only gets the
 * closed code below.
 *
 * ⚠ Imports are RELATIVE with extensions: plain Node (`--experimental-strip-types`) loads it.
 */

/** The closed code `/api/health` answers with while the token is rejected. */
export const CONTENT_TOKEN_REJECTED = 'content_token_rejected' as const;

/** Thrown instead of the protected `epul` reading, so the render fails and the framework keeps the last good page. */
export class ContentTokenRejectedError extends Error {
  readonly code = CONTENT_TOKEN_REJECTED;
  constructor() {
    super(`[content-store] ${CONTENT_TOKEN_REJECTED}`);
    this.name = 'ContentTokenRejectedError';
  }
}

/** True for a transport error whose HTTP status is an authentication refusal (`GitHubTransportError.status`). */
export function isTokenRejection(err: unknown): boolean {
  if (err instanceof ContentTokenRejectedError) return true;
  const e = err as { status?: unknown; rateLimited?: unknown; appRejected?: unknown } | null;
  // A 403 with the rate limit spent says the token is alive: wait, do not report it as lapsed.
  if (e?.rateLimited === true) return false;
  // selfhost-github-app-setup D7: GitHub refused the App itself (removed, uninstalled), a 404 included
  if (e?.appRejected === true) return true;
  return e?.status === 401 || e?.status === 403;
}

let rejected = false;

export function noteTokenRejected(): void {
  rejected = true;
}
export function noteTokenOk(): void {
  rejected = false;
}
export function tokenRejected(): boolean {
  return rejected;
}
/** Test seam. */
export function resetTokenState(): void {
  rejected = false;
}
