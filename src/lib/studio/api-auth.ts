/**
 * HITELESÍTÉS — HÁROM BELÉPŐ, EGY ALANY — `studio-editor-identity` 3.1–3.5, D3.
 *
 * ## ⚠⚠ AZ EREDET A BELÉPÉSI PONTBÓL SZÁRMAZIK
 *
 * Session cookie ⇒ `human`. Bearer token ⇒ `machine`. A hívó NEM tudja állítani:
 * kérés-törzsből, fejlécből, paraméterből eredetet átvenni TILOS, és ez a modul nem is
 * néz oda.
 *
 * Ez a change legfontosabb SZERKEZETI védelme. Egy szabály, ami azt mondja „az agent
 * vallja be magát", pontosan attól nem véd, aki nem akarja bevallani. A származtatás a
 * kérdést megszünteti: nincs az a kérés, amivel egy gép embernek mondhatná magát.
 *
 * ## ⚠ A BEARER NYER, ha mindkettő jelen van — és ez az irány a biztonságos
 *
 * Ha egy kérés bearer tokent IS hoz és session cookie-t IS, az eredet `machine`.
 *
 * A fordított sorrend volna a lyuk: egy gép egy lopott vagy kölcsönkért session cookie-t
 * a saját bearerje MELLÉ téve `human` eredetet szerezne — és ezzel `content.publish`-t,
 * amit a gép-alany sosem kaphat meg. Így viszont a rosszabb eset az, hogy egy EMBER
 * véletlenül gépnek minősül, és KEVESEBB joga lesz. A kettő közül csak az egyik veszít
 * tartalmat.
 *
 * ## A lánc nem tudja, melyik belépőn érkezett
 *
 * A három bearer-út (gép-token, szerkesztői agent-titok, OAuth) UGYANARRA a `Subject`
 * alakra oldódik. A hívási lánc csak az eredetet és a képességeket látja — hogy melyik
 * belépő hozta, itt eldől és itt is marad.
 *
 * ## ⚠ Ez a modul SOSEM fut edge-en
 *
 * `node:crypto`-t használ (hash + időzítés-biztos összehasonlítás). A `src/proxy.ts`
 * edge runtime-on fut, ott ez nincs — a Studio API route-jai ezért Node runtime-ot
 * kérnek. Mérve (0.2): a proxy matchere amúgy is KIZÁRJA az `api`-t, tehát a kapuzás
 * kötelezően route-szintű.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

import { requireCapability } from './authz.ts';
import { SESSION_COOKIE } from './session.ts';
import type { Capability, Editor, Subject } from './types.ts';
import type { EditorStore } from './editors/store.ts';

/**
 * Why no subject was found: a closed list, written to the log by `kapuHibaValasz` and never put into an answer.
 * With it one log query tells an expired access token (the client refreshes and goes on) from a sign-in that really
 * ended, and from a call that brought nothing.
 *
 * - `no_credentials`: neither a bearer token nor a session cookie.
 * - `session_invalid`: a session cookie was sent, but it is expired, forged or malformed (one code for all three).
 * - `unrecognised_bearer`: a bearer token no sign-in path knows.
 * - `access_expired`: an OAuth access token past its lifetime; the client renews it with its refresh token.
 * - `secret_expired` / `secret_revoked`: an editor's agent secret past its date, or one that was revoked.
 * - `unknown_subject`: the token is ours, the editor it names is not in the store.
 * - `revoked`: the editor's access was revoked (status `revoked`).
 * - `inactive`: the editor is in another non-active status (an invitation not yet accepted).
 * - `stale_token_version`: an active editor whose `tokenVersion` was stepped after the token was issued, which is a
 *   password change or a restore after a revocation. The person signs in again.
 * - `other`: a caller that gave no code.
 */
export const AUTH_REFUSALS = [
  'no_credentials',
  'session_invalid',
  'unrecognised_bearer',
  'access_expired',
  'secret_expired',
  'secret_revoked',
  'unknown_subject',
  'revoked',
  'inactive',
  'stale_token_version',
  'other',
] as const;
export type AuthRefusal = (typeof AUTH_REFUSALS)[number];

/** 401 — NINCS alany. Megkülönböztetve a 403-tól (van alany, nincs képessége). */
export class UnauthenticatedError extends Error {
  /** Gépi kód. ⚠ Szándékosan DURVA szemcsézetű — l. a `reason` megjegyzését. */
  readonly code = 'unauthenticated';
  /**
   * ⚠ A részletes ok a NAPLÓBA való, nem a válaszba. Egy „lejárt titok" vs. „ismeretlen
   * alany" különbségtétel a támadónak megmondja, hogy eltalált-e egy létező titkot.
   */
  readonly reason: string;
  /** The same cause as a closed code, for the log line (`AUTH_REFUSALS`). */
  readonly refusal: AuthRefusal;

