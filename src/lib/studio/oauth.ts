/**
 * OAUTH 2.1 + PKCE — `studio-editor-identity` 4.6.
 *
 * ## ⚠ SAJÁT TITOK, szándékosan
 *
 * `STUDIO_OAUTH_SIGNING_SECRET`, NEM a session titka. A külön kulcs tartomány-elkülönítést
 * ad: egy OAuth-kód a session titkával nem ellenőrizhető, és fordítva. A `purpose` mező
 * ezen FELÜL véd, nem helyette — két egymástól független zár.
 *
 * ## ⚠⚠ CSAK S256, `plain` SOHA
 *
 * Az OAuth 2.1 kivezette a `plain` challenge-módot, és jó okkal: ott a `code_challenge`
 * AZONOS a `code_verifier`-rel, tehát aki elfogja az authorization-kérést, birtokolja a
 * verifiert is — a PKCE pont az ellen véd. A `plain` elfogadása itt nem „visszafelé
 * kompatibilitás", hanem a mechanizmus kikapcsolása.
 *
 * ## Az authorization-kód ÁLLAPOTMENTES, és ennek ára van
 *
 * Nincs adatbázis, tehát a kód aláírt és rövid életű, nem tárolt-és-elhasznált. Ebből
 * következik, hogy az érvényességi ablakon BELÜL elvileg újra beváltható.
 *
 * ⚠ Amit ez NEM jelent: a kód önmagában nem elég. A beváltáshoz a `code_verifier` is kell,
 * amit CSAK a kérést indító kliens ismer, és ami sosem utazik a böngésző-átirányításban.
 * Egy elfogott kód verifier nélkül használhatatlan — pontosan ez a PKCE ígérete.
 *
 * ## A refresh token — `studio-oauth-refresh` D1–D3
 *
 * Ugyanígy aláírt payload (`purpose: 'oauth-refresh'`), 30 napig él, és minden használat egy
 * ÚJ, újabb 30 napos tokent ad (csúszó ablak). ⚠ A használt token NEM érvénytelenül:
 * ehhez tár kellene (D3). A visszavonás továbbra is EGYETLEN út, a `tokenVersion` léptetése.
 */
import { signPayload, verifyPayload } from './session.ts';
import type { Editor } from './types.ts';

export const AUTH_CODE_TTL_SECONDS = 60;
/**
 * The express admin setup's scope (`studio-auto-connect` D8): it lets Claude turn auto-connect on and set the trusted
 * issuer, once. A code carries it only when a Studio admin approved the setup consent for Claude's client.
 */
export const EMA_SETUP_SCOPE = 'ema_issuer:manage';
/** The setup token's lifetime (D0): five minutes, used once at the setup endpoint. */
export const SETUP_TOKEN_TTL_SECONDS = 300;
export const ACCESS_TOKEN_TTL_SECONDS = 3600;
/** 30 nap az UTOLSÓ használattól — minden frissítés új ablakot nyit. */
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 86400;

/** ⚠ RFC 7636: a verifier 43–128 karakter, `[A-Za-z0-9-._~]`. */
const VERIFIER_RE = /^[A-Za-z0-9\-._~]{43,128}$/;

export type AuthorizationRequest = {
  readonly editorId: string;
  readonly tokenVersion: number;
  readonly clientId: string;
  readonly redirectUri: string;
  readonly codeChallenge: string;
  /** ⚠ Csak `S256`. A `plain` elutasítva. */
  readonly codeChallengeMethod: string;
  /**
   * The setup scope (D8), set only by the consent POST after it recomputed the grant on the server (client, redirect
   * URI, requested scope, the approver's capability). Any other value is refused.
   */
  readonly scope?: typeof EMA_SETUP_SCOPE;
};

export type AccessTokenClaims = {
  readonly editorId: string;
  readonly tokenVersion: number;
  readonly expiresAt: number;
};

/** Amit a token-végpont kiad: access token ÉS refresh token, mindig együtt. */
export type TokenPair = {
  readonly accessToken: string;
  readonly refreshToken: string;
};

/** What a code exchange yields (D0): the ordinary pair, or, for a setup code, a setup token and nothing else. */
export type CodeGrant =
  | { readonly kind: 'tokens'; readonly pair: TokenPair }
  | {
      readonly kind: 'setup';
      readonly setupToken: string;
      readonly editorId: string;
      readonly clientId: string;
      readonly redirectUri: string;
      /** A hash of the code: two exchanges of one code within its minute yield one usable setup token. */
      readonly jti: string;
      readonly expiresAt: number;
    };

