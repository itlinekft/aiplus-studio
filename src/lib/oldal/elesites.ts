/**
 * THE GO-LIVE CHECKS — `first-run-in-desktop` 4.1, design D3. One function for the MCP tool (`request_go_live`) and
 * the Studio's „Indulás" tab, so the two can never disagree.
 *
 * Pure: the caller collects the inputs (`elesites-gyujto.ts` from the store; the rendered values from the tenant
 * layer). A blocking finding disables the go-live button. An advisory one is only shown.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { MINTA_RE, type CegAdat } from './ceg.ts';
import { FILL_IN_RE } from '../studio/placeholder-gate.ts';
import { contactEntriesOnTop, type ContactCheckEntry } from './kapcsolat-cel.ts';

import type { RenderedFrameValue } from './article-frame-values.ts';
import { LEGAL_PAGE_PATHS } from '../legal-pages/paths.ts';
import { DRAFT_WAITING_FINDING } from './waiting-drafts.ts';

/**
 * A finding as the check returns it: a code and its variables, no sentence (`studio-i18n-en` D3). The edge resolves
 * the sentence, `studio.golive.findings.<kod>`, in its language: the page and the actions in the UI language, MCP in
 * the AI-surface language (`golive-copy.ts`).
 */
export type EllenorzesKod = {
  readonly kod: string;
  readonly vars?: Readonly<Record<string, string | number>>;
  /** Where: page paths with their locale, menu files, field names. Never a value. */
  readonly hol?: readonly string[];
};

/** A finding with its sentence resolved, what the „Indulás" tab and the tools show. */
export type Ellenorzes = EllenorzesKod & { readonly uzenet: string };

export type ElesitesBemenet = {
  /** Every page document in the store: published bytes (when published) and whether a draft exists. */
  readonly lapok: readonly { readonly path: string; readonly locale: string; readonly publikalt: string | null; readonly piszkozat: boolean }[];
  /** The menu files' bytes, per locale. */
  readonly menu: readonly { readonly locale: string; readonly szoveg: string }[];
  readonly ceg: CegAdat | null;
  /**
   * The company values the live site renders, by the `ceg.json` field that sets each one: the file laid over the
   * descriptor's `org`/`geo` and the catalogue's `llms` lines (`cegNezetErtekek`, design D4a).
   */
  readonly renderelt: readonly { readonly hol: string; readonly ertek: string }[];
  /** The landing page's store path (`landing`) and the default locale. */
  readonly landing: string;
  readonly alapNyelv: string;
  /**
   * The internal links a visitor cannot reach (golive-dead-links D1, D3): `<where> → <path> [<reason>]`, page, field
   * and target path only, never another value (D6). Absent: not collected (older callers' tests).
   */
  readonly halottLinkek?: readonly string[];
  /**
   * The article frame's rendered values (`articleFrameValues()`, studio-self-host-setup D5). Kept apart from the
   * company values: a frame sample is fixed in `src/tenant/cikk-keret.ts`, not on the company-data tab.
   */
  readonly renderedFrame: readonly RenderedFrameValue[];
  /** The own line (`sajatVonalon()`): decides the frame finding's way out, the file or the operator. */
  readonly ownLine: boolean;
  /**
   * The published pages that carry a contact form, and whether the PUBLIC site can mail it (`null`: it did not say).
   * Absent: no published form, or not collected (the operator script, older callers' tests).
   */
  readonly forms?: { readonly pages: readonly string[]; readonly mail: boolean | null };
  /**
   * The internal paths the PUBLISHED frame's footer links in the default locale (`/impresszum`), the anchor dropped.
   * Absent: not collected (the operator script, older callers' tests).
   */
  readonly publishedFooterLinks?: readonly string[];
  /** The visible articles with an unpublished draft, `articles/<slug>`. Absent: not collected (older callers' tests). */
  readonly articlesWithDraft?: readonly string[];
  /** Every visible (published) article document in the store, checked for sample (`MINTA:`) and placeholder lines. */
  readonly cikkek?: readonly { readonly slug: string; readonly publikalt: string }[];
};

export type ElesitesKodok = {
  readonly mehet: boolean;
  readonly blokkolo: readonly EllenorzesKod[];
  readonly tanacs: readonly EllenorzesKod[];
};