  constructor(reason: string, refusal: AuthRefusal = 'other') {
    super('[studio] unauthenticated request');
    this.name = 'UnauthenticatedError';
    this.reason = reason;
    this.refusal = refusal;
  }
}

/** A session-olvasó ÁLTAL visszaadott állítások. A session mechanizmusa a 4.1. */
export type SessionClaims = {
  readonly editorId: string;
  /** A kiadáskori `tokenVersion`. Eltérés ⇒ a hozzáférést visszavonták. */
  readonly tokenVersion: number;
};

/** Az OAuth access token állításai. A kiállítás a 4.6. */
export type OAuthClaims = {
  readonly editorId: string;
  readonly tokenVersion: number;
  /** Unix-másodperc. A lejárt tokent elutasítjuk. */
  readonly expiresAt: number;
};

/**
 * A FÜGGŐSÉGEK injektálva — ugyanaz az elv, mint a tár-transzportoknál: a selftest
 * hálózat és titok nélkül mérhesse a döntési fát.
 */
export type AuthDeps = {
  readonly editors: EditorStore;
  /** A session cookie olvasása és ellenőrzése (4.1). `null`, ha nincs érvényes session. */
  readonly readSession: (request: Request) => Promise<SessionClaims | null>;
  /** Az OAuth access token ellenőrzése (4.6). `null`, ha nem OAuth token vagy érvénytelen. */
  readonly verifyOAuth?: (token: string) => Promise<OAuthClaims | null>;
  /** A gép-fiók tokenje (`STUDIO_WRITE_TOKEN`) és az alanya. */
  readonly machineToken?: string;
  readonly machineEditorId?: string;
  readonly now?: () => Date;
};

/**
 * Időzítés-biztos összehasonlítás.
 *
 * ⚠ A hossz-eltérés önmagában is szivárogtat, ezért ELŐBB hash-elünk: két SHA-256 mindig
 * azonos hosszú, tehát a `timingSafeEqual` nem dob, és az összehasonlítás ideje nem függ
 * attól, hány karakter egyezett.
 */
