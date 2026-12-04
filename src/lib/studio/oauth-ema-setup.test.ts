// studio-auto-connect group 5 (D0, D8, D11): the express admin setup. Claude asks for `ema_issuer:manage`, a Studio
// admin approves one consent page, Claude exchanges the code for a five-minute setup token and PUTs its organisation's
// issuer once. Anthropic: https://claude.com/docs/connectors/building/enterprise-managed-auth.md, "Support express
// admin setup" and "Cases to check before launch" (read 2026-12-03). No test touches the network.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ContentStoreConflictError, type ContentStore, type ContentVersion, type ContentWrite } from '../content-store/contract.ts';
import { AUTO_CONNECT_KEY, parseAutoConnect } from './auto-connect.ts';
import { EDITORS_KEY } from './content-scope.ts';
import { createEditorStore, parseEditorsDoc, serializeEditorsDoc } from './editors/store.ts';
import {
  EMA_SETUP_SCOPE,
  SETUP_TOKEN_TTL_SECONDS,
  deriveChallenge,
  exchangeAuthorizationCode,
  issueAuthorizationCode,
  OAuthError,
  redeemAuthorizationCode,
  verifyAccessToken,
  verifySetupToken,
  type CodeGrant,
} from './oauth.ts';
import { CLAUDE_CIMD_URL } from './oauth-cimd.ts';
import { parseOAuthClients } from './oauth-clients.ts';
import {
  EMA_SETUP_PATH,
  applyEmaIssuer,
  asksForSetup,
  setupDecision,
  setupTokenResponse,
  type SetupRequest,
  type SetupResult,
} from './oauth-ema-setup.ts';
import { authorizationServerMetadata } from './oauth-metadata.ts';
import type { Editor, EditorRole, Subject } from './types.ts';

const ORIGIN = 'https://site.example';
const SECRET = 'test-oauth-signing-secret-0123456789abcdef';
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const ISSUER = 'https://identity.anthropic.com/issuers/iss_neworg1';
const OLD_ISSUER = 'https://identity.anthropic.com/issuers/iss_oldorg1';
const PINNED = { STUDIO_PUBLIC_ORIGIN: ORIGIN };
const VERIFIER = 'v'.repeat(43);
const TYPED = parseOAuthClients(`aiplus-studio-claude=${CALLBACK},aiplus-studio-code=http://localhost:33418/callback`);
const NOW = new Date(Date.UTC(2026, 11, 3, 18, 0, 0));

function editor(id: string, role: EditorRole, over: Partial<Editor> = {}): Editor {
  return { id, kind: 'human', email: `${id}@example.com`, displayName: id, role, status: 'active', tokenVersion: 3, secrets: [], ...over };
}
const human = (e: Editor): Subject => ({ editor: e, origin: 'human' });

// ── A content store with a real head compare-and-swap ────────────────────────────────────────────────────────────

type MemStore = ContentStore & { files: Map<string, Uint8Array>; commits: string[]; beforeCommit?: (n: number, list: readonly ContentWrite[]) => void };

function memStore(editors: readonly Editor[], autoConnect: object | null = null): MemStore {
  let n = 0;
  const files = new Map<string, Uint8Array>();
  files.set(EDITORS_KEY, serializeEditorsDoc({ schema: 1, editors }));
  if (autoConnect !== null) files.set(AUTO_CONNECT_KEY, new TextEncoder().encode(JSON.stringify(autoConnect)));
  const commits: string[] = [];
  const version = (): ContentVersion => ({ oid: `h${n}` });
  const store: Partial<MemStore> = {
    files,
    commits,
    async read(path: string) {
      await Promise.resolve();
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
      await Promise.resolve();
      (store as MemStore).beforeCommit?.(commits.length, list);
      if (options.expectedVersion && options.expectedVersion.oid !== version().oid) throw new ContentStoreConflictError([list[0]?.path ?? '']);
      for (const w of list) {
        if (w.op === 'put') files.set(w.path, w.bytes);
        else files.delete(w.path);
      }
      n += 1;
      commits.push(options.message);
      return version();
    },
  };
  return store as MemStore;
}

