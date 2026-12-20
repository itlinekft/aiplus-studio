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
