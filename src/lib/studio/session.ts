/**
 * SESSION — ALÁÍRT COOKIE, EDGE-KOMPATIBILISEN — `studio-editor-identity` 4.1, D6.
 *
 * ## ⚠ Miért Web Crypto, és miért NEM új függőség
 *
 * Ez a modul `globalThis.crypto.subtle`-t használ, ami EDGE-en és Node-on egyaránt él.
 * Ezért a `src/proxy.ts` (edge runtime) is tudja ellenőrizni az aláírást anélkül, hogy a
 * tárhoz nyúlna.
 *
 * The session HMAC stays on the `subtle` API: a HMAC-SHA256 signature and its check are a few lines, and `jose` would
 * add nothing here. `jose` is in the project since `studio-auto-connect` group 4, for one job only: checking a
 * Claude-issued identity assertion's ES256/RS256 signature against the issuer's key set (`oauth-ema.ts`), where
 * Anthropic asks for the vendor's library rather than our own signature code.
 *
 * ## ⚠⚠ A SESSION NEM OLVASSA A TÁRAT
 *
 * A cookie önhordó: az alany azonosítója, a kiadáskori `tokenVersion` és a lejárat benne
 * van, aláírva. A tár-olvasás a hívási út KÉSŐBBI pontján történik (`api-auth.ts`), ahol
 * a `tokenVersion` egyezését is ellenőrizzük.
 *
 * Ez szándékos kettéosztás: a proxy olcsón el tudja dönteni, hogy VAN-e érvényes aláírás,
 * a route pedig — ahol a tár amúgy is kéznél van — eldönti, hogy a hozzáférést nem
 * vonták-e vissza. A visszavonás így is a KÖVETKEZŐ kéréstől hat, mert a `tokenVersion`
 * egyezését minden kérés útján ellenőrizzük (7.4, 7.6).
 *
 * ## The proxy also renews, still without reading the store
 *
 * `studio-session-sliding-renewal`: on a Studio page request the proxy re-signs a session cookie that has under half
 * its lifetime left (`session-renewal.ts`), from the cookie and the env alone. It may therefore re-sign the cookie of
 * an editor revoked a moment ago; that token carries the same stale `tokenVersion` and the route refuses it as before.
 * This module and `session-renewal.ts` stay free of `node:crypto`, the store and the sign-in modules: both are in the
 * proxy's bundle.
 *
 * ## A `verify` a `subtle.verify`-ra bízza az összehasonlítást
 *
 * Nem kézzel hasonlítunk bájtokat: a `subtle.verify` időzítés-biztos, és nem lehet
 * elrontani egy korai `return`-nel.
 */

/** A cookie neve. ⚠ `__Host-` prefix: csak HTTPS-en, csak `Path=/`, domain nélkül. */
export const SESSION_COOKIE = '__Host-itstudio_session';

/**
 * THE DECLARED SESSION TIMES — family contract C1 (`aiplus-console-auth`) rule 7; `studio-session-sliding-renewal` D2.
 *
 * - **idle:** the session ends 6 to 12 h (at the default lifetime) after its last Studio request that reaches the
 *   proxy's renewal step. An open, visible pane on a page, menu or article view is use: its head watch polls
 *   `tarFejAction` every 4–32 s, so it stays signed in up to the cap. The idle lapse applies to a hidden or closed
 *   pane, a closed browser, or a view that mounts no head watch.
 * - **absolute:** 7 days after the sign-in, whatever the use.
 *
 * `SESSION_TTL_SECONDS` is the lifetime a sign-in or a renewal writes; `STUDIO_SESSION_TTL_SECONDS` can only shorten
 * it (`session-renewal.ts`). `SESSION_MAX_AGE_SECONDS` is the cap since the sign-in (`authAt`); no configuration
 * moves it.
 */
export const SESSION_TTL_SECONDS = 12 * 60 * 60;
export const SESSION_MAX_AGE_SECONDS = 7 * 86400;

/**
 * A TOKEN CÉLJA.
 *
 * ⚠⚠ NÉLKÜLE SEBEZHETŐSÉG. A magic link tokenje ugyanazzal a titokkal, ugyanabban az
 * alakban íródna alá, mint a session — tehát a LEVÉLBEN KIKÜLDÖTT tokent be lehetne
 * ragasztani session cookie-nak, és az aláírás-ellenőrzés átengedné. A magic link rövid
 * életű és e-mailben utazik (levelező-szerverek, továbbítás, logok); session-értékké
 * emelni pontosan az, amit nem szabad.
 *
 * A `purpose` a payload ALÁÍRT része, tehát nem írható át.
 */
