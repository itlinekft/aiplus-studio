/**
 * THE CONTACT TARGET — `golive-dead-links` D2, D3. Pure: the header (server side) and the go-live check call the same
 * functions, so the button and the check can never disagree.
 *
 * - `kapcsolatCel`: where the header's call-to-action button points. The published `kapcsolat` page of the locale,
 *   else the landing page's contact section (`/#kapcsolat`), else no button.
 * - `kodosKapcsolatLinkek`: the targets the renderers fix in code to the contact section (`#kapcsolat`), per page.
 *
 * The anchor is the section's fixed `id="kapcsolat"` (`Contact.tsx`), rendered by the block types in
 * `KAPCSOLAT_TIPUSOK`; a block id would not do (the starter block's id is `contact`).
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import type { PageDocument } from '../blocks/block-model.ts';
import { KAPCSOLAT_TIPUSOK } from '../urlap/mezok.ts';

export const KAPCSOLAT_LAP = '/kapcsolat';
export const KAPCSOLAT_HORGONY = 'kapcsolat';

type LapDok = Pick<PageDocument, 'blocks'> & { readonly template?: string; readonly header?: Record<string, unknown> };

/** Does the page render the contact section (the `#kapcsolat` anchor)? */
export function vanKapcsolatSzakasz(doc: LapDok | null): boolean {
  return (doc?.blocks ?? []).some((b) => KAPCSOLAT_TIPUSOK.includes(b.type));
}

export type KapcsolatCel = { readonly ut: string; readonly horgony?: string } | null;

/**
 * @param eloUtak the locale's published, visible page paths, with a leading `/`
 * @param landing the locale's published landing page, or `null`
 */
export function kapcsolatCel(eloUtak: ReadonlySet<string>, landing: LapDok | null): KapcsolatCel {
  if (eloUtak.has(KAPCSOLAT_LAP)) return { ut: KAPCSOLAT_LAP };
  if (vanKapcsolatSzakasz(landing)) return { ut: '/', horgony: KAPCSOLAT_HORGONY };
  return null;
}

/** A code-fixed contact link on a page: the field that renders it, and whether it jumps on the same page or home. */
export type KodosLink = { readonly mezo: string; readonly cel: 'lap' | 'fooldal' };

const nem_ures = (v: unknown) => typeof v === 'string' && v.trim() !== '';

/** Does a props tree hold a content item `{ kind: 'cta' }` (`content-blocks.ts`: the target is fixed, not a field)? */
function ctaElemUtak(ertek: unknown, ut: string[], ki: string[]): void {
  if (Array.isArray(ertek)) ertek.forEach((e, i) => ctaElemUtak(e, [...ut, String(i)], ki));
  else if (ertek !== null && typeof ertek === 'object') {
    const o = ertek as Record<string, unknown>;
    if (o.kind === 'cta') ki.push(ut.join('/'));
    for (const [k, v] of Object.entries(o)) ctaElemUtak(v, [...ut, k], ki);
  }
}

/**
 * The renderers' fixed `#kapcsolat` links on one page (measured 2026-11-14):
 * `Hero.tsx` (every `landing-hero`: same page), `solutionBlocks.tsx` (`solution-cta` with `text`: home),
 * `contentBlocks.tsx` (a `{ kind: 'cta' }` content item: home), `SolutionPage.tsx` (`header.cta` on the
 * `l2-solution`/`l3-index` templates: home).
 */
export function kodosKapcsolatLinkek(doc: LapDok): KodosLink[] {
  const ki: KodosLink[] = [];
  if ((doc.template === 'l2-solution' || doc.template === 'l3-index') && nem_ures(doc.header?.cta)) {
    ki.push({ mezo: 'fej/cta', cel: 'fooldal' });
  }
  for (const b of doc.blocks ?? []) {
    const p = (b.props ?? {}) as Record<string, unknown>;
    if (b.type === 'landing-hero') ki.push({ mezo: `${b.id}/cta`, cel: 'lap' });
    if (b.type === 'solution-cta' && nem_ures(p.text)) ki.push({ mezo: `${b.id}/text`, cel: 'fooldal' });
    const utak: string[] = [];
    ctaElemUtak(p, [], utak);
    for (const u of utak) ki.push({ mezo: `${b.id}/${u}`, cel: 'fooldal' });
  }
  return ki;
}

/**
 * Does a menu href lead where the header's contact button leads? The contact page with any fragment or
 * query (`/kapcsolat`, `/kapcsolat/`, `/kapcsolat#lablec`), or the landing page's contact section (`/#kapcsolat`).
 * Menu hrefs are canonical paths (no locale prefix), so no prefix is stripped.
 */
export function isContactHref(href: string): boolean {
  const m = /^([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/.exec(href.trim());
  if (!m) return false;
  const path = (m[1] ?? '').replace(/\/+$/, '') || '/';
  if (path === KAPCSOLAT_LAP) return true;
  return path === '/' && m[2] === KAPCSOLAT_HORGONY;
}

/** A menu document entry as far as the contact check needs it (`NavEntry` fits). */
export type ContactCheckEntry = { readonly href?: string; readonly label: string; readonly parent?: string; readonly planned?: boolean };

/**
 * The top-level, linked menu entries that lead to the contact target, so the header shows „Kapcsolat" twice when it
 * carries the contact button (release-demo finding 2). Checked on the menu as it is or will be, so an
 * insert, a move to the top, a rename and a duplicate the menu already has are all named.
 */
export function contactEntriesOnTop<E extends ContactCheckEntry>(entries: readonly E[]): E[] {
  return entries.filter((e) => e.parent === undefined && e.planned !== true && e.href !== undefined && isContactHref(e.href));
}

/** A header entry as the bar renders it: a localised href (absent for a parent with no page of its own) and a label. */
export type HeaderEntry = { readonly href?: string; readonly label: string };

const sameTarget = (a: string, b: string) => a.replace(/\/(?=#|$)/, '') === b.replace(/\/(?=#|$)/, '');

/**
 * Release-demo finding 2 (2026-12-01): when a top-level menu entry already points at the contact target, the header's
 * contact button is a second „Kapcsolat" beside it. The button is dropped then, unless the design gave the button a
 * label of its own (`fejlec.gomb`, a call to action such as „Kérj ajánlatot") that differs from the entry's.
 *
 * @param buttonHref the localised contact target (`kapcsolatCel` through `urlFor`), or `null` for no button
 * @param buttonLabel the published frame's `fejlec.gomb`; absent: the catalogue's „Kapcsolat"
 */
export function contactButtonRepeatsMenu(menu: readonly HeaderEntry[], buttonHref: string | null, buttonLabel?: string): boolean {
  if (buttonHref === null) return false;
  return menu.some(
    (e) =>
      e.href !== undefined &&
      sameTarget(e.href, buttonHref) &&
      (buttonLabel === undefined || buttonLabel.trim().toLocaleLowerCase('hu') === e.label.trim().toLocaleLowerCase('hu')),
  );
}
