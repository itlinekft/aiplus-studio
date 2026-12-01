/**
 * THE CONSOLE'S SIGNED STATUS QUERY — `first-run-in-desktop` 6.1, design D6/D6a (decided A, 2026-10-28).
 *
 * The ops console asks each tenant's Studio for three values (`allapot`, `elesitve`, `elsoKapcsolat`) and holds no
 * content-repo access (chain review W1). The console signs; the Studio verifies with the public keys in its env,
 * `STUDIO_KONZOL_KULCSOK` = `{"<kid>": "<32-byte Ed25519 public key, base64url>"}`, which the provisioner sets.
 *
 * The envelope is the portal → console one (`portal-signup-handoff` D1, `services/provisioner/src/kezfogas.ts`):
 * `{kid, payload, sig}`, Ed25519 over the payload's exact bytes, base64url. The payload is closed:
 * `{type: "site-status", v: 1 | 2, berloId, issuedAt}`, ±5 minutes; it has no side effect, so the window is the whole
 * replay guard. v2 (`kereshetoseg-uzem` D3) adds the AI-readiness score to the answer; a v1 query keeps the v1 answer.
 * The same envelope carries the operator's `indexnow` request (D1): its only effect is a repeat of a public
 * announcement of the tenant's own URLs, so the window is its replay guard too. The core cannot import the provisioner, so the verifier is written here once more, against the same
 * vectors (`konzol-kerdes.test.ts`).
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { createPublicKey, sign, verify, type KeyObject } from 'node:crypto';

import type { KonzolKereshetoseg } from '../ai-keszultseg/kodok.ts';
import type { OldalAllapot } from './allapot.ts';

export const KONZOL_KULCSOK_ENV = 'STUDIO_KONZOL_KULCSOK';
export const KERDES_TIPUS = 'site-status';
export const MAX_KERDES = 4 * 1024;
const KOR_MS = 5 * 60 * 1000;

const KID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const B64URL = /^[A-Za-z0-9_-]+$/;
const BERLO_ID = /^[a-z][a-z0-9-]{1,39}$/;
// The DER prefix of an Ed25519 SubjectPublicKeyInfo; the raw 32-byte key follows it.
const SPKI_ELOTAG = Buffer.from('302a300506032b6570032100', 'hex');

export type KonzolKulcsok = Readonly<Record<string, Uint8Array>>;

/** Why a query was refused. `kulcs` and `alairas` answer 401; the rest 400. Never echoes the request. */
export class KerdesElutasitva extends Error {
  readonly kod: 'boritek' | 'kulcs' | 'alairas' | 'payload' | 'ido' | 'berlo';
  constructor(kod: KerdesElutasitva['kod'], uzenet: string) {
    super(uzenet);
    this.name = 'KerdesElutasitva';
    this.kod = kod;
  }
}

/** The trusted keys, or `null` when the env holds none (the route then answers 503 and names the variable). */
export function konzolKulcsok(env: Readonly<Record<string, string | undefined>>): KonzolKulcsok | null {
  const nyers = env.STUDIO_KONZOL_KULCSOK;
  if (!nyers) return null;
  let o: unknown;
  try {
    o = JSON.parse(nyers);
  } catch {
    console.warn(`[konzol-kerdes] WARNING ${KONZOL_KULCSOK_ENV} nem JSON — a konzol állapot-kérdése 503-at kap`);
    return null;
  }
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return null;
  const ki: Record<string, Uint8Array> = {};
  for (const [kid, k] of Object.entries(o)) {
    const b = typeof k === 'string' && B64URL.test(k) ? new Uint8Array(Buffer.from(k, 'base64url')) : null;
    if (!KID.test(kid) || !b || b.length !== 32) {
      console.warn(`[konzol-kerdes] WARNING ${KONZOL_KULCSOK_ENV}: hibás bejegyzés (kid ${KID.test(kid) ? kid : '?'}) — kihagyva`);
      continue;
    }
    ki[kid] = b;
  }
  return Object.keys(ki).length ? ki : null;
}

