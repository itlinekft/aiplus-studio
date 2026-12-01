/**
 * THE OPERATOR'S INDEXNOW REQUEST, AS THE STUDIO DECIDES IT — `kereshetoseg-uzem` D1.
 *
 * An operator publish (`scripts/operator/kozzetesz.ts`) runs outside Next, and the operator machine cannot
 * derive the tenant's IndexNow key (the webhook secret is a Vercel sensitive env, kept nowhere else). So, after the
 * push, the operator sends a signed `indexnow` request and the Studio, which holds the secret, runs its own ping.
 *
 * This is the route's decision without Next: verify the envelope (`indexNowKerdesEllenoriz`), build the URLs the way
 * the publish actions do, await the same ping, and answer its result as it is — codes and counts, nothing added. The
 * route (`src/app/api/studio/indexnow/route.ts`) injects the store-backed run and the URL builder.
 *
 * ⚠ Imports RELATIVE with extensions: `node --test` loads it.
 */
import type { IndexNowEredmeny } from './indexnow.ts';
import { indexNowKerdesEllenoriz, KerdesElutasitva, MAX_INDEXNOW_KERDES, type KonzolKulcsok } from './oldal/konzol-kerdes.ts';

export type IndexNowKeresFuggosegek = {
  /** The trusted console keys (`STUDIO_KONZOL_KULCSOK`), `null` without one usable key. */
  readonly kulcsok: KonzolKulcsok | null;
  readonly berloId: string;
  readonly most: Date;
  /** Slugs → public URLs on the canonical host (`nyilvanosUrlok`). */
  readonly urlok: (k: { readonly lapok: readonly string[]; readonly cikkek: readonly string[] }) => string[];
  /** The ping with the store's site state (`indexNowFuttat`); never throws. */
  readonly futtat: (urlok: readonly string[]) => Promise<IndexNowEredmeny>;
};

export type IndexNowKeresValasz = { readonly status: number; readonly body: Readonly<Record<string, unknown>> };

/** 503 without a console key · 401 unknown key or bad signature · 400 any other refusal · 200 the ping's result. */
export async function indexNowKeres(bajtok: Uint8Array, f: IndexNowKeresFuggosegek): Promise<IndexNowKeresValasz> {
  if (!f.kulcsok) {
    console.warn('[indexnow-keres] WARNING nincs megbízható konzol-kulcs — 503');
    return { status: 503, body: { hiba: 'nincs_kulcs' } };
  }
  if (bajtok.length > MAX_INDEXNOW_KERDES) return { status: 400, body: { hiba: 'boritek' } };
  let k;
  try {
    k = indexNowKerdesEllenoriz(bajtok, f.kulcsok, f.berloId, f.most);
  } catch (err) {
    if (!(err instanceof KerdesElutasitva)) throw err;
    console.warn(`[indexnow-keres] WARNING elutasítva: ${err.kod}`);
    return { status: err.kod === 'kulcs' || err.kod === 'alairas' ? 401 : 400, body: { hiba: err.kod } };
  }
  const e = await f.futtat(f.urlok(k));
  console.info(`[indexnow-keres] üzemeltetői kérés (kid ${k.kid}): ${k.lapok.length} lap, ${k.cikkek.length} cikk → ${e.kuldve ? ('status' in e ? `HTTP ${e.status}` : `hiba ${e.hiba}`) : `kihagyva ${e.kod}`}`);
  return { status: 200, body: e };
}
