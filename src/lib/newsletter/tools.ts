/**
 * THE NEWSLETTER'S STUDIO TOOLS — `studio-newsletter` D8, spec `newsletter`
 * („The person's Claude sets up, reads and maintains the newsletter through Studio tools").
 *
 * - `newsletterStatus` (`studio_get_newsletter_status`): read, never gated. The state, the public settings, whether the
 *   key is present (by NAME), the provider's list name, count and missing attributes when ready, the signups per page
 *   and locale, whether a privacy notice is published, the provider texts from the catalogue, and `next`: the first
 *   missing piece.
 * - `setNewsletterSignup` (`studio_set_newsletter_signup`): one contact block's `newsletter` into the page's DRAFT
 *   through the page save (`mentLapot`, every save check runs; nothing publishes). Refused while the module is off.
 * - `removeSubscriber` (`studio_remove_newsletter_subscriber`): plan first, apply only with the plan's id. The id is an
 *   HMAC over the address, the list and the minute it was issued, with the session secret, valid for 15 minutes; it is
 *   stateless, so a replay inside the window repeats an idempotent blocklist write. Needs `content.publish` (it acts
 *   outside the site). The address never reaches a log line or the audit: the audit records a 12-character hash.
 *
 * Every refusal reuses an existing API code (`not_configured`, `service_unavailable`, `missing_capability`,
 * `bad_request`, the page save's own codes), so no new code enters the registries.
 *
 * ⚠ RELATIVE imports with extensions: Node tests load it.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

import { routing, type Locale } from '../../i18n/routing.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { PAGES_DRAFT_PREFIX, PAGES_PREFIX } from '../blocks/document-key.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';
import type { ContentStore } from '../content-store/contract.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { readIntegrations } from '../integrations/document.ts';
import { NEWSLETTER } from '../integrations/registry.ts';
import { withAudit } from '../studio/audit/index.ts';
import { MissingCapabilityError, requireCapability } from '../studio/authz.ts';
import type { ApiHibaKod } from '../studio/error-codes.ts';
import { mentLapot, olvasSzerkesztoi, type MentesFuggosegek } from '../studio/lap-mentes.ts';
import { KAPCSOLAT_TIPUSOK } from '../urlap/mezok.ts';
import { isEmail, type NewsletterProvider, type ProviderStatus } from './adapter.ts';
import { hasNewsletter, newsletterErrors, newsletterPrivacyMissing, type NewsletterSignup } from './block.ts';
import { NEWSLETTER_KEY_ENV, newsletterState, type NewsletterState } from './state.ts';

const LABEL = '[newsletter:tools]';
const KEY = /^(pages|pages-draft)\/(.+)\.([a-z]{2})\.json$/;
const PLAN_MINUTES = 15;
const PROVIDER_TEXT_KEYS = ['doiSubject', 'doiBody', 'doiButton', 'unsubscribeHeading', 'unsubscribeText'] as const;

type Env = Readonly<Record<string, string | undefined>>;
type Ready = Extract<NewsletterState, { state: 'ready' }>;

export type NewsletterToolDeps = {
  readonly store: ContentStore;
  readonly env: Env;
  readonly provider: (s: Ready) => NewsletterProvider;
  readonly privacyNoticePublished: () => Promise<boolean>;
  readonly lang?: CopyLang;
};

export type Refusal = { readonly ok: false; readonly error: ApiHibaKod; readonly message: string; readonly next: string };

const msg = (key: string, vars: Record<string, string | number> = {}, lang?: CopyLang) => resolveCopy(`mcp.newsletter.${key}`, vars, lang);
const refuse = (error: ApiHibaKod, key: string, next: string, vars: Record<string, string | number> = {}, lang?: CopyLang): Refusal => ({
  ok: false,
  error,
  message: msg(key, vars, lang),
  next,
});

// ── status ──────────────────────────────────────────────────────────────────────────────────────────────────────

export type SignupRow = { readonly path: string; readonly locale: string; readonly block: string; readonly copy: 'published' | 'draft'; readonly privacyLink: boolean };

export type NewsletterStatus = {
  readonly ok: true;
  readonly state: NewsletterState['state'];
  /** What is missing while `incomplete`, by name. */
  readonly missing: readonly string[];
  /** The module's public settings as stored (ids and a path), or null without an entry. */
  readonly settings: Readonly<Record<string, string>> | null;
  readonly key: { readonly name: typeof NEWSLETTER_KEY_ENV; readonly present: boolean };
  readonly provider: { readonly listName: string; readonly subscriberCount: number; readonly missingAttributes: readonly string[] } | { readonly error: string } | null;
  readonly signups: readonly SignupRow[];
  readonly privacyNoticePublished: boolean;
  readonly providerTexts: Readonly<Record<'hu' | 'en', Readonly<Record<(typeof PROVIDER_TEXT_KEYS)[number], string>>>>;
  /** The `mcp.next.newsletter.*` code of the first missing piece, with its variables. */
  readonly next: { readonly code: string; readonly vars: Readonly<Record<string, string>> };
};