export type TokenPurpose = 'session' | 'magic-link';

export type SessionClaims = {
  readonly purpose: TokenPurpose;
  readonly editorId: string;
  /** A kiadáskori `tokenVersion`. A visszavonás ezen fog (7.4). */
  readonly tokenVersion: number;
  /** Unix-MÁSODPERC. ⚠ Nem ezredmásodperc — a JWT-konvenció itt is érvényes. */
  readonly expiresAt: number;
  /**
   * Unix seconds of the original sign-in, for `purpose: 'session'` only. Every sign-in path sets it and every renewal
   * copies it unchanged; the cap (`SESSION_MAX_AGE_SECONDS`) counts from it. Absent on a token issued before
   * `studio-session-sliding-renewal` and on a magic-link token.
   */
  readonly authAt?: number;
};

/** How far in the future an `authAt` may be: clock skew between two instances, in seconds. */
const AUTH_AT_SKEW_SECONDS = 60;

const encoder = new TextEncoder();

function base64urlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64urlDecode(value: string): Uint8Array<ArrayBuffer> | null {
  // ⚠ Fail-closed: a rossz alfabétum NEM kivétel, hanem `null`. Egy dobás itt a
  // kérés-útra kerülne, és egy elrontott cookie 500-at adna 401 helyett.
  if (!/^[A-Za-z0-9_-]*$/.test(value)) return null;
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  try {
    const binary = atob(padded);
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  if (secret === '') {
    // ⚠ Az ÜRES titok nem „gyenge aláírás", hanem NINCS aláírás. Dobás, nem degradálás —
    // ugyanaz az elv, mint a tár fail-closed feloldásánál. A hívó ezt 503-ra fordítja
    // (üzemeltetési hiba), NEM 403-ra.
    throw new Error('[studio] STUDIO_SESSION_SECRET is missing — no session can be written or verified');
  }
  return globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/**
 * ÁLTALÁNOS aláírt token: `<payload>.<signature>`, mindkettő base64url.
 *
 * ⚠ Az OAuth (`oauth.ts`) ugyanezt a primitívet használja, de a SAJÁT titkával
 * (`STUDIO_OAUTH_SIGNING_SECRET`). A külön kulcs TARTOMÁNY-ELKÜLÖNÍTÉST ad: még ha a két
 * payload alakja egyszer egybe is esne, az egyik titokkal aláírt token a másikkal nem
 * ellenőrizhető. A `purpose` mező ezen FELÜL véd, nem helyette.
 */
export async function signPayload(payload: unknown, secret: string): Promise<string> {
  const key = await hmacKey(secret);
  const body = base64urlEncode(encoder.encode(JSON.stringify(payload)));
  const signature = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(body));
  return `${body}.${base64urlEncode(new Uint8Array(signature))}`;
}

/**
 * Az aláírás ellenőrzése, és a payload visszaadása NYERSEN. `null`, ha bármi nem stimmel.
 *
 * ⚠ A LEJÁRATOT és a CÉLT nem nézi — az a hívó dolga, mert payloadonként más a mezőnév.
 */
export async function verifyPayload(token: string, secret: string): Promise<unknown | null> {
  // ⚠⚠ A titok-ellenőrzés ELŐSZÖR: hiányzó titok mellett a `null` 401-et adna, holott a
  // valódi ok ÜZEMELTETÉSI (503), és a kettő nem mosható össze.
  const key = await hmacKey(secret);

  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  const body = token.slice(0, dot);
  const signature = base64urlDecode(token.slice(dot + 1));
  if (signature === null) return null;

  // ⚠ A `subtle.verify` időzítés-biztos. Kézzel bájtokat hasonlítani itt hiba volna.
  const ok = await globalThis.crypto.subtle.verify('HMAC', key, signature, encoder.encode(body));
  if (!ok) return null;

  const raw = base64urlDecode(body);
  if (raw === null) return null;
  try {
    return JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return null;
  }
}

/** Aláírt session-token. */
export async function signSession(claims: SessionClaims, secret: string): Promise<string> {
  return signPayload(claims, secret);
}

/**
 * A token ellenőrzése. `null`, ha BÁRMI nem stimmel — aláírás, alak, lejárat.
 *
 * ⚠ Egyetlen `null` mindenre, szándékosan: a hívó nem tud (és nem is kell tudnia)
 * különbséget tenni „hamis aláírás" és „lejárt" között. A különbségtétel oracle volna.
 */
export async function verifySession(
  token: string,
  secret: string,
  now: Date = new Date(),
  expectedPurpose: TokenPurpose = 'session',
): Promise<SessionClaims | null> {
  const parsed = await verifyPayload(token, secret);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;

  const c = parsed as Record<string, unknown>;
  // ⚠⚠ A CÉL ELŐBB, mint bármi más: egy magic-link token SOHA nem lehet session.
  if (c.purpose !== expectedPurpose) return null;
  if (typeof c.editorId !== 'string' || c.editorId === '') return null;
  if (typeof c.tokenVersion !== 'number' || !Number.isInteger(c.tokenVersion)) return null;
  if (typeof c.expiresAt !== 'number' || !Number.isFinite(c.expiresAt)) return null;

  // A lejárat AZ ALÁÍRÁS UTÁN — előbb tudni kell, hogy a payload a miénk.
  if (c.expiresAt * 1000 <= now.getTime()) return null;

  // `authAt` (`studio-session-sliding-renewal` D2), for a session token only; a magic-link token carries none and any
  // value there is ignored. A missing one is an old token and is accepted. A present one must be an integer, not later
  // than now + 60 s (clock skew), not later than `expiresAt`, and younger than the cap. The cap check is a second
  // line: a renewal never writes an `expiresAt` past `authAt + SESSION_MAX_AGE_SECONDS`.
  let authAt: number | undefined;
  if (expectedPurpose === 'session' && c.authAt !== undefined) {
    if (typeof c.authAt !== 'number' || !Number.isInteger(c.authAt)) return null;
    if (c.authAt * 1000 > now.getTime() + AUTH_AT_SKEW_SECONDS * 1000) return null;
    if (c.authAt > c.expiresAt) return null;
    if (now.getTime() >= (c.authAt + SESSION_MAX_AGE_SECONDS) * 1000) return null;
    authAt = c.authAt;
  }

  return {
    purpose: expectedPurpose,
    editorId: c.editorId,
    tokenVersion: c.tokenVersion,
    expiresAt: c.expiresAt,
    // Only when the token had one: no `authAt: undefined` key on an old-shape token's claims.
    ...(authAt !== undefined ? { authAt } : {}),
  };
}

/** A kérés cookie-fejlécéből. `null`, ha nincs vagy érvénytelen. */
export async function readSessionCookie(
  request: Request,
  secret: string,
  now: Date = new Date(),
): Promise<SessionClaims | null> {
  // ⚠ A cookie-ból olvasott token CSAK `session` célú lehet — az alapértelmezés itt
  // szándékosan nem paraméterezhető kívülről.
  const header = request.headers.get('cookie');
  if (header === null) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== SESSION_COOKIE) continue;
    return verifySession(part.slice(eq + 1).trim(), secret, now);
  }
  return null;
}

