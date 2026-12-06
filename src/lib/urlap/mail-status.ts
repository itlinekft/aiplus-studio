/**
 * Can the PUBLIC site mail its contact forms?
 *
 * The mail settings are rows of the public site. The Studio runs elsewhere (a preview deployment, or its own process on
 * a server) and does not see them, so it asks: `GET /api/urlap/` answers `{"mail": true|false}`, never a value or a
 * name. Anything else (an older release, a network error, a timeout) is `null`, "not known".
 *
 * ⚠ Imports are RELATIVE: Node tests load it.
 */
export const FORM_MAIL_TIMEOUT_MS = 4000;

export async function publicFormMail(siteUrl: string, fetchFn: typeof fetch = fetch, timeoutMs = FORM_MAIL_TIMEOUT_MS): Promise<boolean | null> {
  try {
    const res = await fetchFn(`${siteUrl.replace(/\/+$/, '')}/api/urlap/`, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const body = (await res.json()) as { mail?: unknown } | null;
    return typeof body?.mail === 'boolean' ? body.mail : null;
  } catch {
    return null;
  }
}
