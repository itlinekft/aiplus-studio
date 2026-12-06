/**
 * What the sign-in page (`/studio/belepes/`) tells the person, beside the form itself.
 *
 * - Which notice the page shows: an error code wins, then "link sent", then "sign in (again)" when the person arrived
 *   from a Studio page or the connector's sign-in (a whitelisted return path). A first visit shows none.
 * - The address a link was requested for. The server never echoes it (the redirect carries no free text, and the answer
 *   is the same for every address): the page's own script keeps what the person typed in `sessionStorage` and shows it
 *   back. It is the person's own input in their own tab, rendered as text, never sent anywhere.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it in the unit tests.
 */

/** The `sessionStorage` key under which the sign-in page keeps the address a link was requested for. */
export const SENT_TO_KEY = 'studio.signIn.sentTo';

/** Longest address shown back (RFC 5321's path limit). */
const MAX_ADDRESS = 254;

/** The typed address in a shape worth showing back, or `null`: a string with one `@`, no spaces, at most 254 chars. */
export function sentAddress(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (v.length < 3 || v.length > MAX_ADDRESS) return null;
  return /^[^\s@]+@[^\s@]+$/.test(v) ? v : null;
}

export type SignInNotice = 'error' | 'link-sent' | 'sign-in-again' | null;

/** The one notice the page shows above the forms. */
export function signInNotice(state: {
  readonly hasError: boolean;
  readonly linkSent: boolean;
  readonly returnPath: string | null;
}): SignInNotice {
  if (state.hasError) return 'error';
  if (state.linkSent) return 'link-sent';
  if (state.returnPath !== null) return 'sign-in-again';
  return null;
}

/** Seconds a pressed button waits before its label says that the wait is expected (`studio.signIn.pending.slow`). */
export const SLOW_PENDING_AFTER_MS = 3000;

/**
 * What the sign-in page does for a browser that already holds a session: the landing hop of the link route
 * (`hiba=session-not-kept`) shows a "signing in" page at once, because the Studio behind it can take seconds to render
 * and a server redirect would leave a blank page under the error address; anything else goes straight on.
 */
export function signedInLanding(hiba: string | undefined): 'show-continuing' | 'redirect' {
  return hiba === 'session-not-kept' ? 'show-continuing' : 'redirect';
}

/** Whole minutes of a lifetime given in seconds, at least 1: the copy says "valid for N minutes". */
export function lifetimeMinutes(seconds: number): number {
  return Math.max(1, Math.floor(seconds / 60));
}
