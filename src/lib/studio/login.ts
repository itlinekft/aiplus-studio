/**
 * BELÉPÉS — MAGIC LINK, JELSZÓVAL MÁSODLAGOS ÚTON — `studio-editor-identity` 4.2, 4.3, 4.5.
 *
 * ## ⚠⚠ A VÁLASZ SOSEM ÁRULJA EL, LÉTEZIK-E A CÍM
 *
 * Létező és nem létező e-mailre a válasz AZONOS. Ez nem udvariasság: a szerkesztők köre
 * kicsi és nevesített, tehát egy „van ilyen cím" válasz közvetlenül megmondja, kit érdemes
 * támadni.
 *
 * ⚠ És nem elég AZONOS VÁLASZT adni — azonos IDŐ is kell. Ha a nem létező címre azonnal
 * válaszolunk, a létezőre meg scrypt-nyi idő múlva, a különbség maga az oracle. Ezért a
 * jelszó-ág nem létező alanyra is elvégez egy ÁL-ellenőrzést egy fix hash ellen.
 *
 * ## A magic link tokenje ÁLLAPOTMENTES, és ennek ára van
 *
 * Nincs adatbázis, tehát a token aláírt és rövid életű, nem tárolt-és-elhasznált. Ebből
 * következik, hogy az érvényességi ablakon BELÜL újra felhasználható.
 *
 * ⚠ Ezt vállaljuk, mert aki a tokent birtokolja, az a LEVELET is birtokolja — az egyszeri
 * felhasználás itt nem a levél megszerzése ellen véd. Amit viszont muszáj volt zárni:
 * a token `purpose: 'magic-link'`, tehát session cookie-ként NEM fogadja el a rendszer
 * (l. `session.ts`).
 */
import { signSession, verifySession, type SessionClaims } from './session.ts';
import { verifyPassword } from './password.ts';
import type { Throttle } from './login-throttle.ts';
import type { EditorStore } from './editors/store.ts';
import { DEFAULT_UI_LANG, type StudioUiLang } from './ui-lang.ts';

/** ⚠ Egy fix, ÉRVÉNYES alakú scrypt-hash: az ál-ellenőrzés ezt használja (időzítés). */
export const DUMMY_HASH =
  'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' +
  'ZG9lc25vdG1hdHRlcmJlY2F1c2V0aGlzaXNuZXZlcmFyZWFsaGFzaGFuZHdpbGxuZXZlcm1hdGNoYW55dGhpbmc=';

export const MAGIC_LINK_TTL_SECONDS = 600;
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

/**
 * A belépési kérés EGYETLEN kifelé látható eredménye.
 *
 * ⚠ Nincs `userExists`, nincs `reason`. A hívó ebből NEM tud enumerálni.
 */
export type LoginOutcome = {
  /** `false` KIZÁRÓLAG akkor, ha a fék fogott — ez a kérés sebességéről szól, nem a címről. */
  readonly throttled: boolean;
};

export type LoginDeps = {
  readonly editors: EditorStore;
  readonly throttle: Throttle;
  readonly sessionSecret: string;
  readonly publicOrigin: string;
  /**
   * A levélküldés. ⚠ Csak LÉTEZŐ, aktív szerkesztőre hívjuk. `lang` is the editor's stored language, never the
   * cookie's: the request may come from another browser (`studio-editor-ui-lang` D5).
   */
  readonly sendMagicLink: (to: string, url: string, lang: StudioUiLang) => Promise<void>;
  readonly now?: () => Date;
};

/** A fék kulcsa. ⚠ A címet normalizáljuk, különben `A@b.hu` és `a@b.hu` két ablak volna. */
export function throttleKey(email: string): string {
  return `login:${email.trim().toLowerCase()}`;
}

/**
 * MAGIC LINK kérése.
 *
 * A válasz létező és nem létező címre azonos; a levél csak létező, AKTÍV szerkesztőnek megy.
 */
