import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ACCESS_TOKEN_TTL_SECONDS,
  AUTH_CODE_TTL_SECONDS,
  OAuthError,
  REFRESH_TOKEN_TTL_SECONDS,
  deriveChallenge,
  exchangeAuthorizationCode,
  exchangeRefreshToken,
  issueAuthorizationCode,
  verifyAccessToken,
  type AuthorizationRequest,
  type RefreshEditorLookup,
} from './oauth.ts';
import { signSession, verifySession } from './session.ts';

// SELFTEST — `studio-editor-identity` 4.6.
//
// A tárgy: PKCE S256. A legfontosabb állítások: a `plain` mód elutasítva, és a kód a
// verifier nélkül használhatatlan.

const OAUTH_SECRET = 'oauth-titok-ami-eleg-hosszu-ahhoz-hogy-jo-legyen';
const SESSION_SECRET = 'session-titok-ami-mas-mint-az-oauth-e-es-eleg-hosszu';
const NOW = new Date('2026-09-24T12:00:00Z');
const VERIFIER = 'a'.repeat(43);

const authReq = (over: Partial<AuthorizationRequest> = {}): AuthorizationRequest => ({
  editorId: 'e1',
  tokenVersion: 1,
  clientId: 'pelda-editor',
  redirectUri: 'https://cowork.example/callback',
  codeChallenge: '',
  codeChallengeMethod: 'S256',
  ...over,
});

async function issued(over: Partial<AuthorizationRequest> = {}, now = NOW) {
  const challenge = await deriveChallenge(VERIFIER);
  return issueAuthorizationCode(authReq({ codeChallenge: challenge, ...over }), OAUTH_SECRET, now);
}

const present = (over: Partial<{ clientId: string; redirectUri: string; codeVerifier: string }> = {}) => ({
  clientId: 'pelda-editor',
  redirectUri: 'https://cowork.example/callback',
  codeVerifier: VERIFIER,
  ...over,
});

test('a teljes folyam: kód → csere → access token → ellenőrzés', async () => {
  const code = await issued();
  const { accessToken: access } = await exchangeAuthorizationCode(code, present(), OAUTH_SECRET, NOW);
  const claims = await verifyAccessToken(access, OAUTH_SECRET);
  assert.equal(claims?.editorId, 'e1');
  assert.equal(claims?.tokenVersion, 1);
  assert.equal(claims?.expiresAt, Math.floor(NOW.getTime() / 1000) + ACCESS_TOKEN_TTL_SECONDS);
});

test('⚠⚠ a `plain` challenge-mód ELUTASÍTVA — az OAuth 2.1 kivezette', async () => {
  await assert.rejects(
    () => issueAuthorizationCode(authReq({ codeChallenge: VERIFIER, codeChallengeMethod: 'plain' }), OAUTH_SECRET, NOW),
    (err: unknown) => {
      assert.ok(err instanceof OAuthError);
      assert.equal(err.code, 'unsupported_challenge_method');
      return true;
    },
  );
  // Az üres és a kitalált mód is elutasítva.
  for (const method of ['', 'S512', 'sha256', 's256']) {
    await assert.rejects(
      () => issueAuthorizationCode(authReq({ codeChallenge: 'x', codeChallengeMethod: method }), OAUTH_SECRET, NOW),
      OAuthError,
      method,
    );
  }
});

test('⚠⚠ a kód a VERIFIER nélkül használhatatlan — ez a PKCE ígérete', async () => {
  const code = await issued();
  // Egy elfogott kód, MÁS verifierrel.
  await assert.rejects(
    () => exchangeAuthorizationCode(code, present({ codeVerifier: 'b'.repeat(43) }), OAUTH_SECRET, NOW),
    (err: unknown) => {
      assert.ok(err instanceof OAuthError);
      assert.equal(err.code, 'invalid_grant');
      assert.match(err.message, /does not match the challenge/);
      return true;
    },
  );
});

test('⚠ a kód MÁS kliensnél nem váltható be', async () => {
  const code = await issued();
  await assert.rejects(
    () => exchangeAuthorizationCode(code, present({ clientId: 'tamado-kliens' }), OAUTH_SECRET, NOW),
    /different client/,
  );
});

