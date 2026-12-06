'use server';

/**
 * JELSZAVAS BELÉPÉS — server action — `studio-password-login` 3.1, 3.3, 3.4, 3.6, D3.
 *
 * ## ⚠ Miért server action, és miért ÁTIRÁNYÍTÁS + kód
 *
 * 1. Sima `<form>` POST-tal, kliens-JavaScript NÉLKÜL is működik (3.3). Egy auth-felület,
 *    ami hidratálás nélkül használhatatlan, a legrosszabb pillanatban hagy cserben.
 * 2. ⚠ A visszajelzés ZÁRT kódhalmazon megy (`belepes-hiba.ts`), a mondat a laphoz tartozik.
 *    Szabad szerver-szöveg SOHA nem utazik az URL-ben — az reflected injection volna.
 *
 * ## ⚠ A LÉTEZÉS kapuja ITT IS, első dolgként
 *
 * A proxy a `/studio/belepes` POST-ját kikapcsolt Studión 404-re viszi. De a server action
 * AZONOSÍTÓVAL hívódik, nem útvonallal — ezért nem bízzuk arra, hogy a kérés melyik úton
 * érkezik. Ugyanaz a házirend, mint az API route-oké (`studioApiKapu`).
 *
 * ## ⚠ Ez a hívó NEM kéri a `requireStudioGate`-et, és ez nem mulasztás
 *
 * A kapu azt méri, VAN-E alany; a belépés az a művelet, aminek a VÉGÉN lesz. A védelem itt
 * a fék (`STUDIO_LOGIN_THROTTLE`, a magic linkkel KÖZÖS számláló) és az enumeráció-védelem.
 * A `check:authz` ezt a fájlt kimondott kivételként kezeli (5.1).
 */
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';

import type { BelepesHiba } from '@/lib/studio/belepes-hiba';
import { studioEnvGate } from '@/lib/studio/gate';
import { jelszavasBelepes } from '@/lib/studio/jelszavas-belepes';
import { redeemSignInCode } from '@/lib/studio/login';
import { readStudioLoginConfig, studioLoginDeps } from '@/lib/studio/login-deps';
import { studioEditorStore } from '@/lib/studio/server';
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/lib/studio/session';
import { restoreUiLangCookie } from '@/lib/studio/ui-lang-store';
import { biztonsagosVisszaut } from '@/lib/studio/visszaut';

/** Vissza a belépő lapra EGY kóddal — és a (már szűrt) visszaúttal, hogy az OAuth-tánc ne vesszen el. */
function vissza(hiba: BelepesHiba, visszaut: string | null): never {
  const q = new URLSearchParams({ hiba });
  if (visszaut !== null) q.set('vissza', visszaut);
  redirect(`/studio/belepes?${q.toString()}`);
}

export async function jelszavasBelepesAction(form: FormData): Promise<void> {
  if (studioEnvGate(process.env).kind !== 'pass') notFound();

  const email = form.get('email');
  const jelszo = form.get('jelszo');
  const visszaNyers = form.get('vissza');
  // ⚠ A visszaút MÉG EGYSZER átmegy a fehérlistán: a rejtett mező a kliensé, tehát bárki írhatja.
  const visszaut = biztonsagosVisszaut(typeof visszaNyers === 'string' ? visszaNyers : null);

  const config = readStudioLoginConfig();
  // ⚠ A `publicOrigin` itt közömbös: a jelszavas ág nem épít linket.
  const r = await jelszavasBelepes(
    { email: typeof email === 'string' ? email : '', jelszo: typeof jelszo === 'string' ? jelszo : '' },
    studioLoginDeps(config, studioEditorStore(), ''),
  );

  if (!r.ok) {
    // ⚠ Az OK a naplóba megy, a felhasználó egy közös kódot kap (D4). A cím NEM kerül a
    // naplóba: az ok az ismert szerkesztőt az azonosítójával nevezi meg.
    console.warn(`[studio.login] jelszavas belépés elutasítva — ${r.naplo}`);
    vissza(r.hiba, visszaut);
  }

  // ⚠⚠ ÚJ, `session` célú token — ugyanaz az aláírás, mint a magic link beváltásánál (3.6).
  // Új aláírási mechanizmus nem keletkezik.
  const token = await signSession(r.claims, config.sessionSecret);
  const maxAge = r.claims.expiresAt - Math.floor(Date.now() / 1000);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, sessionCookieOptions(maxAge));
  // `studio-editor-ui-lang` D2: the stored language goes into the cookie; none stored, or a failed read, leaves it alone.
  const ui = await restoreUiLangCookie(r.claims.editorId, (id) => studioEditorStore().get(id), (l) => console.warn(l));
  if (ui !== null) jar.set(ui.name, ui.value, ui.options);
  console.log(`[studio.login] jelszavas belépés — ${r.claims.editorId}`);

  redirect(visszaut ?? '/studio/');
}

/**
 * SIGN-IN WITH THE MAIL'S CODE — `studio-sign-in-code` D3. The same gates as the password action: the existence
 * gate first, the shared sign-in throttle, one closed error code (`invalid-code`) for every failure. ⚠ The code is a
 * credential: it goes into no log line and no URL; the log names the editor by id at most.
 */
export async function kodosBelepesAction(form: FormData): Promise<void> {
  if (studioEnvGate(process.env).kind !== 'pass') notFound();

  const email = form.get('email');
  const kod = form.get('kod');
  const visszaNyers = form.get('vissza');
  const visszaut = biztonsagosVisszaut(typeof visszaNyers === 'string' ? visszaNyers : null);

  const config = readStudioLoginConfig();
  const r = await redeemSignInCode(
    typeof email === 'string' ? email : '',
    typeof kod === 'string' ? kod : '',
    studioLoginDeps(config, studioEditorStore(), ''),
  );
  if (!r.ok) {
    console.warn(`[studio.login] code sign-in refused — ${r.log}`);
    vissza('invalid-code', visszaut);
  }

  const token = await signSession(r.claims, config.sessionSecret);
  const maxAge = r.claims.expiresAt - Math.floor(Date.now() / 1000);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, sessionCookieOptions(maxAge));
  const ui = await restoreUiLangCookie(r.claims.editorId, (id) => studioEditorStore().get(id), (l) => console.warn(l));
  if (ui !== null) jar.set(ui.name, ui.value, ui.options);
  console.log(`[studio.login] code sign-in — ${r.claims.editorId}`);

  // Straight to the target, as the password action does: the cookie is set on this very response, so a hop through the
  // sign-in page only added a blank wait under an error address (the hop belongs to the link route, which a mail client
  // opens in another browser).
  redirect(visszaut ?? '/studio/');
}
