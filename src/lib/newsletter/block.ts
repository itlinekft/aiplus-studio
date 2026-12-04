/**
 * THE NEWSLETTER SIGNUP ON A CONTACT BLOCK — `studio-newsletter` D1, spec `newsletter`
 * („A contact block can carry a newsletter signup").
 *
 * A contact block (`KAPCSOLAT_TIPUSOK`) may carry `newsletter`, a closed object beside or instead of its form
 * (`urlap`). The keys of this new object are English. The consent sentences are NOT here: they come from the
 * catalogue, so a page cannot word the consent away. The privacy link follows the contact form's rule
 * (`adatkezelesHivatkozas`), and the publish gate reads `newsletterPrivacyMissing`, which is kept apart from the form's
 * `adatkezelesHianyzik` because `studio_list_forms` reports that one as the form's own.
 *
 * ⚠ PURE MODULE, RELATIVE imports with extensions: the block model, the route and the client component import it.
 */
import { CIMKE_MAX, GOMB_MAX, KAPCSOLAT_TIPUSOK, adatkezelesHivatkozas } from '../urlap/mezok.ts';

/** A link to the home page is a placeholder, not a notice: the same rule as the form's (`mezok.ts`, kept private there). */
const homePagePlaceholder = (href: string) => /^\/#?$/.test(href.trim());

export const NEWSLETTER_HEADING_MAX = 80;
export const NEWSLETTER_TEXT_MAX = 300;
export const NEWSLETTER_NAME_MAX = 120;

export type NewsletterSignup = {
  readonly heading?: string;
  readonly text?: string;
  /** Show a name field (optional for the visitor). Default: e-mail only. */
  readonly nameField?: boolean;
  /** The button's own text; without it the catalogue's `newsletter.form.button`. */
  readonly button?: string;
  readonly privacy: { readonly href: string; readonly label: string };
};

const SIGNUP_KEYS = new Set(['heading', 'text', 'nameField', 'button', 'privacy']);
const PRIVACY_KEYS = new Set(['href', 'label']);

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === 'string';

function textError(v: unknown, key: string, max: number, required: boolean): string | null {
  if (v === undefined) return required ? `a „newsletter.${key}" kötelező.` : null;
  return str(v) && v.trim() !== '' && v.length <= max ? null : `a „newsletter.${key}" 1–${max} karakteres szöveg.`;
}

/**
 * The shape check of a block's `newsletter`. Returns the problems as sentences (empty: valid); each names the key,
 * never the offending value.
 */
export function newsletterErrors(v: unknown): string[] {
  if (!obj(v)) return ['a „newsletter" objektum kell legyen.'];
  const out: string[] = [];
  for (const k of Object.keys(v)) if (!SIGNUP_KEYS.has(k)) out.push(`ismeretlen kulcs a „newsletter"-ben: „${k.slice(0, 40)}".`);
  for (const [k, max] of [['heading', NEWSLETTER_HEADING_MAX], ['text', NEWSLETTER_TEXT_MAX], ['button', GOMB_MAX]] as const) {
    const e = textError(v[k], k, max, false);
    if (e) out.push(e);
  }
  if (v.nameField !== undefined && typeof v.nameField !== 'boolean') out.push('a „newsletter.nameField" igaz vagy hamis.');
  const p = v.privacy;
  if (!obj(p)) out.push('a „newsletter.privacy" kötelező objektum ({ href, label }).');
  else {
    for (const k of Object.keys(p)) if (!PRIVACY_KEYS.has(k)) out.push(`ismeretlen kulcs a „newsletter.privacy"-ben: „${k.slice(0, 40)}".`);
    if (!str(p.href) || !adatkezelesHivatkozas(p.href)) out.push('a „newsletter.privacy.href" egy lap útja (/…) vagy https-cím kell legyen.');
    const e = textError(p.label, 'privacy.label', CIMKE_MAX, true);
    if (e) out.push(e);
  }
  return out;
}

/** The block's signup, when it is a contact type carrying a valid one; otherwise `null`. */
export function newsletterOf(type: string, props: unknown): NewsletterSignup | null {
  if (!KAPCSOLAT_TIPUSOK.includes(type) || !obj(props) || props.newsletter === undefined) return null;
  return newsletterErrors(props.newsletter).length === 0 ? (props.newsletter as NewsletterSignup) : null;
}

/** Does this contact block carry a signup (valid or not)? The publish gates and the status tool count these. */
export function hasNewsletter(type: string, props: unknown): boolean {
  return KAPCSOLAT_TIPUSOK.includes(type) && obj(props) && props.newsletter !== undefined;
}

/**
 * Does this contact block carry a signup without a usable privacy link (D6)? A link to the home page is a placeholder,
 * as for the form.
 */
export function newsletterPrivacyMissing(type: string, props: unknown): boolean {
  if (!hasNewsletter(type, props)) return false;
  const p = (props as Record<string, unknown>).newsletter;
  const a = obj(p) ? p.privacy : undefined;
  return !(obj(a) && str(a.href) && adatkezelesHivatkozas(a.href) && !homePagePlaceholder(a.href) && str(a.label) && a.label.trim() !== '');
}
