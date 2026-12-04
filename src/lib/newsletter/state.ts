/**
 * THE NEWSLETTER'S EFFECTIVE STATE — `studio-newsletter` D4. One answer for the route, the publish gates, the render
 * and the Studio tools: `off`, `incomplete` (naming what is missing, by NAME), or `ready` with the settings and the key.
 *
 * - The settings come from `integrations.json` (module `newsletter`), already validated by the document's read side: an
 *   invalid entry reads as off there (fail closed).
 * - The key is the environment secret `STUDIO_NEWSLETTER_API_KEY`. `env` is a REQUIRED parameter, so no caller can
 *   forget it and fail open; the callers pass `process.env`. The key leaves this module only inside a `ready` state,
 *   for the adapter; it never reaches a log line or an answer.
 * - An unreadable document is the protected reading: off.
 *
 * ⚠ PURE MODULE, RELATIVE imports with extensions: Node tests load it.
 */
import type { ReadResult } from '../integrations/document.ts';
import { NEWSLETTER, doubleOptInOn } from '../integrations/registry.ts';
import type { ListSettings, NewsletterProviderId } from './adapter.ts';

export const NEWSLETTER_KEY_ENV = 'STUDIO_NEWSLETTER_API_KEY';

export type NewsletterSettings = ListSettings & {
  readonly provider: NewsletterProviderId;
  /** Locale-free page path the double opt-in link lands on; null when double opt-in is off. */
  readonly confirmPath: string | null;
  readonly trackingConsent: 'ask' | 'off';
};

export type NewsletterState =
  | { readonly state: 'off'; readonly unreadable: boolean }
  | { readonly state: 'incomplete'; readonly missing: readonly string[] }
  | { readonly state: 'ready'; readonly settings: NewsletterSettings; readonly key: string };

export function newsletterState(read: ReadResult, env: Readonly<Record<string, string | undefined>>): NewsletterState {
  if (read.state === 'unreadable') return { state: 'off', unreadable: true };
  const entry = read.state === 'present' ? read.doc.items[NEWSLETTER.id] : undefined;
  if (entry === undefined || !entry.on) return { state: 'off', unreadable: false };
  const s = entry.settings;
  const missing: string[] = [];
  for (const f of NEWSLETTER.fields) {
    const needed = f.required || (f.requiredWhen?.(s) ?? false);
    if (needed && !(Object.hasOwn(s, f.key) && s[f.key] !== '')) missing.push(f.key);
  }
  // a literal read, so the env inventory (`check:env`) sees it
  const key = env.STUDIO_NEWSLETTER_API_KEY?.trim();
  if (!key) missing.push(NEWSLETTER_KEY_ENV);
  if (missing.length > 0) return { state: 'incomplete', missing };
  const doi = doubleOptInOn(s);
  return {
    state: 'ready',
    key: key!,
    settings: {
      provider: 'brevo',
      listId: Number(s.listId),
      doubleOptIn: doi,
      doiTemplateId: doi ? Number(s.doiTemplateId) : null,
      confirmPath: doi ? s.confirmPath! : null,
      trackingConsent: s.trackingConsent === 'off' ? 'off' : 'ask',
    },
  };
}

/**
 * The absolute address the double opt-in link lands on: the site's origin and the page path on the visitor's locale,
 * the default locale without a prefix — the same join as `localePath` in `src/lib/seo.ts` (which this pure module
 * cannot import: it reads the tenant).
 */
export function newsletterConfirmUrl(siteUrl: string, locale: string, defaultLocale: string, confirmPath: string): string {
  const clean = `/${confirmPath.replace(/^\/|\/$/g, '')}`;
  const withSlash = clean === '/' ? '/' : `${clean}/`;
  const path = locale === defaultLocale ? withSlash : `/${locale}${withSlash}`;
  return `${siteUrl.replace(/\/$/, '')}${path}`;
}
