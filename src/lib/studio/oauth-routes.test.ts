// studio-auto-connect 8.1 / 8.2: the OAuth routes' wiring, driven through the route handlers themselves.
//
// The routes import `next/navigation`, `mcp-handler` and `@/…` paths that plain Node cannot load: a resolve hook maps
// `@/` to `src/` and stands in for the four modules that need a Next request scope (the session, the store source, the
// UI language, the redirect). Everything else is the real code: the gate, the client resolver, the consent page, the
// setup decision, the code and token issuing, the JWT bearer grant. Claude's two documents are a stubbed global
// `fetch`. Every address, key and editor is invented.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { exportJWK, generateKeyPair, SignJWT } from 'jose';

import { ContentStoreConflictError, type ContentStore, type ContentVersion, type ContentWrite } from '../content-store/contract.ts';
import { AUTO_CONNECT_KEY } from './auto-connect.ts';
import { EDITORS_KEY } from './content-scope.ts';
import { createEditorStore, serializeEditorsDoc } from './editors/store.ts';
import { deriveChallenge, issueAuthorizationCode, verifyAccessToken } from './oauth.ts';
import { CLAUDE_CIMD_URL } from './oauth-cimd.ts';
import { EMA_THROTTLE, ID_JAG_TYP, JWT_BEARER_GRANT } from './oauth-ema.ts';
import type { Editor, EditorRole, Subject } from './types.ts';

const SRC = join(import.meta.dirname, '..', '..');
const stub = (body: string) => `data:text/javascript,${encodeURIComponent(body)}`;
const STUBS: Record<string, string> = {
  'next/navigation': stub('export const redirect = (u) => { throw Object.assign(new Error("NEXT_REDIRECT"), { redirectTo: u }); };'),
  'mcp-handler': stub('export const getPublicOrigin = (r) => new URL(r.url).origin;'),
  '@/lib/studio/server': stub(
    'export const currentSubject = async () => globalThis.__sub.subject;' +
      'export const studioEditorStore = () => globalThis.__sub.editors;',
  ),
  '@/lib/content-store/server': stub('export const contentStoreSource = () => ({ store: globalThis.__sub.store });'),
  '@/lib/studio/ui-lang-server': stub('export const studioUiLang = async () => "en";'),
};

registerHooks({
  resolve(specifier, context, next) {
    const mapped = STUBS[specifier];
    if (mapped !== undefined) return { url: mapped, shortCircuit: true };
    if (specifier.startsWith('@/')) {
      const base = join(SRC, specifier.slice(2));
      for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), base]) {
        try {
          return next(pathToFileURL(candidate).href, context);
        } catch {
          /* try the next form */
        }
      }
    }
    return next(specifier, context);
  },
});

const ORIGIN = 'https://site.example';
const ISSUER = 'https://identity.anthropic.com/issuers/iss_routetest';
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const SECRET = 'test-oauth-signing-secret-0123456789abcdef';

const g = globalThis as unknown as { __sub: { subject: Subject | null; editors: unknown; store: ContentStore }; fetch: typeof fetch };

// ── The invented world: one editor list and the setting in an in-memory store ────────────────────────────────────

const editor = (id: string, email: string, role: EditorRole): Editor => ({ id, kind: 'human', email, displayName: id, role, status: 'active', tokenVersion: 3, secrets: [] });
const subjectOf = (e: Editor): Subject => ({ editor: e, origin: 'human' });
const ADMIN = editor('admin1', 'admin@example.com', 'admin');
const WRITER = editor('writer1', 'anna@example.com', 'szerkeszto');

function memStore(editors: readonly Editor[], autoConnectOn: boolean): ContentStore {
  let n = 0;
  const files = new Map<string, Uint8Array>();
  files.set(EDITORS_KEY, serializeEditorsDoc({ schema: 1, editors }));
  files.set(AUTO_CONNECT_KEY, new TextEncoder().encode(JSON.stringify({ enabled: autoConnectOn, issuers: [ISSUER], updatedAt: null, updatedBy: null })));
  const version = (): ContentVersion => ({ oid: `h${n}` });
  return {
    async read(path: string) {
      const bytes = files.get(path);
      return bytes === undefined ? null : { bytes, version: version() };
    },
    async list() {
      return [];
    },
    async head() {
      return version();
    },
    async commit(list: readonly ContentWrite[], options: { message: string; expectedVersion?: ContentVersion }) {
      if (options.expectedVersion && options.expectedVersion.oid !== version().oid) throw new ContentStoreConflictError([EDITORS_KEY]);
      for (const w of list) {
        if (w.op === 'put') files.set(w.path, w.bytes);
        else files.delete(w.path);
      }
      n += 1;
      return version();
    },
  } as ContentStore;
}