const objektum = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function json(b: Uint8Array, kod: 'boritek' | 'payload'): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b));
  } catch {
    throw new KerdesElutasitva(kod, kod === 'boritek' ? 'a boríték nem JSON' : 'a payload nem JSON');
  }
}

/**
 * The envelope and its signature, shared by both payloads (`kereshetoseg-uzem` D1): returns the signing kid and the
 * payload's parsed object, or throws. The payload's own shape is the caller's to check.
 */
function boritekEllenoriz(bajtok: Uint8Array, kulcsok: KonzolKulcsok, max: number): { readonly kid: string; readonly p: Record<string, unknown> } {
  if (bajtok.length > max) throw new KerdesElutasitva('boritek', `a boríték túl nagy (${bajtok.length} bájt)`);
  const b = json(bajtok, 'boritek');
  if (!objektum(b) || Object.keys(b).sort().join() !== 'kid,payload,sig') throw new KerdesElutasitva('boritek', 'a boríték mezői nem {kid, payload, sig}');
  const { kid, payload, sig } = b;
  if (typeof kid !== 'string' || !KID.test(kid) || typeof payload !== 'string' || typeof sig !== 'string' || !B64URL.test(payload) || !B64URL.test(sig)) {
    throw new KerdesElutasitva('boritek', 'a boríték mezői hibás alakúak');
  }
  const kulcs = Object.hasOwn(kulcsok, kid) ? kulcsok[kid] : undefined;
  if (!kulcs) throw new KerdesElutasitva('kulcs', `ismeretlen kulcs: ${kid}`);
  const nyers = new Uint8Array(Buffer.from(payload, 'base64url'));
  const alairas = Buffer.from(sig, 'base64url');
  let jo = false;
  try {
    jo = alairas.length === 64 && verify(null, nyers, createPublicKey({ key: Buffer.concat([SPKI_ELOTAG, kulcs]), format: 'der', type: 'spki' }), alairas);
  } catch {
    jo = false;
  }
  if (!jo) throw new KerdesElutasitva('alairas', `hibás aláírás (kid ${kid})`);
  const p = json(nyers, 'payload');
  if (!objektum(p)) throw new KerdesElutasitva('payload', 'a payload nem objektum');
  return { kid, p };
}

/** The common tail of both payloads: a valid tenant id that is this tenant's, issued within five minutes. */
function berloEsIdo(p: Record<string, unknown>, berloId: string, most: Date): void {
  if (typeof p.berloId !== 'string' || !BERLO_ID.test(p.berloId)) throw new KerdesElutasitva('payload', 'érvénytelen bérlő-azonosító');
  if (p.berloId !== berloId) throw new KerdesElutasitva('berlo', 'a kérdés másik bérlőnek szól');
  const kiadva = typeof p.issuedAt === 'string' ? Date.parse(p.issuedAt) : NaN;
  if (Number.isNaN(kiadva) || Math.abs(most.getTime() - kiadva) > KOR_MS) throw new KerdesElutasitva('ido', 'a kérdés ideje kívül esik az 5 percen');
}

/** The status query's versions: v1 (`first-run-in-desktop`), v2 with the AI-readiness score (`kereshetoseg-uzem` D3). */
export type KerdesVerzio = 1 | 2;

/**
 * Verifies a `site-status` query; returns the signing kid and the version asked. `berloId` is this tenant's id. An
 * `indexnow` payload is refused here, as any other type is.
 */
export function kerdesEllenoriz(bajtok: Uint8Array, kulcsok: KonzolKulcsok, berloId: string, most: Date): { readonly kid: string; readonly v: KerdesVerzio } {
  const { kid, p } = boritekEllenoriz(bajtok, kulcsok, MAX_KERDES);
  if (Object.keys(p).sort().join() !== 'berloId,issuedAt,type,v') throw new KerdesElutasitva('payload', 'a payload mezői nem {type, v, berloId, issuedAt}');
  if (p.type !== KERDES_TIPUS || (p.v !== 1 && p.v !== 2)) throw new KerdesElutasitva('payload', `nem ${KERDES_TIPUS} v1 vagy v2`);
  berloEsIdo(p, berloId, most);
  return { kid, v: p.v };
}

