/**
 * A STUDIO API ELUTASÍTÁSAI — `studio-mcp-surface` 1.2, és az 5.3 alapja.
 *
 * ## ⚠⚠ A 401 és a 403 NEM mosódik össze — és itt a referencia MÁST csinál
 *
 * A referencia `withMcpAuth`-ot használ, és a képesség-hiányt a `verifyToken`-ben intézi:
 *
 *     if (!can(titokAlany, "content.write")) return undefined;
 *
 * A `verifyToken` `undefined`-je viszont a könyvtárban **401**-gyé válik. Vagyis ott egy
 * AZONOSÍTOTT szerkesztő, akinek nincs joga, ugyanazt a választ kapja, mint egy ismeretlen
 * hívó. A mi 1.2-nk ezt kifejezetten tiltja: *„401 = nincs alany, 403 = alany képesség
 * nélkül"*.
 *
 * A különbség nem formaság. A 401 azt mondja a kliensnek: *szerezz hitelesítést* — és egy
 * MCP-konnektor erre el is INDÍTJA az OAuth-táncot. Ha egy jogosulatlan szerkesztő kap
 * 401-et, a kliens újra meg újra bejelentkezteti, és minden kör ugyanoda ér. A 403 ezzel
 * szemben azt mondja: *a belépés rendben, a JOG hiányzik* — ez üzemeltetői kérdés, nem
 * bejelentkezési.
 *
 * Ezért NEM a `withMcpAuth` dönti el nálunk a jogot, hanem a `requireStudioGate`, a route
 * saját kezében — és ez a modul fordítja a két hibát két külön válasszá.
 *
 * ## A `WWW-Authenticate` fejléc, és miért csak a 401-en
 *
 * Ez a fejléc az, amitől egy konnektor OAuth-ba kezd a „nem sikerült" helyett. A 403-on
 * NINCS rajta, szándékosan: ott nem a hitelesítés hiányzik.
 */
import { MissingCapabilityError } from './authz.ts';
import { AUTH_REFUSALS, UnauthenticatedError } from './api-auth.ts';
import { mcpNext } from './mcp-copy.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import type { API_HIBA_KODOK } from './error-codes.ts';

/** Az RFC 9728 szerinti felfedezési út — a `protectedResourceHandler` szolgálja ki. */
export const PROTECTED_RESOURCE_PATH = '/.well-known/oauth-protected-resource';

export type StudioHiba = {
  /** Gépi kód. ⚠ Durva szemcsézetű — a részletes ok a NAPLÓBA való, nem a válaszba. Registered in `error-codes.ts`. */
  readonly error: (typeof API_HIBA_KODOK)[number];
  /** Ember-olvasható mondat. */
  readonly message: string;
  /** ⚠ 5.3: MINDEN elutasítás megnevezi a kilábalást. */
  readonly nextStep: string;
};

function valasz(status: number, body: StudioHiba, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}

/**
 * 401 — nincs alany.
 *
 * `resourceMetadataUrl`: a felfedezési URL, amit a konnektor követni fog. ⚠ Ha nincs
 * megadva, a fejléc CSAK `Bearer` — a kliens tudja, hogy tokent kér, de nem tudja, hol
 * szerezze. Ez működő, de rosszabb állapot, és ezért van külön megnevezve.
 */
export function hitelesitetlenValasz(resourceMetadataUrl?: string, lang?: CopyLang): Response {
  const challenge =
    resourceMetadataUrl === undefined
      ? 'Bearer'
      : `Bearer resource_metadata="${resourceMetadataUrl}"`;
  return valasz(
    401,
    {
      error: 'unauthenticated',
      message: resolveCopy('studio.apiResponse.unauthenticated', null, lang),
      nextStep: mcpNext('api.unauthenticated', { path: PROTECTED_RESOURCE_PATH }),
    },
    { 'www-authenticate': challenge },
  );
}

/**
 * 403 — van alany, nincs képessége.
 *
 * ⚠ A hiányzó KÉPESSÉG nevét megmondjuk. Ez nem szivárgás: a hívó már azonosított, és a
 * jog neve az egyetlen információ, amivel az üzemeltetőjéhez fordulhat. Az 5.4 elve —
 * ahol a szerver ismeri a sikerhez vezető értéket, az elutasítás VIGYE.
 */
export function jogosulatlanValasz(capability: string, lang?: CopyLang): Response {
  return valasz(403, {
    error: 'missing_capability',
    message: resolveCopy('studio.apiResponse.missingCapability', { capability }, lang),
    nextStep: mcpNext('api.missingCapability', { capability }),
  });
}

