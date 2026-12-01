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
import type { StudioHiba } from '../studio/api-valasz.ts';

/** ⚠ Ha semmilyen fejléc nincs, EGY közös vödörbe esik minden hívó — fail-closed. */
export const ISMERETLEN_KERO = 'ismeretlen' as const;

export function keroIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff !== null) {
    const elso = xff.split(',')[0]?.trim();
    if (elso !== undefined && elso !== '') return elso;
  }
  const valos = request.headers.get('x-real-ip')?.trim();
  if (valos !== undefined && valos !== '') return valos;
  // ⚠ NEM egyedi kulcsot generálunk. Egy véletlen kulcs minden kérésnek friss vödröt
  // adna, vagyis a fék pont a fejléc nélküli hívóra — a legvalószínűbb visszaélőre —
  // nem fogna. A közös vödör szigorúbb, és a szigorúbb itt a helyes.
  return ISMERETLEN_KERO;
}

/**
 * A korlát-válasz. **429**, `Retry-After`-rel, és D6-alakban.
 *
 * ⚠⚠ ELEGÁNS BUKÁS, nem stack trace: a spec kimondja, hogy belső részlet nem
 * szivároghat. A `Retry-After` azért kell, mert enélkül egy jóhiszemű kliens
 * azonnal újrapróbál, és a saját ablakát tartja nyitva.
 * ⚠ A törzs NEM mondja meg, hány kérés fogyott el ebből az IP-ből — az a számláló
 * állapotát árulná el, amiből a küszöb kitapogatható.
 */
export function ratakorlatValasz(config: ThrottleConfig): Response {
  const body: StudioHiba = {
    error: 'rate_limited',
    message: 'Túl sok kérés érkezett rövid idő alatt erről a címről.',
    nextStep:
      `Várj ${config.windowSeconds} másodpercet, és próbáld újra. A felület nyilvános és ` +
      'ingyenes, ezért van rajta fék — ha rendszeres, nagyobb forgalomra van szükséged, ' +
      'vedd fel a kapcsolatot az üzemeltetővel.',
  };
  return new Response(JSON.stringify(body), {
    status: 429,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'retry-after': String(config.windowSeconds),
    },
  });
}
