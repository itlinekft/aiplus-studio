/**
 * The agent action bar's one primary action — `studio-agent-view-light` D5.
 *
 * The bar recommends exactly one next step, in this order:
 *   1. `ment` while there is unsaved work (and saving is offered): publishing would leave that work out;
 *   2. `kozzetesz` when there is a saved draft;
 *   3. `lathatova` when the page is `nem-el` or `utemezett` — the states where the bar offers Élesítés
 *      (`nincs-publikalt` has no Élesítés, so it falls through);
 *   4. `ment` when saving is offered;
 *   5. otherwise nothing is primary.
 */
import type { LapAllapot } from './lap-allapot';

export type ElsodlegesMuvelet = 'ment' | 'kozzetesz' | 'lathatova';

export function elsodlegesMuvelet(a: {
  mentetlen: boolean;
  draftVan: boolean;
  lapAllapot: LapAllapot;
  mentesVan: boolean;
}): ElsodlegesMuvelet | null {
  if (a.mentetlen && a.mentesVan) return 'ment';
  if (a.draftVan) return 'kozzetesz';
  if (a.lapAllapot === 'nem-el' || a.lapAllapot === 'utemezett') return 'lathatova';
  return a.mentesVan ? 'ment' : null;
}
