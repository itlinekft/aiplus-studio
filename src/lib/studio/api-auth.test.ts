import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  AUTH_REFUSALS,
  UnauthenticatedError,
  hashSecret,
  requireStudioGate,
  resolveSubject,
  type AuthDeps,
  type SessionClaims,
} from './api-auth.ts';
import { MissingCapabilityError } from './authz.ts';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
  deriveChallenge,
  exchangeAuthorizationCode,
  exchangeRefreshToken,
  issueAuthorizationCode,
  OAuthError,
  verifyAccessToken,
} from './oauth.ts';
import { renewSessionCookie } from './session-renewal.ts';
import { SESSION_COOKIE, readSessionCookie, signSession, verifySession } from './session.ts';
import type { Editor, EditorSecret } from './types.ts';
import type { EditorStore } from './editors/store.ts';

// SELFTEST — `studio-editor-identity` 3.1–3.5, D3.
//
// A tárgy: az EREDET SZÁRMAZTATÁSA. A legfontosabb állítás az, hogy a hívó semmilyen
// módon nem tudja magát embernek mondani, ha bearer tokennel jött.

const NOW = new Date('2026-09-24T12:00:00Z');
const later = (ms: number) => new Date(NOW.getTime() + ms).toISOString();

const secret = (over: Partial<EditorSecret> = {}): EditorSecret => ({
  id: 's1',
  hash: hashSecret('titok-abc'),
  createdAt: NOW.toISOString(),
  expiresAt: later(86_400_000),
  ...over,
});

const editor = (over: Partial<Editor> = {}): Editor => ({
  id: 'e1',
  kind: 'human',
  email: 'a@b.hu',
  displayName: 'A',
  role: 'admin',
  status: 'active',
  tokenVersion: 1,
  secrets: [],
  ...over,
});

function deps(editors: readonly Editor[], over: Partial<AuthDeps> = {}): AuthDeps {
  const store: EditorStore = {
    async list() {
      return editors;
    },
    async get(id) {
      return editors.find((e) => e.id === id) ?? null;
    },
    async mutate() {
      throw new Error('a selftest nem mutál');
    },
  };
  return { editors: store, readSession: async () => null, now: () => NOW, ...over };
}

