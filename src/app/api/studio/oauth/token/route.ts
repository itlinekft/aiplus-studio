/**
 * OAUTH TOKEN — `studio-mcp-surface` 1.3, `studio-oauth-refresh` 1.3, `studio-auto-connect` group 4.
 *
 * Két grant: a kód beváltása PKCE-verifierrel, és a refresh token beváltása. Mindkettő access
 * tokent ÉS refresh tokent ad. ⚠ Node runtime: az aláírás-ellenőrzés `node:crypto`-t használ.
 *
 * The exception (`studio-auto-connect` D0, D8): a code that carries the express setup's scope yields ONLY a five-minute
 * setup token with `ema_setup_endpoint`, no access token and no refresh token (`oauth-ema-setup.ts`).
 *
 * The third grant, the JWT bearer grant with a Claude-issued identity assertion (auto-connect, `oauth-ema.ts`), returns
 * an access token and NO refresh token: Claude exchanges a new assertion when it expires (D7).
 *
 * ## ⚠ Ez a route sem kapuz — a KÓD maga a belépő
 *
 * A `requireStudioGate` alanyt keresne; itt viszont épp most születik az, amivel a hívó
 * később alannyá válik. A védelem a kód: rövid életű, egyszer használatos, aláírt, és a
 * PKCE-verifier nélkül használhatatlan.
 */
import { getPublicOrigin } from 'mcp-handler';

import { contentStoreSource } from '@/lib/content-store/server';
import { nemTamogatottMetodus, studioApiKapu } from '@/lib/studio/api-kapu';
import {
  exchangeRefreshToken,
  OAuthError,
  redeemAuthorizationCode,
  type TokenPair,
} from '@/lib/studio/oauth';
import { parseOAuthClients } from '@/lib/studio/oauth-clients';
import { keroIp } from '@/lib/mcp/rata-fek';
import { createThrottle, THROTTLE_MAX_KEYS } from '@/lib/studio/login-throttle';
import { EMA_THROTTLE, emaLogLine, exchangeIdentityAssertion, JWT_BEARER_GRANT, sharedIssuerKeys } from '@/lib/studio/oauth-ema';
import { studioEditorStore } from '@/lib/studio/server';
import { accessOnlyResponse, jsonTokenResponse, oauthErrorResponse, tokenPairResponse } from '@/lib/studio/oauth-token-response';
import { setupTokenResponse } from '@/lib/studio/oauth-ema-setup';
import type { ApiHibaKod } from '@/lib/studio/error-codes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The JWT bearer grant's per-IP brake, per instance (review sac-g4 M1): it bounds the store reads an anonymous flood
 * causes. Keyed by address (an IPv6 /64), so it takes the key cap (4.7): a flood of rotating addresses is refused rather
 * than grown, and a refused member falls back to the ordinary sign-in.
 */
const emaThrottle = createThrottle(EMA_THROTTLE, { maxKeys: THROTTLE_MAX_KEYS });

function oauthHiba(code: ApiHibaKod, message: string, nextStep: string, status = 400, headers: Readonly<Record<string, string>> = {}): Response {
  // ⚠ Az OAuth-szabvány hibakódjait adjuk vissza (`error`), mert a kliens EZEKRE tud
  // reagálni — a `nextStep` az emberé, aki a naplót olvassa. The body is built in `oauth-token-response.ts`.
  return oauthErrorResponse(code, message, nextStep, status, headers);
}

