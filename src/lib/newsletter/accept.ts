/**
 * THE SUBSCRIBE ROUTE'S CORE — `studio-newsletter` D2, D5, spec `newsletter`
 * („A subscription is checked against the published block and handed to the provider").
 *
 * `POST /api/newsletter/` takes `{ page, locale, block, email, name?, consent, trackingConsent, _trap }`. Order of the
 * checks, the contact form's (`src/lib/urlap/fogad.ts`), and why:
 *   1. the per-IP limit (5 / 10 min, `newsletter:<ip>`): first, so a burst costs no store read;
 *   2. the honeypot: filled ⇒ answered as accepted, nothing sent, logged `trap`;
 *   3. the PUBLISHED document by page and locale, the block by id, a contact type carrying a valid `newsletter`;
 *      else `unknown_signup` (a draft-only signup is unknown to the public);
 *   4. the address, the name (only where the block asks for it) and the consent;
 *   5. the module's state and the key: else `unavailable`, the log naming what is missing by NAME; then the
 *      per-address limit (3 / 24 h, keyed on a hash of the lower-cased address, never the address), so one address
 *      cannot be sent a stream of confirmation mails from the site's provider account through rotating IPs, and a
 *      site that cannot take a signup spends none of a visitor's tries;
 *   6. the provider adapter: a failure is `unavailable`, never a fake success (principle 2).
 *
 * Nothing is stored. Answers: `200 {ok:true[, state]}` · `400 {code[, field]}` · `429 {code:'too_many'}` ·
 * `503 {code:'unavailable'}`; the client turns the code into a catalogue sentence; no answer echoes the request. An
 * address the provider already holds answers like a new one: no list-membership oracle for a visitor.
 *
 * Logs: one line per request, `[newsletter] <code> host=<host>` plus `missing=<NAME>` or `provider=…` (principle 8:
 * codes and names, never an address, a name or the key).
 *
 * ⚠ PURE MODULE, RELATIVE imports with extensions: Node tests load it.
 */
import { createHash } from 'node:crypto';

import type { PageDocument } from '../blocks/block-model.ts';
import type { Throttle } from '../studio/login-throttle.ts';
import { dokumentumUt } from '../urlap/mezok.ts';
import { isEmail, type NewsletterProvider } from './adapter.ts';
import { NEWSLETTER_NAME_MAX, newsletterOf } from './block.ts';
import type { NewsletterState } from './state.ts';

export const NEWSLETTER_LIMIT = { mode: 'memory', limit: 5, windowSeconds: 600 } as const;
export const NEWSLETTER_ADDRESS_LIMIT = { mode: 'memory', limit: 3, windowSeconds: 86_400 } as const;
export const NEWSLETTER_BODY_MAX = 4_000;

/** The per-address limit's key: a hash of the lower-cased address, so the throttle's memory never holds the address. */
export const addressLimitKey = (email: string): string =>
  `newsletter-addr:${createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 32)}`;

export const NEWSLETTER_CODES = ['accepted', 'trap', 'too_many', 'unknown_signup', 'bad_field', 'consent_missing', 'unavailable'] as const;
export type NewsletterCode = (typeof NEWSLETTER_CODES)[number];

export type AcceptAnswer = {
  readonly status: number;
  readonly body: { ok: true; state?: 'pending_confirmation' | 'subscribed' } | { code: NewsletterCode; field?: 'email' | 'name' };
};

export type AcceptDeps = {
  readonly document: (path: string, locale: string) => Promise<PageDocument | null>;
  readonly locales: readonly string[];
  readonly limit: Throttle;
  /** The per-address limit (`NEWSLETTER_ADDRESS_LIMIT`), keyed by `addressLimitKey`. */
  readonly addressLimit: Throttle;
  /** The module's effective state (`newsletterState`), read per request. */
  readonly state: () => Promise<NewsletterState>;
  /** The adapter for a ready state's provider and key. */
  readonly provider: (s: Extract<NewsletterState, { state: 'ready' }>) => NewsletterProvider;
  /** The absolute confirmation address for a locale and the module's `confirmPath`. */
  readonly confirmUrl: (locale: string, confirmPath: string) => string;
  readonly host: string;
  readonly log: (line: string) => void;
  readonly now?: () => Date;
};