export type ElesitesEredmeny = {
  readonly mehet: boolean;
  readonly blokkolo: readonly Ellenorzes[];
  readonly tanacs: readonly Ellenorzes[];
};

const hely = (l: { path: string; locale: string }) => `${l.path} (${l.locale})`;

/**
 * The fields of a page document that hold a sample line, as paths: `seo.title.hu`, `block 2 (hero).heading`. Names
 * only, never a value. Measured in the 9.6 walk: Claude rewrote every body and Indulás still listed all four pages,
 * because the sample was left in the SEO title and description; a finding that names only the page took a second
 * round. Unreadable bytes give an empty list, and the finding then names the page alone.
 */
export function sampleFields(bytes: string): string[] {
  let doc: unknown;
  try {
    doc = JSON.parse(bytes);
  } catch {
    return [];
  }
  const found: string[] = [];
  const walk = (v: unknown, at: readonly string[]): void => {
    if (typeof v === 'string') {
      if (MINTA_RE.test(v)) found.push(at.join('.'));
    } else if (Array.isArray(v)) {
      v.forEach((x, i) => {
        const isBlock = at.length === 1 && at[0] === 'blocks' && x !== null && typeof x === 'object';
        const type = isBlock ? (x as { type?: unknown }).type : undefined;
        walk(x, isBlock ? [`block ${i + 1}${typeof type === 'string' ? ` (${type})` : ''}`] : [...at, String(i)]);
      });
    } else if (v !== null && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) walk(x, k === 'props' && at[0]?.startsWith('block ') ? at : [...at, k]);
    }
  };
  walk(doc, []);
  return [...new Set(found)];
}

const helyMezokkel = (l: { path: string; locale: string; publikalt: string | null }) => {
  const fields = sampleFields(l.publikalt ?? '');
  return fields.length ? `${hely(l)} › ${fields.join(', ')}` : hely(l);
};

/** A menu file's entries, or none when it does not parse (the menu's own checks name a broken file). */
function navEntries(szoveg: string): ContactCheckEntry[] {
  try {
    const doc = JSON.parse(szoveg) as { entries?: unknown };
    return Array.isArray(doc.entries)
      ? doc.entries.filter((e): e is ContactCheckEntry => !!e && typeof e === 'object' && typeof (e as { label?: unknown }).label === 'string')
      : [];
  } catch {
    return [];
  }
}

