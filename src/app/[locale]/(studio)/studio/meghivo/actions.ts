'use server';

/**
 * MEGHÍVÓ BEVÁLTÁSA — server action — `hosted-tenants` D20, 6.4b.
 *
 * ## ⚠ Ez a hívó NEM kér alanyt, és ez nem mulasztás
 *
 * Az első admin így jut be: alanya még nincs, a végén lesz. A védelem a levélben kapott,
 * egyszer használható, lejáró token (`meghivo.ts`) és a belépéssel KÖZÖS fék. A `check:authz`
 * ezt a fájlt kimondott kivételként kezeli (2/d), és a jelszó-beállítás egyetlen hálózati
 * útjaként NÉV SZERINT engedi (2/c').
 *
 * ## ⚠ A LÉTEZÉS kapuja első dolgként — ugyanaz, mint a `belepes/actions.ts`-ben
 *
 * A server action AZONOSÍTÓVAL hívódik, nem útvonallal: a proxy kapuja itt nem elég.
 *
 * ## ⚠ A token és a hash SOHA nem kerül naplóba
 *
 * A `naplo` legfeljebb a szerkesztő azonosítóját tartalmazza. ⚠⚠ És az URL-be SEM: bármely
 * hiba ACTION-ÁLLAPOT (`useActionState`), átirányítás nélkül — a token a POST törzsében jött,
 * és az űrlap rejtett mezőjében marad. Az egyetlen tokenes URL a levélben küldött GET-link.
 * A döntés a tiszta `meghivoActionValasz`-ban él, a selftest ott méri.
 */
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';

import { studioEnvGate } from '@/lib/studio/gate';
import { readStudioLoginConfig, sharedThrottle } from '@/lib/studio/login-deps';
import { meghivotBevalt } from '@/lib/studio/meghivo';
import { meghivoActionValasz, type MeghivoAllapot } from '@/lib/studio/meghivo-hiba';
import { studioEditorStore } from '@/lib/studio/server';
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/lib/studio/session';
import { restoreUiLangCookie } from '@/lib/studio/ui-lang-store';

export async function meghivoBevaltasAction(_elozo: MeghivoAllapot, form: FormData): Promise<MeghivoAllapot> {
  if (studioEnvGate(process.env).kind !== 'pass') notFound();

  const config = readStudioLoginConfig();
  const r = await meghivotBevalt(
    { token: form.get('token'), jelszo: form.get('jelszo'), jelszoUjra: form.get('jelszoUjra') },
    {
      editors: studioEditorStore(),
      throttle: sharedThrottle(config.throttle),
      // The configured session lifetime, as the other sign-in paths get it through `studioLoginDeps`.
      ...(config.sessionLifetimeSeconds !== undefined ? { sessionLifetimeSeconds: config.sessionLifetimeSeconds } : {}),
    },
  );
  if (!r.ok) console.warn(`[studio.meghivo] beváltás elutasítva — ${r.naplo}`);

  const valasz = meghivoActionValasz(r);
  if (valasz.kind === 'allapot') return valasz.allapot;
  if (!r.ok) throw new Error('[studio.meghivo] redirect after refusal — cannot happen');

  // ⚠ UGYANAZ a munkamenet-indítás, mint a jelszavas belépésnél (`belepes/actions.ts`).
  const sessionToken = await signSession(r.claims, config.sessionSecret);
  const maxAge = r.claims.expiresAt - Math.floor(Date.now() / 1000);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, sessionToken, sessionCookieOptions(maxAge));
  // `studio-editor-ui-lang` D2: the stored language goes into the cookie; none stored, or a failed read, leaves it alone.
  const ui = await restoreUiLangCookie(r.editorId, (id) => studioEditorStore().get(id), (l) => console.warn(l));
  if (ui !== null) jar.set(ui.name, ui.value, ui.options);
  console.log(`[studio.meghivo] meghívó beváltva, jelszó beállítva — ${r.editorId}`);

  redirect(valasz.to);
}
