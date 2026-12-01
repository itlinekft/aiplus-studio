/**
 * THE AI-READINESS CHECK CODES, ONE CLOSED LIST — `kereshetoseg-uzem` D3 (principle 12).
 *
 * Three readers share it: the scorer (`pontozas.ts`, its weight table `satisfies Record<AiKod, number>`, so a new
 * check fails `tsc` until it is named here), the Studio's `site-status` v2 answer (it emits only these codes) and the
 * ops console (it refuses any other code). A new check therefore reaches the console as a console update first.
 *
 * The `kereshetoseg` field of the v2 answer is defined here too, with its reader, so both sides check one shape.
 * Codes and numbers only: no finding, no page text (principle 8).
 *
 * ⚠ PURE and import-free: the ops console imports it from outside the core's build, and `node --test` loads it.
 */
export const AI_ELLENORZES_KODOK = [
  'seo-meta',
  'sitemap',
  'llms-txt',
  'nyelvi-par',
  'jsonld-szervezet',
  'jsonld-sameas',
  'jsonld-cikk',
  'tiszta-szoveg',
  'robots',
  'minta-gepi-felulet',
  'jsonld-ervenyes',
] as const;

export type AiKod = (typeof AI_ELLENORZES_KODOK)[number];

const KODOK: ReadonlySet<string> = new Set(AI_ELLENORZES_KODOK);

export const aiKod = (x: unknown): x is AiKod => typeof x === 'string' && KODOK.has(x);

/** Why there is no score in this answer: still computing on a cold instance, or the computation failed. */
export type KereshetosegHiany = 'szamol' | 'hiba';

/** The v2 answer's `kereshetoseg`: the score, when it was computed, the failing check codes — or why it is missing. */
export type KonzolKereshetoseg =
  | { readonly pont: number; readonly merve: string; readonly hibas: readonly AiKod[] }
  | { readonly nincs: KereshetosegHiany };

const objektum = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/**
 * The field as received, checked as a closed shape: exactly `{pont, merve, hibas}` (an integer 0–100, an ISO time,
 * known codes without repeats) or exactly `{nincs}`. Anything else is `null`, never a partial reading.
 */
export function kereshetosegOlvas(x: unknown): KonzolKereshetoseg | null {
  if (!objektum(x)) return null;
  const kulcsok = Object.keys(x).sort().join();
  if (kulcsok === 'nincs') return x.nincs === 'szamol' || x.nincs === 'hiba' ? { nincs: x.nincs } : null;
  if (kulcsok !== 'hibas,merve,pont') return null;
  const { pont, merve, hibas } = x;
  if (typeof pont !== 'number' || !Number.isInteger(pont) || pont < 0 || pont > 100) return null;
  if (typeof merve !== 'string' || Number.isNaN(Date.parse(merve))) return null;
  if (!Array.isArray(hibas) || !hibas.every(aiKod) || new Set(hibas).size !== hibas.length) return null;
  return { pont, merve, hibas: [...hibas] };
}
