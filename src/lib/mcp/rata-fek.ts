/**
 * A NYILVÁNOS VÉGPONT RÁTA-FÉKÉNEK KÉT DARABJA — `studio-mcp-surface` 6.4.
 *
 * Maga a fék a `studio/login-throttle.ts` — KITERJESZTVE, nem újraírva (0.4). Itt csak
 * az van, ami a nyilvános HTTP-felülethez tartozik: kiből számolunk, és hogyan bukunk.
 *
 * ## ⚠⚠ A KÉRŐ IP-JE PROXY MÖGÜL — és miért NEM bízunk vakon a fejlécben
 *
 * A Vercel proxyja mögött a socket-cím a platformé, tehát az `x-forwarded-for` az
 * EGYETLEN forrás. ⚠ Ezt a fejlécet viszont a KLIENS is küldheti: közvetlenül elérhető
 * szerveren egy támadó kérésenként új értéket írna bele, és a fék soha nem fogna.
 *
 * A védelem NEM itt van, és ezt ki kell mondani, mert könnyű azt hinni, hogy itt kéne:
 * a Vercel a beérkező `x-forwarded-for`-t FELÜLÍRJA a valódi kliens-címmel. A modul
 * tehát a PLATFORMRA támaszkodik, és ez a támaszkodás a `describeThrottle` `platform`
 * módjának ugyanaz az elve. ⚠ Aki ezt a route-ot proxy NÉLKÜL teszi ki, annak a fék
 * nem véd — ott a `PUBLIC_MCP_THROTTLE=platform` és egy valódi WAF a helyes válasz.
 *
 * ⚠ Az ELSŐ elemet vesszük: az `x-forwarded-for` lánc `kliens, proxy1, proxy2` alakú.
 */
import type { ThrottleConfig } from '../studio/login-throttle.ts';

/** JSON-RPC 2.0 error envelope returned on HTTP 429 by the public MCP endpoint (`BH-2a`). */
export type PublicMcpRateLimitError = {
  readonly jsonrpc: '2.0';
  readonly id: null;
  readonly error: {
    readonly code: -32029;
    readonly message: string;
    readonly data: {
      readonly error: 'rate_limited';
      readonly retryAfterSeconds: number;
      readonly nextStep: string;
    };
  };
};

/** ⚠ Ha semmilyen fejléc nincs, EGY közös vödörbe esik minden hívó — fail-closed. */
export const ISMERETLEN_KERO = 'ismeretlen' as const;

/**
 * The brake's key for one address (`studio-auto-connect` 4.7, review sac-g4 MINOR-1). An IPv6 caller is given a whole
 * /64 and can send every request from a new address of it, so an IPv6 address is keyed by its /64
 * (`2001:db8:1:2::/64`); an IPv4-mapped one by its IPv4 address; IPv4 by the full address. A value that does not parse
 * is kept as it is, never replaced by a fresh key.
 */
export function throttleAddressKey(raw: string): string {
  let a = raw.trim().toLowerCase();
  if (a.startsWith('[')) {
    const end = a.indexOf(']');
    if (end > 0) a = a.slice(1, end);
  }
  if (!a.includes(':')) return a;
  const zone = a.indexOf('%');
  if (zone >= 0) a = a.slice(0, zone);
  const groups = ipv6Groups(a);
  if (groups === null) return raw.trim();
  // ::ffff:a.b.c.d is an IPv4 client seen through a dual-stack socket.
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return `${groups[6]! >> 8}.${groups[6]! & 0xff}.${groups[7]! >> 8}.${groups[7]! & 0xff}`;
  }
  return `${groups.slice(0, 4).map((g) => g.toString(16)).join(':')}::/64`;
}

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** The eight 16-bit groups of an IPv6 address (with `::` and an IPv4 tail), or `null`. */
function ipv6Groups(a: string): number[] | null {
  const halves = a.split('::');
  if (halves.length > 2) return null;
  const part = (s: string): number[] | null => {
    if (s === '') return [];
    const out: number[] = [];
    const pieces = s.split(':');
    for (let i = 0; i < pieces.length; i += 1) {
      const p = pieces[i]!;
      const v4 = i === pieces.length - 1 ? IPV4.exec(p) : null;
      if (v4 !== null) {
        const o = v4.slice(1).map(Number);
        if (o.some((n) => n > 255)) return null;
        out.push((o[0]! << 8) | o[1]!, (o[2]! << 8) | o[3]!);
      } else if (/^[0-9a-f]{1,4}$/.test(p)) {
        out.push(parseInt(p, 16));
      } else {
        return null;
      }
    }
    return out;
  };
  const head = part(halves[0]!);
  const tail = halves.length === 2 ? part(halves[1]!) : [];
  if (head === null || tail === null) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const fill = 8 - head.length - tail.length;
  if (fill < 1) return null;
  return [...head, ...new Array<number>(fill).fill(0), ...tail];
}

export function keroIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff !== null) {
    const elso = xff.split(',')[0]?.trim();
    if (elso !== undefined && elso !== '') return throttleAddressKey(elso);
  }
  const valos = request.headers.get('x-real-ip')?.trim();
  if (valos !== undefined && valos !== '') return throttleAddressKey(valos);
  // ⚠ NEM egyedi kulcsot generálunk. Egy véletlen kulcs minden kérésnek friss vödröt
  // adna, vagyis a fék pont a fejléc nélküli hívóra — a legvalószínűbb visszaélőre —
  // nem fogna. A közös vödör szigorúbb, és a szigorúbb itt a helyes.
  return ISMERETLEN_KERO;
}

/**
 * A korlát-válasz. **429**, `Retry-After`-rel, és JSON-RPC 2.0 hiba-borítékban (`BH-2a`).
 *
 * ⚠⚠ ELEGÁNS BUKÁS, nem stack trace: a spec kimondja, hogy belső részlet nem
 * szivároghat. A `Retry-After` azért kell, mert enélkül egy jóhiszemű kliens
 * azonnal újrapróbál, és a saját ablakát tartja nyitva.
 * ⚠ A törzs NEM mondja meg, hány kérés fogyott el ebből az IP-ből — az a számláló
 * állapotát árulná el, amiből a küszöb kitapogatható.
 */
export function ratakorlatValasz(config: ThrottleConfig): Response {
  const body: PublicMcpRateLimitError = {
    jsonrpc: '2.0',
    id: null,
    error: {
      code: -32029,
      message: 'Túl sok kérés érkezett rövid idő alatt erről a címről.',
      data: {
        error: 'rate_limited',
        retryAfterSeconds: config.windowSeconds,
        nextStep:
          `Várj ${config.windowSeconds} másodpercet, és próbáld újra. A felület nyilvános és ` +
          'ingyenes, ezért van rajta fék — ha rendszeres, nagyobb forgalomra van szükséged, ' +
          'vedd fel a kapcsolatot az üzemeltetővel.',
      },
    },
  };
  return new Response(JSON.stringify(body), {
    status: 429,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'retry-after': String(config.windowSeconds),
    },
  });
}
