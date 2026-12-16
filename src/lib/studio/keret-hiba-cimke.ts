/**
 * Human-readable field labels for site-frame validation errors (`keret-panel.tsx`).
 *
 * `keretHibai()` (`src/lib/oldal-keret/keret.ts`) emits machine paths like `savbar.link.href` or `lablec.linkek[0].href`
 * so tests and MCP callers can pinpoint fields deterministically. In the Studio form, showing raw JSON paths to a
 * non-technical editor is confusing; this pure helper translates each path using the panel's existing catalogue keys.
 */
import { KERET_UTAK, keretErtek, type KeretHiba, type KeretUt, type OldalKeret } from '../oldal-keret/keret.ts';

export type KeretHibaKulcs =
  | 'studio.frame.barTitle'
  | 'studio.frame.text'
  | 'studio.frame.linkLabel'
  | 'studio.frame.linkTarget'
  | 'studio.frame.footerTitle'
  | 'studio.frame.label'
  | 'studio.frame.target'
  | 'studio.frame.contactTitle'
  | 'studio.frame.intro'
  | 'studio.frame.headerTitle'
  | 'studio.frame.contactButtonLabel'
  | 'studio.frame.notFoundTitle'
  | 'studio.frame.notFoundHeading'
  | 'studio.frame.redirectsTitle'
  | 'studio.frameSave.validationFailed';

export type KeretFordito = (kulcs: KeretHibaKulcs, valtozok?: Record<string, string>) => string;

/** Translates one `keretHibai()` field path into a localized UI label. */
export function keretHibaMezoCimke(mezo: string, t: KeretFordito): string {
  switch (mezo) {
    case 'savbar':
      return t('studio.frame.barTitle');
    case 'savbar.szoveg':
      return `${t('studio.frame.barTitle')} — ${t('studio.frame.text')}`;
    case 'savbar.link':
      return `${t('studio.frame.barTitle')} — ${t('studio.frame.linkLabel')}`;
    case 'savbar.link.cimke':
      return `${t('studio.frame.barTitle')} — ${t('studio.frame.linkLabel')}`;
    case 'savbar.link.href':
      return `${t('studio.frame.barTitle')} — ${t('studio.frame.linkTarget')}`;
    case 'lablec':
      return t('studio.frame.footerTitle');
    case 'lablec.szoveg':
      return `${t('studio.frame.footerTitle')} — ${t('studio.frame.text')}`;
    case 'lablec.linkek':
      return t('studio.frame.footerTitle');
    case 'kapcsolat':
    case 'kapcsolat.bevezeto':
      return `${t('studio.frame.contactTitle')} — ${t('studio.frame.intro')}`;
    case 'fejlec':
    case 'fejlec.gomb':
      return `${t('studio.frame.headerTitle')} — ${t('studio.frame.contactButtonLabel')}`;
    case 'notFound':
      return t('studio.frame.notFoundTitle');
    case 'notFound.title':
      return `${t('studio.frame.notFoundTitle')} — ${t('studio.frame.notFoundHeading')}`;
    case 'notFound.text':
      return `${t('studio.frame.notFoundTitle')} — ${t('studio.frame.text')}`;
    case 'notFound.links':
      return t('studio.frame.notFoundTitle');
    case 'redirects':
    case 'redirects.list':
      return t('studio.frame.redirectsTitle');
  }

  const linkSor = /^(lablec\.linkek|notFound\.links)\[(\d+)\](?:\.(cimke|href|key))?$/.exec(mezo);
  if (linkSor) {
    const blokk = linkSor[1] === 'notFound.links' ? t('studio.frame.notFoundTitle') : t('studio.frame.footerTitle');
    const idx = Number(linkSor[2]) + 1;
    const resz = linkSor[3];
    if (resz === 'cimke') return `${blokk} (#${idx}) — ${t('studio.frame.label')}`;
    if (resz === 'href') return `${blokk} (#${idx}) — ${t('studio.frame.target')}`;
    return `${blokk} (#${idx})`;
  }

  const redir = /^redirects\.list\[(\d+)\](?:\.(from|to))?$/.exec(mezo);
  if (redir) {
    return `${t('studio.frame.redirectsTitle')} (#${Number(redir[1]) + 1})`;
  }

  return mezo;
}

/** Formats the validation error list for the Studio `Keret` form. */
export function keretHibakSzoveg(hibak: readonly KeretHiba[], t: KeretFordito): string {
  const errors = hibak.map((h) => `${keretHibaMezoCimke(h.mezo, t)} — ${h.uzenet}`).join('; ');
  return t('studio.frameSave.validationFailed', { errors });
}

/** Returns the frame field paths whose draft value differs from the published frame (`BH-17`). */
export function changedFrameFields(published: OldalKeret | null, draft: OldalKeret | null): KeretUt[] {
  return KERET_UTAK.filter((path) => JSON.stringify(keretErtek(published, path) ?? null) !== JSON.stringify(keretErtek(draft, path) ?? null));
}
