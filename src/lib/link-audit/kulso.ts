/**
 * A KÜLSŐ LINK-ELLENŐRZÉS — szerver-oldalon, a kérés-úton KÍVÜL (`port-audits` 1.3).
 *
 * A referencia-Studio `kulso.ts`-ének logikája. Csak kifejezett futás hívja: a Studio MCP
 * `audit_links` `kulso: true`-val (egy hatókör, ≤ 20 URL). SOHA nem egy látogatói lap kiszolgálása
 * közben, és SOHA nem egy commit-kapuban — a külső válasz se nem determinisztikus, se nem a miénk.
 *
 * A SZABÁLYOK, indokkal:
 *   · HEAD 8 s időkorláttal; ha a HEAD-et ELUTASÍTJÁK (400 / 403 / 405 / 501 — szerverek és bot-falak,
 *     amik nem tudják vagy nem engedik), egy GET `Range: bytes=0-0`-val, a törzset eldobva.
 *   · Az átirányítást KÉZZEL követjük (`redirect: "manual"`), legfeljebb 5 ugrásig, és a host-őr
 *     MINDEN ugráson fut — egy automatikus követés egy nyilvános URL-ről belső címre (pl. a felhő
 *     metaadat-végpontjára) pattintana minket az ellenőrzés UTÁN.
 *   · A VÉGSŐ státuszt adjuk vissza; az átirányítás külön is látszik (`atiranyitasok`).
 *   · Párhuzamosság 4; folyamaton belüli 24 órás gyorsítótár URL-enként.
 * A host-őr két rétegű: `tiltottHost` a leírt hosztot nézi, és élesben a kérés `kulso-dns.ts`
 * `guardedFetch`-én megy, ami a FELOLDOTT címeket is ellenőrzi, és a socket pontosan az ellenőrzött címre
 * kapcsolódik (egy nyilvános név, ami belső címre old fel, eddig átment). Amit a hívó visszakap, az
 * státuszkód, soha nem törzs.
 *
 * ⚠ HAMIS POZITÍV VÁRHATÓ (letiltott HEAD, bot-fal, rate limit): az eredmény a státuszt mondja, és
 * nem dönt.
 */

import { isIP } from 'node:net';

import { BLOCKED_ADDRESS_CODE, blockedAddress, guardedFetch } from './kulso-dns.ts';

/**
 * Audit: a network failure is reported as a code from a closed set, never the socket's message (which names
 * the resolved address and the server's local bind, and would separate refused from unreachable for a port scan).
 */
const NETWORK_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH', 'EPIPE', 'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'ERR_TLS_CERT_ALTNAME_INVALID']);
function networkErrorCode(h: unknown): string {
  const own = (h as { code?: unknown } | null)?.code;
  const cause = (h as { cause?: { code?: unknown } } | null)?.cause?.code;
  for (const c of [own, cause]) if (typeof c === 'string' && NETWORK_CODES.has(c)) return c;
  return 'network error';
}

export type KulsoAllapot =
  /** végső státusz < 400 */
  | 'ok'
  /** végső státusz ≥ 400 */
  | 'hiba'
  /** az URL maga vagy egy átirányítás belső (tiltott) hosztra mutat */
  | 'blokkolt-host'
  | 'idotullepes'
  | 'halozati-hiba'
  | 'tul-sok-atiranyitas'
  | 'rossz-url';

export type KulsoEredmeny = {
  readonly url: string;
  readonly allapot: KulsoAllapot;
  /** A VÉGSŐ HTTP-státusz (`null`, ha nem jött válasz). */
  readonly status: number | null;
  readonly vegsoUrl: string;
  /** Minden ugrás: a státusza és hova küldött. */
  readonly atiranyitasok: { status: number; hova: string }[];
  readonly modszer: 'HEAD' | 'GET-range';
  readonly ellenorizve: string;
  readonly gyorsitotarbol?: boolean;
  readonly hiba?: string;
};

export type KulsoOpciok = {
  readonly idokorlatMs?: number;
  readonly maxUgras?: number;
  readonly konkurencia?: number;
  /** Tesztvarrat: a csonk-szerver fetch-e. Élesben a globális `fetch`. */
  readonly fetchImpl?: typeof fetch;
  readonly blokkolt?: (hostname: string) => boolean;
  /** `false` = a folyamaton belüli gyorsítótárat se nem olvassa, se nem írja. */
  readonly gyorsitotar?: boolean;
  readonly most?: () => Date;
};

export const KULSO_IDOKORLAT_MS = 8_000;
export const KULSO_MAX_UGRAS = 5;
export const KULSO_KONKURENCIA = 4;
export const KULSO_CACHE_MS = 24 * 60 * 60 * 1000;
/** Egy hívás legfeljebb ennyi különböző URL-t ellenőriz. */
export const KULSO_MAX_URL = 20;
const HEAD_ELUTASITVA = new Set([400, 403, 405, 501]);
const UA = 'Studio-link-ellenor/1.0';
const CIMKE = '[link-audit.kulso]';

const cache = new Map<string, KulsoEredmeny>();

let guarded: typeof fetch | null = null;
/** The production requester: every connection goes to an address `kulso-dns.ts` checked. */
function productionFetch(): typeof fetch {
  guarded ??= guardedFetch();
  return guarded;
}

/**
 * A hosztok, amikre kimenő kérés nem mehet: a szerver hálózati helyzetéből szólnánk, és enélkül egy
 * külső link a telepítés belső hálózatának szondája volna. A leírt hosztot nézi (egy IP-literált a `blockedAddress`), a feloldott címet a `kulso-dns.ts`.
 */