/**
 * 404 — ismeretlen út.
 *
 * ⚠ 404 és nem 400: a 400 elárulná, hogy az út létezik, csak az érték rossz.
 *
 * ## ⚠⚠ AZ ALAPÉRTELMEZETT TÖRZS NEM NEVEZHETI MEG A STUDIÓT — mérve 2026-09-24
 *
 * Ez a függvény HÁROM hívót szolgál ki, és az egyik olyan telepítésen fut, ahol a Studio
 * KI van kapcsolva:
 *
 *   • a nyilvános `/api/[transport]` route ismeretlen szegmensre,
 *   • az `api-kapu.ts` **kikapcsolt** Studióra (404 — a létezését sem áruljuk el),
 *   • a Studio `/api/studio/[transport]` route-ja ismeretlen szegmensre — ez viszont már
 *     TÚL van a kapun, tehát ott a Studio bizonyosan BE van kapcsolva.
 *
 * Az alapértelmezett szöveg korábban azt mondta, hogy „A Studio MCP a `/api/studio/mcp/`
 * úton felel". Élőn mérve ez azt jelentette, hogy `POST /api/nemletezik/` egy olyan
 * hoszton, ahol a Studio ki van kapcsolva, **megmondta, hogy van Studio MCP** — pont azt
 * szivárogtatta ki, amit a 404-es házirend elrejteni hivatott.
 *
 * Ezért az alapértelmezett `nextStep` a NYILVÁNOS végpontot nevezi meg, ami amúgy is
 * közadat, és a kikapcsolt Studio 404-e ezzel **karakterre azonos** a nem létező út
 * 404-ével. A különbség maga volna az oracle; azonosságot csak úgy lehet tartani, hogy
 * egy törzs van, nem kettő.
 *
 * ⚠ Aki a Studióra AKAR utalni, annak KIMONDOTTAN kell: `hint` paraméterrel. Ez csak a
 * kapun TÚLI hívónak szabad.
 */
export function ismeretlenUtValasz(hint?: string, lang?: CopyLang): Response {
  return valasz(404, {
    error: 'not_found',
    message: resolveCopy('studio.apiResponse.notFound', null, lang),
    nextStep: hint ?? mcpNext('api.notFound'),
  });
}

/**
 * 503 — a felület LÉTEZIK, de üzemeltetési hiba van.
 *
 * ⚠ Ugyanaz a házirend, mint a `src/proxy.ts` `misconfigured` ágán, csak JSON-ban: az
 * API-felület hívója gép, és egy `text/plain` törzs ott elemezhetetlen. A státusz — és
 * ezzel az üzenet, hogy ez NEM jogosultsági kérdés — azonos.
 */
export function uzemeltetesiHibaValasz(reason: string, lang?: CopyLang): Response {
  return valasz(503, {
    error: 'service_unavailable',
    message: resolveCopy('studio.apiResponse.serviceUnavailable', { reason }, lang),
    nextStep: mcpNext('api.serviceUnavailable'),
  });
}

/**
 * A kapu hibáinak fordítása. ⚠ Ami NEM a kapu hibája, azt TOVÁBBDOBJA — egy váratlan
 * kivételt 500-ként elnyelni itt azt jelentené, hogy egy tár-hiba jogosultsági hibának
 * látszik.
 */
export function kapuHibaValasz(
  err: unknown,
  capability: string,
  resourceMetadataUrl?: string,
  lang?: CopyLang,
): Response {
  if (err instanceof UnauthenticatedError) {
    // A closed code only (`AUTH_REFUSALS`): never the token, the editor or the free-text reason. It is what tells an
    // expired access token, which the client renews by itself, from a sign-in that really ended.
    // Checked again at run time: a caller that slipped free text past the type gets `other`.
    console.info(`[studio/auth] 401 reason=${AUTH_REFUSALS.includes(err.refusal) ? err.refusal : 'other'}`);
    return hitelesitetlenValasz(resourceMetadataUrl, lang);
  }
  if (err instanceof MissingCapabilityError) return jogosulatlanValasz(capability, lang);
  throw err;
}

/**
 * 405 — a metódus nem támogatott ezen az úton.
 *
 * ⚠ Csak BEKAPCSOLT Studión szabad kimennie. Kikapcsolt Studión a 405 ugyanúgy elárulja,
 * hogy az út létezik, mint egy 200 — l. `api-kapu.ts` `nemTamogatottMetodus`.
 */
export function metodusNemEngedettValasz(engedett: readonly string[], lang?: CopyLang): Response {
  return valasz(
    405,
    {
      error: 'method_not_allowed',
      message: resolveCopy('studio.apiResponse.methodNotAllowed', { methods: engedett.join(', ') }, lang),
      nextStep: mcpNext('api.methodNotAllowed', { methods: engedett.join(` ${mcpNext('api.methodOr')} `) }),
    },
    { allow: engedett.join(', ') },
  );
}
