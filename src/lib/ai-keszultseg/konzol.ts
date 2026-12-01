/**
 * THE SCORE IN THE CONSOLE'S STATUS ANSWER — `kereshetoseg-uzem` D4.
 *
 * The console's list asks every tenant on each render, with a 4-second timeout; a score costs a full store read, and
 * on a hosted Studio that is one GitHub call per document on a cold instance. So the score is cached per instance:
 * - keyed by the store head oid, at most `MAX_KOR_MS` old (visibility also depends on the clock, `publishAt`);
 * - single-flight: concurrent queries share one computation;
 * - the query waits at most `KERET_MS`; a computation not done by then answers the previous result (its `merve` says
 *   how old) or `{nincs: "szamol"}`, and keeps running — the caller hands `folytat` to `after()`.
 * A failure answers `{nincs: "hiba"}` with one WARNING naming the error, never the status answer's failure.
 *
 * Only codes and numbers leave here (principle 8): the failing codes filtered to the closed list, the score, the time.
 *
 * ⚠ Imports RELATIVE with extensions, and the computation is injected: `node --test` loads it without Next.
 */
import { aiKod, type AiKod, type KonzolKereshetoseg } from './kodok.ts';
import type { AiEredmeny } from './pontozas.ts';

export const MAX_KOR_MS = 15 * 60 * 1000;
export const KERET_MS = 1500;
const CIMKE = '[ai-keszultseg.konzol]';

type Merve = { readonly kulcs: string; readonly at: number; readonly ertek: Extract<KonzolKereshetoseg, { pont: number }> };

export type KonzolKereshetosegFuggosegek = {
  /** The store head's oid: the cache key. */
  readonly fej: () => Promise<string>;
  /** The full computation (`aiKeszultsegMeres` on the server). */
  readonly szamol: () => Promise<AiEredmeny>;
  readonly most?: () => number;
  readonly keretMs?: number;
};

export type KonzolKereshetosegEredmeny = {
  readonly kereshetoseg: KonzolKereshetoseg;
  /** The computation still running, for `after()`; `null` when nothing is left to finish. */
  readonly folytat: Promise<void> | null;
};

/** The cache's state; one per process. `ujAllapot()` gives a test its own. */
export type KonzolKereshetosegAllapot = { utolso: Merve | null; futo: { kulcs: string; ig: Promise<Merve | null> } | null };

export const ujAllapot = (): KonzolKereshetosegAllapot => ({ utolso: null, futo: null });
const FOLYAMAT = ujAllapot();

/** The wire value of one result: the applicable checks that failed, as known codes, in the scorer's order. */
export function kereshetosegErtek(e: AiEredmeny, merve: Date): Extract<KonzolKereshetoseg, { pont: number }> {
  const hibas = e.checks.filter((c) => c.applicable && !c.passed).map((c) => c.code).filter(aiKod) as AiKod[];
  return { pont: e.score, merve: merve.toISOString(), hibas };
}

const varj = (ms: number) => new Promise<'lejart'>((r) => setTimeout(() => r('lejart'), ms).unref?.());

export async function konzolKereshetoseg(f: KonzolKereshetosegFuggosegek, a: KonzolKereshetosegAllapot = FOLYAMAT): Promise<KonzolKereshetosegEredmeny> {
  const most = f.most ?? Date.now;
  let kulcs: string;
  try {
    kulcs = await f.fej();
  } catch (err) {
    console.warn(`${CIMKE} WARNING a tár feje nem olvasható (${err instanceof Error ? err.name : 'hiba'}) — nincs pontszám`);
    return { kereshetoseg: { nincs: 'hiba' }, folytat: null };
  }
  const u = a.utolso;
  if (u && u.kulcs === kulcs && most() - u.at < MAX_KOR_MS) return { kereshetoseg: u.ertek, folytat: null };

  if (!a.futo || a.futo.kulcs !== kulcs) {
    const kezd = most();
    const ig = f
      .szamol()
      .then((e): Merve => {
        const m = { kulcs, at: most(), ertek: kereshetosegErtek(e, new Date(most())) };
        a.utolso = m;
        console.info(`${CIMKE} pontszám ${m.ertek.pont}, ${m.ertek.hibas.length} hibás ellenőrzés, ${most() - kezd} ms`);
        return m;
      })
      .catch((err: unknown) => {
        console.warn(`${CIMKE} WARNING a pontszám nem számolható (${err instanceof Error ? err.name : 'hiba'}), ${most() - kezd} ms`);
        return null;
      })
      .finally(() => {
        if (a.futo?.ig === ig) a.futo = null;
      });
    a.futo = { kulcs, ig };
  }
  const futo = a.futo;
  const kesz = await Promise.race([futo.ig, varj(f.keretMs ?? KERET_MS)]);
  if (kesz === 'lejart') {
    console.info(`${CIMKE} a számolás tovább tart ${f.keretMs ?? KERET_MS} ms-nál — ${u ? 'az előző pontszám megy' : 'számol'}`);
    return { kereshetoseg: u ? u.ertek : { nincs: 'szamol' }, folytat: futo.ig.then(() => undefined) };
  }
  return { kereshetoseg: kesz ? kesz.ertek : { nincs: 'hiba' }, folytat: null };
}
