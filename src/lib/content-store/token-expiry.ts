/**
 * THE CONTENT TOKEN'S EXPIRY, read live — the own line's warning before the content token runs out.
 *
 * On the own line (`gitAuthKind() === 'pat'`) the Studio reads the content repo with the person's fine-grained token,
 * and that token has an expiry (one year by the setup walk's default). Before this, only the setup walk's resume
 * warned; a site that nobody re-opened in Claude Code stopped reading its content on the day the token lapsed.
 *
 * GitHub answers every REST call made with an expiring token with the header `github-authentication-token-expiration`
 * (`2026-12-31 00:00:00 UTC`, or with a `+hhmm` offset). One call to `/rate_limit`, which does not count against the
 * rate limit, reads it. The answer is memoised per instance for an hour, so a page render costs at most one call an
 * hour.
 *
 * What it measures: the token this deployment holds. In the Studio (the `dev` deployment) that is the write token. The
 * read token of the public site was made in the same walk step with the same lifetime, so the warning names both.
 *
 * Fail open (principle 2): a warning never breaks the Studio. Any failure (no token, a network error, no header, a
 * header in another form) is `null`, and nothing is logged: the token never leaves the request's `Authorization`
 * header, and GitHub's answer is not read beyond that one header.
 *
 * ⚠ Imports are RELATIVE with extensions: plain Node (`--experimental-strip-types`) loads it in the tests.
 */
import { gitAuthKind, type ResolveEnv } from './backend-resolve.ts';

/** Days before the expiry when the Studio warns; the same window as the setup walk's resume warning. */
export const TOKEN_EXPIRY_WARN_DAYS = 14;
const MEMO_MS = 60 * 60 * 1000;
const PROBE_URL = 'https://api.github.com/rate_limit';
const HEADER = 'github-authentication-token-expiration';

/** The header's value as a date, or null for any other form. */
export function parseExpiryHeader(value: string | null | undefined): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) (UTC|[+-]\d{4})$/.exec(String(value ?? '').trim());
  if (!m) return null;
  const zone = m[3] === 'UTC' ? 'Z' : `${m[3].slice(0, 3)}:${m[3].slice(3)}`;
  const d = new Date(`${m[1]}T${m[2]}${zone}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export type ExpiryNotice = {
  /** The expiry day, `YYYY-MM-DD` (UTC). */
  readonly date: string;
  /** Whole days left; 0 on the last day, negative once it has lapsed. */
  readonly days: number;
};

/** The warning for `expiry` at `now`: within `TOKEN_EXPIRY_WARN_DAYS`, or already lapsed; null otherwise. */
export function expiryNotice(expiry: Date | null, now: Date): ExpiryNotice | null {
  if (expiry === null) return null;
  const days = Math.floor((expiry.getTime() - now.getTime()) / 86_400_000);
  return days <= TOKEN_EXPIRY_WARN_DAYS ? { date: expiry.toISOString().slice(0, 10), days } : null;
}

let memo: { at: number; expiry: Date | null } | null = null;

/** For the tests: forget the memoised answer. */
export function resetTokenExpiryMemo(): void {
  memo = null;
}

/**
 * The expiry of this deployment's content token, or null (not the own line, no expiry, or any failure).
 * `fetchFn` and `now` are seams for the tests.
 */
export async function contentTokenExpiry(
  o: { env?: ResolveEnv; fetchFn?: typeof fetch; now?: () => number } = {},
): Promise<Date | null> {
  const env = o.env ?? (process.env as ResolveEnv);
  if (gitAuthKind(env) !== 'pat') return null;
  const token = env.STUDIO_CONTENT_GITHUB_TOKEN?.trim() ?? '';
  if (token === '') return null;
  const now = (o.now ?? Date.now)();
  // a renewed token comes with a redeploy (the walk's renew-token step), so a new instance reads it fresh
  if (memo !== null && now - memo.at < MEMO_MS) return memo.expiry;
  let expiry: Date | null = null;
  try {
    const res = await (o.fetchFn ?? globalThis.fetch)(PROBE_URL, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      cache: 'no-store',
    });
    expiry = res.ok ? parseExpiryHeader(res.headers.get(HEADER)) : null;
  } catch {
    // fail open (principle 2): a warning never breaks the Studio, and the error may quote the request
    expiry = null;
  }
  memo = { at: now, expiry };
  return expiry;
}
