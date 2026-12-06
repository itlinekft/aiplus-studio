/**
 * THE NEWSLETTER SIGNUP'S SUBMIT AND ITS HONEST ANSWER — `studio-newsletter` D7, spec `newsletter`
 * („The visitor sees the form only where it can work").
 *
 * Pure, so it is tested without a browser: success ONLY on `200 {ok:true}`, the sentence chosen by the state the route
 * reported (a double opt-in signup waits for the confirmation mail); every other answer, and a request that never
 * arrives, gives a fixed catalogue sentence. The client component keeps the visitor's input whenever this is `error`.
 *
 * ⚠ RELATIVE imports with extensions: Node tests load it.
 */
import { sendLeadEvent, type LeadEvent } from '../../lib/suti-hozzajarulas.ts';
import { sentPagePath } from '../urlap/bekuldes.ts';

export const NEWSLETTER_ENDPOINT = '/api/newsletter/';

/** The resolved catalogue sentences (`newsletter.form.*`), chosen on the server by the page's locale. */
export type NewsletterTexts = {
  readonly email: string;
  readonly name: string;
  readonly optional: string;
  readonly consent: string;
  readonly trackingConsent: string;
  readonly button: string;
  readonly sending: string;
  readonly successPending: string;
  readonly successSubscribed: string;
  readonly badEmail: string;
  readonly badName: string;
  readonly consentMissing: string;
  readonly tooMany: string;
  readonly unknownSignup: string;
  readonly unavailable: string;
};

/** Everything the client form needs, serialisable: built on the server (`data.ts`), used in the browser. */
export type NewsletterSignupData = {
  /** The visitor-facing page path the block renderer got (`/`, `/kapcsolat`). */
  readonly page: string;
  readonly locale: string;
  readonly block: string;
  readonly heading: string | null;
  readonly text: string | null;
  readonly nameField: boolean;
  /** Show the separate, unticked open-tracking box (the module's `trackingConsent` is `ask`). */
  readonly askTracking: boolean;
  readonly privacy: { readonly href: string; readonly label: string };
  readonly texts: NewsletterTexts;
};

export type NewsletterValues = {
  readonly email: string;
  readonly name?: string;
  readonly consent: boolean;
  readonly trackingConsent: boolean;
  readonly trap: string;
};

export type NewsletterAnswer = { readonly kind: 'success' | 'error'; readonly text: string };

/** The sentence for one answer of the route (`acceptSubscription`'s closed codes). */
export function newsletterAnswer(status: number, body: unknown, t: NewsletterTexts): NewsletterAnswer {
  const b = typeof body === 'object' && body !== null ? (body as { ok?: unknown; state?: unknown; code?: unknown; field?: unknown }) : {};
  if (status === 200 && b.ok === true) return { kind: 'success', text: b.state === 'subscribed' ? t.successSubscribed : t.successPending };
  switch (b.code) {
    case 'too_many':
      return { kind: 'error', text: t.tooMany };
    case 'bad_field':
      return { kind: 'error', text: b.field === 'name' ? t.badName : t.badEmail };
    case 'consent_missing':
      return { kind: 'error', text: t.consentMissing };
    case 'unknown_signup':
      return { kind: 'error', text: t.unknownSignup };
    default:
      return { kind: 'error', text: t.unavailable };
  }
}

export async function submitNewsletter(
  data: NewsletterSignupData,
  v: NewsletterValues,
  fetchFn: typeof fetch = fetch,
  pathname: string | undefined = typeof window === 'undefined' ? undefined : window.location.pathname,
  countLead: (e: LeadEvent) => void = sendLeadEvent,
): Promise<NewsletterAnswer> {
  let status: number;
  let body: unknown = {};
  const pagePath = sentPagePath(data.page, pathname, data.locale);
  try {
    const r = await fetchFn(NEWSLETTER_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        page: pagePath,
        locale: data.locale,
        block: data.block,
        email: v.email,
        ...(data.nameField && v.name ? { name: v.name } : {}),
        consent: v.consent,
        trackingConsent: data.askTracking && v.trackingConsent,
        _trap: v.trap,
      }),
    });
    status = r.status;
    body = await r.json().catch(() => ({}));
  } catch {
    return { kind: 'error', text: data.texts.unavailable };
  }
  const answer = newsletterAnswer(status, body, data.texts);
  if (answer.kind === 'success') {
    try {
      countLead({ name: 'sign_up', formId: data.block, pagePath });
    } catch {
      // measurement only
    }
  }
  return answer;
}
