/**
 * MAGIC LINK BEVÁLTÁSA — `studio-mcp-surface` 1.5.
 *
 * ## Miért külön route, és miért nem a lap csinálja
 *
 * A `login.ts` a linket a **lapra** építi (`/studio/belepes?token=…`), a munkamenet-sütit
 * viszont csak Route Handler vagy Server Action tudja beállítani — egy szerver-komponens
 * renderelés közben nem. A lap ezért ide irányít tovább, és a süti itt kerül rá.
 *
 * ⚠ A token így két URL-ben fordul elő. Ez elfogadható: EGYSZER használatos, rövid életű
 * (`MAGIC_LINK_TTL_SECONDS`), és a beváltás után a szerkesztő `tokenVersion`-je bármikor
 * léptethető. A hop ára kisebb, mint a `login.ts` archivált URL-alakjának megváltoztatása.
 *
 * ## ⚠ A sikeres beváltás ÁTIRÁNYÍT, nem JSON-t ad
 *
 * A szerkesztő a levélből, böngészőben érkezik. Egy JSON-válasz itt azt jelentené, hogy
 * a belépés után egy nyers objektumot néz.
 */
import { redirect } from 'next/navigation';

import { nemTamogatottMetodus, studioApiKapu } from '@/lib/studio/api-kapu';
import { redeemMagicLink } from '@/lib/studio/login';
import { readStudioLoginConfig, studioLoginDeps } from '@/lib/studio/login-deps';
import { studioEditorStore } from '@/lib/studio/server';
import { restoreUiLangCookie } from '@/lib/studio/ui-lang-store';
import { sessionCookieHeader, signSession } from '@/lib/studio/session';
import { biztonsagosVisszaut, VISSZAUT_COOKIE } from '@/lib/studio/visszaut';
import { getPublicOrigin } from 'mcp-handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  // ⚠⚠ A LÉTEZÉS KAPUJA ELSŐNEK — mérve élőn 2026-09-24, l. `api-kapu.ts`.
  // Kikapcsolt Studión ez a route eddig VÁLASZOLT; a proxy matchere kizárja az `api`-t,
  // tehát rajta kívül senki nem állítja meg.
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;

  const token = new URL(request.url).searchParams.get('token');
  if (token === null || token === '') redirect('/studio/belepes?hiba=hianyzo-token');

  const config = readStudioLoginConfig();
  const claims = await redeemMagicLink(
    token,
    studioLoginDeps(config, studioEditorStore(), getPublicOrigin(request)),
  );

  // ⚠ Egyetlen hibakód MINDEN kudarcra: lejárt, elgépelt, visszavont, vagy azóta léptetett
  // `tokenVersion`. A megkülönböztetés a NAPLÓBA való — a szerkesztőnek mindegy, és a
  // támadónak információ.
  if (claims === null) redirect('/studio/belepes?hiba=ervenytelen-link');

  // ⚠⚠ ÚJ TOKENT ÍRUNK ALÁ, és NEM a magic-link tokent tesszük sütibe.
  //
  // A kettő ugyanazzal a titokkal készül, és pont ezért van bennük `purpose` állítás:
  // a `readSessionCookie` CSAK `session` célút fogad el. A magic-link tokent sütibe téve
  // az egész elkülönítés elveszne — a levélben kiküldött, megosztható link változna
  // munkamenetté, a maga hosszabb élettartamával.
  const sessionToken = await signSession(claims, config.sessionSecret);
  const maxAge = Math.max(0, claims.expiresAt - Math.floor(Date.now() / 1000));

  // ⚠ A visszaút a SÜTIBŐL jön, és MÉG EGYSZER átmegy a fehérlistán. A süti a miénk, de
  // egy kétszer ellenőrzött érték ára semmi — egy elrontotté viszont nyitott átirányítás.
  const nyers = olvasSutit(request, VISSZAUT_COOKIE);
  const cel = biztonsagosVisszaut(nyers === null ? null : decodeURIComponent(nyers)) ?? '/studio/';

  const sutik = [sessionCookieHeader(sessionToken, maxAge)];
  // `studio-sign-in-code` D2: land on the sign-in page with `session-not-kept` and the target. A browser that kept the
  // cookie is sent straight on by the page; one that did not sees the message instead of a silent loop.
  const atmenet = `/studio/belepes?${new URLSearchParams({ hiba: 'session-not-kept', vissza: cel }).toString()}`;
  // ⚠ Egyszer használatos: a visszaút sütije a felhasználás pillanatában törlődik.
  if (nyers !== null) sutik.push(`${VISSZAUT_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`);

  // `studio-editor-ui-lang` D2: the stored language goes into the cookie; none stored, or a failed read, leaves it alone.
  const ui = await restoreUiLangCookie(claims.editorId, (id) => studioEditorStore().get(id), (l) => console.warn(l));
  if (ui !== null) sutik.push(ui.line);

  const headers = new Headers({ location: atmenet });
  for (const c of sutik) headers.append('set-cookie', c);
  return new Response(null, { status: 303, headers });
}

function olvasSutit(request: Request, nev: string): string | null {
  const header = request.headers.get('cookie');
  if (header === null) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== nev) continue;
    const v = part.slice(eq + 1).trim();
    return v === '' ? null : v;
  }
  return null;
}

// ⚠⚠ A HIÁNYZÓ IGÉK IS KAPUN MENNEK ÁT — l. `nemTamogatottMetodus`.
// Enélkül a Next adna 405-öt, a kapu le sem futna, és egy KIKAPCSOLT Studio útja
// megkülönböztethető volna egy nem létezőtől. Mérve 2026-09-24.
// ⚠ Kiírt függvény-export. A `export const GET = tiltott` alak is MŰKÖDIK (mérve
// 2026-09-24, Next 16.2.11) — a kiírt alak csak olvashatóbb, és nem a Next korlátja.
const tiltott = nemTamogatottMetodus('GET');
export async function POST(): Promise<Response> {
  return tiltott();
}
export async function DELETE(): Promise<Response> {
  return tiltott();
}
