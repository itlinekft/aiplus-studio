/**
 * The agent view's theme — `studio-agent-view-light` D2.
 *
 * A per-browser layout preference: `vilagos` (the default) or `sotet`. The server reads it from a cookie, so the first
 * paint already carries the chosen theme. It holds nothing but one of the two words: no personal data, not a secret,
 * so not `httpOnly` (the switch writes it from the client).
 *
 * Unlike the mode cookie (`studio_mod`, a session cookie, because a mode belongs to one pane) the theme is a lasting
 * preference: `Max-Age` is one year, deliberately.
 */

export const STUDIO_TEMA_COOKIE = 'studio_tema';

export const STUDIO_TEMAK = ['vilagos', 'sotet'] as const;
export type StudioTema = (typeof STUDIO_TEMAK)[number];

export const ALAP_TEMA: StudioTema = 'vilagos';

/** One year, in seconds. */
export const TEMA_SUTI_MAX_AGE = 60 * 60 * 24 * 365;

/** The cookie's value to a theme; anything unknown or missing is the light default. */
export function feloldTema(nyers: string | null | undefined): StudioTema {
  const t = (nyers ?? '').trim();
  return (STUDIO_TEMAK as readonly string[]).includes(t) ? (t as StudioTema) : ALAP_TEMA;
}

/** The `document.cookie` line that stores a theme. */
export function temaSutiSor(tema: StudioTema): string {
  return `${STUDIO_TEMA_COOKIE}=${tema}; Path=/; SameSite=Lax; Max-Age=${TEMA_SUTI_MAX_AGE}`;
}

/** The other theme — the switch's target. */
export function masikTema(tema: StudioTema): StudioTema {
  return tema === 'vilagos' ? 'sotet' : 'vilagos';
}
