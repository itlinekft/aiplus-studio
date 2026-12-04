/**
 * The server half of the newsletter signup (`studio-newsletter` D7): turns a contact block's `newsletter` into the
 * serialisable `NewsletterSignupData` the client form takes, or `null`. `null` unless the block carries a valid signup
 * AND the newsletter module is `ready` (settings and key), so a visitor never meets a form that cannot work; the rest
 * of the block still renders. A theme's `Contact.tsx` calls this; the client component never imports it (it reads the
 * environment).
 */
import { getTranslations } from 'next-intl/server';

import type { Locale } from '@/i18n/routing';
import { siteIntegrations } from '@/lib/integrations/server';
import type { NewsletterSignup } from '@/lib/newsletter/block';
import { newsletterState } from '@/lib/newsletter/state';
import type { NewsletterSignupData } from './answer';
import { signupData, signupShowable } from './signup-data';

export type NewsletterPropsInput = {
  /** The block's `newsletter` prop; `undefined` → no signup → `null`. */
  readonly newsletter: NewsletterSignup | undefined;
  readonly locale: Locale;
  /** The visitor-facing page path the block renderer got (`/`, `/kapcsolat`). */
  readonly page: string;
  readonly block: string | undefined;
};

export async function newsletterProps(input: NewsletterPropsInput): Promise<NewsletterSignupData | null> {
  // no settings read for a block without a valid signup
  if (!signupShowable(input)) return null;
  const st = newsletterState(await siteIntegrations(), process.env);
  if (st.state !== 'ready') return null;
  const t = await getTranslations({ locale: input.locale, namespace: 'newsletter.form' });
  return signupData(input, st, (k) => t(k));
}
