/**
 * A FORM WITHOUT A PRIVACY NOTICE DOES NOT GO PUBLIC — `first-tenant-fixes` 3.1, design D4, spec `site-contact`.
 *
 * Beside the live-types guard (`elo-tipusok.ts`): publishing a page whose contact block carries a form
 * (`urlap`) without `urlap.adatkezeles` is refused with a fixed sentence that names the missing link and the
 * way out (principle 2: the protected reading; principle 6: the refusal names the fix and echoes nothing). A newsletter
 * signup without its privacy link is refused the same way, under its own sentence.
 */
import type { PageDocument } from '../blocks/block-model.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { newsletterPrivacyMissing } from '../newsletter/block.ts';
import { adatkezelesHianyzik } from '../urlap/mezok.ts';

const LABEL = '[studio:urlap-kapu]';

/** The refusal's catalogue key (`messages/mag/*.json`); the panel shows the same sentence. */
export const ADATKEZELES_KULCS = 'studio.publishGate.privacyMissing';

/** The Hungarian sentence, kept as a constant for the callers and tests that compare against it. */
export const ADATKEZELES_MONDAT = resolveCopy(ADATKEZELES_KULCS, {}, 'hu');

/** The signup's own refusal (`newsletter-cold-read-fold` task 1): it names `newsletter.privacy`, not the form's field. */
export const NEWSLETTER_PRIVACY_KEY = 'studio.publishGate.newsletterPrivacyMissing';

/** The ids of the blocks whose contact form, or whose newsletter signup, lacks its privacy link. */
export function privacyLinkMissing(doc: PageDocument): { readonly formBlocks: string[]; readonly signupBlocks: string[] } {
  return {
    formBlocks: doc.blocks.filter((b) => adatkezelesHianyzik(b.type, b.props)).map((b) => b.id),
    // `studio-newsletter` D6: a contact block's newsletter signup needs its own privacy link too
    signupBlocks: doc.blocks.filter((b) => newsletterPrivacyMissing(b.type, b.props)).map((b) => b.id),
  };
}

/**
 * The fixed refusal when a contact form or a newsletter signup lacks its privacy link, otherwise `null`. Each kind gets
 * its own sentence naming its own field, so the way out works; a page missing both gets both sentences.
 */
export function adatkezelesHiba(doc: PageDocument, page: string, locale: string, lang: CopyLang = 'hu'): string | null {
  const { formBlocks, signupBlocks } = privacyLinkMissing(doc);
  if (formBlocks.length === 0 && signupBlocks.length === 0) return null;
  console.warn(
    `${LABEL} publish refused: ${page} (${locale}) has ${formBlocks.length} form(s) and ${signupBlocks.length} signup(s) without a privacy link: ${[...formBlocks, ...signupBlocks].join(', ')}`,
  );
  const sentences: string[] = [];
  if (formBlocks.length > 0) sentences.push(resolveCopy(ADATKEZELES_KULCS, {}, lang));
  if (signupBlocks.length > 0) sentences.push(resolveCopy(NEWSLETTER_PRIVACY_KEY, {}, lang));
  return sentences.join(' ');
}
