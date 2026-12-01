/**
 * OAUTH AUTHORIZE — `studio-mcp-surface` 1.3.
 *
 * ## ⚠⚠ AMIT SOHA NEM TESZÜNK: nem ellenőrzött `redirect_uri`-ra átirányítani
 *
 * Ha a kliens vagy a `redirect_uri` ismeretlen, a hiba ITT jelenik meg, és NEM megy
 * átirányítás. Ez nem szigor, hanem a szabvány kifejezett elvárása: az átirányítás maga
 * volna a támadás. Egy nyitott átirányítás a mi domainünkről indulna, a mi nevünkkel.
 *
 * ## ⚠ Ez a route NEM hívja a `requireStudioGate`-et, hanem SESSION-t kér
 *
 * A kapu `content.write` képességet mérne; itt viszont az a kérdés, hogy a látogató
 * SZEMÉLYESEN be van-e lépve, mert a saját nevében fog jogot adni egy gépnek. Egy bearer
 * tokennel érkező hívó NEM adhat felhatalmazást — az épp a kiterjesztés volna, amit ez a
 * lépés meg akar akadályozni.
 */
import { redirect } from 'next/navigation';

import { nemTamogatottMetodus, studioApiKapu } from '@/lib/studio/api-kapu';
import { currentSubject } from '@/lib/studio/server';
import { issueAuthorizationCode, OAuthError } from '@/lib/studio/oauth';
import { parseOAuthClients, resolveOAuthClient, type OAuthClient } from '@/lib/studio/oauth-clients';
import { authorizeParams, azonosEredet, fetchMetadataOk, hozzajarulasLap, tovabbLap, type AuthorizeParams } from '@/lib/studio/oauth-hozzajarulas';
import { resolveCopy, type CopyLang } from '@/lib/copy-resolver';
import { studioUiLang } from '@/lib/studio/ui-lang-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The refusals' sentences (`studio.oauthAuthorize.*`), in the Studio's UI language: the person may see the body. */
type Refusal = 'foreignOrigin' | 'formBody' | 'notSignedIn' | 'unknownClient' | 'responseType' | 'challengeMethod' | 'checkParams';

/** The Studio's UI language; `hu` outside a request scope (tests). */
async function pageLang(): Promise<CopyLang> {
  try {
    return await studioUiLang();
  } catch {
    return 'hu';
  }
}

async function refusal(kind: Refusal, status = 400, message?: string): Promise<Response> {
  const lang = await pageLang();
  const at = `studio.oauthAuthorize.${kind}`;
  return hiba(message ?? resolveCopy(`${at}.message`, {}, lang), resolveCopy(`${at}.next`, {}, lang), status);
}