const storedEditors = (s: MemStore): readonly Editor[] => parseEditorsDoc(s.files.get(EDITORS_KEY)!).editors;
const storedSetting = (s: MemStore) => {
  const b = s.files.get(AUTO_CONNECT_KEY);
  return b === undefined ? null : parseAutoConnect(b);
};
function rewriteEditors(s: MemStore, fn: (list: readonly Editor[]) => readonly Editor[]): void {
  s.files.set(EDITORS_KEY, serializeEditorsDoc({ schema: 1, editors: fn(storedEditors(s)) }));
}

// ── The flow's pieces ────────────────────────────────────────────────────────────────────────────────────────────

async function setupCode(editorRecord: Editor, clientId = CLAUDE_CIMD_URL, redirectUri = CALLBACK, scope: typeof EMA_SETUP_SCOPE | null = EMA_SETUP_SCOPE): Promise<string> {
  return issueAuthorizationCode(
    {
      editorId: editorRecord.id,
      tokenVersion: editorRecord.tokenVersion,
      clientId,
      redirectUri,
      codeChallenge: await deriveChallenge(VERIFIER),
      codeChallengeMethod: 'S256',
      ...(scope === null ? {} : { scope }),
    },
    SECRET,
    NOW,
  );
}

const redeem = (code: string, clientId = CLAUDE_CIMD_URL, redirectUri = CALLBACK): Promise<CodeGrant> =>
  redeemAuthorizationCode(code, { clientId, redirectUri, codeVerifier: VERIFIER }, SECRET, NOW);

async function setupToken(editorRecord: Editor, clientId = CLAUDE_CIMD_URL, redirectUri = CALLBACK): Promise<string> {
  const g = await redeem(await setupCode(editorRecord, clientId, redirectUri), clientId, redirectUri);
  assert.equal(g.kind, 'setup');
  return g.kind === 'setup' ? g.setupToken : '';
}

function put(store: MemStore, token: string | null, body: unknown = { ema_issuer: ISSUER }, over: Partial<SetupRequest> = {}): Promise<SetupResult> {
  return applyEmaIssuer(
    {
      authorization: token === null ? null : `Bearer ${token}`,
      contentType: 'application/json',
      readBody: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
      requestOrigin: ORIGIN,
      ...over,
    },
    { store, editors: createEditorStore(store), typedClients: TYPED, secret: SECRET, env: PINNED, now: () => NOW, mutateOptions: { maxAttempts: 5, pauseMs: [1, 5] } },
  );
}

function assertRefused(r: SetupResult, error: string, status?: number): void {
  assert.equal(r.ok, false, `expected a refusal, got ${JSON.stringify(r)}`);
  if (r.ok) return;
  assert.equal(r.error, error);
  if (status !== undefined) assert.equal(r.status, status);
  assert.ok(r.description.length > 0);
  for (const sent of [ISSUER, OLD_ISSUER, 'iss_', 'evil.example', 'okta']) {
    assert.equal(r.description.includes(sent), false, 'a description never echoes the issuer');
  }
}

const ADMIN = editor('admin1', 'admin');
const EDITOR = editor('ed1', 'szerkeszto');

// ── Who gets the scope (D8) ──────────────────────────────────────────────────────────────────────────────────────

const decide = (over: Partial<Parameters<typeof setupDecision>[0]> = {}) =>
  setupDecision({ scope: EMA_SETUP_SCOPE, clientId: CLAUDE_CIMD_URL, redirectUri: CALLBACK, subject: human(ADMIN), typedClients: TYPED, env: PINNED, requestOrigin: ORIGIN, ...over });

test('SET-1 the scope is granted to Claude’s metadata client with Claude’s callback, approved by an admin', () => {
  assert.deepEqual(decide(), { kind: 'setup' });
  assert.equal(asksForSetup('ema_issuer:manage'), true);
  assert.equal(asksForSetup('openid ema_issuer:manage'), true, 'one scope among others');
  assert.equal(asksForSetup('ema_issuer:manager'), false, 'an exact scope, not a prefix');
  assert.equal(asksForSetup(null), false);
});

