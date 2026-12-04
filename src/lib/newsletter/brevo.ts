/**
 * THE BREVO ADAPTER — `studio-newsletter` D3. Brevo's HTTP API v3 over an injected `fetch`, so tests pass a fake.
 *
 * - The key goes in the `api-key` header and nowhere else: no log line, no answer, no error text carries it.
 * - Only the HTTP status and a few closed fields of an answer are read (`aiplus-foreign-text.md` rule 6): the list's
 *   name (cut to `LIST_NAME_MAX`), its subscriber count (a number or nothing), the attribute names. Any other outcome
 *   becomes a closed reason.
 * - Every call has a timeout (8 s): a slow provider answers `unreachable`, never hangs the visitor's request.
 *
 * Brevo's request fields follow its API reference (`/v3/contacts/doubleOptinConfirmation`, `/v3/contacts`,
 * `PUT /v3/contacts/{email}`, `/v3/contacts/lists/{id}`, `/v3/contacts/attributes`); the live calls are NOT MEASURED
 * until the test account check (tasks 8.1, 8.2).
 *
 * ⚠ PURE MODULE, RELATIVE imports with extensions: Node tests load it.
 */
import {
  LIST_NAME_MAX,
  NEWSLETTER_ATTRIBUTES,
  type ListSettings,
  type NewsletterProvider,
  type ProviderFailure,
  type ProviderStatus,
  type RemoveResult,
  type SubscribeContact,
  type SubscribeResult,
} from './adapter.ts';

export const BREVO_API = 'https://api.brevo.com/v3';
export const BREVO_TIMEOUT_MS = 8000;

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{
  readonly status: number;
  json(): Promise<unknown>;
}>;

type Call = { readonly status: number; readonly body?: unknown; readonly duplicate?: true };

/**
 * Brevo's error code for an address the account already holds (its API reference's 400 `code` values). It is the only
 * thing ever read from an error body: a closed comparison, so no provider text reaches an answer or a log.
 */
export const BREVO_DUPLICATE_CODE = 'duplicate_parameter';

const obj = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

export function createBrevoProvider(key: string, fetchImpl: FetchLike = fetch as unknown as FetchLike, timeoutMs = BREVO_TIMEOUT_MS): NewsletterProvider {
  async function call(method: string, path: string, body?: unknown): Promise<Call> {
    try {
      const res = await fetchImpl(`${BREVO_API}${path}`, {
        method,
        headers: { 'api-key': key, accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      // only a success body is read, by the caller's closed picks; of an error body only a 400's `code` is compared
      if (res.status === 400) {
        const code = obj(await res.json().catch(() => null))?.code;
        return code === BREVO_DUPLICATE_CODE ? { status: 400, duplicate: true } : { status: 400 };
      }
      const parsed = res.status >= 200 && res.status < 300 && res.status !== 204 ? await res.json().catch(() => null) : null;
      return { status: res.status, body: parsed };
    } catch {
      return { status: 0 };
    }
  }

  const failure = (c: Call): ProviderFailure =>
    c.status === 0 ? { ok: false, reason: 'unreachable' } : c.status === 400 ? { ok: false, reason: 'rejected', status: 400 } : { ok: false, reason: 'http', status: c.status };

  function attributes(c: SubscribeContact): Record<string, string | boolean> {
    const a: Record<string, string | boolean> = {
      LANGUAGE: c.locale,
      OPEN_TRACKING_CONSENT: c.trackingConsent,
      SIGNUP_SOURCE: c.source,
    };
    if (c.name !== undefined && c.name !== '') a.FIRSTNAME = c.name;
    return a;
  }

  // An address the provider already holds answers like a new one (spec: no list-membership oracle for a visitor).
  const accepted = (r: Call) => (r.status >= 200 && r.status < 300) || r.duplicate === true;

  return {
    async subscribe(c: SubscribeContact, s: ListSettings): Promise<SubscribeResult> {
      if (s.doubleOptIn) {
        if (s.doiTemplateId === null) return { ok: false, reason: 'rejected' };
        const r = await call('POST', '/contacts/doubleOptinConfirmation', {
          email: c.email,
          attributes: attributes(c),
          includeListIds: [s.listId],
          templateId: s.doiTemplateId,
          redirectionUrl: c.confirmUrl,
        });
        return accepted(r) ? { ok: true, state: 'pending_confirmation' } : failure(r);
      }
      // An unauthenticated request never updates an existing contact (its consent, name or language): no
      // `updateEnabled`. An address the account already holds is only added to the list, by address alone.
      const r = await call('POST', '/contacts', { email: c.email, attributes: attributes(c), listIds: [s.listId], updateEnabled: false });
      if (r.duplicate === true) {
        const add = await call('POST', `/contacts/lists/${s.listId}/contacts/add`, { emails: [c.email] });
        // The contact is proven to exist, so a 400 here can only mean "already on the list" (or an equivalent no-op):
        // it answers like a new address, or the answer would tell a visitor who is subscribed. Every other status,
        // a timeout included, stays a failure (review round 2; the live answer is checked in task 8.1).
        return (add.status >= 200 && add.status < 300) || add.status === 400 ? { ok: true, state: 'subscribed' } : failure(add);
      }
      return r.status >= 200 && r.status < 300 ? { ok: true, state: 'subscribed' } : failure(r);
    },

    // a blocklist write is account-wide, so the list settings the interface passes are not needed here
    async remove(email: string): Promise<RemoveResult> {
      const r = await call('PUT', `/contacts/${encodeURIComponent(email)}`, { emailBlacklisted: true });
      if (r.status >= 200 && r.status < 300) return { ok: true, found: true };
      if (r.status === 404) return { ok: true, found: false };
      return failure(r);
    },

    async status(s: ListSettings): Promise<ProviderStatus> {
      const list = await call('GET', `/contacts/lists/${s.listId}`);
      if (list.status === 0) return { ok: false, reason: 'unreachable' };
      if (list.status === 401 || list.status === 403) return { ok: false, reason: 'auth', status: list.status };
      if (list.status === 404) return { ok: false, reason: 'no_list', status: 404 };
      if (list.status < 200 || list.status >= 300) return { ok: false, reason: 'http', status: list.status };
      const l = obj(list.body);
      const name = typeof l?.name === 'string' ? l.name.slice(0, LIST_NAME_MAX) : '';
      const countRaw = l?.uniqueSubscribers ?? l?.totalSubscribers;
      const subscriberCount = typeof countRaw === 'number' && Number.isInteger(countRaw) && countRaw >= 0 ? countRaw : 0;

      const attrs = await call('GET', '/contacts/attributes');
      if (attrs.status === 0) return { ok: false, reason: 'unreachable' };
      if (attrs.status === 401 || attrs.status === 403) return { ok: false, reason: 'auth', status: attrs.status };
      if (attrs.status < 200 || attrs.status >= 300) return { ok: false, reason: 'http', status: attrs.status };
      const list2 = obj(attrs.body)?.attributes;
      const names = new Set(
        (Array.isArray(list2) ? list2 : []).map((a) => obj(a)?.name).filter((n): n is string => typeof n === 'string').map((n) => n.toUpperCase()),
      );
      const missingAttributes = NEWSLETTER_ATTRIBUTES.filter((n) => !names.has(n));
      return { ok: true, listName: name, subscriberCount, missingAttributes };
    },
  };
}