/**
 * A `Set-Cookie` érték.
 *
 * ⚠ `HttpOnly` (a JS ne olvassa), `Secure` (a `__Host-` prefix megköveteli),
 * `SameSite=Lax` és `Path=/` (szintén a prefix feltétele).
 *
 * ⚠ Miért `Lax` és nem `Strict`: a belépés magic linkről, tehát KÜLSŐ navigációról
 * érkezik (levélből). `Strict` mellett a cookie a beérkező navigációnál nem menne el, és
 * a szerkesztő a belépés után kijelentkezve találná magát — pont a magic link útján.
 */
export function sessionCookieHeader(token: string, maxAgeSeconds: number): string {
  const o = sessionCookieOptions(maxAgeSeconds);
  return [
    `${SESSION_COOKIE}=${token}`,
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
    `Path=${o.path}`,
    `Max-Age=${o.maxAge}`,
  ].join('; ');
}

/**
 * UGYANAZ a süti, a Next `cookies().set()` alakjában — a server action (`studio-password-login`
 * 3.6) nyers fejlécet nem állíthat.
 *
 * ⚠ A két alak EGY döntés: ha az egyik attribútuma változik, a másiké is. A `session.test.ts`
 * méri, hogy a kettő ugyanazt mondja.
 */
export function sessionCookieOptions(maxAgeSeconds: number): {
  readonly httpOnly: true;
  readonly secure: true;
  readonly sameSite: 'lax';
  readonly path: '/';
  readonly maxAge: number;
} {
  return { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: Math.max(0, Math.floor(maxAgeSeconds)) };
}

/** A kijelentkezés cookie-ja: azonnal lejár. */
export function clearSessionCookieHeader(): string {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}
