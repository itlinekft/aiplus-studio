/**
 * OAUTH ENGEDÉLYEZŐ-SZERVER METAADAT (RFC 8414) — `studio-mcp-surface` 1.3.
 *
 * A lánc: a 401 `WWW-Authenticate`-je a védett-erőforrás metaadatra mutat, az a KIADÓRA,
 * a kliens pedig ott — itt — találja meg az `authorize` és a `token` végpontot.
 * Enélkül a felfedezés a második lépésnél áll meg.
 *
 * ## The endpoints are advertised with the trailing slash
 *
 * `next.config` sets `trailingSlash: true`, so the slashed form is the canonical one, and discovery advertises it: a
 * client uses the URL it took from discovery unchanged. Until `mcp-url-no-redirect` the slash-less form answered 308
 * (measured at 0.4 and again on 2026-11-14), which breaks a client that does not re-send a POST on the `token`
 * endpoint. Since then the proxy serves the slash-less `authorize` and `token` paths through the same routes, with no
 * redirect (`SLASHLESS_API_PATHS`, `src/lib/hoszt-csatolas.ts`), so a client that strips the slash still works.
 */
import { getPublicOrigin } from 'mcp-handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(request: Request): Response {
  const origin = getPublicOrigin(request);

  return Response.json(
    {
      issuer: origin,
      authorization_endpoint: `${origin}/api/studio/oauth/authorize/`,
      token_endpoint: `${origin}/api/studio/oauth/token/`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none'],
      // ⚠ CSAK S256. A `plain` nem visszafelé kompatibilitás, hanem a PKCE kikapcsolása,
      // és az `oauth.ts` is dob rá.
      code_challenge_methods_supported: ['S256'],
    },
    { headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' } },
  );
}