const req = (init: { bearer?: string; body?: unknown; headers?: Record<string, string> } = {}) =>
  new Request('https://pelda.hu/api/studio/x', {
    method: 'POST',
    headers: {
      ...(init.bearer !== undefined ? { authorization: `Bearer ${init.bearer}` } : {}),
      ...(init.headers ?? {}),
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });

const session = (claims: SessionClaims) => async () => claims;

test('⚠⚠ a GÉP nem mondhatja magát embernek — sem törzsből, sem fejlécből, sem paraméterből', async () => {
  const e = editor({ secrets: [secret()] });
  const request = new Request('https://pelda.hu/api/studio/x?origin=human', {
    method: 'POST',
    headers: {
      authorization: 'Bearer titok-abc',
      'x-origin': 'human',
      'x-studio-origin': 'human',
    },
    body: JSON.stringify({ origin: 'human', subject: { origin: 'human' } }),
  });
  const subject = await resolveSubject(request, deps([e]));
  assert.equal(subject.origin, 'machine', 'a kérésben állított eredet átment');
  assert.equal(subject.editor.id, 'e1');
});

test('⚠ a BEARER nyer a session felett — a fordított sorrend volna a lyuk', async () => {
  const e = editor({ secrets: [secret()] });
  const d = deps([e], { readSession: session({ editorId: 'e1', tokenVersion: 1 }) });
  const subject = await resolveSubject(req({ bearer: 'titok-abc' }), d);
  // Egy gép, ami egy session cookie-t a saját bearerje mellé tesz, NEM szerez human
  // eredetet — és így content.publish-t sem.
  assert.equal(subject.origin, 'machine');
});

test('a session cookie ⇒ human', async () => {
  const d = deps([editor()], { readSession: session({ editorId: 'e1', tokenVersion: 1 }) });
  const subject = await resolveSubject(req(), d);
  assert.equal(subject.origin, 'human');
});

test('⚠ a három belépő UGYANARRA az alakra oldódik — a lánc nem tudja, melyik hozta', async () => {
  const e = editor({ secrets: [secret()] });
  const shapes = [
    await resolveSubject(req({ bearer: 'gep-token' }), deps([e], { machineToken: 'gep-token', machineEditorId: 'e1' })),
    await resolveSubject(req({ bearer: 'titok-abc' }), deps([e])),
    await resolveSubject(
      req({ bearer: 'oauth-jwt' }),
      deps([e], { verifyOAuth: async () => ({ editorId: 'e1', tokenVersion: 1, expiresAt: NOW.getTime() / 1000 + 600 }) }),
    ),
  ];
  for (const s of shapes) {
    assert.deepEqual(Object.keys(s).sort(), ['editor', 'origin']);
    assert.equal(s.origin, 'machine');
    assert.equal(s.editor.id, 'e1');
  }
});

test('3.3 — alany nélküli kérés elutasítva, MÉG az írás előtt', async () => {
  await assert.rejects(() => resolveSubject(req(), deps([editor()])), UnauthenticatedError);
  await assert.rejects(() => resolveSubject(req({ bearer: 'nem-letezo' }), deps([editor()])), UnauthenticatedError);
});

test('⚠ ismeretlen alanyú session elutasítva', async () => {
  const d = deps([editor()], { readSession: session({ editorId: 'nincs-ilyen', tokenVersion: 1 }) });
  await assert.rejects(() => resolveSubject(req(), d), UnauthenticatedError);
});

test('⚠ a VISSZAVONÁS hat: elavult tokenVersion ⇒ 401', async () => {
  const e = editor({ tokenVersion: 2 }); // a tárban léptetve
  const d = deps([e], { readSession: session({ editorId: 'e1', tokenVersion: 1 }) }); // a token régi
  await assert.rejects(() => resolveSubject(req(), d), (err: unknown) => {
    assert.ok(err instanceof UnauthenticatedError);
    assert.match(err.reason, /tokenVersion/);
    return true;
  });
});

test('⚠ a nem AKTÍV szerkesztő elutasítva a hitelesítésnél is, nem csak a jogosultságnál', async () => {
  for (const status of ['invited', 'revoked'] as const) {
    const d = deps([editor({ status })], { readSession: session({ editorId: 'e1', tokenVersion: 1 }) });
    await assert.rejects(() => resolveSubject(req(), d), UnauthenticatedError, status);
  }
});

test('⚠ a LEJÁRT agent-titok nem ír', async () => {
  const e = editor({ secrets: [secret({ expiresAt: later(-1000) })] });
  await assert.rejects(() => resolveSubject(req({ bearer: 'titok-abc' }), deps([e])), (err: unknown) => {
    assert.ok(err instanceof UnauthenticatedError);
    assert.match(err.reason, /expired/);
    return true;
  });
});

test('⚠ a VISSZAVONT titok nem is illeszkedik — a többi titok viszont működik', async () => {
  const e = editor({
    secrets: [
      secret({ id: 's-revoked', hash: hashSecret('regi'), revokedAt: NOW.toISOString() }),
      secret({ id: 's-live', hash: hashSecret('uj') }),
    ],
  });
  await assert.rejects(() => resolveSubject(req({ bearer: 'regi' }), deps([e])), UnauthenticatedError);
  assert.equal((await resolveSubject(req({ bearer: 'uj' }), deps([e]))).editor.id, 'e1');
});

test('a lejárt OAuth token elutasítva', async () => {
  const d = deps([editor()], {
    verifyOAuth: async () => ({ editorId: 'e1', tokenVersion: 1, expiresAt: NOW.getTime() / 1000 - 1 }),
  });
  await assert.rejects(() => resolveSubject(req({ bearer: 'x' }), d), /unauthenticated request/);
});

test('⚠ a 401 üzenete NEM árulja el, eltalált-e létező titkot', async () => {
  const e = editor({ secrets: [secret()] });
  const wrong = await resolveSubject(req({ bearer: 'titok-abc' }), deps([e])).then(() => null, (err) => err);
  assert.equal(wrong, null, 'a helyes titok nem ment át');

  const errors = await Promise.all(
    ['teljesen-mas', 'titok-abd'].map((t) =>
      resolveSubject(req({ bearer: t }), deps([e])).then(() => null, (err: UnauthenticatedError) => err.message),
    ),
  );
  assert.equal(errors[0], errors[1], 'a két hibaüzenet különbözik — ez oracle');
});

test('3.4 — 401 = nincs alany, 403 = alany képesség nélkül, és a kettő NEM mosódik össze', async () => {
  // Nincs alany ⇒ 401
  await assert.rejects(
    () => requireStudioGate(req(), deps([editor()]), 'content.write'),
    UnauthenticatedError,
  );

  // Van alany, nincs képessége ⇒ 403
  const olvaso = editor({ role: 'olvaso' });
  const d = deps([olvaso], { readSession: session({ editorId: 'e1', tokenVersion: 1 }) });
  await assert.rejects(() => requireStudioGate(req(), d, 'content.write'), MissingCapabilityError);

  // Van alany, van képessége ⇒ átmegy
  const admin = deps([editor()], { readSession: session({ editorId: 'e1', tokenVersion: 1 }) });
  assert.equal((await requireStudioGate(req(), admin, 'content.write')).origin, 'human');
});

// ⚠⚠ ÁTÍRVA 2026-09-26 (`studio-destructive-ops` D1), NEM TÖRÖLVE. A KAPU szintjén a
// `content.publish` a gép-alanynak MA ÁTMEGY — a korlát a MŰVELETRE költözött
// (`requireConfirmedDestructive`). Amit itt mérni kell, az ezért az, hogy a kapu az EREDETET
// helyesen `machine`-nak állapítja meg: erre épül a művelet-kapu, és ha ez elcsúszna, a
// destruktív őr egy gépet embernek látna, és terv nélkül engedné át.
test('⚠⚠ a kapu a GÉP-alanyt publikálásra ÁTENGEDI, de `machine` EREDETTEL — erre épül a művelet-kapu', async () => {
  const e = editor({ role: 'admin', secrets: [secret()] });
  const gep = await requireStudioGate(req({ bearer: 'titok-abc' }), deps([e]), 'content.publish');
  assert.equal(gep.origin, 'machine', 'a bearer-rel érkező hívó nem machine eredetű — a művelet-kapu vak lenne rá');

  // Ugyanaz az ember a FELÜLETRŐL: human eredet, és a művelet-kapu terv nélkül is átengedi.
  const human = deps([e], { readSession: session({ editorId: 'e1', tokenVersion: 1 }) });
  assert.equal((await requireStudioGate(req(), human, 'content.publish')).origin, 'human');
});

test('⚠ a kapu a SZERKESZTŐ szerepet továbbra is elutasítja publikálásra — a tábla dönt', async () => {
  const e = editor({ role: 'szerkeszto', secrets: [secret()] });
  await assert.rejects(
    () => requireStudioGate(req({ bearer: 'titok-abc' }), deps([e]), 'content.publish'),
    MissingCapabilityError,
    'a szerep-korlát is eltűnt a MACHINE_DENIED kiürítésével',
  );
});

test('a hibás hash-alakú titok nem borít, csak nem illeszkedik', async () => {
  const e = editor({ secrets: [secret({ hash: 'nem-hex-zzz' })] });
  await assert.rejects(() => resolveSubject(req({ bearer: 'barmi' }), deps([e])), UnauthenticatedError);
});

// ── The connector across a long job ──────────────────────────────────────────────────────────────────────────────
//
// What a person's Claude does while a design job runs past the access token's hour: the gate refuses the expired token
// with the closed code `access_expired`, the client renews it with its refresh token, and the same gate accepts the
// new one. Real tokens, a moved clock, no network. Every id and secret is invented.

const OAUTH_SECRET = 'invented-oauth-signing-secret-0123456789';
const CLIENT = { clientId: 'invented-client', redirectUri: 'https://client.example/cb' };
const at = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);
const refusalOf = (p: Promise<unknown>) =>
  p.then(
    () => 'accepted',
    (err: unknown) => (err instanceof UnauthenticatedError ? err.refusal : `unexpected: ${String(err)}`),
  );

