/**
 * INDEXNOW — `kereshetoseg-mag` D3–D5. Tells Bing and the other IndexNow engines which public URLs changed, right
 * after the person publishes, instead of waiting for the next crawl.
 *
 * Prior art: the platform web repo's `scripts/indexnow.mjs` (a hand-run ping with a key file in `public/`). Its decisions are kept:
 * the key is not a secret (IndexNow proves ownership by fetching `https://<host>/<key>.txt`), every URL must be on the
 * host, and 200/202 mean accepted (202: the key is still being verified), 403 a key problem, 422 a URL off the host.
 *
 * What is new here:
 * - the key is DERIVED per tenant from a server secret both deployments hold and the canonical host (D3), so the
 *   Studio that pings and the Production site that serves the key file agree without a stored file;
 * - the ping NEVER fails the publish (principle 2: it only costs availability) — every outcome is a code.
 *
 * Pure apart from the injected `fetch`: `node --test` loads it. ⚠ Imports RELATIVE with extensions.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { siteEnv } from './site-env.ts';

export const INDEXNOW_VEGPONT = 'https://api.indexnow.org/indexnow';
/** The longest a ping may take; it runs after the response, so this bounds only the function's lifetime. */
export const INDEXNOW_IDOKORLAT_MS = 4000;
/** The key file's name, as the rewrite in `next.config.ts` matches it. */
export const KULCS_ALAK = /^[0-9a-f]{32}$/;

/**
 * The tenant's IndexNow key: 32 hex characters, or `null` without a secret. The secret is `STUDIO_TAR_WEBHOOK_SECRET`,
 * already required in every scope (`.env.example`, `@hatokor=mind`), so both deployments derive the same key.
 */
export function indexNowKulcs(titok: string | undefined, siteUrl: string): string | null {
  if (!titok || titok.trim() === '') return null;
  const host = new URL(siteUrl).host;
  return createHmac('sha256', titok).update(`indexnow-key:v1:${host}`).digest('hex').slice(0, 32);
}

/** The key route's answer (D4): the key for its own name, `null` (→ 404) for any other name or without a secret. */
export function kulcsFajl(kert: string, titok: string | undefined, siteUrl: string): string | null {
  const kulcs = indexNowKulcs(titok, siteUrl);
  if (kulcs === null || !KULCS_ALAK.test(kert)) return null;
  return timingSafeEqual(Buffer.from(kert), Buffer.from(kulcs)) ? kulcs : null;
}

export type IndexNowKihagyas = 'nincs-kulcs' | 'helyi' | 'demo' | 'epul' | 'nincs-url' | 'idegen-hoszt';

export type IndexNowEredmeny =
  | { readonly kuldve: false; readonly kod: IndexNowKihagyas }
  | { readonly kuldve: true; readonly status: number; readonly elfogadva: boolean; readonly urlSzam: number }
  | { readonly kuldve: true; readonly hiba: string; readonly urlSzam: number };

export type IndexNowBemenet = {
  readonly urlok: readonly string[];
  readonly siteUrl: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Demo-company mode: every response is `noindex`, so nothing is announced. */
  readonly demo: boolean;
  /** The site's state from `oldal.json`; only `elo` is announced. An unreadable store passes `epul` (fail closed). */
  readonly allapot: 'epul' | 'elo';
  readonly fetch?: typeof fetch;
  readonly idokorlatMs?: number;
};

/** Only a deployed Studio pings: a local `next dev` must never announce the tenant's real host. `SITE_ENV` on a VPS,
 * `VERCEL_ENV` on Vercel (`studio-vps-mode` D2). */
const telepitve = (env: IndexNowBemenet['env']): boolean => siteEnv(env) !== null;

/** Why nothing is sent, or `null` when the ping may go. The order is the cheapest question first. */
export function indexNowKihagyas(b: Omit<IndexNowBemenet, 'fetch' | 'idokorlatMs'>): IndexNowKihagyas | null {
  if (indexNowKulcs(b.env.STUDIO_TAR_WEBHOOK_SECRET, b.siteUrl) === null) return 'nincs-kulcs';
  if (!telepitve(b.env)) return 'helyi';
  if (b.demo) return 'demo';
  if (b.allapot !== 'elo') return 'epul';
  if (b.urlok.length === 0) return 'nincs-url';
  const host = new URL(b.siteUrl).host;
  if (b.urlok.some((u) => URL.canParse(u) === false || new URL(u).host !== host)) return 'idegen-hoszt';
  return null;
}

/**
 * THE PING. One POST with every URL; never throws. The log line carries the code, the HTTP status and the URL count —
 * never a URL, the key or a response body (principle 8).
 */
export async function indexNowPing(b: IndexNowBemenet): Promise<IndexNowEredmeny> {
  const kihagy = indexNowKihagyas(b);
  if (kihagy !== null) {
    console.info(`[indexnow] kihagyva: ${kihagy}`);
    return { kuldve: false, kod: kihagy };
  }
  const urlok = [...new Set(b.urlok)];
  const host = new URL(b.siteUrl).host;
  const key = indexNowKulcs(b.env.STUDIO_TAR_WEBHOOK_SECRET, b.siteUrl)!;
  const origin = new URL(b.siteUrl).origin;
  try {
    const v = await (b.fetch ?? fetch)(INDEXNOW_VEGPONT, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host, key, keyLocation: `${origin}/${key}.txt`, urlList: urlok }),
      signal: AbortSignal.timeout(b.idokorlatMs ?? INDEXNOW_IDOKORLAT_MS),
      cache: 'no-store',
    });
    const elfogadva = v.status === 200 || v.status === 202;
    if (elfogadva) console.info(`[indexnow] ping: HTTP ${v.status}, ${urlok.length} URL`);
    else console.warn(`[indexnow] WARNING ping: HTTP ${v.status}, ${urlok.length} URL`);
    return { kuldve: true, status: v.status, elfogadva, urlSzam: urlok.length };
  } catch (err) {
    const hiba = err instanceof Error ? err.name : 'hiba';
    console.warn(`[indexnow] WARNING hiba: ${hiba}, ${urlok.length} URL — a közzététel ettől nem változik`);
    return { kuldve: true, hiba, urlSzam: urlok.length };
  }
}
