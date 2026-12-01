/**
 * The site frame as the layouts use it — `design-import-complete` 2.5. One place, so the preset and every catalogue theme
 * read the frame the same way; a theme only decides the look.
 */
import type { Locale } from '@/i18n/routing';
import { urlFor } from '@/lib/site-map';
import type { SavbarAdat } from '@/components/oldal-keret/Savbar';

import { keretHref } from './keret';
import { keretMezo } from './server';

const href = (h: string, locale: Locale) => keretHref(h, (ut) => urlFor(ut, locale));

/** The announcement bar, or `undefined`: it renders only from the published frame. */
export async function savbarAdat(locale: Locale): Promise<SavbarAdat | undefined> {
  const szoveg = await keretMezo(locale, 'savbar.szoveg');
  if (!szoveg) return undefined;
  const link = await keretMezo(locale, 'savbar.link');
  return { szoveg, ...(link ? { link: { cimke: link.cimke, href: href(link.href, locale) } } : {}) };
}

/** The footer's own links from the frame, after the menu's footer entries; `[]` without a frame. */
export async function lablecLinkek(locale: Locale): Promise<{ key: string; cimke: string; href: string; kulso: boolean }[]> {
  return ((await keretMezo(locale, 'lablec.linkek')) ?? []).map((l) => ({
    key: l.key,
    cimke: l.cimke,
    href: href(l.href, locale),
    kulso: l.href.startsWith('https://'),
  }));
}

/**
 * The 404 page's words and links from the published frame (`editable-404` D2); each `null` where the tenant set
 * nothing, so the page falls back to the catalogue. A store failure reads as no frame (`oldalKeret` fails open).
 */
export async function notFoundAdat(locale: Locale): Promise<{ title: string | null; text: string | null; links: { key: string; cimke: string; href: string; kulso: boolean }[] }> {
  return {
    title: await keretMezo(locale, 'notFound.title'),
    text: await keretMezo(locale, 'notFound.text'),
    links: ((await keretMezo(locale, 'notFound.links')) ?? []).map((l) => ({
      key: l.key,
      cimke: l.cimke,
      href: href(l.href, locale),
      kulso: l.href.startsWith('https://'),
    })),
  };
}