function world(subject: Subject | null, autoConnectOn = true): void {
  const store = memStore([ADMIN, WRITER], autoConnectOn);
  g.__sub = { subject, store, editors: createEditorStore(store) };
}

// ── Claude's documents: the client-metadata document and the issuer's two ────────────────────────────────────────

const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true });
const JWK = { ...(await exportJWK(publicKey)), kid: 'route-test-1', alg: 'ES256', use: 'sig' };
const json = (body: unknown, cache = 'public, max-age=300') => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': cache } });
g.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url === CLAUDE_CIMD_URL) return json({ client_id: CLAUDE_CIMD_URL, client_name: 'Claude', redirect_uris: [CALLBACK], response_types: ['code'], token_endpoint_auth_method: 'none' });
  if (url === `${ISSUER}/.well-known/openid-configuration`) return json({ issuer: ISSUER, jwks_uri: `${ISSUER}/jwks.json`, id_token_signing_alg_values_supported: ['ES256'] });
  if (url === `${ISSUER}/jwks.json`) return json({ keys: [JWK] });
  return new Response('not found', { status: 404 });
}) as typeof fetch;

process.env.STUDIO_ENABLED = 'true';
process.env.STUDIO_SESSION_SECRET = 'test-session-secret-0123456789abcdef';
process.env.STUDIO_OAUTH_SIGNING_SECRET = SECRET;
process.env.STUDIO_PUBLIC_ORIGIN = ORIGIN;
process.env.STUDIO_MAIL = 'console';
delete process.env.STUDIO_OAUTH_CLIENTS;

const authorize = await import('../../app/api/studio/oauth/authorize/route.ts');
const token = await import('../../app/api/studio/oauth/token/route.ts');
const belepes = await import('../../app/api/studio/belepes/route.ts');

const authUrl = (over: Record<string, string> = {}) =>
  `${ORIGIN}/api/studio/oauth/authorize/?` +
  new URLSearchParams({ client_id: CLAUDE_CIMD_URL, redirect_uri: CALLBACK, response_type: 'code', code_challenge: 'abc', code_challenge_method: 'S256', state: 's1', ...over }).toString();

const form = (body: Record<string, string>, headers: Record<string, string> = {}) => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
  body: new URLSearchParams(body).toString(),
});

// ── 8.1 authorize ────────────────────────────────────────────────────────────────────────────────────────────────

test('R-1 authorize: Claude’s metadata-document client is accepted and gets the consent page, never a code', async () => {
  world(subjectOf(WRITER));
  const res = await authorize.GET(new Request(authUrl()));
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.match(body, /id="studio-oauth-consent"/);
  assert.match(body, /<code>claude\.ai<\/code>/);
  assert.doesNotMatch(body, /studio-oauth-setup-replaces/, 'the ordinary page');
  assert.doesNotMatch(body, /[?&]code=/);
});

test('R-2 authorize: an unknown client or a foreign redirect is answered on the Studio’s own origin, with no redirect', async () => {
  world(subjectOf(WRITER));
  for (const over of [{ client_id: 'https://evil.example/client.json' }, { redirect_uri: 'https://evil.example/cb' }] as Record<string, string>[]) {
    const res = await authorize.GET(new Request(authUrl(over)));
    assert.equal(res.status, 400, JSON.stringify(over));
    assert.equal(res.headers.get('location'), null);
    assert.equal(((await res.json()) as { error: string }).error, 'invalid_request');
  }
});

test('R-3 authorize: the setup scope gets the setup page for an admin only; anyone else is refused', async () => {
  const q = { scope: 'ema_issuer:manage' };
  world(subjectOf(ADMIN));
  const admin = await authorize.GET(new Request(authUrl(q)));
  assert.equal(admin.status, 200);
  const page = await admin.text();
  assert.match(page, /id="studio-oauth-setup-replaces"/);
  assert.match(page, /id="studio-oauth-setup-warn"/, 'the page warns to approve only a setup the admin started');
  assert.match(page, /name="consent_kind" value="setup"/);

  world(subjectOf(WRITER));
  const writer = await authorize.GET(new Request(authUrl(q)));
  assert.equal(writer.status, 403);
  assert.equal(writer.headers.get('location'), null);
  assert.doesNotMatch(await writer.text(), /studio-oauth-setup-replaces/);
});

test('R-4 authorize: the setup page is refused on an origin that is not the pinned one', async () => {
  world(subjectOf(ADMIN));
  const res = await authorize.GET(new Request(authUrl({ scope: 'ema_issuer:manage' }).replace(ORIGIN, 'https://other.example')));
  assert.equal(res.status, 403);
});

