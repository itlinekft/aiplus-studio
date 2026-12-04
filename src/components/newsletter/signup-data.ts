/**
 * The pure half of `newsletterProps` (`studio-newsletter` D7, spec „The visitor sees the form only where it can work"):
 * a block's signup becomes the client form's data only when the signup is valid AND the module is `ready`; otherwise
 * `null`, and the rest of the contact block still renders. `data.ts` supplies the state and the catalogue sentences.
 *
 * ⚠ PURE MODULE, RELATIVE imports with extensions: Node tests load it.
 */
import { newsletterErrors, type NewsletterSignup } from '../../lib/newsletter/block.ts';
import type { NewsletterState } from '../../lib/newsletter/state.ts';
import type { NewsletterSignupData, NewsletterTexts } from './answer.ts';

export type SignupDataInput = {
  /** The block's `newsletter` prop; `undefined` → no signup → `null`. */
  readonly newsletter: NewsletterSignup | undefined;
  readonly locale: string;
  readonly page: string;
  readonly block: string | undefined;
};

/** The catalogue keys of `newsletter.form.*` the form shows, the button's default included. */
export const SIGNUP_TEXT_KEYS = [
  'email',
  'name',
  'optional',
  'consent',
  'trackingConsent',
  'button',
  'sending',
  'successPending',
  'successSubscribed',
  'badEmail',
  'badName',
  'consentMissing',
  'tooMany',
  'unknownSignup',
  'unavailable',
] as const satisfies readonly (keyof NewsletterTexts)[];

/** Whether a block's signup can be shown at all: a valid signup on a block with an id. */
export function signupShowable(input: SignupDataInput): input is SignupDataInput & { newsletter: NewsletterSignup; block: string } {
  return input.newsletter !== undefined && Boolean(input.block) && newsletterErrors(input.newsletter).length === 0;
}

export function signupData(input: SignupDataInput, st: NewsletterState, t: (key: (typeof SIGNUP_TEXT_KEYS)[number]) => string): NewsletterSignupData | null {
  if (!signupShowable(input) || st.state !== 'ready') return null;
  const s = input.newsletter;
  const texts = Object.fromEntries(SIGNUP_TEXT_KEYS.map((k) => [k, t(k)])) as Record<(typeof SIGNUP_TEXT_KEYS)[number], string>;
  return {
    page: input.page,
    locale: input.locale,
    block: input.block,
    heading: s.heading?.trim() || null,
    text: s.text?.trim() || null,
    nameField: s.nameField === true,
    askTracking: st.settings.trackingConsent === 'ask',
    privacy: { href: s.privacy.href, label: s.privacy.label },
    texts: { ...texts, button: s.button?.trim() || texts.button },
  };
}