/** The setup token's claims, as `verifySetupToken` returns them. */
export type SetupTokenClaims = {
  readonly editorId: string;
  readonly tokenVersion: number;
  readonly clientId: string;
  readonly jti: string;
  readonly expiresAt: number;
};

/** A refresh-ellenőrzéshez elég ennyi a szerkesztőből — a tár a hívónál marad. */
export type RefreshEditorLookup = (editorId: string) => Promise<Pick<Editor, 'status' | 'tokenVersion'> | null>;

export class OAuthError extends Error {
  /** ⚠ Az OAuth-szabvány hibakódjai — a kliens ezekre tud reagálni. */
  readonly code: 'invalid_request' | 'invalid_grant' | 'unsupported_challenge_method' | 'invalid_target' | 'access_denied';
  /**
   * A refusal OKA, naplóba szánt rövid kód (`expired`, `revoked`, …). ⚠ A kliens NEM kapja
   * meg: neki egyetlen rögzített üzenet jár, mert az ok a támadónak információ.
   */
  readonly reason: string | undefined;

  constructor(code: OAuthError['code'], message: string, reason?: string) {
    super(`[studio/oauth] ${message}`);
    this.name = 'OAuthError';
    this.code = code;
    this.reason = reason;
  }
}

const encoder = new TextEncoder();

/** BASE64URL(SHA256(verifier)) — a PKCE S256 transzformáció. */
export async function deriveChallenge(verifier: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(verifier));
  let binary = '';
  for (const b of new Uint8Array(digest)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlBytes(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * The access token, one hour, bound to the editor's `tokenVersion`. The JWT bearer grant (`oauth-ema.ts`,
 * `studio-auto-connect` D7) issues exactly this token, so the MCP server and `verifyAccessToken` see no difference.
 */
export function issueAccessToken(editorId: string, tokenVersion: number, secret: string, now: Date = new Date()): Promise<string> {
  return signAccessToken(editorId, tokenVersion, secret, now);
}

function signAccessToken(editorId: string, tokenVersion: number, secret: string, now: Date): Promise<string> {
  return signPayload(
    {
      purpose: 'oauth-access',
      editorId,
      tokenVersion,
      expiresAt: Math.floor(now.getTime() / 1000) + ACCESS_TOKEN_TTL_SECONDS,
    },
    secret,
  );
}

/**
 * A refresh token kiállítása — D1.
 *
 * ⚠ A `jti` 128 véletlen bit: ma csak két egyébként azonos token megkülönböztetésére jó, a
 * D3 újrahasználat-felismerése erre épül majd (a használt `jti` jelölője).
 */
export function issueRefreshToken(
  binding: { editorId: string; tokenVersion: number; clientId: string; redirectUri: string },
  secret: string,
  now: Date = new Date(),
): Promise<string> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  return signPayload(
    {
      purpose: 'oauth-refresh',
      editorId: binding.editorId,
      tokenVersion: binding.tokenVersion,
      clientId: binding.clientId,
      redirectUri: binding.redirectUri,
      jti: b64urlBytes(globalThis.crypto.getRandomValues(new Uint8Array(16))),
      issuedAt,
      expiresAt: issuedAt + REFRESH_TOKEN_TTL_SECONDS,
    },
    secret,
  );
}

/**
 * Az authorization-kód kiállítása.
 *
 * ⚠ A kód HORDOZZA a `clientId`-t, a `redirectUri`-t és a `codeChallenge`-t, aláírva —
 * tehát a beváltáskor mindhárom EGYEZÉSE ellenőrizhető állapot-tárolás nélkül.
 */
export async function issueAuthorizationCode(
  request: AuthorizationRequest,
  secret: string,
  now: Date = new Date(),
): Promise<string> {
  if (request.codeChallengeMethod !== 'S256') {
    throw new OAuthError(
      'unsupported_challenge_method',
      `only the S256 challenge method is supported, got: ${JSON.stringify(request.codeChallengeMethod)}. ` +
        'The `plain` method is not backward compatibility, it is PKCE switched off.',
    );
  }
  if (request.codeChallenge === '') throw new OAuthError('invalid_request', 'missing code_challenge');
  if (request.scope !== undefined && request.scope !== EMA_SETUP_SCOPE) throw new OAuthError('invalid_request', 'unknown scope');

  return signPayload(
    {
      purpose: 'oauth-code',
      editorId: request.editorId,
      tokenVersion: request.tokenVersion,
      clientId: request.clientId,
      redirectUri: request.redirectUri,
      codeChallenge: request.codeChallenge,
      ...(request.scope === EMA_SETUP_SCOPE ? { scope: EMA_SETUP_SCOPE } : {}),
      expiresAt: Math.floor(now.getTime() / 1000) + AUTH_CODE_TTL_SECONDS,
    },
    secret,
  );
}