export async function POST(request: Request): Promise<Response> {
  // ⚠⚠ A LÉTEZÉS KAPUJA ELSŐNEK — mérve élőn 2026-09-24, l. `api-kapu.ts`.
  // Kikapcsolt Studión ez a route eddig VÁLASZOLT; a proxy matchere kizárja az `api`-t,
  // tehát rajta kívül senki nem állítja meg.
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;

  // ⚠ A szabvány `application/x-www-form-urlencoded`-et ír elő; JSON-t is elfogadunk, mert
  // több kliens azt küld, és egy 400 itt „miért nem megy" jellegű hibakereséssé válna.
  let params: URLSearchParams;
  const type = request.headers.get('content-type') ?? '';
  if (type.includes('application/json')) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    params = new URLSearchParams(
      Object.entries(body).filter(([, v]) => typeof v === 'string') as [string, string][],
    );
  } else {
    params = new URLSearchParams(await request.text());
  }

  const grant = params.get('grant_type');
  if (grant !== 'authorization_code' && grant !== 'refresh_token' && grant !== JWT_BEARER_GRANT) {
    return oauthHiba(
      'unsupported_grant_type',
      'Only the `authorization_code`, `refresh_token` and JWT bearer grants are supported.',
      'Access is revoked by stepping the editor\'s `tokenVersion`, which invalidates every token they hold.',
    );
  }

  const secret = process.env.STUDIO_OAUTH_SIGNING_SECRET?.trim();
  if (secret === undefined || secret === '') {
    return oauthHiba(
      'server_error',
      'OAuth issuing is not configured.',
      'Set STUDIO_OAUTH_SIGNING_SECRET. ⚠ It must NOT fall back to the session secret.',
      503,
    );
  }

  if (grant === JWT_BEARER_GRANT) {
    if (!emaThrottle.tryConsume(`ema:${keroIp(request)}`)) {
      console.warn(emaLogLine('rate_limited'));
      return oauthHiba(
        'rate_limited',
        'Too many sign-in attempts from this address in a short time; try again in a minute.',
        `Wait ${EMA_THROTTLE.windowSeconds} seconds. The person can still connect with the ordinary sign-in (Connect in Claude).`,
        429,
        // studio-auto-connect 4.7 (review sac-g4 NOTE-2): a well-behaved client waits the window out instead of retrying.
        { 'retry-after': String(EMA_THROTTLE.windowSeconds) },
      );
    }
    // `studio-auto-connect` D3: every check fails closed inside `exchangeIdentityAssertion`. The setting and the editors
    // are read from the store's SOURCE, never a cache: a removed issuer or a revoked editor stops on the next request.
    const result = await exchangeIdentityAssertion(
      {
        assertion: params.get('assertion') ?? '',
        clientId: params.get('client_id') ?? '',
        resources: params.getAll('resource'),
        requestOrigin: getPublicOrigin(request),
      },
      {
        store: contentStoreSource().store,
        editors: studioEditorStore(),
        keys: sharedIssuerKeys(),
        typedClients: parseOAuthClients(process.env.STUDIO_OAUTH_CLIENTS),
        secret,
      },
    );
    // Codes and counts only (task 4.5): never the address, the issuer id or the assertion.
    if (result.ok) console.info(emaLogLine(result.audit));
    else console.warn(emaLogLine(result.audit));
    if (!result.ok) {
      return oauthHiba(
        result.error,
        result.description,
        result.error === 'access_denied'
          ? 'A Studio admin invites the person as an editor; once they sign in once, auto-connect works for them.'
          : 'The person can still connect with the ordinary sign-in (Connect in Claude).',
      );
    }
    return accessOnlyResponse(result.accessToken);
  }

  if (grant === 'refresh_token') {
    try {
      const editors = studioEditorStore();
      const pair = await exchangeRefreshToken(
        params.get('refresh_token') ?? '',
        { clientId: params.get('client_id') ?? '' },
        (id) => editors.get(id),
        secret,
      );
      // A code only: a renewed sign-in leaves a trace, so "did the refresh run" is one log query.
      console.info('[studio/oauth] refresh ok');
      return tokenValasz(pair);
    } catch (err) {
      if (err instanceof OAuthError) {
        // ⚠ EGYETLEN üzenet minden kudarcra (lejárt, visszavont, más kliensé, hamis) — az ok a
        // támadónak információ. A napló csak a rövid okkódot kapja, a tokent soha.
        console.warn(`[studio/oauth] refresh refused reason=${err.reason ?? 'unknown'}`);
        return oauthHiba(
          'invalid_grant',
          'The refresh token cannot be used.',
          'Sign in again in the browser. ⚠ A refresh token lives 30 days from its last use.',
        );
      }
      throw err;
    }
  }

  try {
    const grant = await redeemAuthorizationCode(
      params.get('code') ?? '',
      {
        clientId: params.get('client_id') ?? '',
        redirectUri: params.get('redirect_uri') ?? '',
        codeVerifier: params.get('code_verifier') ?? '',
      },
      secret,
    );
    if (grant.kind === 'tokens') {
      console.info('[studio/oauth] code exchanged');
      return tokenValasz(grant.pair);
    }
    // `studio-auto-connect` D0/D8: a setup code yields ONLY the five-minute setup token and `ema_setup_endpoint`, never
    // an access or a refresh token; only on the pinned origin (D11) and only for Claude's client.
    const setup = setupTokenResponse(grant, {
      env: process.env,
      requestOrigin: getPublicOrigin(request),
      typedClients: parseOAuthClients(process.env.STUDIO_OAUTH_CLIENTS),
    });
    if (!setup.ok) {
      console.warn(`[studio/oauth] setup code refused reason=${setup.audit}`);
      return oauthHiba(setup.error, setup.description, 'Start the auto-connect setup again in Claude, on the Studio’s own address.');
    }
    console.info('[studio/oauth] setup code exchanged');
    return jsonTokenResponse(setup.body);
  } catch (err) {
    if (err instanceof OAuthError) {
      // ⚠ EGYETLEN üzenet minden beváltási kudarcra. Hogy lejárt, elgépelt, más klienshez
      // tartozott vagy rossz volt a verifier — a támadónak mind információ.
      return oauthHiba(
        err.code,
        'The code cannot be redeemed.',
        'Request a new authorization code. ⚠ A code is single-use and short-lived.',
      );
    }
    throw err;
  }
}

function tokenValasz(pair: TokenPair): Response {
  return tokenPairResponse(pair);
}

// ⚠⚠ A HIÁNYZÓ IGÉK IS KAPUN MENNEK ÁT — l. `nemTamogatottMetodus`.
// Enélkül a Next adna 405-öt, a kapu le sem futna, és egy KIKAPCSOLT Studio útja
// megkülönböztethető volna egy nem létezőtől. Mérve 2026-09-24.
// ⚠ Kiírt függvény-export. A `export const GET = tiltott` alak is MŰKÖDIK (mérve
// 2026-09-24, Next 16.2.11) — a kiírt alak csak olvashatóbb, és nem a Next korlátja.
const tiltott = nemTamogatottMetodus('POST');
export async function GET(): Promise<Response> {
  return tiltott();
}
export async function DELETE(): Promise<Response> {
  return tiltott();
}
