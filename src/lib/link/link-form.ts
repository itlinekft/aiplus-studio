/**
 * THE PAGE LINK FORM — `link-target-edit` D1. Pure: the door runs it before a block's `href` reaches the draft, and
 * the page save runs it again on every changed link (the save is the gate; principle 2). It judges the FORM only; the
 * target is the link audit's job.
 *
 * Allowed: a site path `/…` with an optional `#<id>`, a same-page `#<id>`, an `https://` address without user info,
 * `mailto:<address>`, `tel:<digits + - ( )>`. Refused: every other scheme (`http:`, `javascript:`, `data:` …),
 * `//host`, a relative path, whitespace, over the length limit, and a site path that starts with a locale segment
 * (the block renderers add the language themselves, `urlFor`).
 *
 * ⚠ The imports are RELATIVE and pure (the client door imports this module).
 */
import { HORGONY_RE, KERET_KORLAT } from '../oldal-keret/keret.ts';

export const LINK_MAX = KERET_KORLAT.href;

/** Why a form is refused; a closed set, each mapped to a catalogue sentence by the caller. */
export const LINK_FORMA_OKOK = ['ures', 'tul_hosszu', 'szokoz', 'protokoll_relativ', 'horgony', 'nyelvi_elotag', 'relativ', 'sema', 'felhasznalo', 'mailto', 'tel'] as const;
export type LinkFormaOk = (typeof LINK_FORMA_OKOK)[number];

export type LinkFajta = 'ut' | 'horgony' | 'https' | 'mailto' | 'tel';

const MAILTO_RE = /^mailto:[^\s@/?#]+@[^\s@/?#]+\.[^\s@/?#]+(\?[^\s]*)?$/i;
const TEL_RE = /^tel:\+?[0-9()-]{3,30}$/i;

/** The kind of an already valid link (call after `linkFormaHiba` returned null). */
export function linkFajta(href: string): LinkFajta {
  if (href.startsWith('#')) return 'horgony';
  if (href.startsWith('/')) return 'ut';
  if (/^mailto:/i.test(href)) return 'mailto';
  if (/^tel:/i.test(href)) return 'tel';
  return 'https';
}

/** `null` = a valid page link form; else why not. `nyelvek`: the site's locales (for the prefix refusal). */
export function linkFormaHiba(href: unknown, nyelvek: readonly string[]): LinkFormaOk | null {
  if (typeof href !== 'string' || href.trim() === '') return 'ures';
  if (href.length > LINK_MAX) return 'tul_hosszu';
  if (/\s/.test(href) || /[\u0000-\u001f\u007f]/.test(href)) return 'szokoz';
  if (href.startsWith('#')) return HORGONY_RE.test(href.slice(1)) ? null : 'horgony';
  if (href.startsWith('//')) return 'protokoll_relativ';
  if (href.startsWith('/')) {
    const hash = href.indexOf('#');
    if (hash !== -1 && !HORGONY_RE.test(href.slice(hash + 1))) return 'horgony';
    const elso = href.slice(1).split(/[/?#]/, 1)[0];
    if (nyelvek.includes(elso)) return 'nyelvi_elotag';
    return null;
  }
  const sema = /^([a-z][a-z0-9+.-]*):/i.exec(href);
  if (sema === null) return 'relativ';
  const s = sema[1].toLowerCase();
  if (s === 'mailto') return MAILTO_RE.test(href) ? null : 'mailto';
  if (s === 'tel') return TEL_RE.test(href) ? null : 'tel';
  if (s !== 'https') return 'sema';
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return 'sema';
  }
  if (u.hostname === '') return 'sema';
  if (u.username !== '' || u.password !== '') return 'felhasznalo';
  return null;
}
