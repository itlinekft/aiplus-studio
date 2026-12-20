/**
 * `studio-pane-leftovers` 3.1 (SL-1): the pane's notice for a `?lap=` that names no page.
 *
 * It names the page by its address, never by its store key (`pages/index.hu.json`), and on a multi-locale site it also
 * names the language of the opened view. The page list that stands under the notice is the way out. Pure: no imports.
 */

/** The longest address printed in the notice; a longer `?lap=` is cut and ends with an ellipsis. */
export const MISSING_PAGE_PATH_MAX = 60;

export type MissingPageNotice = {
  key: 'studio.home.noSuchPage' | 'studio.home.noSuchPageInLocale';
  vars: { path: string; locale?: string };
};

export function missingPageNotice(path: string, locale: string, multiLocale: boolean): MissingPageNotice {
  const shown = path.length > MISSING_PAGE_PATH_MAX ? `${path.slice(0, MISSING_PAGE_PATH_MAX)}…` : path;
  return multiLocale
    ? { key: 'studio.home.noSuchPageInLocale', vars: { path: shown, locale } }
    : { key: 'studio.home.noSuchPage', vars: { path: shown } };
}
