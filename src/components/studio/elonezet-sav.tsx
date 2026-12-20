import type { ReactElement } from 'react';

import { resolveCopy } from '@/lib/copy-resolver';
import { PREVIEW_BAR_FONT_SIZE, type PreviewSource } from '@/lib/studio/preview-source';
import { studioUiLang } from '@/lib/studio/ui-lang-server';
import PreviewHydrated from './preview-hydrated';

/**
 * AZ ELŐNÉZET SÁVJA — `studio-preview-structure` 4.1–4.2 · D5.
 *
 * ⚠ A KÉT állapot mondata EGY helyen. Eddig a draft-előnézet route-jában állt szövegként;
 * ha egy második hely is írná (és a vázlat-úttal majdnem lett is), a kettő elsodródna, és
 * épp az a különbség veszne el, ami a legtöbbet számít.
 *
 * ⚠⚠ NINCS „mentetlen vázlat" állapot, és ez MÉRÉS eredménye, nem feledés. A tervezett
 * harmadik állapothoz a mentetlen dokumentumot kellett volna renderelni; az az út a design
 * D3/c szerint elesett (kliens-komponensek a fában → HTTP 500). A szerkezeti művelet MOST
 * draftot ír, tehát amit a keret mutat, az MENTETT — a `draft` állapot igazat mond róla.
 *
 * ⚠ `studio-i18n-en` D2: the preview pages do NOT render `StudioHatter`, so there is no nested
 * provider here — the bar resolves its sentences on the server, in the editor's UI language
 * (`resolveCopy`, `studio.signIn`'s pages do the same).
 *
 * `unpublished` (`studio-ui-gaps-minors` D7): a draft of a page that has no published document. Its sentence never says
 * „the published version”; the page preview picks it (`preview-source.ts`), the article preview does not.
 *
 * The text is `text-sm` (14 px) and wraps: nothing truncates it at a phone's width. Inside the Studio's scaled frame the
 * size is divided by the frame's scale (`PREVIEW_BAR_FONT_SIZE`), and the padding is in `em`, so both stay readable there.
 */
export type ElonezetForras = PreviewSource;

const MONDAT_KULCS: Readonly<Record<ElonezetForras, string>> = {
  draft: 'studio.previewBar.draft',
  published: 'studio.previewBar.published',
  unpublished: 'studio.previewBar.unpublished',
};

// Claude Design round (9.1): a draft is amber, the live page green, the same meanings as the status pills.
// This bar renders outside the Studio frame (D4), so the shades show at Tailwind's own values: a soft amber or green
// ground under near-black text, both far above 4.5:1.
const SZIN: Readonly<Record<ElonezetForras, string>> = {
  draft: 'bg-amber-100 text-neutral-900',
  published: 'bg-emerald-100 text-neutral-900',
  // Not on the site yet: the draft's amber, never the live page's green.
  unpublished: 'bg-amber-100 text-neutral-900',
};

export default async function ElonezetSav({ forras }: { forras: ElonezetForras }): Promise<ReactElement> {
  const mondat = resolveCopy(MONDAT_KULCS[forras], {}, await studioUiLang());
  return (
    <>
      <div
        data-studio-elonezet-forras={forras}
        className={`sticky top-0 z-[60] px-[0.85em] py-[0.35em] text-center text-sm font-semibold whitespace-normal break-words ${SZIN[forras]}`}
        style={{ fontSize: PREVIEW_BAR_FONT_SIZE }}
      >
        {mondat}
      </div>
      <PreviewHydrated />
    </>
  );
}