test('R-5 authorize POST: a non-admin cannot turn an ordinary approval into a setup grant, and a setup page is not an ordinary grant', async () => {
  const sameOrigin = { origin: ORIGIN, 'x-forwarded-host': 'site.example', 'sec-fetch-site': 'same-origin' };
  const base = { client_id: CLAUDE_CIMD_URL, redirect_uri: CALLBACK, response_type: 'code', code_challenge: 'abc', code_challenge_method: 'S256', state: 's1' };
  world(subjectOf(WRITER));
  const forged = await authorize.POST(new Request(`${ORIGIN}/api/studio/oauth/authorize/`, form({ ...base, scope: 'ema_issuer:manage', consent_kind: 'setup' }, sameOrigin)));
  assert.equal(forged.status, 403);
  assert.doesNotMatch(await forged.text(), /code=/);

  world(subjectOf(ADMIN));
  const mismatch = await authorize.POST(new Request(`${ORIGIN}/api/studio/oauth/authorize/`, form({ ...base, scope: 'ema_issuer:manage' }, sameOrigin)));
  assert.equal(mismatch.status, 400, 'the setup scope without the setup page’s marker is refused');

  const ok = await authorize.POST(new Request(`${ORIGIN}/api/studio/oauth/authorize/`, form({ ...base, scope: 'ema_issuer:manage', consent_kind: 'setup' }, sameOrigin)));
  assert.equal(ok.status, 200);
  assert.match(await ok.text(), /code=/, 'the admin’s approval of the setup page issues the code on the client’s callback');
});

test('R-6 authorize POST: a foreign origin is refused before anything else', async () => {
  world(subjectOf(WRITER));
  const res = await authorize.POST(new Request(`${ORIGIN}/api/studio/oauth/authorize/`, form({ client_id: CLAUDE_CIMD_URL }, { origin: 'https://evil.example' })));
  assert.equal(res.status, 403);
});

// ── 8.1 token: the JWT bearer grant ─────────────────────────────────────────────────────────────────────────────

const assertion = (over: Record<string, unknown> = {}) => {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ iss: ISSUER, sub: 'opaque-1', email: 'anna@example.com', aud: [ORIGIN], client_id: CLAUDE_CIMD_URL, scope: 'read write', iat: now, exp: now + 45, jti: `jti-${Math.random().toString(36).slice(2)}`, ...over })
    .setProtectedHeader({ alg: 'ES256', kid: JWK.kid, typ: ID_JAG_TYP })
    .sign(privateKey);
};
const tokenCall = (body: Record<string, string>, headers: Record<string, string> = {}) =>
  token.POST(new Request(`${ORIGIN}/api/studio/oauth/token/`, form(body, headers)));

test('R-7 token: the JWT bearer grant reaches the exchange and answers an access token with no refresh token', async () => {
  world(subjectOf(WRITER));
  const res = await tokenCall({ grant_type: JWT_BEARER_GRANT, assertion: await assertion(), client_id: CLAUDE_CIMD_URL });
  assert.equal(res.status, 200, await res.clone().text());
  const body = (await res.json()) as Record<string, unknown>;
  assert.equal(body.token_type, 'Bearer');
  assert.equal('refresh_token' in body, false);
  const v = await verifyAccessToken(String(body.access_token), SECRET);
  assert.deepEqual(v && { editorId: v.editorId, tokenVersion: v.tokenVersion }, { editorId: 'writer1', tokenVersion: 3 });
});

test('R-8 token: with auto-connect off, or for an address that is not an active editor, the grant is refused and issues nothing', async () => {
  world(subjectOf(WRITER), false);
  const off = await tokenCall({ grant_type: JWT_BEARER_GRANT, assertion: await assertion(), client_id: CLAUDE_CIMD_URL });
  assert.equal(off.status, 400);
  const offBody = (await off.json()) as Record<string, unknown>;
  assert.equal(offBody.error, 'unsupported_grant_type', 'switched off, the grant is as good as unknown');
  assert.equal('access_token' in offBody, false);

  world(subjectOf(WRITER), true);
  const stranger = await tokenCall({ grant_type: JWT_BEARER_GRANT, assertion: await assertion({ email: 'nobody@example.com' }), client_id: CLAUDE_CIMD_URL });
  assert.equal(stranger.status, 400);
  const strangerBody = (await stranger.json()) as Record<string, unknown>;
  assert.equal(strangerBody.error, 'access_denied');
  assert.equal('access_token' in strangerBody, false);
});