async function connect(e: Editor) {
  const verifier = 'v'.repeat(64);
  const code = await issueAuthorizationCode(
    { editorId: e.id, tokenVersion: e.tokenVersion, ...CLIENT, codeChallenge: await deriveChallenge(verifier), codeChallengeMethod: 'S256' },
    OAUTH_SECRET,
    NOW,
  );
  return exchangeAuthorizationCode(code, { ...CLIENT, codeVerifier: verifier }, OAUTH_SECRET, NOW);
}

const oauthDeps = (editors: readonly Editor[], when: Date, sessionReads: { n: number } = { n: 0 }) =>
  deps(editors, {
    now: () => when,
    verifyOAuth: (t) => verifyAccessToken(t, OAUTH_SECRET),
    readSession: async () => {
      sessionReads.n += 1;
      return null;
    },
  });

test('a job that runs past the access token’s hour: expired → renewed with the refresh token → accepted again, three times over', async () => {
  const e = editor();
  const lookup = async (id: string) => (id === e.id ? e : null);
  let pair = await connect(e);
  let issued = 0;
  const renewedAt: number[] = [];
  const sessionReads = { n: 0 };

  // Signed in 50 minutes before the job starts; the job then runs for hours, a call every few minutes.
  for (const minute of [50, 59, 61, 85, 125, 190]) {
    const when = at(minute * 60);
    let seen = await refusalOf(resolveSubject(req({ bearer: pair.accessToken }), oauthDeps([e], when, sessionReads)));
    if (minute * 60 >= issued + ACCESS_TOKEN_TTL_SECONDS) {
      assert.equal(seen, 'access_expired', `minute ${minute}: the old access token is refused as expired, nothing else`);
      pair = await exchangeRefreshToken(pair.refreshToken, { clientId: CLIENT.clientId }, lookup, OAUTH_SECRET, when);
      issued = minute * 60;
      renewedAt.push(minute);
      seen = await refusalOf(resolveSubject(req({ bearer: pair.accessToken }), oauthDeps([e], when, sessionReads)));
    }
    assert.equal(seen, 'accepted', `minute ${minute}: the call goes through`);
  }
  assert.deepEqual(renewedAt, [61, 125, 190], 'three renewals carried the job, each with the refresh token the one before returned');
  // The Studio's browser session (12 hours, its own cookie) plays no part: a bearer call never reads it.
  assert.equal(sessionReads.n, 0);
});