test('⚠ az eltérő redirect_uri elutasítva', async () => {
  const code = await issued();
  await assert.rejects(
    () => exchangeAuthorizationCode(code, present({ redirectUri: 'https://tamado.example/cb' }), OAUTH_SECRET, NOW),
    /redirect_uri/,
  );
});

test('a lejárt kód elutasítva', async () => {
  const code = await issued();
  const late = new Date(NOW.getTime() + (AUTH_CODE_TTL_SECONDS + 1) * 1000);
  await assert.rejects(() => exchangeAuthorizationCode(code, present(), OAUTH_SECRET, late), /expired/);
});

test('⚠ a verifier ALAKJA ellenőrzött (RFC 7636: 43–128)', async () => {
  const code = await issued();
  for (const bad of ['', 'rovid', 'a'.repeat(42), 'a'.repeat(129), `${'a'.repeat(42)}!`]) {
    await assert.rejects(
      () => exchangeAuthorizationCode(code, present({ codeVerifier: bad }), OAUTH_SECRET, NOW),
      (err: unknown) => {
        assert.ok(err instanceof OAuthError);
        assert.equal(err.code, 'invalid_request');
        return true;
      },
      JSON.stringify(bad),
    );
  }
});

test('⚠⚠ TARTOMÁNY-ELKÜLÖNÍTÉS: a session titkával aláírt token nem OAuth-kód, és fordítva', async () => {
  const code = await issued();
  // A session titkával nem ellenőrizhető.
  await assert.rejects(() => exchangeAuthorizationCode(code, present(), SESSION_SECRET, NOW), /invalid authorization code/);

  // És egy session token nem váltható be OAuth-kódként — még a SAJÁT titkával sem.
  const sessionToken = await signSession(
    { purpose: 'session', editorId: 'e1', tokenVersion: 1, expiresAt: Math.floor(NOW.getTime() / 1000) + 600 },
    OAUTH_SECRET,
  );
  await assert.rejects(() => exchangeAuthorizationCode(sessionToken, present(), OAUTH_SECRET, NOW), /not an authorization code/);
});

test('⚠ az ACCESS token nem fogadható el session cookie-ként', async () => {
  const code = await issued();
  const { accessToken: access } = await exchangeAuthorizationCode(code, present(), OAUTH_SECRET, NOW);
  assert.equal(await verifySession(access, OAUTH_SECRET, NOW), null);
});

test('⚠ az authorization KÓD nem access token', async () => {
  const code = await issued();
  assert.equal(await verifyAccessToken(code, OAUTH_SECRET), null);
});

test('a hamisított access token elutasítva', async () => {
  assert.equal(await verifyAccessToken('hamis.token', OAUTH_SECRET), null);
  assert.equal(await verifyAccessToken('', OAUTH_SECRET), null);
});

test('a challenge-származtatás megfelel az RFC 7636 S256 alakjának', async () => {
  // RFC 7636 B. függelék referencia-vektora.
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  assert.equal(await deriveChallenge(verifier), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});

// ── studio-oauth-refresh 3.1 ────────────────────────────────────────────────────
//
// A tárgy: a 30 napos csúszó refresh token. A legfontosabb állítások: a visszavonás
// (`tokenVersion`) a refresh tokenre is hat, és egy refresh token semmi másnak nem megy át.

const editorV = (tokenVersion = 1, status: 'active' | 'revoked' = 'active'): RefreshEditorLookup =>
  async (id) => (id === 'e1' ? ({ status, tokenVersion } as Awaited<ReturnType<RefreshEditorLookup>>) : null);

async function signedIn() {
  return exchangeAuthorizationCode(await issued(), present(), OAUTH_SECRET, NOW);
}

const after = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);

async function refusedWith(promise: Promise<unknown>, reason: string) {
  await assert.rejects(promise, (err: unknown) => {
    assert.ok(err instanceof OAuthError);
    assert.equal(err.code, 'invalid_grant');
    assert.equal(err.reason, reason);
    return true;
  });
}

