/**
 * The token endpoint's response bodies, built here so a node test can read them without the route's runtime
 * (`studio-auto-connect` 4.7 and 5.4).
 *
 * Which grant returns a refresh token (`studio-oauth-refresh`, narrowed by `studio-auto-connect` D7 and D8):
 * - the code exchange and the refresh exchange: an access token AND a refresh token (`tokenPairResponse`);
 * - the JWT bearer grant (auto-connect): an access token only (`accessOnlyResponse`);
 * - a setup code's exchange (express admin setup): a setup token only, built by `oauth-ema-setup.ts`.
 *
 * ⚠ Relative value imports (`./x.ts`): the node tests load it that way.
 */
import type { ApiHibaKod } from './error-codes.ts';
import { ACCESS_TOKEN_TTL_SECONDS, type TokenPair } from './oauth.ts';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } as const;

/**
 * An OAuth refusal. `error` is the standard code the client reacts to; `error_description` (RFC 6749 §5.2) carries the
 * same fixed sentence, which Claude's connection test shows to the organisation's administrator; `nextStep` is for the
 * person reading the log. None echoes a request value.
 */
export function oauthErrorResponse(
  code: ApiHibaKod,
  message: string,
  nextStep: string,
  status = 400,
  headers: Readonly<Record<string, string>> = {},
): Response {
  return new Response(JSON.stringify({ error: code, error_description: message, message, nextStep }), {
    status,
    headers: { ...JSON_HEADERS, ...headers },
  });
}

/** The code and refresh exchanges: an access token and a refresh token, always together. */
export function tokenPairResponse(pair: TokenPair): Response {
  return Response.json(
    { access_token: pair.accessToken, token_type: 'Bearer', expires_in: ACCESS_TOKEN_TTL_SECONDS, refresh_token: pair.refreshToken },
    { headers: JSON_HEADERS },
  );
}

/** The JWT bearer grant (D7): the interactive access token, with no refresh token. */
export function accessOnlyResponse(accessToken: string): Response {
  return Response.json({ access_token: accessToken, token_type: 'Bearer', expires_in: ACCESS_TOKEN_TTL_SECONDS }, { headers: JSON_HEADERS });
}

/** A body the caller built (the setup token's), sent with the same headers. */
export function jsonTokenResponse(body: Readonly<Record<string, unknown>>): Response {
  return Response.json(body, { headers: JSON_HEADERS });
}