test('SET-2 the typed aiplus-studio-claude client gets the scope like the metadata URL', () => {
  assert.deepEqual(decide({ clientId: 'aiplus-studio-claude' }), { kind: 'setup' });
});

test('SET-3 another client or another redirect URI asking for the scope gets the ordinary consent, never the scope', () => {
  assert.deepEqual(decide({ clientId: 'aiplus-studio-code', redirectUri: 'http://localhost:33418/callback' }), { kind: 'ordinary' });
  assert.deepEqual(decide({ redirectUri: `${CALLBACK}/` }), { kind: 'ordinary' }, 'the callback matches in full');
  assert.deepEqual(decide({ redirectUri: 'https://claude.ai/api/mcp/auth_callback?x=1' }), { kind: 'ordinary' });
});

test('SET-4 an ordinary sign-in never carries the scope', () => {
  assert.deepEqual(decide({ scope: null }), { kind: 'ordinary' });
  assert.deepEqual(decide({ scope: 'read write' }), { kind: 'ordinary' });
});

test('SET-5 a szerkeszto, a publikalo and an olvaso cannot approve the setup; an agent subject neither', () => {
  for (const role of ['szerkeszto', 'publikalo', 'olvaso'] as const) {
    assert.deepEqual(decide({ subject: human(editor('x', role)) }), { kind: 'refused', reason: 'not_admin' }, role);
  }
  assert.deepEqual(decide({ subject: { editor: ADMIN, origin: 'machine' } }), { kind: 'refused', reason: 'not_admin' });
});

test('SET-6 off the pinned origin (D11) the setup is refused, and the metadata there does not list the scope', () => {
  assert.deepEqual(decide({ requestOrigin: 'https://old-host.example' }), { kind: 'refused', reason: 'origin' });
  assert.deepEqual(decide({ env: {} }), { kind: 'refused', reason: 'origin' }, 'no pin outside Vercel');
  assert.equal('scopes_supported' in authorizationServerMetadata(ORIGIN), false);
  assert.deepEqual(authorizationServerMetadata(ORIGIN, { emaGrant: true }).scopes_supported, [EMA_SETUP_SCOPE]);
});

// ── The code exchange (D0) ───────────────────────────────────────────────────────────────────────────────────────

test('SET-7 a setup code’s exchange returns only a setup token: 300 s, its scope, the setup endpoint, no access or refresh token', async () => {
  const g = await redeem(await setupCode(ADMIN));
  assert.equal(g.kind, 'setup');
  if (g.kind !== 'setup') return;
  assert.equal('pair' in g, false);
  const r = setupTokenResponse(g, { env: PINNED, requestOrigin: ORIGIN, typedClients: TYPED });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.deepEqual(Object.keys(r.body).sort(), ['access_token', 'ema_setup_endpoint', 'expires_in', 'scope', 'token_type']);
  assert.equal(r.body.expires_in, SETUP_TOKEN_TTL_SECONDS);
  assert.equal(SETUP_TOKEN_TTL_SECONDS, 300);
  assert.equal(r.body.scope, EMA_SETUP_SCOPE);
  assert.equal(r.body.token_type, 'Bearer');
  assert.equal(r.body.ema_setup_endpoint, `${ORIGIN}${EMA_SETUP_PATH}`);
  assert.equal(EMA_SETUP_PATH, '/api/studio/oauth/ema-issuer/');
  assert.equal(await verifyAccessToken(r.body.access_token, SECRET), null, 'the setup token is no access token');
  const claims = await verifySetupToken(r.body.access_token, SECRET, NOW);
  assert.equal(claims?.editorId, ADMIN.id);
  assert.equal(claims?.expiresAt, Math.floor(NOW.getTime() / 1000) + 300);
});

test('SET-8 the old exchange function refuses a setup code: it never yields an access token for one', async () => {
  await assert.rejects(
    exchangeAuthorizationCode(await setupCode(ADMIN), { clientId: CLAUDE_CIMD_URL, redirectUri: CALLBACK, codeVerifier: VERIFIER }, SECRET, NOW),
    (e: unknown) => e instanceof OAuthError && e.code === 'invalid_grant',
  );
});

