/**
 * The store paths of the two legal pages — `legal-pages-and-registration-number` D4, D5.
 *
 * `impresszum` and `adatkezeles` are the paths the hosted design job writes, the contact form's privacy
 * link points to (`/adatkezeles`) and the footer links use. `jogi` is the older combined legal page: it counts
 * for both, and a new legal page is never created beside it. A privacy notice may also sit at the other paths the
 * integrations already accept (`PRIVACY_NOTICE_PAGES`).
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */

import { PRIVACY_NOTICE_PAGES } from '../integrations/privacy-page.ts';

export type LegalPageKind = 'imprint' | 'privacy';

/** The path a new page of each kind is created at. */
export const LEGAL_PAGE_PATH: Readonly<Record<LegalPageKind, string>> = { imprint: 'impresszum', privacy: 'adatkezeles' };

/** Every path that already holds a page of each kind; the privacy list is the integrations' (`privacy-page.ts`). */
export const LEGAL_PAGE_PATHS: Readonly<Record<LegalPageKind, readonly string[]>> = {
  imprint: ['impresszum', 'jogi'],
  privacy: PRIVACY_NOTICE_PAGES,
};