/** How many page documents the status tool reads at once: bounded, so a large site neither waits in series nor floods the store. */
export const SIGNUP_READ_BATCH = 8;

async function signupRowsOf(store: ContentStore, key: string, m: RegExpExecArray): Promise<SignupRow[]> {
  const doc = await store.read(key);
  // a document whose bytes never name the key cannot carry a signup: skip the parse
  if (doc === null || !new TextDecoder().decode(doc.bytes).includes('"newsletter"')) return [];
  let page: PageDocument;
  try {
    page = parsePageDocument(doc.bytes);
  } catch {
    return [];
  }
  return (page.blocks ?? [])
    .filter((b) => hasNewsletter(b.type, b.props))
    .map((b) => ({
      path: m[2]!.replaceAll('__', '/'),
      locale: m[3]!,
      block: b.id,
      copy: m[1] === 'pages' ? ('published' as const) : ('draft' as const),
      privacyLink: !newsletterPrivacyMissing(b.type, b.props),
    }));
}

async function signupRows(store: ContentStore): Promise<SignupRow[]> {
  const keys = [...(await store.list(PAGES_PREFIX)), ...(await store.list(PAGES_DRAFT_PREFIX))].sort();
  const matched = keys.flatMap((key) => {
    const m = KEY.exec(key);
    return m ? [{ key, m }] : [];
  });
  const rows: SignupRow[] = [];
  for (let i = 0; i < matched.length; i += SIGNUP_READ_BATCH) {
    const batch = await Promise.all(matched.slice(i, i + SIGNUP_READ_BATCH).map(({ key, m }) => signupRowsOf(store, key, m)));
    rows.push(...batch.flat());
  }
  return rows;
}

const providerTexts = () =>
  Object.fromEntries(
    (['hu', 'en'] as const).map((l) => [l, Object.fromEntries(PROVIDER_TEXT_KEYS.map((k) => [k, resolveCopy(`newsletter.provider.${k}`, {}, l)]))]),
  ) as NewsletterStatus['providerTexts'];

function providerError(s: Extract<ProviderStatus, { ok: false }>): string {
  return s.status === undefined ? s.reason : `${s.reason}-${s.status}`;
}

export async function newsletterStatus(d: NewsletterToolDeps): Promise<NewsletterStatus> {
  const read = await readIntegrations(d.store);
  const st = newsletterState(read, d.env);
  const entry = read.state === 'present' ? read.doc.items[NEWSLETTER.id] : undefined;
  const keyPresent = (d.env.STUDIO_NEWSLETTER_API_KEY?.trim() ?? '') !== '';
  let provider: NewsletterStatus['provider'] = null;
  if (st.state === 'ready') {
    const s = await d.provider(st).status(st.settings);
    provider = s.ok ? { listName: s.listName, subscriberCount: s.subscriberCount, missingAttributes: s.missingAttributes } : { error: providerError(s) };
  }
  const signups = await signupRows(d.store);
  const privacy = await d.privacyNoticePublished();
  const next = ((): NewsletterStatus['next'] => {
    if (st.state === 'off') return { code: privacy ? 'newsletter.turnOn' : 'newsletter.privacyFirst', vars: {} };
    if (st.state === 'incomplete') return { code: 'newsletter.complete', vars: { missing: st.missing.join(', ') } };
    if (provider !== null && 'error' in provider) return { code: provider.error.startsWith('auth') ? 'newsletter.providerAuth' : 'newsletter.providerFailed', vars: {} };
    if (provider !== null && provider.missingAttributes.length > 0) return { code: 'newsletter.attributes', vars: { attributes: provider.missingAttributes.join(', ') } };
    if (signups.length === 0) return { code: 'newsletter.addSignup', vars: {} };
    const noLink = signups.find((r) => !r.privacyLink);
    if (noLink) return { code: 'newsletter.privacyLink', vars: { path: noLink.path, locale: noLink.locale } };
    return { code: 'newsletter.ready', vars: {} };
  })();
  console.info(`${LABEL} status: ${st.state}, ${signups.length} signup(s)`);
  return {
    ok: true,
    state: st.state,
    missing: st.state === 'incomplete' ? st.missing : [],
    settings: entry ? { ...entry.settings } : null,
    key: { name: NEWSLETTER_KEY_ENV, present: keyPresent },
    provider,
    signups,
    privacyNoticePublished: privacy,
    providerTexts: providerTexts(),
    next,
  };
}

