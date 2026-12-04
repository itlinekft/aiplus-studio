/**
 * THE NEWSLETTER PROVIDER ADAPTER — `studio-newsletter` D3, spec `newsletter`
 * („The provider is reached through one adapter with a closed answer").
 *
 * The list, the double opt-in mail, the unsubscribe link and the tracking live at the person's own provider (Brevo
 * first). The Studio reaches it only through this interface, and every answer is one of the closed shapes
 * below: a provider's own text never travels further than a list name cut to a fixed length (`aiplus-foreign-text.md`
 * rule 6).
 *
 * ⚠ PURE MODULE, RELATIVE imports with extensions: Node tests load it.
 */

/** The provider ids the `newsletter` module's `provider` field accepts (`registry.ts`). */
export const NEWSLETTER_PROVIDERS = ['brevo'] as const;
export type NewsletterProviderId = (typeof NEWSLETTER_PROVIDERS)[number];

/** The contact attributes the Studio writes; the status tool reports the ones the provider account lacks (D5). */
export const NEWSLETTER_ATTRIBUTES = ['FIRSTNAME', 'LANGUAGE', 'OPEN_TRACKING_CONSENT', 'SIGNUP_SOURCE'] as const;

/** The longest list name a status answer carries. */
export const LIST_NAME_MAX = 120;

/** The site's settings the adapter needs (the `newsletter` module's fields, D4), already validated. */
export type ListSettings = {
  readonly listId: number;
  readonly doubleOptIn: boolean;
  /** Required while `doubleOptIn` is on. */
  readonly doiTemplateId: number | null;
};

export type SubscribeContact = {
  readonly email: string;
  readonly name?: string;
  /** The page's locale, stored as the contact's `LANGUAGE`. */
  readonly locale: string;
  readonly trackingConsent: boolean;
  /** The page path the visitor subscribed on, stored as `SIGNUP_SOURCE`. */
  readonly source: string;
  /** The absolute address the double opt-in link lands on (the site's `confirmPath` on the page's locale). */
  readonly confirmUrl: string;
};

export type ProviderFailure = { readonly ok: false; readonly reason: 'http' | 'unreachable' | 'rejected'; readonly status?: number };

export type SubscribeResult = { readonly ok: true; readonly state: 'pending_confirmation' | 'subscribed' } | ProviderFailure;

/** `found: false`: the provider did not know the address; nothing to stop. */
export type RemoveResult = { readonly ok: true; readonly found: boolean } | ProviderFailure;

export type ProviderStatus =
  | { readonly ok: true; readonly listName: string; readonly subscriberCount: number; readonly missingAttributes: readonly string[] }
  | { readonly ok: false; readonly reason: 'auth' | 'no_list' | 'http' | 'unreachable'; readonly status?: number };

export interface NewsletterProvider {
  subscribe(c: SubscribeContact, s: ListSettings): Promise<SubscribeResult>;
  remove(email: string, s: ListSettings): Promise<RemoveResult>;
  status(s: ListSettings): Promise<ProviderStatus>;
}

/** A well-formed address: one `@`, a dot in the domain, no space or angle bracket, at most 254 characters. */
export function isEmail(v: unknown): v is string {
  return typeof v === 'string' && v.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v);
}
