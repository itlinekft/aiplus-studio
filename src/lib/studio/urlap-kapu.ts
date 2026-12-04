/**
 * A FORM WITHOUT A PRIVACY NOTICE DOES NOT GO PUBLIC — `first-tenant-fixes` 3.1, design D4, spec `site-contact`.
 *
 * Beside the live-types guard (`elo-tipusok.ts`): publishing a page whose contact block carries a form
 * (`urlap`) without `urlap.adatkezeles` is refused with a fixed sentence that names the missing link and the
 * way out (principle 2: the protected reading; principle 6: the refusal names the fix and echoes nothing).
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

/** The fixed refusal when a contact form lacks its privacy link, otherwise `null`. */
export function adatkezelesHiba(doc: PageDocument, page: string, locale: string, lang: CopyLang = 'hu'): string | null {
  // `studio-newsletter` D6: a contact block's newsletter signup needs its own privacy link too, under the same sentence
  const blokkok = doc.blocks.filter((b) => adatkezelesHianyzik(b.type, b.props) || newsletterPrivacyMissing(b.type, b.props)).map((b) => b.id);
  if (blokkok.length === 0) return null;
  console.warn(`${LABEL} publish refused: ${page} (${locale}) has ${blokkok.length} form(s) without a privacy link: ${blokkok.join(', ')}`);
  return resolveCopy(ADATKEZELES_KULCS, {}, lang);
}
