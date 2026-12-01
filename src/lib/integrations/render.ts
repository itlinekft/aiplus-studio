/**
 * THE RENDER DECISIONS of the measurement — `port-integrations` D4. Pure, so the consent-relevant rules are tested
 * without rendering a component: the production gate, whether the bar is shown, and whether the bar needs its own
 * reopen control.
 *
 * ⚠ Imports RELATIVE with extensions: Node tests load it.
 */

export type EffectiveGa = { readonly id: string | null; readonly source: 'content' | 'tenant' };

/** The id handed to the browser: only on the production deploy (previews and localhost would pollute the property). */
export function measurementIdFor(ga: EffectiveGa, production: boolean): string | null {
  return production ? ga.id : null;
}

/** The bar exists only where the site measures (an effective id, on any deploy: a preview still records the choice). */
export function barShown(ga: EffectiveGa): boolean {
  return ga.id !== null;
}

/**
 * The bar renders its own „Süti-beállítások” only when GA comes from the content and the tenant file has none: the
 * tenant footer keys its button to the tenant file, so without this the visitor could not reopen the bar.
 */
export function ownReopen(ga: EffectiveGa, tenantGaId: string | null): boolean {
  return barShown(ga) && ga.source === 'content' && tenantGaId === null;
}