/* ── INDEXNOW: the operator's request to announce an operator publish (`kereshetoseg-uzem` D1) ─────────────────── */

export const INDEXNOW_TIPUS = 'indexnow';
/** Up to 50 slugs of each kind fit; the status route keeps its 4 KiB. */
export const MAX_INDEXNOW_KERDES = 16 * 1024;
export const MAX_INDEXNOW_TETEL = 50;
/** A page's store path (`landing`, `szolgaltatasok/kert`): the path guard's form, a little deeper for older pages. */
export const LAP_UT = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*){0,4}$/;
/** An article slug: the article store's own pattern (`cikk-mentes.ts`). */
export const CIKK_SZLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type IndexNowKerdes = { readonly kid: string; readonly lapok: readonly string[]; readonly cikkek: readonly string[] };

const lista = (x: unknown, minta: RegExp, mezo: string): string[] => {
  if (!Array.isArray(x) || x.length > MAX_INDEXNOW_TETEL || !x.every((e) => typeof e === 'string' && e.length <= 200 && minta.test(e))) {
    throw new KerdesElutasitva('payload', `a(z) ${mezo} legfeljebb ${MAX_INDEXNOW_TETEL} érvényes azonosító lehet`);
  }
  return [...new Set(x as string[])];
};

/**
 * Verifies an `indexnow` request: `{type: "indexnow", v: 1, berloId, issuedAt, lapok, cikkek}`, closed. The slugs
 * are store identifiers, never URLs: the Studio builds the URLs itself, as its publish actions do.
 */
export function indexNowKerdesEllenoriz(bajtok: Uint8Array, kulcsok: KonzolKulcsok, berloId: string, most: Date): IndexNowKerdes {
  const { kid, p } = boritekEllenoriz(bajtok, kulcsok, MAX_INDEXNOW_KERDES);
  if (Object.keys(p).sort().join() !== 'berloId,cikkek,issuedAt,lapok,type,v') {
    throw new KerdesElutasitva('payload', 'a payload mezői nem {type, v, berloId, issuedAt, lapok, cikkek}');
  }
  if (p.type !== INDEXNOW_TIPUS || p.v !== 1) throw new KerdesElutasitva('payload', `nem ${INDEXNOW_TIPUS} v1`);
  const lapok = lista(p.lapok, LAP_UT, 'lapok');
  const cikkek = lista(p.cikkek, CIKK_SZLUG, 'cikkek');
  if (lapok.length + cikkek.length === 0) throw new KerdesElutasitva('payload', 'nincs bejelentendő lap vagy cikk');
  berloEsIdo(p, berloId, most);
  return { kid, lapok, cikkek };
}

/**
 * Signs a payload into the envelope (`{kid, payload, sig}`, Ed25519 over the payload's exact bytes). The operator
 * step uses it; the console has its own signer for the status query, verified against this file's checks.
 */
export function boritekAlair(payload: Readonly<Record<string, unknown>>, kid: string, kulcs: KeyObject): string {
  const p = Buffer.from(JSON.stringify(payload));
  return JSON.stringify({ kid, payload: p.toString('base64url'), sig: sign(null, p, kulcs).toString('base64url') });
}

/** The answer: exactly these three values (a closed shape, principle 12). */
export type KonzolValasz = { readonly allapot: 'epul' | 'elo'; readonly elesitve: string | null; readonly elsoKapcsolat: string | null };

export function konzolValasz(o: OldalAllapot): KonzolValasz {
  return { allapot: o.allapot, elesitve: o.elesitve ?? null, elsoKapcsolat: o.elsoKapcsolat ?? null };
}

/** The v2 answer (`kereshetoseg-uzem` D3): the v1 values, the version, and the score — exactly these keys. */
export type KonzolValaszV2 = KonzolValasz & { readonly v: 2; readonly kereshetoseg: KonzolKereshetoseg };

export function konzolValaszV2(o: OldalAllapot, kereshetoseg: KonzolKereshetoseg): KonzolValaszV2 {
  return { v: 2, ...konzolValasz(o), kereshetoseg };
}