export function elesitesEllenorzes(b: ElesitesBemenet): ElesitesKodok {
  const blokkolo: EllenorzesKod[] = [];
  const tanacs: EllenorzesKod[] = [];

  if (!b.lapok.some((l) => l.path === b.landing && l.locale === b.alapNyelv && l.publikalt !== null)) {
    blokkolo.push({ kod: 'nincs_fooldal' });
  }
  const cikkHelyMezokkel = (c: { slug: string; publikalt: string }) => {
    const fields = sampleFields(c.publikalt);
    return fields.length ? `articles/${c.slug} › ${fields.join(', ')}` : `articles/${c.slug}`;
  };
  const mintasLapok = [
    ...b.lapok.filter((l) => l.publikalt !== null && MINTA_RE.test(l.publikalt)).map(helyMezokkel),
    ...(b.cikkek ?? []).filter((c) => MINTA_RE.test(c.publikalt)).map(cikkHelyMezokkel),
  ];
  if (mintasLapok.length) {
    blokkolo.push({ kod: 'minta_lapon', hol: mintasLapok });
  }
  const withPlaceholder = [
    ...b.lapok.filter((l) => l.publikalt !== null && FILL_IN_RE.test(l.publikalt)).map(hely),
    ...(b.cikkek ?? []).filter((c) => FILL_IN_RE.test(c.publikalt)).map((c) => `articles/${c.slug}`),
  ];
  if (withPlaceholder.length) {
    blokkolo.push({ kod: 'placeholder_on_page', hol: withPlaceholder });
  }
  const mintasMenu = b.menu.filter((m) => MINTA_RE.test(m.szoveg)).map((m) => `nav.${m.locale}.json`);
  if (mintasMenu.length) blokkolo.push({ kod: 'minta_menuben', hol: mintasMenu });
  if (b.halottLinkek?.length) {
    blokkolo.push({
      kod: 'halott_link',
      hol: b.halottLinkek,
    });
  }
  if (!b.ceg?.telefon && !b.ceg?.email) {
    blokkolo.push({ kod: 'nincs_elerhetoseg' });
  }
  // `legal-pages-and-registration-number` D5: the Impresszum (Ekertv. § 4) published in the default locale, and the
  // privacy notice when a published page carries a form (its text describes the form). `jogi` is the older combined
  // legal page and counts for both; a hidden page is missing.
  const publishedHere = (paths: readonly string[]) => b.lapok.some((l) => paths.includes(l.path) && l.locale === b.alapNyelv && l.publikalt !== null);
  if (!publishedHere(LEGAL_PAGE_PATHS.imprint)) blokkolo.push({ kod: 'no_imprint' });
  const hasForm = b.lapok.some((l) => l.publikalt !== null && /"urlap"\s*:/.test(l.publikalt));
  if (hasForm && !publishedHere(LEGAL_PAGE_PATHS.privacy)) blokkolo.push({ kod: 'no_privacy_notice' });
  // a published legal page the visitor cannot reach from every page: the footer link may still sit in the frame DRAFT
  // (`create_legal_page` writes it there), which go-live does not publish. Advice, since a site's own footer code may link it.
  if (b.publishedFooterLinks) {
    const menuText = b.menu.filter((m) => m.locale === b.alapNyelv).map((m) => m.szoveg).join('\n');
    const unlinked = [...LEGAL_PAGE_PATHS.imprint, ...LEGAL_PAGE_PATHS.privacy]
      .filter((p, i, all) => all.indexOf(p) === i && publishedHere([p]))
      .filter((p) => !b.publishedFooterLinks!.includes(`/${p}`) && !menuText.includes(`"/${p}"`));
    if (unlinked.length) tanacs.push({ kod: 'legal_page_not_in_footer', hol: unlinked.map((p) => `/${p}`) });
  }
  const mintasCeg = [...new Set(b.renderelt.filter((r) => MINTA_RE.test(r.ertek)).map((r) => r.hol))];
  if (mintasCeg.length) {
    blokkolo.push({
      kod: 'minta_cegadatban',
      hol: mintasCeg,
    });
  }

  const mintasKeret = [...new Set(b.renderedFrame.filter((r) => MINTA_RE.test(r.value)).map((r) => r.field))];
  if (mintasKeret.length) {
    // The way out depends on the line (studio-self-host-setup D5): on the own line the tenant file
    // (`src/tenant/cikk-keret.ts`) or Claude, on the hosted line the operator. The sentence is the catalogue's.
    blokkolo.push({ kod: 'minta_cikk_keretben', vars: { line: b.ownLine ? 'own' : 'hosted' }, hol: mintasKeret });
  }

  // A published form the public site cannot mail answers every visitor „not sent”. The person clears it:
  // the three mail settings, or the form comes off the page. Unknown is advice: it must not hold a site back.
  if (b.forms?.mail === false) blokkolo.push({ kod: 'form_without_mail', vars: { line: b.ownLine ? 'own' : 'hosted' }, hol: b.forms.pages });
  if (b.forms?.mail === null) tanacs.push({ kod: 'form_mail_unknown', hol: b.forms.pages });

  // `golive-waits-for-draft`: the site would go public with the older text. The person publishes, or accepts the list.
  const waiting = [...(b.articlesWithDraft ?? []), ...b.lapok.filter((l) => l.piszkozat && l.publikalt !== null).map(hely)].sort();
  if (waiting.length) blokkolo.push({ kod: DRAFT_WAITING_FINDING, hol: waiting });

  const csakPiszkozat = b.lapok.filter((l) => l.piszkozat && l.publikalt === null).map(hely);
  if (csakPiszkozat.length) tanacs.push({ kod: 'csak_piszkozat', hol: csakPiszkozat });
  if (!b.ceg?.leiras) tanacs.push({ kod: 'nincs_leiras' });
  // A top-level menu entry on the contact target repeats the header's contact button. Advice, not a
  // block: a design may give the button a label of its own, and the site works either way. Where only: file → path.
  const contactTwice = b.menu.flatMap((m) => contactEntriesOnTop(navEntries(m.szoveg)).map((e) => `nav.${m.locale}.json → ${e.href}`));
  if (contactTwice.length) tanacs.push({ kod: 'contact_twice_in_menu', hol: contactTwice });

  return { mehet: blokkolo.length === 0, blokkolo, tanacs };
}
