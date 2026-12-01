/**
 * OAUTH TOKEN — `studio-mcp-surface` 1.3, `studio-oauth-refresh` 1.3.
 *
 * Két grant: a kód beváltása PKCE-verifierrel, és a refresh token beváltása. Mindkettő access
 * tokent ÉS refresh tokent ad. ⚠ Node runtime: az aláírás-ellenőrzés `node:crypto`-t használ.
 *
 * ## ⚠ Ez a route sem kapuz — a KÓD maga a belépő
 *
 * A `requireStudioGate` alanyt keresne; itt viszont épp most születik az, amivel a hívó
 * később alannyá válik. A védelem a kód: rövid életű, egyszer használatos, aláírt, és a
 * PKCE-verifier nélkül használhatatlan.
 */
import { nemTamogatottMetodus, studioApiKapu } from '@/lib/studio/api-kapu';
import {
  exchangeAuthorizationCode,
  exchangeRefreshToken,
  ACCESS_TOKEN_TTL_SECONDS,
  OAuthError,
  type TokenPair,
} from '@/lib/studio/oauth';
import { studioEditorStore } from '@/lib/studio/server';
import type { ApiHibaKod } from '@/lib/studio/error-codes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function oauthHiba(code: ApiHibaKod, message: string, nextStep: string, status = 400): Response {
  // ⚠ Az OAuth-szabvány hibakódjait adjuk vissza (`error`), mert a kliens EZEKRE tud
  // reagálni — a `nextStep` az emberé, aki a naplót olvassa.
  return new Response(JSON.stringify({ error: code, message, nextStep }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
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
  if (grant !== 'authorization_code' && grant !== 'refresh_token') {
    return oauthHiba(
      'unsupported_grant_type',
      'Only the `authorization_code` and `refresh_token` grants are supported.',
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

  if (grant === 'refresh_token') {
    try {
      const editors = studioEditorStore();
      const pair = await exchangeRefreshToken(
        params.get('refresh_token') ?? '',
        { clientId: params.get('client_id') ?? '' },
        (id) => editors.get(id),
        secret,
      );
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
    const pair = await exchangeAuthorizationCode(
      params.get('code') ?? '',
      {
        clientId: params.get('client_id') ?? '',
        redirectUri: params.get('redirect_uri') ?? '',
        codeVerifier: params.get('code_verifier') ?? '',
      },
      secret,
    );
    return tokenValasz(pair);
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
  return new Response(
    JSON.stringify({
      access_token: pair.accessToken,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: pair.refreshToken,
    }),
    { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } },
  );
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
