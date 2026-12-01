import { urlFor } from '@/lib/site-map';
import type { Locale } from '@/i18n/routing';

/**
 * Egy tartalom-mezőben álló hivatkozás URL-je a téma blokkjaiban: a belső út a nyilvántartás
 * alakját kapja (`urlFor`: záró perjel, nyelvi előtag), a lapon belüli horgony (`#munkaink`) és a
 * külső / `mailto:` cím változatlan marad. A `/#kapcsolat` alak az út + horgony.
 */
export function temaHref(href: string, locale: Locale): string {
  if (href.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(href)) return href;
  const [path, hash] = href.split('#');
  return `${urlFor(path || '/', locale)}${hash ? `#${hash}` : ''}`;
}