test('SET-9 two exchanges of one code yield the same setup jti', async () => {
  const code = await setupCode(ADMIN);
  const a = await redeem(code);
  const b = await redeem(code);
  assert.ok(a.kind === 'setup' && b.kind === 'setup');
  if (a.kind !== 'setup' || b.kind !== 'setup') return;
  assert.equal(a.jti, b.jti);
  // A code is a signed payload: another request (another editor, another PKCE challenge) is another code.
  const other = await redeem(await setupCode(editor('admin2', 'admin')));
  assert.ok(other.kind === 'setup' && other.jti !== a.jti, 'another code, another jti');
});

test('SET-10 the token endpoint refuses to hand out a setup token off the pin or for a non-Claude client', async () => {
  const g = await redeem(await setupCode(ADMIN));
  assert.ok(g.kind === 'setup');
  if (g.kind !== 'setup') return;
  assert.equal(setupTokenResponse(g, { env: PINNED, requestOrigin: 'https://old-host.example', typedClients: TYPED }).ok, false);
  assert.equal(setupTokenResponse(g, { env: {}, requestOrigin: ORIGIN, typedClients: TYPED }).ok, false);
  const foreign = await redeem(await setupCode(ADMIN, 'aiplus-studio-code', 'http://localhost:33418/callback'), 'aiplus-studio-code', 'http://localhost:33418/callback');
  assert.ok(foreign.kind === 'setup');
  if (foreign.kind !== 'setup') return;
  const r = setupTokenResponse(foreign, { env: PINNED, requestOrigin: ORIGIN, typedClients: TYPED });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.error, 'invalid_grant');
});

test('SET-11 an ordinary code still exchanges for an access token and a refresh token', async () => {
  const g = await redeem(await setupCode(EDITOR, CLAUDE_CIMD_URL, CALLBACK, null));
  assert.equal(g.kind, 'tokens');
  if (g.kind !== 'tokens') return;
  assert.ok(g.pair.accessToken.length > 0 && g.pair.refreshToken.length > 0);
});

// ── The setup endpoint (D8) ──────────────────────────────────────────────────────────────────────────────────────

test('SET-12 a successful PUT replaces the issuers, turns auto-connect on, and records the jti in the admin’s ledger', async () => {
  const store = memStore([ADMIN, EDITOR], { enabled: false, issuers: [OLD_ISSUER], updatedAt: null, updatedBy: null });
  const token = await setupToken(ADMIN);
  const r = await put(store, token);
  assert.deepEqual(r, { ok: true });
  const s = storedSetting(store);
  assert.equal(s?.enabled, true);
  assert.deepEqual(s?.issuers, [ISSUER]);
  assert.equal(s?.updatedBy, ADMIN.id);
  const claims = await verifySetupToken(token, SECRET, NOW);
  const ledger = storedEditors(store).find((e) => e.id === ADMIN.id)?.emaSeen ?? [];
  assert.deepEqual(ledger.map((x) => x.jti), [claims!.jti]);
  assert.equal(storedEditors(store).find((e) => e.id === EDITOR.id)?.emaSeen, undefined, 'no other record touched');
});

test('SET-13 a used setup token is refused with invalid_token, and the setting is unchanged', async () => {
  const store = memStore([ADMIN]);
  const token = await setupToken(ADMIN);
  assert.deepEqual(await put(store, token), { ok: true });
  const before = store.files.get(AUTO_CONNECT_KEY);
  assertRefused(await put(store, token, { ema_issuer: OLD_ISSUER }), 'invalid_token', 401);
  assert.equal(store.files.get(AUTO_CONNECT_KEY), before);
});