/**
 * The route's request body as `acceptSubscription` takes it: the parsed JSON, or `null` for an empty, oversized
 * (over `NEWSLETTER_BODY_MAX`) or non-JSON body, which then answers the closed `unknown_signup`.
 */
export function parseNewsletterBody(raw: string): unknown {
  if (raw.length === 0 || raw.length > NEWSLETTER_BODY_MAX) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

export async function acceptSubscription(raw: unknown, ip: string, d: AcceptDeps): Promise<AcceptAnswer> {
  const answer = (status: number, code: NewsletterCode, extra = '', field?: 'email' | 'name'): AcceptAnswer => {
    d.log(`[newsletter] ${code} host=${d.host}${extra}`);
    if (code === 'trap') return { status, body: { ok: true } };
    return { status, body: field ? { code, field } : { code } };
  };

  if (!d.limit.tryConsume(`newsletter:${ip}`, d.now?.())) return answer(429, 'too_many');

  const b = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (b === null) return answer(400, 'unknown_signup');
  if (typeof b._trap === 'string' && b._trap.trim() !== '') return answer(200, 'trap');
  if (!text(b.page, 300) || !b.page.startsWith('/') || !text(b.locale, 8) || !d.locales.includes(b.locale) || !text(b.block, 120)) {
    return answer(400, 'unknown_signup');
  }

  let doc: PageDocument | null;
  try {
    doc = await d.document(dokumentumUt(b.page), b.locale);
  } catch (e) {
    d.log(`[newsletter] ⚠ page unreadable host=${d.host} (${e instanceof Error ? e.name : 'error'})`);
    return answer(503, 'unavailable', ' cause=page');
  }
  const block = doc?.blocks.find((x) => x.id === b.block);
  const signup = block ? newsletterOf(block.type, block.props) : null;
  if (!block || signup === null) return answer(400, 'unknown_signup');

  const email = typeof b.email === 'string' ? b.email.trim() : '';
  if (!isEmail(email)) return answer(400, 'bad_field', '', 'email');
  let name: string | undefined;
  if (signup.nameField === true && b.name !== undefined && b.name !== '') {
    if (typeof b.name !== 'string' || b.name.trim().length > NEWSLETTER_NAME_MAX || /[\r\n]/.test(b.name)) return answer(400, 'bad_field', '', 'name');
    name = b.name.trim() || undefined;
  }
  if (b.consent !== true) return answer(400, 'consent_missing');
  if (b.trackingConsent !== undefined && typeof b.trackingConsent !== 'boolean') return answer(400, 'bad_field');

  const st = await d.state();
  if (st.state === 'off') return answer(503, 'unavailable', st.unreadable ? ' cause=settings-unreadable' : ' cause=off');
  if (st.state === 'incomplete') return answer(503, 'unavailable', ` missing=${st.missing.join(',')}`);
  // after the module state, so a site that cannot take a signup never spends a visitor's daily tries; before the
  // provider, so the limit still caps confirmation mails to one address (review round 2)
  if (!d.addressLimit.tryConsume(addressLimitKey(email), d.now?.())) return answer(429, 'too_many', ' limit=address');

  const trackingConsent = st.settings.trackingConsent === 'ask' && b.trackingConsent === true;
  const r = await d.provider(st).subscribe(
    {
      email,
      ...(name === undefined ? {} : { name }),
      locale: b.locale,
      trackingConsent,
      // the path as resolved, not the visitor's raw field: one leading slash, no trailing or repeated edge slashes
      source: `/${b.page.replace(/^\/+|\/+$/g, '')}`,
      confirmUrl: st.settings.confirmPath === null ? '' : d.confirmUrl(b.locale, st.settings.confirmPath),
    },
    st.settings,
  );
  if (!r.ok) return answer(503, 'unavailable', r.reason === 'unreachable' ? ' provider=unreachable' : ` provider=${r.reason}-${r.status ?? 0}`);
  d.log(`[newsletter] accepted host=${d.host} state=${r.state}`);
  return { status: 200, body: { ok: true, state: r.state } };
}
