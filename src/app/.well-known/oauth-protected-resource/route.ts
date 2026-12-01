/**
 * OAUTH VÉDETT-ERŐFORRÁS FELFEDEZÉS (RFC 9728) — `studio-mcp-surface` 1.3.
 *
 * ## Mit old meg, és miért nem elhagyható
 *
 * A Studio MCP 401-e egy `WWW-Authenticate: Bearer resource_metadata="…"` fejlécet küld,
 * és az EBBE az útba mutat. Ez a fejléc az, amitől egy MCP-konnektor OAuth-táncba kezd
 * ahelyett, hogy „nem sikerült"-et jelentene a felhasználónak. Ha ez a route nincs meg, a
 * 401 egy 404-re mutat, és a konnektor ott áll meg — a hibaüzenet pedig arról fog szólni,
 * hogy a felfedezés nem sikerült, nem arról, hogy be kell lépni.
 *
 * ## ⚠ Ez NEM az engedélyező szerver — csak megmondja, hol van
 *
 * Az RFC 9728 dokumentuma az ERŐFORRÁST írja le: ki vagyok, és melyik engedélyező
 * szerver ad rám tokent. Maga az `authorize`/`token` páros külön route, és ma MÉG NINCS
 * MEG. ⚠ Ez a route ezért ma egy olyan kiadóra mutat, amit még építünk — kimondva, hogy
 * ne látsszon késznek.
 *
 * ## Miért a gyökérben, és nem a Studio fája alatt
 *
 * A `.well-known` út a HOSZTHOZ tartozik, az RFC így írja elő; a konnektor a hoszt
 * gyökerében keresi. ⚠ A `src/proxy.ts` matchere kizárja a pontot tartalmazó utakat
 * (`.*\..*`), tehát ez a route a proxyn át sem megy — ami itt rendben van: a felfedezés
 * szándékosan hitelesítés NÉLKÜL olvasható, különben nem tudnád meg, hogyan lépj be.
 */
import {
  generateProtectedResourceMetadata,
  getPublicOrigin,
  metadataCorsOptionsRequestHandler,
} from 'mcp-handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * ⚠⚠ MIÉRT NEM a kész `protectedResourceHandler`, egy sorral
 *
 * Az egysoros alak (`protectedResourceHandler({ authServerUrls: ['/'] })`) LEFUT, és
 * `{"resource":"http://…","authorization_servers":["/"]}`-t ad — mérve. De a `'/'` a
 * tömbből VÁLTOZATLANUL megy ki, és az RFC 9728 az `authorization_servers`-be KIADÓ-URL-t
 * vár, nem relatív utat. Hogy egy konnektor feloldja-e a `'/'`-t az erőforráshoz képest,
 * kliensenként eltér — és egy olyan mező, ami a kliensek egy részén működik, rosszabb egy
 * olyannál, ami sehol: az első hibajelentés fél évvel később jön, egyetlen konnektorról.
 *
 * Ezért kérésenként építjük, ABSZOLÚT kiadóval. A `getPublicOrigin` a proxy-fejlécekből
 * (`X-Forwarded-Host`, `X-Forwarded-Proto`, `Forwarded`) vagy a `req.url`-ből származtat,
 * tehát a dev és a produkciós hoszt magától helyes marad.
 */
export function GET(request: Request): Response {
  const origin = getPublicOrigin(request);

  return Response.json(
    generateProtectedResourceMetadata({
      // ⚠ SAJÁT MAGUNK vagyunk a kiadó: a Studio adja az access tokent (`oauth.ts`),
      // nem egy külső szolgáltató. Ezért az origin szerepel itt is, ott is.
      authServerUrls: [origin],
      // ⚠ mcp-url-no-redirect D2: the resource is the ORIGIN, so RFC 9728's prefix check passes for both
      // `/api/studio/mcp` and `/api/studio/mcp/`, which the proxy now serves alike, and `oauth.ts` binds no token to a
      // path (no RFC 8707 `resource`). A change that narrows this to the MCP path must accept both forms in its check.
      resourceUrl: origin,
    }),
    { headers: { 'access-control-allow-origin': '*' } },
  );
}

// ⚠ A felfedezést böngészőből is lekérik, tehát a CORS-preflightra válaszolni kell.
export const OPTIONS = metadataCorsOptionsRequestHandler();