test('SET-14 an ordinary access token, a refresh token, no token and a forged one are refused with invalid_token', async () => {
  const store = memStore([ADMIN]);
  const g = await redeem(await setupCode(ADMIN, CLAUDE_CIMD_URL, CALLBACK, null));
  assert.ok(g.kind === 'tokens');
  if (g.kind !== 'tokens') return;
  for (const t of [g.pair.accessToken, g.pair.refreshToken, 'not-a-token', `${await setupToken(ADMIN)}x`]) {
    assertRefused(await put(store, t), 'invalid_token', 401);
  }
  assertRefused(await put(store, null), 'invalid_token', 401);
  assertRefused(await put(store, await setupToken(ADMIN), undefined, { authorization: `Basic ${await setupToken(ADMIN)}` }), 'invalid_token', 401);
  assert.equal(storedSetting(store), null, 'nothing written');
  assert.equal(storedEditors(store)[0]?.emaSeen, undefined, 'no ledger entry');
});

test('SET-15 a setup token for another client is refused with invalid_token', async () => {
  const store = memStore([ADMIN]);
  const t = await setupToken(ADMIN, 'aiplus-studio-code', 'http://localhost:33418/callback');
  assertRefused(await put(store, t), 'invalid_token', 401);
  assert.equal(storedSetting(store), null);
});

test('SET-16 an expired setup token is refused', async () => {
  const store = memStore([ADMIN]);
  const t = await setupToken(ADMIN);
  const late = await applyEmaIssuer(
    { authorization: `Bearer ${t}`, contentType: 'application/json', readBody: async () => JSON.stringify({ ema_issuer: ISSUER }), requestOrigin: ORIGIN },
    { store, editors: createEditorStore(store), typedClients: TYPED, secret: SECRET, env: PINNED, now: () => new Date(NOW.getTime() + 301_000) },
  );
  assertRefused(late, 'invalid_token', 401);
});

test('SET-17 an approver demoted after the approval is refused with access_denied; the token is not burned', async () => {
  const store = memStore([ADMIN]);
  const t = await setupToken(ADMIN);
  rewriteEditors(store, (l) => l.map((e) => ({ ...e, role: 'szerkeszto' as const })));
  assertRefused(await put(store, t), 'access_denied', 403);
  assert.equal(storedSetting(store), null);
  assert.equal(storedEditors(store)[0]?.emaSeen, undefined);
});

test('SET-18 an approver revoked, invalidated (tokenVersion stepped) or removed after the approval is refused with invalid_token', async () => {
  for (const change of [
    (e: Editor): Editor => ({ ...e, status: 'revoked' }),
    (e: Editor): Editor => ({ ...e, tokenVersion: e.tokenVersion + 1 }),
  ]) {
    const store = memStore([ADMIN]);
    const t = await setupToken(ADMIN);
    rewriteEditors(store, (l) => l.map(change));
    assertRefused(await put(store, t), 'invalid_token', 401);
    assert.equal(storedSetting(store), null);
  }
  const store = memStore([EDITOR]);
  assertRefused(await put(store, await setupToken(ADMIN)), 'invalid_token', 401);
});

test('SET-19 a non-Claude issuer, a bad body or a foreign field is refused with invalid_request, and the token stays usable', async () => {
  const store = memStore([ADMIN]);
  const t = await setupToken(ADMIN);
  for (const body of [
    { ema_issuer: 'https://evil.example/issuers/x' },
    { ema_issuer: 'https://identity.anthropic.com/issuers/a/b' },
    { ema_issuer: 'http://identity.anthropic.com/issuers/x' },
    { ema_issuer: 'https://login.okta.example/oauth2/default' },
    { ema_issuer: 42 },
    {},
    { ema_issuer: ISSUER, extra: 1 },
    [ISSUER],
    'not json',
  ]) {
    assertRefused(await put(store, t, body), 'invalid_request', 400);
  }
  assertRefused(await put(store, t, { ema_issuer: ISSUER }, { contentType: 'text/plain' }), 'invalid_request', 400);
  assertRefused(await put(store, t, `{"ema_issuer":"${ISSUER}","pad":"${'x'.repeat(5000)}"}`), 'invalid_request', 400);
  assert.equal(storedSetting(store), null, 'nothing written');
  assert.deepEqual(await put(store, t), { ok: true }, 'the refusals did not burn the token');
});