// ── the signup into a draft ─────────────────────────────────────────────────────────────────────────────────────

export type SetSignupRequest = { readonly page: string; readonly locale?: string; readonly block: string; readonly signup: NewsletterSignup | null };

export type SetSignupResult =
  | { readonly ok: true; readonly page: string; readonly locale: string; readonly block: string; readonly savedTo: 'draft'; readonly live: false; readonly removed: boolean; readonly moduleReady: boolean; readonly scheduleNotice?: string }
  | Refusal;

export async function setNewsletterSignup(f: MentesFuggosegek & { readonly env: Env }, k: SetSignupRequest): Promise<SetSignupResult> {
  const lang = f.lang;
  const st = newsletterState(await readIntegrations(f.store), f.env);
  if (st.state === 'off' && k.signup !== null) return refuse('not_configured', 'signupModuleOff', 'newsletter.turnOn', {}, lang);
  const locale = (k.locale ?? routing.defaultLocale) as Locale;
  if (!routing.locales.includes(locale)) {
    return refuse('ismeretlen_nyelv', 'badLocale', 'newsletter.fixRequest', { locale: k.locale ?? '', locales: routing.locales.join(', ') }, lang);
  }
  if (k.signup !== null) {
    const problems = newsletterErrors(k.signup);
    if (problems.length > 0) return refuse('bad_request', 'invalidSignup', 'newsletter.fixRequest', { problem: problems[0]! }, lang);
  }
  const path = k.page.trim().replace(/^\/+|\/+$/g, '');
  const lap = await olvasSzerkesztoi(f.store, path, locale);
  if (lap === null) return refuse('no_such_page', 'noPage', 'newsletter.fixRequest', { path, locale }, lang);
  const expectedVersion = await f.store.head();
  const i = lap.blocks.findIndex((b) => b.id === k.block);
  const blokk = i < 0 ? undefined : lap.blocks[i];
  if (blokk === undefined || !KAPCSOLAT_TIPUSOK.includes(blokk.type)) {
    const contact = lap.blocks.filter((b) => KAPCSOLAT_TIPUSOK.includes(b.type)).map((b) => b.id);
    return refuse('ismeretlen_blokk', 'noContactBlock', 'newsletter.fixRequest', { id: k.block, blocks: contact.join(', ') || '—' }, lang);
  }
  const { newsletter: _old, ...rest } = (blokk.props ?? {}) as Record<string, unknown>;
  const props = k.signup === null ? rest : { ...rest, newsletter: k.signup };
  const blocks = [...lap.blocks];
  blocks[i] = { ...blokk, props };
  const v = await mentLapot(f, { lap: { ...lap, blocks }, locale, expectedVersion });
  if (!v.ok) return { ok: false, error: v.hiba as ApiHibaKod, message: v.uzenet, next: 'newsletter.fixRequest' };
  console.info(`${LABEL} signup ${k.signup === null ? 'removed from' : 'set on'} ${path}.${locale}#${k.block}`);
  return { ok: true, page: path, locale, block: k.block, savedTo: 'draft', live: false, removed: k.signup === null, moduleReady: st.state === 'ready', ...(v.scheduleNotice === undefined ? {} : { scheduleNotice: v.scheduleNotice }) };
}

// ── removing an address ─────────────────────────────────────────────────────────────────────────────────────────

/** A 12-character hash of the address: the audit's and the log's only trace of it. */
export const addressHash = (email: string) => createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 12);