test('R-9 token: an assertion minted for another audience is refused', async () => {
  world(subjectOf(WRITER));
  const res = await tokenCall({ grant_type: JWT_BEARER_GRANT, assertion: await assertion({ aud: ['https://other.example'] }), client_id: CLAUDE_CIMD_URL });
  assert.equal(res.status, 400);
  assert.equal(((await res.json()) as { error: string }).error, 'invalid_grant', 'the audience is why');
  // the same assertion with the right audience is accepted (R-7), so the audience alone decided it
});

test('R-11 token: past the per-address limit the JWT bearer grant answers 429 with Retry-After, and the ordinary grants are not braked by it', async () => {
  world(subjectOf(WRITER));
  const ip = { 'x-forwarded-for': '203.0.113.77' };
  let last: Response | null = null;
  for (let i = 0; i <= EMA_THROTTLE.limit; i += 1) last = await tokenCall({ grant_type: JWT_BEARER_GRANT, assertion: 'not-a-jwt', client_id: CLAUDE_CIMD_URL }, ip);
  assert.equal(last?.status, 429);
  assert.equal(last?.headers.get('retry-after'), String(EMA_THROTTLE.windowSeconds));
  const refresh = await tokenCall({ grant_type: 'refresh_token', refresh_token: 'nope', client_id: CLAUDE_CIMD_URL }, ip);
  assert.equal(refresh.status, 400, 'a refresh exchange from the same address is answered by its own check, not the brake');
});

test('R-12 token: a sign-in and its renewals leave a log line each, a code only; a refused renewal names its reason code', async () => {
  world(subjectOf(WRITER));
  const lines: string[] = [];
  const original = { info: console.info, warn: console.warn };
  console.info = (...args: unknown[]) => void lines.push(args.join(' '));
  console.warn = (...args: unknown[]) => void lines.push(args.join(' '));
  const tokens: string[] = [];
  try {
    const verifier = 'r'.repeat(64);
    const code = await issueAuthorizationCode(
      { editorId: WRITER.id, tokenVersion: WRITER.tokenVersion, clientId: CLAUDE_CIMD_URL, redirectUri: CALLBACK, codeChallenge: await deriveChallenge(verifier), codeChallengeMethod: 'S256' },
      SECRET,
    );
    const first = await tokenCall({ grant_type: 'authorization_code', code, client_id: CLAUDE_CIMD_URL, redirect_uri: CALLBACK, code_verifier: verifier });
    assert.equal(first.status, 200);
    const a = (await first.json()) as { access_token: string; refresh_token: string; expires_in: number };
    assert.equal(a.expires_in, 3600);

    // The renewal a client sends when the hour is up: the refresh token and the client id, nothing else.
    const second = await tokenCall({ grant_type: 'refresh_token', refresh_token: a.refresh_token, client_id: CLAUDE_CIMD_URL });
    assert.equal(second.status, 200);
    const b = (await second.json()) as { access_token: string; refresh_token: string; expires_in: number };
    assert.equal((await verifyAccessToken(b.access_token, SECRET))?.editorId, WRITER.id);
    assert.ok(b.refresh_token.length > 0, 'the renewal returns the next refresh token');

    // The same renewal for a client id that does not own the token is refused with the standard code.
    const refused = await tokenCall({ grant_type: 'refresh_token', refresh_token: b.refresh_token, client_id: 'someone-else' });
    assert.equal(refused.status, 400);
    assert.equal(((await refused.json()) as { error: string }).error, 'invalid_grant');
    tokens.push(code, a.access_token, a.refresh_token, b.access_token, b.refresh_token);
  } finally {
    console.info = original.info;
    console.warn = original.warn;
  }
  const oauth = lines.filter((l) => l.startsWith('[studio/oauth]'));
  assert.deepEqual(oauth, ['[studio/oauth] code exchanged', '[studio/oauth] refresh ok', '[studio/oauth] refresh refused reason=client']);
  for (const t of tokens) assert.ok(!lines.some((l) => l.includes(t)), 'no token in a log line');
});

// ── 8.2 the interactive sign-in does not depend on auto-connect ──────────────────────────────────────────────────

test('R-10 belepes: the sign-in request answers the same with auto-connect on and off, for a known and an unknown address', async () => {
  const seen: string[] = [];
  for (const on of [true, false]) {
    for (const email of ['anna@example.com', 'nobody@example.com']) {
      world(null, on);
      const res = await belepes.POST(new Request(`${ORIGIN}/api/studio/belepes/`, form({ email })));
      seen.push(`${res.status} ${res.headers.get('location') ?? ''}`);
    }
  }
  assert.equal(new Set(seen).size, 1, `one answer for all four: ${JSON.stringify(seen)}`);
  assert.match(seen[0]!, /^(303 .*kuldve=1|204 )/, 'the sent-message page or an empty 204, never an error page');
});