/**
 * A kód beváltása access tokenre ÉS refresh tokenre.
 *
 * Dob `OAuthError`-t, ha a kód érvénytelen, lejárt, más kliensé, más redirect URI-ra szól,
 * vagy a `code_verifier` nem illik a challenge-hez.
 *
 * ⚠ A setup code (D8) is refused here: this function never yields an access token for one. The token route uses
 * `redeemAuthorizationCode`, which tells the two kinds apart.
 */
export async function exchangeAuthorizationCode(
  code: string,
  presented: { clientId: string; redirectUri: string; codeVerifier: string },
  secret: string,
  now: Date = new Date(),
): Promise<TokenPair> {
  const grant = await redeemAuthorizationCode(code, presented, secret, now);
  if (grant.kind !== 'tokens') throw new OAuthError('invalid_grant', 'a setup code yields no access token', 'setup_code');
  return grant.pair;
}

/**
 * The code exchange (D0): the same checks for every code (signature, purpose, expiry, client, redirect URI, PKCE), then
 * by the code's scope either the ordinary access and refresh tokens, or, for a setup code, ONLY a five-minute
 * `oauth-ema-setup` token: never an access token, never a refresh token.
 */
export async function redeemAuthorizationCode(
  code: string,
  presented: { clientId: string; redirectUri: string; codeVerifier: string },
  secret: string,
  now: Date = new Date(),
): Promise<CodeGrant> {
  if (!VERIFIER_RE.test(presented.codeVerifier)) {
    throw new OAuthError('invalid_request', 'the code_verifier shape is invalid (RFC 7636: 43–128 characters)');
  }

  const parsed = await verifyPayload(code, secret);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new OAuthError('invalid_grant', 'invalid authorization code');
  }
  const c = parsed as Record<string, unknown>;

  if (c.purpose !== 'oauth-code') throw new OAuthError('invalid_grant', 'the token is not an authorization code');
  if (typeof c.expiresAt !== 'number' || c.expiresAt * 1000 <= now.getTime()) {
    throw new OAuthError('invalid_grant', 'expired authorization code');
  }
  // ⚠ A kliens és a redirect URI EGYEZÉSE kötelező: enélkül egy elfogott kód egy másik,
  // támadó által birtokolt kliensnél volna beváltható.
  if (c.clientId !== presented.clientId) throw new OAuthError('invalid_grant', 'the code belongs to a different client');
  if (c.redirectUri !== presented.redirectUri) throw new OAuthError('invalid_grant', 'redirect_uri mismatch');

  const expected = await deriveChallenge(presented.codeVerifier);
  if (c.codeChallenge !== expected) throw new OAuthError('invalid_grant', 'the code_verifier does not match the challenge');

  if (typeof c.editorId !== 'string' || typeof c.tokenVersion !== 'number') {
    throw new OAuthError('invalid_grant', 'incomplete authorization code');
  }

  if (c.scope !== undefined) {
    if (c.scope !== EMA_SETUP_SCOPE) throw new OAuthError('invalid_grant', 'unknown scope on the code');
    const issuedAt = Math.floor(now.getTime() / 1000);
    const jti = `setup-${b64urlBytes(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(code))))}`;
    const expiresAt = issuedAt + SETUP_TOKEN_TTL_SECONDS;
    const setupToken = await signPayload(
      { purpose: 'oauth-ema-setup', editorId: c.editorId, tokenVersion: c.tokenVersion, clientId: presented.clientId, jti, scope: EMA_SETUP_SCOPE, expiresAt },
      secret,
    );
    return { kind: 'setup', setupToken, editorId: c.editorId, clientId: presented.clientId, redirectUri: presented.redirectUri, jti, expiresAt };
  }

  return {
    kind: 'tokens',
    pair: {
      accessToken: await signAccessToken(c.editorId, c.tokenVersion, secret, now),
      refreshToken: await issueRefreshToken(
        { editorId: c.editorId, tokenVersion: c.tokenVersion, clientId: presented.clientId, redirectUri: presented.redirectUri },
        secret,
        now,
      ),
    },
  };
}

/**
 * A refresh token beváltása — D2: új access token ÉS új, friss 30 napos refresh token.
 *
 * A sorrend: aláírás és alak, `purpose`, lejárat, kliens, a szerkesztő létezik és aktív, a
 * `tokenVersion` a mostani. Dob `OAuthError('invalid_grant', …, reason)`-t; a `reason` a
 * naplóé, a kliens a route-tól egyetlen rögzített üzenetet kap.
 *
 * ⚠ A `redirect_uri`-t NEM kérjük (RFC 6749 §6); a token a sajátját viszi tovább.
 */