function planSignature(secret: string, email: string, listId: number, minute: number): string {
  return createHmac('sha256', secret).update(`newsletter-remove:v1:${email.trim().toLowerCase()}:${listId}:${minute}`).digest('hex').slice(0, 32);
}

/** `<minute>.<signature>`: stateless, valid for `PLAN_MINUTES` from the minute it was issued. */
export function removePlanId(secret: string, email: string, listId: number, now: Date): string {
  const minute = Math.floor(now.getTime() / 60_000);
  return `${minute}.${planSignature(secret, email, listId, minute)}`;
}

export function removePlanValid(planId: string, secret: string, email: string, listId: number, now: Date): boolean {
  const m = /^(\d{1,12})\.([0-9a-f]{32})$/.exec(planId);
  if (!m) return false;
  const minute = Number(m[1]);
  const age = Math.floor(now.getTime() / 60_000) - minute;
  if (age < 0 || age >= PLAN_MINUTES) return false;
  const want = Buffer.from(planSignature(secret, email, listId, minute));
  const got = Buffer.from(m[2]!);
  return want.length === got.length && timingSafeEqual(want, got);
}

export type RemoveRequest = { readonly email: string; readonly planId?: string };

export type RemoveResult =
  | { readonly ok: true; readonly phase: 'plan'; readonly planId: string; readonly listId: number; readonly listName: string | null; readonly validMinutes: number }
  | { readonly ok: true; readonly phase: 'done'; readonly found: boolean; readonly listId: number }
  | Refusal;

export async function removeSubscriber(
  d: NewsletterToolDeps & Pick<MentesFuggosegek, 'subject' | 'audit'> & { readonly now?: () => Date },
  k: RemoveRequest,
): Promise<RemoveResult> {
  const lang = d.lang;
  try {
    requireCapability(d.subject, 'content.publish');
  } catch (err) {
    if (err instanceof MissingCapabilityError) return refuse('missing_capability', 'removeCapability', 'newsletter.askPublisher', {}, lang);
    throw err;
  }
  const email = typeof k.email === 'string' ? k.email.trim() : '';
  if (!isEmail(email)) return refuse('bad_request', 'badEmail', 'newsletter.fixRequest', {}, lang);
  const secret = d.env.STUDIO_SESSION_SECRET?.trim() ?? '';
  if (secret === '') return refuse('not_configured', 'noSecret', 'newsletter.operator', {}, lang);
  const st = newsletterState(await readIntegrations(d.store), d.env);
  if (st.state !== 'ready') {
    return refuse('not_configured', 'removeNotReady', st.state === 'off' ? 'newsletter.turnOn' : 'newsletter.complete', { missing: st.state === 'incomplete' ? st.missing.join(', ') : '' }, lang);
  }
  const listId = st.settings.listId;
  const now = d.now?.() ?? new Date();
  const hash = addressHash(email);

  if (k.planId === undefined || k.planId === '') {
    const s = await d.provider(st).status(st.settings);
    console.info(`${LABEL} remove plan: ${hash}`);
    return { ok: true, phase: 'plan', planId: removePlanId(secret, email, listId, now), listId, listName: s.ok ? s.listName : null, validMinutes: PLAN_MINUTES };
  }
  if (!removePlanValid(k.planId, secret, email, listId, now)) return refuse('bad_request', 'planInvalid', 'newsletter.newPlan', {}, lang);

  const r = await withAudit(d.subject, { action: 'newsletter.remove', resource: `newsletter#${hash}`, tervAzonosito: k.planId }, d.audit, async () => {
    const out = await d.provider(st).remove(email, st.settings);
    // a provider failure goes THROUGH the audit as `failed`, not `ok`
    if (!out.ok) throw new ProviderRemoveError(out.status === undefined ? out.reason : `${out.reason}-${out.status}`);
    return out;
  }).catch((err: unknown) => {
    if (err instanceof ProviderRemoveError) return err;
    throw err;
  });
  if (r instanceof ProviderRemoveError) {
    console.warn(`${LABEL} remove failed: ${hash} provider=${r.message}`);
    return refuse('service_unavailable', 'providerFailed', 'newsletter.providerFailed', {}, lang);
  }
  console.info(`${LABEL} removed: ${hash} found=${r.found}`);
  return { ok: true, phase: 'done', found: r.found, listId };
}

class ProviderRemoveError extends Error {
  override name = 'ProviderRemoveError';
}