function secretMatches(presented: string, storedHash: string): boolean {
  const a = createHash('sha256').update(presented, 'utf8').digest();
  let b: Buffer;
  try {
    b = Buffer.from(storedHash, 'hex');
  } catch {
    return false;
  }
  if (b.length !== a.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * ⚠ A TITOK magas entrópiájú, véletlen érték — ezért SHA-256 a helyes, nem scrypt.
 *
 * A jelszónál (4.3) FORDÍTVA igaz: ott scrypt kell, mert a jelszó alacsony entrópiájú és
 * szótárazható. A kettő felcserélése két különböző hiba: scrypt egy tokenre csak lassú,
 * SHA-256 egy jelszóra viszont sebezhetőség.
 */
export function hashSecret(presented: string): string {
  return createHash('sha256').update(presented, 'utf8').digest('hex');
}

/** Whether the request carries the Studio's session cookie at all, valid or not. */
function hasSessionCookie(request: Request): boolean {
  const header = request.headers.get('cookie');
  if (header === null) return false;
  return header.split(';').some((part) => part.slice(0, Math.max(0, part.indexOf('='))).trim() === SESSION_COOKIE);
}

function bearerOf(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (header === null) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? null;
}

/**
 * A rekord ALKALMAS-e alanynak.
 *
 * ⚠ Fail-closed: a nem `active` státusz itt bukik, nem a képesség-feloldásnál. A kettő
 * együtt redundáns, és szándékosan: a `capabilitiesOf` is üres halmazt ad rá. Egy
 * védelem, ami egy helyen él, egy refaktorálásnyira van a megszűnéstől.
 */
function assertUsable(editor: Editor | null, tokenVersion: number | null, what: string): Editor {
  if (editor === null) throw new UnauthenticatedError(`${what}: ismeretlen alany`, 'unknown_subject');
  if (editor.status !== 'active') throw new UnauthenticatedError(`${what}: the editor's status is ${editor.status}`, editor.status === 'revoked' ? 'revoked' : 'inactive');
  // A visszavonás MECHANIZMUSA — külön visszavonási lista nélkül (7.4).
  if (tokenVersion !== null && tokenVersion !== editor.tokenVersion) {
    throw new UnauthenticatedError(`${what}: stale tokenVersion (access was revoked)`, 'stale_token_version');
  }
  return editor;
}

/**
 * A HÁROM BELÉPŐ feloldása EGY alanyra.
 *
 * Dob `UnauthenticatedError`-t, ha nincs alany — MÉG AZ ÍRÁS ELŐTT (3.3).
 */
export async function resolveSubject(request: Request, deps: AuthDeps): Promise<Subject> {
  const now = deps.now?.() ?? new Date();
  const bearer = bearerOf(request);

  // ── 1. BEARER ⇒ `machine`. Elsőbbsége van a session felett — l. a fejlécet. ──
  if (bearer !== null) {
    // 1a. Gép-fiók token.
    if (deps.machineToken !== undefined && deps.machineToken !== '' && deps.machineEditorId !== undefined) {
      const expected = hashSecret(deps.machineToken);
      if (secretMatches(bearer, expected)) {
        const editor = assertUsable(await deps.editors.get(deps.machineEditorId), null, 'machine-token');
        return { editor, origin: 'machine' };
      }
    }

    // 1b. OAuth access token.
    if (deps.verifyOAuth !== undefined) {
      const claims = await deps.verifyOAuth(bearer);
      if (claims !== null) {
        if (claims.expiresAt * 1000 <= now.getTime()) {
          throw new UnauthenticatedError('oauth: expired access token', 'access_expired');
        }
        const editor = assertUsable(await deps.editors.get(claims.editorId), claims.tokenVersion, 'oauth');
        return { editor, origin: 'machine' };
      }
    }

    // 1c. Szerkesztői agent-titok.
    //
    // ⚠ Végig kell nézni MINDEN aktív szerkesztő titkait — a titok maga hordozza, kié.
    // A lejárt és a visszavont titok NEM ír (7.2).
    let revokedSecret = false;
    for (const editor of await deps.editors.list()) {
      for (const secret of editor.secrets) {
        if (secret.revokedAt !== undefined) {
          // Still refused; remembered only so the log can tell a revoked key in use from an unknown one.
          if (secretMatches(bearer, secret.hash)) revokedSecret = true;
          continue;
        }
        if (!secretMatches(bearer, secret.hash)) continue;
        if (Date.parse(secret.expiresAt) <= now.getTime()) {
          throw new UnauthenticatedError('agent-secret: expired', 'secret_expired');
        }
        return { editor: assertUsable(editor, null, 'agent-titok'), origin: 'machine' };
      }
    }

    if (revokedSecret) throw new UnauthenticatedError('agent-secret: revoked', 'secret_revoked');
    throw new UnauthenticatedError('bearer: no sign-in path recognised it', 'unrecognised_bearer');
  }

  // ── 2. SESSION COOKIE ⇒ `human`. ────────────────────────────────────────────
  const session = await deps.readSession(request);
  if (session !== null) {
    const editor = assertUsable(await deps.editors.get(session.editorId), session.tokenVersion, 'session');
    return { editor, origin: 'human' };
  }

  // ── 3. Se bearer, se session ⇒ NINCS alany. ─────────────────────────────────
  // A session cookie that was sent but did not verify is its own code. Presence only: expired, forged and malformed
  // stay one code, as `readSessionCookie` keeps them one `null`.
  if (hasSessionCookie(request)) throw new UnauthenticatedError('session: the cookie is not valid', 'session_invalid');
  throw new UnauthenticatedError('sem bearer, sem session', 'no_credentials');
}

/**
 * A STUDIO KAPUJA — minden Studio API route ELSŐ hívása.
 *
 * ⚠⚠ Minden route SAJÁT MAGA hívja. A `src/proxy.ts` matchere KIZÁRJA az `api`-t
 * (mérve, 0.2), tehát `/api/studio/*` a proxyn át sem megy — aki a proxyra bízná az
 * írófelület védelmét, nyitva hagyná az egészet. A `check:studio-gate` (8.2) méri, hogy
 * minden route hívja.
 *
 * 401 = nincs alany · 403 = van alany, nincs képessége. A kettő nem mosódik össze (3.4).
 */
export async function requireStudioGate(
  request: Request,
  deps: AuthDeps,
  capability: Capability,
): Promise<Subject> {
  const subject = await resolveSubject(request, deps); // dob 401-et
  requireCapability(subject, capability); // dob 403-at
  return subject;
}