function hiba(message: string, nextStep: string, status = 400): Response {
  return new Response(JSON.stringify({ error: 'invalid_request', message, nextStep }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export async function GET(request: Request): Promise<Response> {
  // ⚠⚠ A LÉTEZÉS KAPUJA ELSŐNEK — mérve élőn 2026-09-24, l. `api-kapu.ts`.
  // Kikapcsolt Studión ez a route eddig VÁLASZOLT; a proxy matchere kizárja az `api`-t,
  // tehát rajta kívül senki nem állítja meg.
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;

  const url = new URL(request.url);
  const p = authorizeParams(url.searchParams);
  const ellenorzott = await kliensEsTipus(p);
  if (ellenorzott instanceof Response) return ellenorzott;

  // ⚠ A belépettség ellenőrzése a kliens-ellenőrzés UTÁN: így egy ismeretlen kliens nem tud
  // belépési képernyőt kiváltani a mi domainünkön.
  const subject = await currentSubject();
  if (subject === null) {
    // ⚠ A visszaút SZŰKEN korlátozott: csak erre a route-ra mutathat, relatív alakban.
    // Egy szabad `vissza` paraméter maga volna nyitott átirányítás.
    const vissza = `${url.pathname}${url.search}`;
    redirect(`/studio/belepes?vissza=${encodeURIComponent(vissza)}`);
  }

  // ⚠⚠ A GET NEM AD KIADÁST (biztonsági review 2026-11-12): csak a jóváhagyó lapot. A kódot a
  // lap POST-ja adja ki — l. `oauth-hozzajarulas.ts`, miért.
  return hozzajarulasLap(p, ellenorzott, url.pathname, subject.editor.email, await pageLang());
}

/** A jóváhagyó lap beküldése: ugyanaz az eredet, ugyanaz a kliens, belépett szerkesztő → kód. */
export async function POST(request: Request): Promise<Response> {
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;

  // Codes, not header values, in the log (principle 8)
  if (!azonosEredet(request.headers)) {
    console.warn(`[studio/oauth] authorize POST refused: reason=${request.headers.get('origin') === null ? 'origin-missing' : 'origin-foreign'}`);
    return refusal('foreignOrigin', 403);
  }
  if (!fetchMetadataOk(request.headers)) {
    console.warn('[studio/oauth] authorize POST refused: reason=fetch-metadata');
    return refusal('foreignOrigin', 403);
  }
  const ct = request.headers.get('content-type') ?? '';
  if (!ct.startsWith('application/x-www-form-urlencoded')) {
    return refusal('formBody');
  }
  const p = authorizeParams(new URLSearchParams(await request.text()));
  const ellenorzott = await kliensEsTipus(p);
  if (ellenorzott instanceof Response) return ellenorzott;

  const subject = await currentSubject();
  if (subject === null) {
    return refusal('notSignedIn', 401);
  }

  try {
    const code = await issueAuthorizationCode(
      {
        editorId: subject.editor.id,
        tokenVersion: subject.editor.tokenVersion,
        clientId: p.clientId,
        redirectUri: p.redirectUri,
        codeChallenge: p.challenge,
        codeChallengeMethod: p.method,
      },
      requireSigningSecret(),
    );

    const target = new URL(p.redirectUri);
    target.searchParams.set('code', code);
    // ⚠ A `state` VISSZAMEGY, ha jött. Ez a kliens CSRF-védelme, nem a miénk — de ha
    // elnyelnénk, a kliens védelmét vennénk el.
    if (p.state !== null) target.searchParams.set('state', p.state);
    console.info(`[studio/oauth] authorize approved client=${p.clientId} editor=${subject.editor.id}`);
    return tovabbLap(target.toString(), await pageLang());
  } catch (err) {
    if (err instanceof OAuthError) {
      return refusal(err.code === 'unsupported_challenge_method' ? 'challengeMethod' : 'checkParams', 400, err.message);
    }
    throw err;
  }
}

/**
 * ⚠⚠ ELSŐ a kliens feloldása — MINDEN más hiba előtt. Amíg nem tudjuk, hogy a `redirect_uri` a
 * miénk-e, oda semmit nem küldhetünk, hibát sem. GET és POST ugyanezt futtatja: a POST mezői a
 * böngészőből jönnek, tehát újra ellenőrizendők.
 */
async function kliensEsTipus(p: AuthorizeParams): Promise<OAuthClient | Response> {
  const clients = parseOAuthClients(process.env.STUDIO_OAUTH_CLIENTS);
  const client = resolveOAuthClient(clients, p.clientId, p.redirectUri);
  // ⚠ The sentence does not say which of the two failed: that would be reconnaissance information.
  if (client === null) return refusal('unknownClient');
  if (p.responseType !== 'code') return refusal('responseType');
  return client;
}

/** ⚠ SAJÁT titok, nem a session-é — a külön kulcs tartomány-elkülönítést ad. */
function requireSigningSecret(): string {
  const s = process.env.STUDIO_OAUTH_SIGNING_SECRET?.trim();
  if (s === undefined || s === '') {
    throw new Error(
      '[studio/oauth] STUDIO_OAUTH_SIGNING_SECRET is missing — no access token can be issued. ' +
        '⚠ It must NOT fall back to the session secret: keeping the two domains apart is deliberate.',
    );
  }
  return s;
}

// ⚠⚠ A HIÁNYZÓ IGÉK IS KAPUN MENNEK ÁT — l. `nemTamogatottMetodus`.
// Enélkül a Next adna 405-öt, a kapu le sem futna, és egy KIKAPCSOLT Studio útja
// megkülönböztethető volna egy nem létezőtől. Mérve 2026-09-24.
// ⚠ Kiírt függvény-export. A `export const GET = tiltott` alak is MŰKÖDIK (mérve
// 2026-09-24, Next 16.2.11) — a kiírt alak csak olvashatóbb, és nem a Next korlátja.
const tiltott = nemTamogatottMetodus('GET', 'POST');
export async function DELETE(): Promise<Response> {
  return tiltott();
}
