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
import type { Capability, Editor, Subject } from './types.ts';
import type { EditorStore } from './editors/store.ts';

/** 401 — NINCS alany. Megkülönböztetve a 403-tól (van alany, nincs képessége). */
export class UnauthenticatedError extends Error {
  /** Gépi kód. ⚠ Szándékosan DURVA szemcsézetű — l. a `reason` megjegyzését. */
  readonly code = 'unauthenticated';
  /**
   * ⚠ A részletes ok a NAPLÓBA való, nem a válaszba. Egy „lejárt titok" vs. „ismeretlen
   * alany" különbségtétel a támadónak megmondja, hogy eltalált-e egy létező titkot.
   */
  readonly reason: string;

  constructor(reason: string) {
    super('[studio] unauthenticated request');
    this.name = 'UnauthenticatedError';
    this.reason = reason;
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
  if (editor === null) throw new UnauthenticatedError(`${what}: ismeretlen alany`);
  if (editor.status !== 'active') throw new UnauthenticatedError(`${what}: the editor's status is ${editor.status}`);
  // A visszavonás MECHANIZMUSA — külön visszavonási lista nélkül (7.4).
  if (tokenVersion !== null && tokenVersion !== editor.tokenVersion) {
    throw new UnauthenticatedError(`${what}: stale tokenVersion (access was revoked)`);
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
          throw new UnauthenticatedError('oauth: expired access token');
        }
        const editor = assertUsable(await deps.editors.get(claims.editorId), claims.tokenVersion, 'oauth');
        return { editor, origin: 'machine' };
      }
    }

    // 1c. Szerkesztői agent-titok.
    //
    // ⚠ Végig kell nézni MINDEN aktív szerkesztő titkait — a titok maga hordozza, kié.
    // A lejárt és a visszavont titok NEM ír (7.2).
    for (const editor of await deps.editors.list()) {
      for (const secret of editor.secrets) {
        if (secret.revokedAt !== undefined) continue;
        if (!secretMatches(bearer, secret.hash)) continue;
        if (Date.parse(secret.expiresAt) <= now.getTime()) {
          throw new UnauthenticatedError('agent-secret: expired');
        }
        return { editor: assertUsable(editor, null, 'agent-titok'), origin: 'machine' };
      }
    }

    throw new UnauthenticatedError('bearer: no sign-in path recognised it');
  }

  // ── 2. SESSION COOKIE ⇒ `human`. ────────────────────────────────────────────
  const session = await deps.readSession(request);
  if (session !== null) {
    const editor = assertUsable(await deps.editors.get(session.editorId), session.tokenVersion, 'session');
    return { editor, origin: 'human' };
  }

  // ── 3. Se bearer, se session ⇒ NINCS alany. ─────────────────────────────────
  throw new UnauthenticatedError('sem bearer, sem session');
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