test('SET-20 off the pinned origin the setup endpoint refuses before reading the token', async () => {
  const store = memStore([ADMIN]);
  const t = await setupToken(ADMIN);
  assertRefused(await put(store, t, undefined, { requestOrigin: 'https://old-host.example' }), 'invalid_request', 400);
  assert.equal(storedSetting(store), null);
});

test('SET-21 the jti is recorded before the setting is written: a failed setting write leaves the token used', async () => {
  const store = memStore([ADMIN], { enabled: false, issuers: [OLD_ISSUER], updatedAt: null, updatedBy: null });
  store.beforeCommit = (_n, list) => {
    if (list.some((w) => w.path === AUTO_CONNECT_KEY)) throw new Error('store down');
  };
  const t = await setupToken(ADMIN);
  const r = await put(store, t);
  assertRefused(r, 'server_error');
  assert.equal(storedEditors(store)[0]?.emaSeen?.length, 1, 'the ledger write went first');
  store.beforeCommit = undefined;
  assertRefused(await put(store, t), 'invalid_token', 401);
  assert.deepEqual(storedSetting(store)?.issuers, [OLD_ISSUER], 'the setting is unchanged');
});

test('SET-22 two PUTs of tokens from one code: exactly one succeeds', async () => {
  const store = memStore([ADMIN]);
  const code = await setupCode(ADMIN);
  const a = await redeem(code);
  const b = await redeem(code);
  assert.ok(a.kind === 'setup' && b.kind === 'setup');
  if (a.kind !== 'setup' || b.kind !== 'setup') return;
  const results = await Promise.all([put(store, a.setupToken), put(store, b.setupToken)]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  const refused = results.find((r) => !r.ok);
  assert.ok(refused && !refused.ok && refused.error === 'invalid_token');
});

test('SET-23 the setup token is refused by the access-token check, so by the MCP endpoint', async () => {
  assert.equal(await verifyAccessToken(await setupToken(ADMIN), SECRET), null);
});

test('SET-24 verifySetupToken refuses every other purpose', async () => {
  const g = await redeem(await setupCode(ADMIN, CLAUDE_CIMD_URL, CALLBACK, null));
  assert.ok(g.kind === 'tokens');
  if (g.kind !== 'tokens') return;
  assert.equal(await verifySetupToken(g.pair.accessToken, SECRET, NOW), null);
  assert.equal(await verifySetupToken(g.pair.refreshToken, SECRET, NOW), null);
  assert.equal(await verifySetupToken(await setupCode(ADMIN), SECRET, NOW), null, 'the code itself is no setup token');
});

test('SET-25 a code cannot carry any other scope', async () => {
  await assert.rejects(
    issueAuthorizationCode(
      { editorId: 'a', tokenVersion: 1, clientId: CLAUDE_CIMD_URL, redirectUri: CALLBACK, codeChallenge: 'c', codeChallengeMethod: 'S256', scope: 'admin' as never },
      SECRET,
      NOW,
    ),
    (e: unknown) => e instanceof OAuthError && e.code === 'invalid_request',
  );
});

test('SET-26 (sac-g5 m1) the body is read only after the setup token passed; a body the route could not read is invalid_request', async () => {
  const store = memStore([ADMIN]);
  let reads = 0;
  const counting = async () => {
    reads += 1;
    return JSON.stringify({ ema_issuer: ISSUER });
  };
  for (const auth of [null, 'Bearer not-a-token']) {
    assertRefused(await put(store, null, undefined, { authorization: auth, readBody: counting }), 'invalid_token', 401);
  }
  assertRefused(await put(store, await setupToken(ADMIN), undefined, { requestOrigin: 'https://old-host.example', readBody: counting }), 'invalid_request', 400);
  assert.equal(reads, 0, 'no body read for an anonymous or foreign-origin caller');
  const t = await setupToken(ADMIN);
  assertRefused(await put(store, t, undefined, { readBody: async () => null }), 'invalid_request', 400);
  assert.deepEqual(await put(store, t, undefined, { readBody: counting }), { ok: true });
  assert.equal(reads, 1);
});
