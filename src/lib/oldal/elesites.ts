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
  const mintasLapok = b.lapok.filter((l) => l.publikalt !== null && MINTA_RE.test(l.publikalt)).map(helyMezokkel);
  if (mintasLapok.length) {
    blokkolo.push({ kod: 'minta_lapon', hol: mintasLapok });
  }
  const withPlaceholder = b.lapok.filter((l) => l.publikalt !== null && FILL_IN_RE.test(l.publikalt)).map(hely);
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

  const csakPiszkozat = b.lapok.filter((l) => l.piszkozat && l.publikalt === null).map(hely);
  if (csakPiszkozat.length) tanacs.push({ kod: 'csak_piszkozat', hol: csakPiszkozat });
  if (!b.ceg?.leiras) tanacs.push({ kod: 'nincs_leiras' });
  // A top-level menu entry on the contact target repeats the header's contact button. Advice, not a
  // block: a design may give the button a label of its own, and the site works either way. Where only: file → path.
  const contactTwice = b.menu.flatMap((m) => contactEntriesOnTop(navEntries(m.szoveg)).map((e) => `nav.${m.locale}.json → ${e.href}`));
  if (contactTwice.length) tanacs.push({ kod: 'contact_twice_in_menu', hol: contactTwice });

  return { mehet: blokkolo.length === 0, blokkolo, tanacs };
}
