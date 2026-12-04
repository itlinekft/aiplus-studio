/**
 * BELÉPÉS KÉRÉSE — `studio-mcp-surface` 1.5.
 *
 * ⚠⚠ **Node runtime, KIFEJEZETTEN.** A munkamenet-aláírás és — ha a jelszó-ág valaha
 * bekötésre kerül — a scrypt `node:crypto`-t kíván. A proxy edge; ez a route nem az.
 *
 * ## ⚠ Ez a route NEM hívja a `requireStudioGate`-et, és ez nem mulasztás
 *
 * A kapu azt méri, hogy VAN-E alany. A belépés épp az a művelet, aminek a végén LESZ
 * alany — egy kapu itt azt jelentené, hogy csak az léphet be, aki már belépett.
 * ⚠ A `check:authz` route-ága ezt a fájlt ezért kivételként kezeli; ha a kapu egyszer
 * mégis hiányként jelzi, a kivételt kell kimondani, nem a kaput behívni.
 *
 * A fék szerepe itt a kapué: `STUDIO_LOGIN_THROTTLE`, címenként.
 *
 * ## A válasz MINDIG azonos
 *
 * Létező és nem létező címre ugyanaz a válasz (JSON: 204, űrlap: 303 a `?kuldve=1` lapra), és a fékbe futásra is. Ez szándékos: bármilyen
 * különbség — státuszkód, szöveg, VÁLASZIDŐ — megmondaná, hogy a cím szerkesztőé-e.
 * A `login.ts` a válaszidőt is kiegyenlíti (ál-ellenőrzés).
 */
import { nemTamogatottMetodus, studioApiKapu } from '@/lib/studio/api-kapu';
import { requestMagicLink } from '@/lib/studio/login';
import { belepoEredet, describeStudioLogin, readStudioLoginConfig, studioLoginDeps } from '@/lib/studio/login-deps';
import { studioEditorStore } from '@/lib/studio/server';
import { linkRequestResponse } from '@/lib/studio/link-request-response';
import { biztonsagosVisszaut, VISSZAUT_COOKIE } from '@/lib/studio/visszaut';
import { getPublicOrigin } from 'mcp-handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * ⚠⚠ A BELÉPÉSI MÓDOK KIÍRÁSA INDULÁSKOR — és ez nem díszítés.
 *
 * A `login-throttle.ts` maga mondja ki, hogy a `memory` mód PER-PÉLDÁNY, tehát
 * serverlessen N példány N számlálót jelent, és a hideg indítás nullázza. A `mail.ts`
 * ugyanígy kimondja, hogy a `console` mód naplóba írja MINDEN szerkesztő belépési
 * linkjét. Mindkét figyelmeztetés hasztalan, ha a forrásban marad.
 *
 * Modul-szinten fut, tehát példányonként EGYSZER — nem kérésenként.
 *
 * ⚠ Ha ez a hívás eltűnik, a `check:orphans` `login-throttle.ts`-kivételének kilépési
 * feltétele visszamenőleg hamissá válik: az kifejezetten azt a route-ot nevezte meg,
 * „ami a féket példányosítja ÉS A MÓDJÁT NAPLÓZZA induláskor".
 */
try {
  console.warn(describeStudioLogin(readStudioLoginConfig()));
} catch (err) {
  // ⚠ A hibás konfiguráció a KÉRÉSNÉL dobjon, ne a modul betöltésekor: egy modul-szintű
  // dobás az egész route-ot betölthetetlenné tenné, és a hibaüzenet helyett 500 jönne
  // minden útra. Itt csak LÁTHATÓVÁ tesszük.
  console.warn(`[studio/login] ⚠ a belépési konfiguráció hibás: ${(err as Error).message}`);
}

export async function POST(request: Request): Promise<Response> {
  // ⚠⚠ A LÉTEZÉS KAPUJA ELSŐNEK — mérve élőn 2026-09-24, l. `api-kapu.ts`.
  // Kikapcsolt Studión ez a route eddig VÁLASZOLT; a proxy matchere kizárja az `api`-t,
  // tehát rajta kívül senki nem állítja meg.
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;

  let email = '';
  let visszaNyers: string | null = null;
  const type = request.headers.get('content-type') ?? '';
  const isJson = type.includes('application/json');
  if (isJson) {
    const body = (await request.json().catch(() => ({}))) as { email?: unknown; vissza?: unknown };
    email = typeof body.email === 'string' ? body.email : '';
    visszaNyers = typeof body.vissza === 'string' ? body.vissza : null;
  } else {
    const form = await request.formData().catch(() => null);
    const v = form?.get('email');
    email = typeof v === 'string' ? v : '';
    const w = form?.get('vissza');
    visszaNyers = typeof w === 'string' ? w : null;
  }

  // ⚠ Az üres címre is VÉGIGMEGYÜNK a féken és a kereséssen. Egy korai `return` itt
  // gyorsabb választ adna, és a válaszidő-különbség maga az oracle.
  const config = readStudioLoginConfig();
  await requestMagicLink(email, studioLoginDeps(config, studioEditorStore(), belepoEredet(getPublicOrigin(request))));

  // ⚠ A visszautat SÜTIBE tesszük, nem a magic link URL-jébe: a `login.ts` a linket a
  // lapra építi, és a paramétert nem vinné át. A süti rövid életű és `__Host-` prefixű.
  // ⚠⚠ A SAJÁT kérés alapján állítjuk be, NEM a levélből visszatérő kérés alapján — tehát
  // a visszaút ahhoz a böngészőhöz kötődik, amelyik elindította.
  const vissza = biztonsagosVisszaut(visszaNyers);
  const fejlecek: Record<string, string> = {};
  if (vissza !== null) {
    fejlecek['set-cookie'] =
      `${VISSZAUT_COOKIE}=${encodeURIComponent(vissza)}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=900`;
  }

  // ⚠ The same answer for every address: JSON gets 204, the page's form a 303 to `?kuldve=1`, so the person
  // sees the link-sent message. Never "sent" vs "no such address": that difference is the enumeration.
  return linkRequestResponse(isJson, vissza, fejlecek);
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