test('where a new sign-in really is needed, the code says which case it is: idle past the refresh window, or revoked', async () => {
  const e = editor();
  const lookup = async (id: string) => (id === e.id ? e : null);
  const pair = await connect(e);

  // Not used for the whole refresh window: the access token is expired and the refresh token is refused.
  const idle = at(REFRESH_TOKEN_TTL_SECONDS + 1);
  assert.equal(await refusalOf(resolveSubject(req({ bearer: pair.accessToken }), oauthDeps([e], idle))), 'access_expired');
  await assert.rejects(
    () => exchangeRefreshToken(pair.refreshToken, { clientId: CLIENT.clientId }, lookup, OAUTH_SECRET, idle),
    (err: unknown) => err instanceof OAuthError && err.code === 'invalid_grant' && err.reason === 'expired',
  );

  // A password change steps `tokenVersion`: the live access token stops at once, and so does the refresh.
  const stepped = editor({ tokenVersion: e.tokenVersion + 1 });
  const soon = at(600);
  assert.equal(await refusalOf(resolveSubject(req({ bearer: pair.accessToken }), oauthDeps([stepped], soon))), 'stale_token_version');
  await assert.rejects(
    () => exchangeRefreshToken(pair.refreshToken, { clientId: CLIENT.clientId }, async () => stepped, OAUTH_SECRET, soon),
    (err: unknown) => err instanceof OAuthError && err.reason === 'revoked',
  );
});