export async function requestMagicLink(email: string, deps: LoginDeps): Promise<LoginOutcome> {
  const now = deps.now?.() ?? new Date();
  if (!deps.throttle.tryConsume(throttleKey(email), now)) return { throttled: true };

  const normalized = email.trim().toLowerCase();
  const editor = (await deps.editors.list()).find((e) => e.email.trim().toLowerCase() === normalized) ?? null;

  // ⚠ A `invited` státusz IS kaphat magic linket — épp ez a meghívás elfogadásának útja
  // (7.1). A `revoked` nem.
  if (editor !== null && editor.status !== 'revoked') {
    const token = await signSession(
      {
        purpose: 'magic-link',
        editorId: editor.id,
        tokenVersion: editor.tokenVersion,
        expiresAt: Math.floor(now.getTime() / 1000) + MAGIC_LINK_TTL_SECONDS,
      },
      deps.sessionSecret,
    );
    const url = `${deps.publicOrigin.replace(/\/+$/, '')}/studio/belepes?token=${encodeURIComponent(token)}`;
    await deps.sendMagicLink(editor.email, url, editor.uiLang ?? DEFAULT_UI_LANG);
  }

  return { throttled: false };
}

/**
 * A magic link beváltása → SESSION állítások.
 *
 * `null`, ha a token érvénytelen, lejárt, nem magic-link célú, vagy az alany azóta
 * megváltozott.
 */
export async function redeemMagicLink(token: string, deps: LoginDeps): Promise<SessionClaims | null> {
  const now = deps.now?.() ?? new Date();
  const claims = await verifySession(token, deps.sessionSecret, now, 'magic-link');
  if (claims === null) return null;

  const editor = await deps.editors.get(claims.editorId);
  if (editor === null || editor.status === 'revoked') return null;
  // ⚠ A visszavonás a kiküldött, még élő magic linket IS érvényteleníti.
  if (editor.tokenVersion !== claims.tokenVersion) return null;

  return {
    purpose: 'session',
    editorId: editor.id,
    tokenVersion: editor.tokenVersion,
    expiresAt: Math.floor(now.getTime() / 1000) + SESSION_TTL_SECONDS,
  };
}

/**
 * JELSZAVAS belépés — tulajdonosi döntéssel MÁSODLAGOS út a magic link mellett.
 *
 * ⚠⚠ SOHA nem fut edge-en: a `password.ts` `node:crypto`-t importál.
 *
 * `null` MINDEN kudarcra, és azonos idő alatt: nem létező cím esetén is lefut egy
 * ÁL-ellenőrzés, különben a válaszidő maga elárulná, hogy a cím létezik.
 */
export async function loginWithPassword(
  email: string,
  password: string,
  storedHashOf: (editorId: string) => string | undefined,
  deps: LoginDeps,
): Promise<SessionClaims | null> {
  const now = deps.now?.() ?? new Date();
  if (!deps.throttle.tryConsume(throttleKey(email), now)) return null;

  const normalized = email.trim().toLowerCase();
  const editor = (await deps.editors.list()).find((e) => e.email.trim().toLowerCase() === normalized) ?? null;

  const stored = editor === null ? undefined : storedHashOf(editor.id);
  // ⚠ AZ ÁL-ELLENŐRZÉS NEM ELHAGYHATÓ. Enélkül a nem létező cím azonnal válaszol, a létező
  // meg scrypt-nyi idő múlva — és a különbség maga az enumerációs oracle.
  const ok = await verifyPassword(password, stored ?? DUMMY_HASH);

  if (editor === null || stored === undefined || !ok) return null;
  if (editor.status !== 'active') return null;

  return {
    purpose: 'session',
    editorId: editor.id,
    tokenVersion: editor.tokenVersion,
    expiresAt: Math.floor(now.getTime() / 1000) + SESSION_TTL_SECONDS,
  };
}
