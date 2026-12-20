/**
 * WHICH SENTENCE THE PAGE PREVIEW'S BAR SHOWS — `studio-ui-gaps-minors` D7.
 *
 * The preview resolves a page draft-first (`resolveEditorPage`), which tells only where the shown document came from.
 * `unpublished` means "the visitor cannot see this page now": the bar must not call anything „the published version”
 * there. The rule is the Studio pill's own („Lap: nem él”): `lapAllapot` (`lap-allapot.ts`) of the published document is
 * anything but `el` — no published document, a hidden one (`publishAt: null`), or a future `publishAt`.
 *
 * ⚠ PURE: the state read is INJECTED, so a Node test can drive it.
 */
import type { LapAllapot } from './lap-allapot.ts';

/**
 * The Studio shows the preview as a desktop-wide frame scaled down to the pane, so a fixed text size in the frame shrinks
 * with it (12 px read as about 8 px in the side pane). The Studio writes its scale into this custom property of the
 * frame's document, and the bar divides its text size by it: the sentence stays 14 px on the screen at every pane width.
 * A preview opened on its own has no such property, and reads at the plain size.
 */
export const PREVIEW_SCALE_VAR = '--studio-preview-scale';

/** The bar's text size: 14 px (`text-sm`) on the screen, whatever scale the frame is shown at. */
export const PREVIEW_BAR_FONT_SIZE = `calc(0.875rem / var(${PREVIEW_SCALE_VAR}, 1))`;

/** Writes the frame's scale where the bar reads it. A scale that is not a positive number counts as 1 (no scaling). */
export function applyPreviewScale(doc: { documentElement: { style: { setProperty(name: string, value: string): void } } | null }, scale: number): void {
  const value = Number.isFinite(scale) && scale > 0 ? scale : 1;
  doc.documentElement?.style.setProperty(PREVIEW_SCALE_VAR, String(value));
}

/** The bar's states: a saved draft, the live published document, or a page the visitor cannot see yet. */
export type PreviewSource = 'draft' | 'published' | 'unpublished';

/**
 * The bar's state for a resolved page. `readState` answers the pill's page state of the PUBLISHED document.
 * The read is strict (a corrupt document throws); a throw never fails the preview: the bar keeps today's `source`.
 */
export async function previewSource(source: 'draft' | 'published', readState: () => Promise<LapAllapot>): Promise<PreviewSource> {
  try {
    return (await readState()) === 'el' ? source : 'unpublished';
  } catch {
    return source;
  }
}