export function tiltottHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  // Audit: one address-class list — an IP literal is judged by `blockedAddress`
  if (isIP(h) !== 0) return blockedAddress(h);
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local')) return true;
  if (h === '::1' || h === '::' || h === '0.0.0.0') return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true; // link-local / felhő metaadat
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  }
  if (h.includes(':') && (h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80') || h.startsWith('::ffff:'))) return true;
  return false;
}

async function kerdez(
  url: URL,
  modszer: 'HEAD' | 'GET-range',
  o: { idokorlatMs: number; fetchImpl: typeof fetch },
): Promise<Response> {
  const res = await o.fetchImpl(url, {
    method: modszer === 'HEAD' ? 'HEAD' : 'GET',
    redirect: 'manual',
    headers: { 'user-agent': UA, ...(modszer === 'GET-range' ? { range: 'bytes=0-0' } : {}) },
    signal: AbortSignal.timeout(o.idokorlatMs),
  });
  // A törzset sosem olvassuk: csak a státuszt jelentjük.
  await res.body?.cancel().catch(() => undefined);
  return res;
}

export async function ellenorizKulsoUrl(nyers: string, opciok: KulsoOpciok = {}): Promise<KulsoEredmeny> {
  const o = {
    idokorlatMs: opciok.idokorlatMs ?? KULSO_IDOKORLAT_MS,
    maxUgras: opciok.maxUgras ?? KULSO_MAX_UGRAS,
    fetchImpl: opciok.fetchImpl ?? productionFetch(),
    blokkolt: opciok.blokkolt ?? tiltottHost,
  };
  const ido = (opciok.most?.() ?? new Date()).toISOString();
  const atiranyitasok: { status: number; hova: string }[] = [];
  const eredmeny = (
    allapot: KulsoAllapot,
    status: number | null,
    vegsoUrl: string,
    modszer: KulsoEredmeny['modszer'],
    hiba?: string,
  ): KulsoEredmeny => ({ url: nyers, allapot, status, vegsoUrl, atiranyitasok, modszer, ellenorizve: ido, ...(hiba ? { hiba } : {}) });

  let url: URL;
  try {
    url = new URL(nyers);
  } catch {
    return eredmeny('rossz-url', null, nyers, 'HEAD', 'nem értelmezhető URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return eredmeny('rossz-url', null, nyers, 'HEAD', `protokoll: ${url.protocol}`);

  for (let ugras = 0; ; ugras++) {
    if (o.blokkolt(url.hostname)) return eredmeny('blokkolt-host', null, url.href, 'HEAD', url.hostname);
    let modszer: KulsoEredmeny['modszer'] = 'HEAD';
    let res: Response;
    try {
      res = await kerdez(url, 'HEAD', o);
      if (HEAD_ELUTASITVA.has(res.status)) {
        modszer = 'GET-range';
        res = await kerdez(url, 'GET-range', o);
      }
    } catch (h) {
      // The resolved address is not public — the same answer as a blocked literal host
      if ((h as { code?: unknown } | null)?.code === BLOCKED_ADDRESS_CODE) return eredmeny('blokkolt-host', null, url.href, modszer, url.hostname);
      const nev = h instanceof Error ? h.name : '';
      return nev === 'TimeoutError' || nev === 'AbortError'
        ? eredmeny('idotullepes', null, url.href, modszer, `> ${o.idokorlatMs} ms`)
        : eredmeny('halozati-hiba', null, url.href, modszer, networkErrorCode(h));
    }
    const hova = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && hova) {
      let kov: URL;
      try {
        kov = new URL(hova, url);
      } catch {
        return eredmeny('rossz-url', res.status, url.href, modszer, `hibás Location: ${hova}`);
      }
      atiranyitasok.push({ status: res.status, hova: kov.href });
      if (ugras + 1 > o.maxUgras) return eredmeny('tul-sok-atiranyitas', res.status, kov.href, modszer, `> ${o.maxUgras} ugrás`);
      url = kov;
      continue;
    }
    return eredmeny(res.status < 400 ? 'ok' : 'hiba', res.status, url.href, modszer);
  }
}

/** Különböző URL-ek, legfeljebb `konkurencia` egyszerre, elöl a 24 órás gyorsítótár. */
export async function ellenorizKulsoUrlokat(urlok: readonly string[], opciok: KulsoOpciok = {}): Promise<KulsoEredmeny[]> {
  const kulonbozo = [...new Set(urlok)];
  const ki = new Map<string, KulsoEredmeny>();
  const most = () => (opciok.most?.() ?? new Date()).getTime();
  const sor = kulonbozo.filter((u) => {
    if (opciok.gyorsitotar === false) return true;
    const c = cache.get(u);
    if (c && most() - Date.parse(c.ellenorizve) < KULSO_CACHE_MS) {
      ki.set(u, { ...c, gyorsitotarbol: true });
      return false;
    }
    return true;
  });
  let i = 0;
  const munkas = async () => {
    while (i < sor.length) {
      const u = sor[i++];
      const e = await ellenorizKulsoUrl(u, opciok);
      if (opciok.gyorsitotar !== false) cache.set(u, e);
      ki.set(u, e);
    }
  };
  await Promise.all(Array.from({ length: Math.min(opciok.konkurencia ?? KULSO_KONKURENCIA, sor.length) }, munkas));
  const hibas = [...ki.values()].filter((e) => e.allapot !== 'ok').length;
  console.info(`${CIMKE} ${kulonbozo.length} URL, ${sor.length} lekérve, ${kulonbozo.length - sor.length} gyorsítótárból, ${hibas} nem ok`);
  return kulonbozo.map((u) => ki.get(u)!);
}

/** Tesztvarrat: a folyamaton belüli gyorsítótár ürítése. */
export function _uritsdKulsoCache(): void {
  cache.clear();
}
