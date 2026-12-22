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
import { SESSION_TTL_SECONDS, signSession, verifySession, type SessionClaims } from './session.ts';
import { verifyPassword } from './password.ts';
import type { Throttle } from './login-throttle.ts';
import type { EditorStore } from './editors/store.ts';
import { DEFAULT_UI_LANG, type StudioUiLang } from './ui-lang.ts';
import { issueSignInCode, normalizeSignInCode, signInCodeMatches } from './sign-in-code.ts';
import type { Editor } from './types.ts';

/** ⚠ Egy fix, ÉRVÉNYES alakú scrypt-hash: az ál-ellenőrzés ezt használja (időzítés). */
export const DUMMY_HASH =
  'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' +
  'ZG9lc25vdG1hdHRlcmJlY2F1c2V0aGlzaXNuZXZlcmFyZWFsaGFzaGFuZHdpbGxuZXZlcm1hdGNoYW55dGhpbmc=';

export const MAGIC_LINK_TTL_SECONDS = 600;
// The constant lives in `session.ts` (`studio-session-sliding-renewal` D2): the proxy's renewal reads it, and this
// module imports `password.ts` (`node:crypto`), which the proxy's bundle must not pull in. Re-exported for the callers.
export { SESSION_TTL_SECONDS };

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
   * cookie's: the request may come from another browser (`studio-editor-ui-lang` D5). `code` is the sign-in code for
   * the same mail (`studio-sign-in-code` D3): a credential, never logged.
   */
  readonly sendMagicLink: (to: string, url: string, lang: StudioUiLang, code: string) => Promise<void>;
  readonly now?: () => Date;
  /**
   * The lifetime of the session a sign-in writes, in seconds (`studio-session-sliding-renewal` D6): the config's value,
   * which `STUDIO_SESSION_TTL_SECONDS` can only shorten. Absent means `SESSION_TTL_SECONDS`.
   */
  readonly sessionLifetimeSeconds?: number;
};

/**
 * The claims of a fresh session: `authAt` is the sign-in, `expiresAt` the configured lifetime after it
 * (`studio-session-sliding-renewal` D2, D6). The one shape every sign-in path in this module returns.
 */
function newSessionClaims(editor: Editor, now: Date, deps: LoginDeps): SessionClaims {
  const authAt = Math.floor(now.getTime() / 1000);
  return {
    purpose: 'session',
    editorId: editor.id,
    tokenVersion: editor.tokenVersion,
    authAt,
    expiresAt: authAt + (deps.sessionLifetimeSeconds ?? SESSION_TTL_SECONDS),
  };
}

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
    // `studio-sign-in-code` D3: the code for the browser where the sign-in was asked, if the link opens elsewhere.
    const code = issueSignInCode(deps.sessionSecret, editor, now);
    await deps.sendMagicLink(editor.email, url, editor.uiLang ?? DEFAULT_UI_LANG, code);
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

  // `studio-sign-in-code` D1: the link is the way to accept an invitation, so an invited editor becomes active
  // here. Without this write `currentSubject` (active only) refused the new session and the editor looped back to the
  // sign-in page with no message (measured 2026-12-03). An active editor causes no write.
  if (editor.status === 'invited') {
    const ok = await activateEditor(deps.editors, editor.id, claims.tokenVersion, null);
    if (!ok) return null;
  }

  return newSessionClaims(editor, now, deps);
}

/** Thrown inside a `mutate` transformer: on the fresh list the sign-in is no longer valid. Never leaves this module. */
class SignInRefused extends Error {}

/**
 * The new editor list for a sign-in — PURE, for `EditorStore.mutate()`, which may run it more than once (a conflict
 * re-reads). It re-checks on the fresh list: the editor exists, is not `revoked`, and still has `tokenVersion`; with
 * `codeUses` not `null`, its `signInCodeUses` still equals the value the code matched (one use, also under a race).
 *
 * The write: `invited` → `active` with `invite` removed; with a code, `signInCodeUses` stepped. `tokenVersion` is NOT
 * stepped: the editor's other sessions and the Claude connector's tokens are bound to it (`studio-sign-in-code` D1).
 */
export function signInEditorList(
  list: readonly Editor[],
  editorId: string,
  tokenVersion: number,
  codeUses: number | null,
): readonly Editor[] {
  const e = list.find((x) => x.id === editorId);
  if (e === undefined || e.status === 'revoked' || e.tokenVersion !== tokenVersion) throw new SignInRefused();
  if (codeUses !== null && (e.signInCodeUses ?? 0) !== codeUses) throw new SignInRefused();
  return list.map((x) => {
    if (x.id !== editorId) return x;
    let next: Editor = x;
    if (x.status === 'invited') {
      const { invite: _used, ...rest } = x;
      void _used;
      next = { ...rest, status: 'active' };
    }
    if (codeUses !== null) next = { ...next, signInCodeUses: codeUses + 1 };
    return next;
  });
}

/** One store write (CAS, re-checked on a conflict). `false` when the fresh list refuses the sign-in. */
async function activateEditor(editors: EditorStore, editorId: string, tokenVersion: number, codeUses: number | null): Promise<boolean> {
  try {
    await editors.mutate(`studio: sign-in (${editorId})`, (list) => signInEditorList(list, editorId, tokenVersion, codeUses));
    return true;
  } catch (err) {
    if (err instanceof SignInRefused) return false;
    throw err;
  }
}

/** A code sign-in's result. `log` goes to the server log: it names the editor by id at most, never the code. */
export type CodeSignInResult =
  | { readonly ok: true; readonly claims: SessionClaims }
  | { readonly ok: false; readonly log: string };

/**
 * SIGN-IN WITH THE MAIL'S CODE — `studio-sign-in-code` D3: the browser where the code is typed is signed in.
 *
 * ⚠ One answer for every failure (the caller shows `invalid-code`): unknown address, revoked, wrong, expired, used or
 * throttled. An unknown address runs the same match loop against a placeholder (enumeration by time).
 * ⚠ One use: the success writes `signInCodeUses + 1` in the same write that activates an invited editor, and the
 * transformer re-checks the counter, so a second use of the same code (also a concurrent one) is refused.
 */
export async function redeemSignInCode(email: string, code: unknown, deps: LoginDeps): Promise<CodeSignInResult> {
  const now = deps.now?.() ?? new Date();
  if (!deps.throttle.tryConsume(throttleKey(email), now)) return { ok: false, log: 'throttled' };

  const normalized = email.trim().toLowerCase();
  const found = (await deps.editors.list()).find((e) => e.email.trim().toLowerCase() === normalized) ?? null;
  const editor = found !== null && found.status !== 'revoked' ? found : null;
  const typed = normalizeSignInCode(code);

  const match = signInCodeMatches(deps.sessionSecret, editor, typed, now, MAGIC_LINK_TTL_SECONDS);
  if (editor === null || !match) {
    return { ok: false, log: editor === null ? 'unknown or revoked address' : `${editor.id}: wrong, expired or used code` };
  }

  const ok = await activateEditor(deps.editors, editor.id, editor.tokenVersion, editor.signInCodeUses ?? 0);
  if (!ok) return { ok: false, log: `${editor.id}: the code was used or the editor changed meanwhile` };

  return { ok: true, claims: newSessionClaims(editor, now, deps) };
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

  return newSessionClaims(editor, now, deps);
}