export async function exchangeRefreshToken(
  token: string,
  presented: { clientId: string },
  lookupEditor: RefreshEditorLookup,
  secret: string,
  now: Date = new Date(),
): Promise<TokenPair> {
  const parsed = await verifyPayload(token, secret);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new OAuthError('invalid_grant', 'invalid refresh token', 'invalid');
  }
  const c = parsed as Record<string, unknown>;

  if (c.purpose !== 'oauth-refresh') throw new OAuthError('invalid_grant', 'the token is not a refresh token', 'purpose');
  if (typeof c.expiresAt !== 'number' || c.expiresAt * 1000 <= now.getTime()) {
    throw new OAuthError('invalid_grant', 'expired refresh token', 'expired');
  }
  if (c.clientId !== presented.clientId) throw new OAuthError('invalid_grant', 'the token belongs to a different client', 'client');
  if (
    typeof c.editorId !== 'string' ||
    c.editorId === '' ||
    typeof c.tokenVersion !== 'number' ||
    typeof c.redirectUri !== 'string'
  ) {
    throw new OAuthError('invalid_grant', 'incomplete refresh token', 'shape');
  }

  // ⚠ A visszavonás MECHANIZMUSA itt is ugyanaz, mint a hívási úton (`api-auth.ts`):
  // nem aktív szerkesztő, vagy léptetett `tokenVersion` ⇒ nincs új token.
  const editor = await lookupEditor(c.editorId);
  if (editor === null) throw new OAuthError('invalid_grant', 'unknown editor', 'editor');
  if (editor.status !== 'active') throw new OAuthError('invalid_grant', 'the editor is not active', 'inactive');
  if (editor.tokenVersion !== c.tokenVersion) {
    throw new OAuthError('invalid_grant', 'stale tokenVersion (access was revoked)', 'revoked');
  }

  return {
    accessToken: await signAccessToken(c.editorId, c.tokenVersion, secret, now),
    refreshToken: await issueRefreshToken(
      { editorId: c.editorId, tokenVersion: c.tokenVersion, clientId: c.clientId as string, redirectUri: c.redirectUri },
      secret,
      now,
    ),
  };
}

/**
 * Az access token ellenőrzése — ez az `AuthDeps.verifyOAuth` megvalósítása.
 *
 * ⚠ `null` mindenre, ami nem jó. A LEJÁRATOT szándékosan NEM itt nézzük: az `api-auth.ts`
 * teszi, hogy a hívási út EGY helyen döntsön az időről, és a teszt egy órával
 * eltolható legyen.
 */
export async function verifyAccessToken(token: string, secret: string): Promise<AccessTokenClaims | null> {
  const parsed = await verifyPayload(token, secret);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const c = parsed as Record<string, unknown>;

  if (c.purpose !== 'oauth-access') return null;
  if (typeof c.editorId !== 'string' || c.editorId === '') return null;
  if (typeof c.tokenVersion !== 'number' || !Number.isInteger(c.tokenVersion)) return null;
  if (typeof c.expiresAt !== 'number' || !Number.isFinite(c.expiresAt)) return null;

  return { editorId: c.editorId, tokenVersion: c.tokenVersion, expiresAt: c.expiresAt };
}

/**
 * The setup token's check (D0), used ONLY by the setup endpoint. `null` for anything else: another purpose (an access,
 * refresh or code token), another scope, a broken shape, or an expired token. Unlike `verifyAccessToken`, the expiry is
 * checked here: the setup endpoint has no other place that decides on time.
 */
export async function verifySetupToken(token: string, secret: string, now: Date = new Date()): Promise<SetupTokenClaims | null> {
  const parsed = await verifyPayload(token, secret);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const c = parsed as Record<string, unknown>;

  if (c.purpose !== 'oauth-ema-setup') return null;
  if (c.scope !== EMA_SETUP_SCOPE) return null;
  if (typeof c.editorId !== 'string' || c.editorId === '') return null;
  if (typeof c.tokenVersion !== 'number' || !Number.isInteger(c.tokenVersion)) return null;
  if (typeof c.clientId !== 'string' || c.clientId === '') return null;
  if (typeof c.jti !== 'string' || c.jti === '') return null;
  if (typeof c.expiresAt !== 'number' || !Number.isFinite(c.expiresAt) || c.expiresAt * 1000 <= now.getTime()) return null;

  return { editorId: c.editorId, tokenVersion: c.tokenVersion, clientId: c.clientId, jti: c.jti, expiresAt: c.expiresAt };
}