test('REQ refresh: a lejárt access token után a refresh token új access tokent ÉS új refresh tokent ad', async () => {
  const { refreshToken } = await signedIn();
  const later = after(ACCESS_TOKEN_TTL_SECONDS + 60);
  const next = await exchangeRefreshToken(refreshToken, { clientId: 'pelda-editor' }, editorV(), OAUTH_SECRET, later);
  const claims = await verifyAccessToken(next.accessToken, OAUTH_SECRET);
  assert.equal(claims?.editorId, 'e1');
  assert.equal(claims?.expiresAt, Math.floor(later.getTime() / 1000) + ACCESS_TOKEN_TTL_SECONDS);
  assert.notEqual(next.refreshToken, refreshToken);
});

test('⚠ csúszó ablak: a 29. napon frissített token újabb 30 napig él, a régi lejárata után is', async () => {
  const { refreshToken } = await signedIn();
  const day29 = after(29 * 86400);
  const rotated = await exchangeRefreshToken(refreshToken, { clientId: 'pelda-editor' }, editorV(), OAUTH_SECRET, day29);
  // A 45. nap: az ELSŐ token már lejárt, a forgatott még él.
  const day45 = after(45 * 86400);
  await refusedWith(exchangeRefreshToken(refreshToken, { clientId: 'pelda-editor' }, editorV(), OAUTH_SECRET, day45), 'expired');
  await exchangeRefreshToken(rotated.refreshToken, { clientId: 'pelda-editor' }, editorV(), OAUTH_SECRET, day45);
});

test('⚠ 30 nap + 1 s használat nélkül: elutasítva', async () => {
  const { refreshToken } = await signedIn();
  await exchangeRefreshToken(refreshToken, { clientId: 'pelda-editor' }, editorV(), OAUTH_SECRET, after(REFRESH_TOKEN_TTL_SECONDS - 1));
  await refusedWith(
    exchangeRefreshToken(refreshToken, { clientId: 'pelda-editor' }, editorV(), OAUTH_SECRET, after(REFRESH_TOKEN_TTL_SECONDS + 1)),
    'expired',
  );
});

test('⚠⚠ visszavonás: a léptetett tokenVersion a refresh tokent is érvényteleníti', async () => {
  const { refreshToken } = await signedIn();
  await refusedWith(exchangeRefreshToken(refreshToken, { clientId: 'pelda-editor' }, editorV(2), OAUTH_SECRET, NOW), 'revoked');
});

test('⚠ a nem aktív és az ismeretlen szerkesztő nem kap új tokent', async () => {
  const { refreshToken } = await signedIn();
  await refusedWith(exchangeRefreshToken(refreshToken, { clientId: 'pelda-editor' }, editorV(1, 'revoked'), OAUTH_SECRET, NOW), 'inactive');
  await refusedWith(exchangeRefreshToken(refreshToken, { clientId: 'pelda-editor' }, async () => null, OAUTH_SECRET, NOW), 'editor');
});

test('⚠ más kliens refresh tokenje elutasítva', async () => {
  const { refreshToken } = await signedIn();
  await refusedWith(exchangeRefreshToken(refreshToken, { clientId: 'tamado-kliens' }, editorV(), OAUTH_SECRET, NOW), 'client');
});

test('⚠⚠ TARTOMÁNY-ELKÜLÖNÍTÉS: a refresh token nem access token, nem kód, nem session — és fordítva', async () => {
  const { accessToken, refreshToken } = await signedIn();
  assert.equal(await verifyAccessToken(refreshToken, OAUTH_SECRET), null);
  assert.equal(await verifySession(refreshToken, OAUTH_SECRET, NOW), null);
  await assert.rejects(() => exchangeAuthorizationCode(refreshToken, present(), OAUTH_SECRET, NOW), /not an authorization code/);
  // Fordítva: access token és kód nem váltható be refresh tokenként.
  await refusedWith(exchangeRefreshToken(accessToken, { clientId: 'pelda-editor' }, editorV(), OAUTH_SECRET, NOW), 'purpose');
  await refusedWith(exchangeRefreshToken(await issued(), { clientId: 'pelda-editor' }, editorV(), OAUTH_SECRET, NOW), 'purpose');
  // Más titokkal aláírt, és hamis token.
  await refusedWith(exchangeRefreshToken(refreshToken, { clientId: 'pelda-editor' }, editorV(), SESSION_SECRET, NOW), 'invalid');
  await refusedWith(exchangeRefreshToken('hamis.token', { clientId: 'pelda-editor' }, editorV(), OAUTH_SECRET, NOW), 'invalid');
});