test('every 401 carries one closed code for the log', async () => {
  const e = editor({ secrets: [secret({ expiresAt: later(-1000) }), secret({ id: 's2', hash: hashSecret('revoked-key'), revokedAt: NOW.toISOString() })] });
  const pair = await connect(e);
  const cookie = (value: string) => new Request('https://pelda.hu/api/studio/x', { headers: { cookie: `other=1; __Host-itstudio_session=${value}` } });
  // Each case starts inside the loop: a promise created ahead of its handler could reject unhandled.
  const cases: readonly (readonly [string, () => Promise<unknown>])[] = [
    ['no_credentials', () => resolveSubject(req(), deps([e]))],
    ['session_invalid', () => resolveSubject(cookie('expired-or-forged'), deps([e]))],
    ['unrecognised_bearer', () => resolveSubject(req({ bearer: 'nothing-knows-this' }), deps([e]))],
    ['secret_expired', () => resolveSubject(req({ bearer: 'titok-abc' }), deps([e]))],
    ['secret_revoked', () => resolveSubject(req({ bearer: 'revoked-key' }), deps([e]))],
    ['access_expired', () => resolveSubject(req({ bearer: pair.accessToken }), oauthDeps([e], at(ACCESS_TOKEN_TTL_SECONDS)))],
    ['unknown_subject', () => resolveSubject(req({ bearer: pair.accessToken }), oauthDeps([], at(60)))],
    ['revoked', () => resolveSubject(req({ bearer: pair.accessToken }), oauthDeps([editor({ status: 'revoked', tokenVersion: 2 })], at(60)))],
    ['inactive', () => resolveSubject(req({ bearer: pair.accessToken }), oauthDeps([editor({ status: 'invited' })], at(60)))],
    ['stale_token_version', () => resolveSubject(req({ bearer: pair.accessToken }), oauthDeps([editor({ tokenVersion: 9 })], at(60)))],
  ];
  const seen: string[] = [];
  for (const [code, attempt] of cases) {
    assert.equal(await refusalOf(attempt()), code);
    seen.push(code);
  }
  assert.deepEqual([...seen, 'other'].sort(), [...AUTH_REFUSALS].sort(), 'every code of the closed list has a case, `other` being the default');
});

// ── a renewed session cookie meets the revocation check (studio-session-sliding-renewal 3.1) ──

test('a renewed session cookie is refused by the revocation check: a stepped tokenVersion, or an editor no longer active', async (t) => {
  t.mock.method(console, 'log', () => {});
  const sessionSecret = 'test-session-secret-0123456789abcdef';
  const nowSeconds = Math.floor(NOW.getTime() / 1000);
  const request = (token: string) => new Request('https://pelda.hu/api/studio/x', { headers: { cookie: `${SESSION_COOKIE}=${token}` } });

  // Signed in 10 h ago with `tokenVersion` 1 and 2 h left, so the renewal re-signs it without reading the store.
  const old = await signSession(
    { purpose: 'session', editorId: 'e1', tokenVersion: 1, authAt: nowSeconds - 36_000, expiresAt: nowSeconds + 7200 },
    sessionSecret,
  );
  const headers = new Headers();
  await renewSessionCookie(request(old), headers, { STUDIO_SESSION_SECRET: sessionSecret }, NOW);
  const written = headers.getSetCookie();
  assert.equal(written.length, 1, 'the renewal wrote no cookie');
  const renewed = written[0]!.slice(`${SESSION_COOKIE}=`.length, written[0]!.indexOf(';'));
  assert.notEqual(renewed, old);
  assert.equal((await verifySession(renewed, sessionSecret, NOW))?.expiresAt, nowSeconds + 43_200);

  // The route's own reader on the renewed cookie, as `api-deps.ts` wires it.
  const attempt = (stored: Editor) =>
    resolveSubject(request(renewed), deps([stored], { readSession: (r) => readSessionCookie(r, sessionSecret, NOW) }));

  // Control: with the editor unchanged the renewed cookie signs in, so each refusal below comes from the store record.
  assert.equal(await refusalOf(attempt(editor({ tokenVersion: 1 }))), 'accepted');
  assert.equal(await refusalOf(attempt(editor({ tokenVersion: 2 }))), 'stale_token_version');
  assert.equal(await refusalOf(attempt(editor({ status: 'revoked' }))), 'revoked');
  assert.equal(await refusalOf(attempt(editor({ status: 'invited' }))), 'inactive');
});
