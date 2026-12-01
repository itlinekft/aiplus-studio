// A TARTALMI LAP SZAKASZ-TERVE — `content-page-blocks` 1.4 · design D3/D4.
//
// Tisztán adat → adat, JSX nélkül, hogy `node --test` mérhesse (a `.tsx`-et nem tudja
// importálni). A renderelő (`ContentPage.tsx`, `contentBlocks.tsx`) CSAK ezt olvassa —
// a háttér, a levegő és a törzs-margó nem a dokumentumban áll.
//
// ─────────────────────────────────────────────────────────────────────────────
// A SZABÁLY, mérve mind a hét lapon (2026-09-25, `dev` `97a6fc5`)
// ─────────────────────────────────────────────────────────────────────────────
//   · az első szakasz `alt`, onnan váltakozik          — 7/7 lap
//   · CSAK az utolsó szakasz kap `py-14 md:py-20`-at    — 7/7 lap
//   · a táblázat `span`, cím nélkül                     — 1/1 táblázat
//
// A törzs-elemek margója:
//   bekezdés, első elem          `mt-6 lg:mt-0`  (⚠ kivétel: `layout.leadGap`, D4)
//   bekezdés a lánc után          `mt-6`
//   `aside` bekezdés              `mt-6`
//   minden más bekezdés           `mt-4`
//   lánc                          `mt-6`
//   kapcsolat-felhívás            `mt-10`
//   kereszthivatkozás             `mt-8`
//
// ⚠ AMI EBBŐL KÖVETKEZIK: ha egy lap egyszer eltér, az a lap KÉPE, és ide nem mezőt
// kell tenni, hanem a mérést megismételni. A selftest mind a hét lap mért sorozatát
// rögzíti (`content-plan.test.ts`).
import type { BlockInstance } from './block-model.ts';
import { CONTENT_BODY_KINDS, type ContentBodyItem, type ContentTone } from './content-blocks.ts';

/** Az utolsó szakasz függőleges levegője. */
export const LAST_SECTION_PAD = 'py-14 md:py-20';

/** A bekezdés első-elem margója, ha a blokk nem visz mért kivételt. */
export const LEAD_GAP = 'mt-6 lg:mt-0';

export type ContentSectionPlan = {
  block: BlockInstance;
  alt: boolean;
  /** `undefined` = a `PageSection` alapértéke (`py-14 md:py-16`). */
  pad?: string;
  span: boolean;
  /** `content-pages-wave2`: a mért felület és varrat (`BlockInstance.layout`). */
  surface?: 'human';
  seam?: boolean;
  /** Saját keretben renderel (`content-difference`): nem `PageSection`, nem számít a váltakozásba. */
  ownFrame?: boolean;
};

const SPAN_TYPES: ReadonlySet<string> = new Set(['content-table']);

/** Saját keretű típusok — a váltakozás és az „utolsó szakasz" számolása átlépi őket. */
export const OWN_FRAME_TYPES: ReadonlySet<string> = new Set(['content-difference']);

/**
 * A lap szakasz-terve, SORRENDBEN.
 *
 * ⚠ `content-pages-wave2`: a `layout` mezők (`alt`, `pad`, `span`, `surface`, `seam`) a
 * `BlockInstance.layout` MÉRT kivételei — a szabály az alap, a kivételt csak a migráció írja.
 * A négy 2. hullámos lap kézzel írt szekció-rendje ennyiben tért el; a hét 1. hullámos lap
 * egyiket sem viszi, tehát a képük nem mozdul.
 */
export function planContentSections(blocks: readonly BlockInstance[]): ContentSectionPlan[] {
  const sections = blocks.filter((b) => !OWN_FRAME_TYPES.has(b.type));
  return blocks.map((block) => {
    if (OWN_FRAME_TYPES.has(block.type)) return { block, alt: false, span: true, ownFrame: true };
    const i = sections.indexOf(block);
    const l = block.layout ?? {};
    return {
      block,
      alt: l.alt ?? i % 2 === 0,
      pad: l.pad ?? (i === sections.length - 1 ? LAST_SECTION_PAD : undefined),
      span: l.span ?? SPAN_TYPES.has(block.type),
      ...(l.surface ? { surface: l.surface } : {}),
      ...(l.seam ? { seam: true } : {}),
    };
  });
}

/** A bekezdés-hang osztályai. A hat mért alak — l. `ContentTone`. */
export const TONE_CLASS: Readonly<Record<ContentTone, string>> = {
  lead: 'text-lg leading-relaxed',
  body: 'text-text-secondary leading-relaxed',
  'muted-lead': 'text-lg text-text-secondary leading-relaxed',
  claim: 'border-l-2 border-accent pl-4 leading-relaxed',
  'claim-lead': 'border-l-2 border-accent pl-4 text-lg leading-relaxed',
  aside: 'text-sm text-text-secondary leading-relaxed',
  plain: 'leading-relaxed',
  note: 'border-l-2 border-accent pl-4 leading-relaxed',
};

/** A törzs „blokk-szerű" elemei: előttük és utánuk `mt-10` a levegő. */
const BLOCKISH: ReadonlySet<string> = new Set(['numbered', 'items', 'figure', 'entries']);

const LABEL = '[blocks.content-plan]';

/**
 * A törzs-elemek margó-osztálya, elemenként.
 *
 * ⚠ ISMERETLEN `kind`-RA ÉS `tone`-RA DOB. Egy kihagyott elem ugyanúgy néz ki, mint egy
 * szándékosan rövidebb szakasz — a szerkesztő két hét múlva venné észre (block-model D3).
 *
 * @param blockId  a hibaüzenethez
 * @param leadGap  a mért kivétel (`BlockInstance.layout.leadGap`), ha van
 */
export function bodyMargins(
  body: readonly ContentBodyItem[],
  blockId: string,
  leadGap?: string,
): string[] {
  return body.map((item, i) => {
    if (!CONTENT_BODY_KINDS.includes(item.kind)) {
      throw new Error(
        `${LABEL} ismeretlen törzs-elem: kind=${JSON.stringify((item as { kind?: unknown }).kind)} — ` +
          `blokk: "${blockId}", ${i + 1}. elem (key: ${JSON.stringify(item.key)}). ` +
          `Ismert fajták: ${CONTENT_BODY_KINDS.join(', ')}.`,
      );
    }
    if (item.gap !== undefined) return item.gap;
    if (i === 0 && BLOCKISH.has(item.kind)) return '';
    switch (item.kind) {
      case 'numbered':
      case 'items':
      case 'figure':
      case 'entries':
        return 'mt-10';
      case 'chain':
        return 'mt-6';
      case 'cta':
        return 'mt-10';
      case 'link':
        return 'mt-8';
      case 'p': {
        if (!Object.hasOwn(TONE_CLASS, item.tone)) {
          throw new Error(
            `${LABEL} ismeretlen bekezdés-hang: tone=${JSON.stringify(item.tone)} — ` +
              `blokk: "${blockId}", ${i + 1}. elem (key: ${JSON.stringify(item.key)}). ` +
              `Ismert hangok: ${Object.keys(TONE_CLASS).join(', ')}.`,
          );
        }
        if (i === 0) return leadGap ?? LEAD_GAP;
        if (BLOCKISH.has(body[i - 1].kind)) return 'mt-10';
        if (item.tone === 'aside' || item.tone === 'note' || body[i - 1].kind === 'chain') return 'mt-6';
        return 'mt-4';
      }
    }
  });
}
