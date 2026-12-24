/**
 * One page's row source for the Studio's lists (the Tartalmak index, the Menü tab's page titles).
 *
 * The list is the way to every page, so one page must never take it down: a draft today's design cannot show (left by
 * a discarded design) becomes the row's named state, `draftUnreadable`, and the row is drawn from the published
 * version. Measured 2026-12-08 on a demo tenant: the list read draft-first with the throwing reader, and one such draft
 * answered a server error for the whole tab.
 */
import { isPublished } from '../blocks/block-model.ts';
import { readDocument, resolveEditorPage } from '../blocks/read.ts';
import { lapCim, type LapForras } from './jegyzek.ts';
import { lapAllapot } from './lap-allapot.ts';

/** The row source without its public URL (the page adds it from the site map). */
export type PageSource = Omit<LapForras, 'url'>;

/**
 * @param draftWaits whether the draft inventory lists a draft of this page in this language; only then is the draft read.
 */
export async function readPageSource(key: string, locale: string, now: Date, draftWaits: boolean): Promise<PageSource> {
  const published = await readDocument(key, locale);
  // a page that exists only as a draft is still listed and editable, so its title comes from the draft
  const editor = draftWaits ? await resolveEditorPage(key, locale) : null;
  return {
    kulcs: key,
    dok: published ?? editor?.page?.doc ?? null,
    elo: published !== null && isPublished(published, now),
    allapot: lapAllapot(published, now),
    draftVan: draftWaits,
    draftUnreadable: editor?.draftUnreadable ?? false,
  };
}

/** One row of the page picker, the list the agent view's overview shows (and the dead-end states under their message). */
export type PickerRow = { key: string; title: string | null; draftUnreadable: boolean };

/**
 * The picker's rows in key order. The title is the published page's in this language, or the draft's when the page
 * exists only as a draft, by the Tartalmak index's own rule; `null` when none can be read. Only a waiting draft is read,
 * and it carries that index's named state.
 */
export async function readPickerRows(keys: readonly string[], locale: string, draftWaits: (key: string) => boolean): Promise<PickerRow[]> {
  return Promise.all(
    [...keys].sort().map(async (key) => {
      // a title is only a name: a page that cannot be read is listed by its address, the list stays up
      const published = await readDocument(key, locale).catch(() => {
        console.warn(`[studio] WARNING the page ${key} cannot be read; the page picker lists it without its title`);
        return null;
      });
      const editor = draftWaits(key) ? await resolveEditorPage(key, locale) : null;
      return { key, title: lapCim(published ?? editor?.page?.doc ?? null), draftUnreadable: editor?.draftUnreadable ?? false };
    }),
  );
}
