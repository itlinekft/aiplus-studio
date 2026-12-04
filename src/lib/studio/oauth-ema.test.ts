// studio-auto-connect group 4 (D3, D5, D6, D7, D11): the JWT bearer grant with a Claude-issued identity assertion.
// A local test issuer: ES256 and RS256 keys generated here, its documents served from a stub fetch. No test touches
// the network. Every case of Anthropic's "cases to check before launch" for Claude-issued assertions is here
// (https://claude.com/docs/connectors/building/enterprise-managed-auth.md, read 2026-12-03).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWK } from 'jose';

import { ContentStoreConflictError, type ContentStore, type ContentVersion, type ContentWrite } from '../content-store/contract.ts';
import { AUTO_CONNECT_KEY } from './auto-connect.ts';
import { EDITORS_KEY } from './content-scope.ts';
import { editorSummary } from './editors/colleague-invite.ts';
import { createEditorStore, parseEditorsDoc, serializeEditorsDoc } from './editors/store.ts';
import { verifyAccessToken } from './oauth.ts';
import { CLAUDE_CIMD_URL } from './oauth-cimd.ts';
import { parseOAuthClients } from './oauth-clients.ts';
import {
  EMA_ACCESS_DENIED_DESCRIPTION,
  EMA_KEY_REFETCH_COOLDOWN_SECONDS,
  EMA_MUTATE_OPTIONS,
  ID_JAG_TYP,
  emaLogLine,
  createIssuerKeys,
  emaAdvertised,
  exchangeIdentityAssertion,
  resourceMatches,
  type EmaRequest,
  type EmaResult,
  type IssuerKeys,
} from './oauth-ema.ts';
import { authorizationServerMetadata } from './oauth-metadata.ts';
import type { Editor, EditorRole, EditorStatus } from './types.ts';

const ISSUER = 'https://identity.anthropic.com/issuers/iss_testorg1';
const OTHER_ISSUER = 'https://identity.anthropic.com/issuers/iss_testorg2';
const ORIGIN = 'https://site.example';
const SECRET = 'test-oauth-signing-secret-0123456789abcdef';
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const PINNED = { STUDIO_PUBLIC_ORIGIN: ORIGIN };

// ── The test issuer ──────────────────────────────────────────────────────────────────────────────────────────────

type Signer = { readonly kid: string; readonly alg: 'ES256' | 'RS256'; readonly key: CryptoKey; readonly jwk: JWK };

async function signer(alg: 'ES256' | 'RS256', kid: string): Promise<Signer> {
  const { privateKey, publicKey } = await generateKeyPair(alg, { extractable: true });
  return { kid, alg, key: privateKey, jwk: { ...(await exportJWK(publicKey)), kid, alg, use: 'sig' } };
}

const ES = await signer('ES256', 'managed-users-jwt-es-1');
const RS = await signer('RS256', 'managed-users-rs256-jwt-1');
const ROGUE = await signer('ES256', ES.kid); // same kid, a key the issuer never published

type IssuerDocs = { issuer?: unknown; jwks_uri?: unknown; keys?: JWK[]; cache?: string };

/** A stub fetch for the issuer's two documents; every request is recorded. */
function issuerFetch(docs: Record<string, IssuerDocs> = { [ISSUER]: {} }) {
  const calls: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    for (const [iss, d] of Object.entries(docs)) {
      const headers = { 'content-type': 'application/json', 'cache-control': d.cache ?? 'public, max-age=300' };
      if (url === `${iss}/.well-known/openid-configuration`) {
        return new Response(JSON.stringify({ issuer: 'issuer' in d ? d.issuer : iss, jwks_uri: 'jwks_uri' in d ? d.jwks_uri : `${iss}/jwks.json`, id_token_signing_alg_values_supported: ['ES256'] }), { status: 200, headers });
      }
      if (url === `${iss}/jwks.json`) {
        return new Response(JSON.stringify({ keys: d.keys ?? [ES.jwk, RS.jwk] }), { status: 200, headers });
      }
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

function clock(startMs = Date.UTC(2026, 11, 3, 18, 0, 0)) {
  let t = startMs;
  return { now: () => t, date: () => new Date(t), advance: (ms: number) => (t += ms), sec: () => Math.floor(t / 1000) };
}

type Claims = Record<string, unknown>;

let jtiCounter = 0;
const newJti = () => `jti-${(jtiCounter += 1)}-${Math.random().toString(36).slice(2)}`;

function claims(nowSec: number, over: Claims = {}): Claims {
  return {
    iss: ISSUER,
    sub: 'opaque-subject-1',
    email: 'anna@example.com',
    aud: [ORIGIN],
    client_id: CLAUDE_CIMD_URL,
    scope: 'read write',
    iat: nowSec,
    exp: nowSec + 45,
    jti: newJti(),
    ...over,
  };
}

async function sign(c: Claims, s: Signer = ES, header: Record<string, unknown> = {}): Promise<string> {
  const payload = Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined));
  return new SignJWT(payload).setProtectedHeader({ alg: s.alg, kid: s.kid, typ: ID_JAG_TYP, ...header }).sign(s.key);
}

// ── The content store: editors.json and the setting, with a real head compare-and-swap ─────────────────────────

function editor(id: string, email: string, over: Partial<Editor> = {}): Editor {
  return { id, kind: 'human', email, displayName: id, role: 'szerkeszto', status: 'active', tokenVersion: 3, secrets: [], ...over };
}

const setting = (enabled: boolean, issuers: string[] = [ISSUER]) =>
  JSON.stringify({ enabled, issuers, updatedAt: '2026-12-03T17:00:00.000Z', updatedBy: 'admin1' });

type MemStore = ContentStore & {
  commits: string[];
  reads: string[];
  files: Map<string, Uint8Array>;
  /** Runs before a commit is applied; may throw (a failed write) or change the files (a concurrent writer). */
  beforeCommit?: (n: number) => void;
};

function memStore(editors: readonly Editor[], autoConnect: string | null = setting(true)): MemStore {
  let n = 0;
  const files = new Map<string, Uint8Array>();
  files.set(EDITORS_KEY, serializeEditorsDoc({ schema: 1, editors }));
  if (autoConnect !== null) files.set(AUTO_CONNECT_KEY, new TextEncoder().encode(autoConnect));
  const commits: string[] = [];
  const reads: string[] = [];
  const version = (): ContentVersion => ({ oid: `h${n}` });
  const store: Partial<MemStore> = {
    commits,
    reads,
    files,
    async read(path: string) {
      reads.push(path);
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
      (store as MemStore).beforeCommit?.(commits.length);
      if (options.expectedVersion && options.expectedVersion.oid !== version().oid) throw new ContentStoreConflictError([EDITORS_KEY]);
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

/** Bump the head and rewrite editors.json, as another writer would. */
function writeEditors(store: MemStore, fn: (list: readonly Editor[]) => readonly Editor[]): void {
  const doc = parseEditorsDoc(store.files.get(EDITORS_KEY)!);
  store.files.set(EDITORS_KEY, serializeEditorsDoc({ schema: 1, editors: fn(doc.editors) }));
}

const storedEditors = (store: MemStore): readonly Editor[] => parseEditorsDoc(store.files.get(EDITORS_KEY)!).editors;

// ── The harness ──────────────────────────────────────────────────────────────────────────────────────────────────

type Harness = {
  store: MemStore;
  keys: IssuerKeys;
  fetch: ReturnType<typeof issuerFetch>;
  clk: ReturnType<typeof clock>;
  env: Record<string, string | undefined>;
  typed: ReturnType<typeof parseOAuthClients>;
  run(assertion: string, over?: Partial<EmaRequest>): Promise<EmaResult>;
};

function harness(opts: { editors?: readonly Editor[]; autoConnect?: string | null; env?: Record<string, string | undefined>; docs?: Record<string, IssuerDocs>; store?: MemStore; clk?: ReturnType<typeof clock> } = {}): Harness {
  const clk = opts.clk ?? clock();
  const store = opts.store ?? memStore(opts.editors ?? [editor('e1', 'anna@example.com')], opts.autoConnect === undefined ? setting(true) : opts.autoConnect);
  const f = issuerFetch(opts.docs);
  const keys = createIssuerKeys({ fetchImpl: f.fetchImpl, now: clk.now });
  const env = opts.env ?? PINNED;
  const typed = parseOAuthClients(`aiplus-studio-claude=${CALLBACK},aiplus-studio-code=http://localhost:33418/callback`);
  return {
    store,
    keys,
    fetch: f,
    clk,
    env,
    typed,
    run: (assertion, over = {}) =>
      exchangeIdentityAssertion(
        { assertion, clientId: CLAUDE_CIMD_URL, resources: [], requestOrigin: ORIGIN, ...over },
        { store, editors: createEditorStore(store), keys, typedClients: typed, secret: SECRET, env, now: clk.date, mutateOptions: { maxAttempts: 5, pauseMs: [1, 5] } },
      ),
  };
}

async function assertToken(r: EmaResult, editorId: string, tokenVersion = 3): Promise<void> {
  assert.equal(r.ok, true, `expected a token, got ${JSON.stringify(r)}`);
  if (!r.ok) return;
  assert.equal(r.audit, 'accepted');
  assert.equal(r.editorId, editorId);
  assert.equal('refreshToken' in r, false, 'the JWT bearer grant issues no refresh token');
  const v = await verifyAccessToken(r.accessToken, SECRET);
  assert.deepEqual(v && { editorId: v.editorId, tokenVersion: v.tokenVersion }, { editorId, tokenVersion });
}

function assertRefused(r: EmaResult, error: string, audit?: string): void {
  assert.equal(r.ok, false, 'expected a refusal');
  if (r.ok) return;
  assert.equal(r.error, error);
  if (audit !== undefined) assert.equal(r.audit, audit);
  assert.equal(typeof r.description, 'string');
  assert.ok(r.description.length > 0);
  assert.equal(r.description.includes('@'), false, 'a description never echoes an address');
}

// ── 1. The right editor is signed in ─────────────────────────────────────────────────────────────────────────────

test('EMA-1 a trusted issuer signs the right editor in, without resource and with it', async () => {
  const h = harness({ editors: [editor('e0', 'bela@example.com'), editor('e1', 'anna@example.com')] });
  await assertToken(await h.run(await sign(claims(h.clk.sec()))), 'e1');
  await assertToken(await h.run(await sign(claims(h.clk.sec())), { resources: [ORIGIN] }), 'e1');
  await assertToken(await h.run(await sign(claims(h.clk.sec())), { resources: [`${ORIGIN}/api/studio/mcp`] }), 'e1');
});

test('EMA-2 ES256 and RS256 keys both sign in; the address is matched whole and case-insensitively', async () => {
  const h = harness({ editors: [editor('e1', 'Anna.K+studio@Example.com')] });
  await assertToken(await h.run(await sign(claims(h.clk.sec(), { email: 'anna.k+studio@example.COM' }), ES)), 'e1');
  await assertToken(await h.run(await sign(claims(h.clk.sec(), { email: 'ANNA.K+STUDIO@EXAMPLE.COM' }), RS)), 'e1');
  // Dots and plus tags are kept: a near address is someone else.
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { email: 'annak+studio@example.com' }))), 'access_denied', 'unknown_editor');
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { email: 'anna.k@example.com' }))), 'access_denied', 'unknown_editor');
});

test('EMA-3 an editor in each of the four roles is signed in; rights stay with can()', async () => {
  const roles: EditorRole[] = ['admin', 'publikalo', 'szerkeszto', 'olvaso'];
  const h = harness({ editors: roles.map((role, i) => editor(`e${i}`, `${role}@example.com`, { role })) });
  for (const [i, role] of roles.entries()) {
    await assertToken(await h.run(await sign(claims(h.clk.sec(), { email: `${role}@example.com` }))), `e${i}`);
  }
});

test('EMA-4 the typed Claude client is accepted like the metadata document URL; other clients are refused', async () => {
  const h = harness();
  await assertToken(await h.run(await sign(claims(h.clk.sec(), { client_id: 'aiplus-studio-claude' })), { clientId: 'aiplus-studio-claude' }), 'e1');
  // A typed client whose redirect is not exactly Claude's callback is no Claude client.
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { client_id: 'aiplus-studio-code' })), { clientId: 'aiplus-studio-code' }), 'invalid_grant', 'client');
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { client_id: 'someone-else' })), { clientId: 'someone-else' }), 'invalid_grant', 'client');
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { client_id: 'https://claude.ai/oauth/claude-code-client-metadata' })), { clientId: 'https://claude.ai/oauth/claude-code-client-metadata' }), 'invalid_grant', 'client');
  // A typed Claude client configured with a second redirect is no longer "only Claude's callback".
  const wide = harness();
  wide.typed = parseOAuthClients(`aiplus-studio-claude=${CALLBACK}|https://elsewhere.example/cb`);
  const r = await exchangeIdentityAssertion(
    { assertion: await sign(claims(wide.clk.sec(), { client_id: 'aiplus-studio-claude' })), clientId: 'aiplus-studio-claude', resources: [], requestOrigin: ORIGIN },
    { store: wide.store, editors: createEditorStore(wide.store), keys: wide.keys, typedClients: wide.typed, secret: SECRET, env: PINNED, now: wide.clk.date },
  );
  assertRefused(r, 'invalid_grant', 'client');
});

// ── 2. The issuer: exact, trusted, before any key is fetched ─────────────────────────────────────────────────────

test('EMA-5 an issuer this Studio does not trust is refused before any fetch: unregistered, path-only difference, removed', async () => {
  const h = harness({ autoConnect: setting(true, [OTHER_ISSUER]) });
  for (const iss of [ISSUER, `${OTHER_ISSUER}x`, `${OTHER_ISSUER}/`, 'https://identity.anthropic.com/issuers/iss_testorg2/../iss_testorg1', OTHER_ISSUER.toUpperCase(), 'https://evil.example/issuers/iss_testorg2']) {
    assertRefused(await h.run(await sign(claims(h.clk.sec(), { iss }))), 'invalid_grant', 'issuer');
  }
  assert.deepEqual(h.fetch.calls, [], 'no key was fetched for an untrusted issuer');

  // Removed: trusted, used, then taken off the list.
  const r = harness();
  await assertToken(await r.run(await sign(claims(r.clk.sec()))), 'e1');
  r.store.files.set(AUTO_CONNECT_KEY, new TextEncoder().encode(setting(true, [OTHER_ISSUER])));
  assertRefused(await r.run(await sign(claims(r.clk.sec()))), 'invalid_grant', 'issuer');
});

test('EMA-6 an aud_tenant is refused: this server never names a workspace', async () => {
  const h = harness();
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { aud_tenant: 'tenant-1' }))), 'invalid_grant', 'aud_tenant');
  assert.deepEqual(h.fetch.calls, []);
});

test('EMA-7 a key set outside identity.anthropic.com, or without https, is refused with no request to it', async () => {
  for (const jwks_uri of ['https://evil.example/jwks.json', 'http://identity.anthropic.com/issuers/iss_testorg1/jwks.json', 'https://identity.anthropic.com.evil.example/jwks.json', 'https://identity.anthropic.com:8443/jwks.json', 'https://user@identity.anthropic.com/jwks.json', 42]) {
    const h = harness({ docs: { [ISSUER]: { jwks_uri } } });
    assertRefused(await h.run(await sign(claims(h.clk.sec()))), 'invalid_grant', 'keys');
    assert.deepEqual(h.fetch.calls, [`${ISSUER}/.well-known/openid-configuration`], `only the configuration was fetched for ${String(jwks_uri)}`);
  }
});

test('EMA-8 an issuer document whose issuer differs from iss is refused', async () => {
  const h = harness({ docs: { [ISSUER]: { issuer: `${ISSUER}/` } } });
  assertRefused(await h.run(await sign(claims(h.clk.sec()))), 'invalid_grant', 'keys');
});

// ── 3. Signature, type, audience, client, subject, time ─────────────────────────────────────────────────────────

test('EMA-9 a forged signature, alg none, HS256 and an unknown alg are refused', async () => {
  const h = harness();
  assertRefused(await h.run(await sign(claims(h.clk.sec()), ROGUE)), 'invalid_grant', 'signature');

  const [hdr, body] = (await sign(claims(h.clk.sec()))).split('.');
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const none = `${b64({ alg: 'none', typ: ID_JAG_TYP, kid: ES.kid })}.${body}.`;
  assertRefused(await h.run(none), 'invalid_grant', 'signature');

  const hs = await new SignJWT(claims(h.clk.sec())).setProtectedHeader({ alg: 'HS256', typ: ID_JAG_TYP, kid: ES.kid }).sign(new TextEncoder().encode('a-shared-secret-of-thirty-two-bytes!!'));
  assertRefused(await h.run(hs), 'invalid_grant', 'signature');
  const ps = `${b64({ alg: 'ES512', typ: ID_JAG_TYP, kid: ES.kid })}.${body}.${'A'.repeat(176)}`;
  assertRefused(await h.run(ps), 'invalid_grant', 'signature');
  assert.ok(hdr.length > 0);
});

test('EMA-10 a wrong typ is refused', async () => {
  const h = harness();
  for (const typ of ['JWT', 'application/oauth-id-jag+jwt', 'OAUTH-ID-JAG+JWT', undefined]) {
    assertRefused(await h.run(await sign(claims(h.clk.sec()), ES, { typ })), 'invalid_grant', 'typ');
  }
});

test('EMA-11 a wrong audience is refused; the pinned origin as a string or a one-element list passes', async () => {
  const h = harness();
  await assertToken(await h.run(await sign(claims(h.clk.sec(), { aud: ORIGIN }))), 'e1');
  await assertToken(await h.run(await sign(claims(h.clk.sec(), { aud: ['https://SITE.example:443'] }))), 'e1');
  for (const aud of ['https://other.example', [ORIGIN, 'https://other.example'], [], `${ORIGIN}/api/studio/mcp`, 'http://site.example', 42, undefined]) {
    assertRefused(await h.run(await sign(claims(h.clk.sec(), { aud }))), 'invalid_grant', 'aud');
  }
});

test('EMA-12 a client_id claim that differs from the request is refused', async () => {
  const h = harness();
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { client_id: 'aiplus-studio-claude' }))), 'invalid_grant', 'client_claim');
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { client_id: undefined }))), 'invalid_grant', 'client_claim');
});

test('EMA-13 a missing sub is refused', async () => {
  const h = harness();
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { sub: undefined }))), 'invalid_grant', 'sub');
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { sub: '' }))), 'invalid_grant', 'sub');
});

test('EMA-14 time: expired or future iat beyond 60 s refused, inside the skew accepted, lifetime above 10 minutes refused', async () => {
  const h = harness();
  const now = h.clk.sec();
  await assertToken(await h.run(await sign(claims(now, { iat: now - 90, exp: now - 30 }))), 'e1');
  await assertToken(await h.run(await sign(claims(now, { iat: now + 30, exp: now + 75 }))), 'e1');
  assertRefused(await h.run(await sign(claims(now, { iat: now - 120, exp: now - 61 }))), 'invalid_grant', 'time');
  assertRefused(await h.run(await sign(claims(now, { iat: now + 61, exp: now + 120 }))), 'invalid_grant', 'time');
  assertRefused(await h.run(await sign(claims(now, { iat: undefined }))), 'invalid_grant', 'time');
  assertRefused(await h.run(await sign(claims(now, { exp: undefined }))), 'invalid_grant', 'time');
  assertRefused(await h.run(await sign(claims(now, { exp: now - 10, iat: now }))), 'invalid_grant', 'time');
  assertRefused(await h.run(await sign(claims(now, { iat: now, exp: now + 601 }))), 'invalid_grant', 'lifetime');
});

// ── 4. Replay ────────────────────────────────────────────────────────────────────────────────────────────────────

test('EMA-15 the same assertion twice is refused; a missing or oversized jti is refused', async () => {
  const h = harness();
  const a = await sign(claims(h.clk.sec()));
  await assertToken(await h.run(a), 'e1');
  assertRefused(await h.run(a), 'invalid_grant', 'replay');
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { jti: undefined }))), 'invalid_grant', 'jti');
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { jti: '' }))), 'invalid_grant', 'jti');
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { jti: 'x'.repeat(257) }))), 'invalid_grant', 'jti');
});

test('EMA-16 two instances sharing the store see the replay (no memory ledger)', async () => {
  const store = memStore([editor('e1', 'anna@example.com')]);
  const clk = clock();
  const one = harness({ store, clk });
  const two = harness({ store, clk }); // its own key cache and editor store: a second instance
  const a = await sign(claims(clk.sec()));
  await assertToken(await one.run(a), 'e1');
  assertRefused(await two.run(a), 'invalid_grant', 'replay');
});

test('EMA-17 two parallel exchanges of one jti yield one token', async () => {
  const h = harness();
  const a = await sign(claims(h.clk.sec()));
  const results = await Promise.all([h.run(a), h.run(a), h.run(a)]);
  assert.equal(results.filter((r) => r.ok).length, 1, JSON.stringify(results.map((r) => (r.ok ? 'ok' : r.audit))));
  for (const r of results.filter((x) => !x.ok)) assertRefused(r, 'invalid_grant', 'replay');
});

test('EMA-18 ten parallel exchanges of different editors all succeed on the stub store', async () => {
  const editors = Array.from({ length: 10 }, (_, i) => editor(`e${i}`, `p${i}@example.com`));
  const h = harness({ editors });
  const assertions = await Promise.all(editors.map((e) => sign(claims(h.clk.sec(), { email: e.email }))));
  const results = await Promise.all(assertions.map((a) => h.run(a)));
  assert.deepEqual(results.map((r) => (r.ok ? r.editorId : r.audit)), editors.map((e) => e.id));
  for (const e of storedEditors(h.store)) assert.equal(e.emaSeen?.length, 1, `${e.id} has its jti recorded`);
});

test('EMA-19 the ledger holds 16 unexpired entries; a 17th refuses, an expired one is pruned to make room', async () => {
  const h = harness();
  const now = h.clk.sec();
  for (let i = 0; i < 16; i += 1) await assertToken(await h.run(await sign(claims(now, { exp: now + 300 }))), 'e1');
  assertRefused(await h.run(await sign(claims(now, { exp: now + 300 }))), 'invalid_grant', 'ledger_full');
  assert.equal(storedEditors(h.store)[0]!.emaSeen?.length, 16);
  h.clk.advance(361_000); // every entry is past exp + 60
  await assertToken(await h.run(await sign(claims(h.clk.sec()))), 'e1');
  assert.equal(storedEditors(h.store)[0]!.emaSeen?.length, 1, 'expired entries were pruned on the write');
});

test('EMA-20 a role change and an invitation written after an exchange keep emaSeen', async () => {
  const h = harness();
  await assertToken(await h.run(await sign(claims(h.clk.sec()))), 'e1');
  const recorded = storedEditors(h.store)[0]!.emaSeen;
  assert.equal(recorded?.length, 1);
  const editors = createEditorStore(h.store);
  await editors.mutate('role', (list) => list.map((e) => (e.id === 'e1' ? { ...e, role: 'publikalo' as EditorRole } : e)));
  await editors.mutate('invite', (list) => [...list, editor('e2', 'new@example.com', { status: 'invited' as EditorStatus })]);
  assert.deepEqual(storedEditors(h.store)[0]!.emaSeen, recorded);
  assert.equal(storedEditors(h.store)[0]!.role, 'publikalo');
});

test('EMA-21 an editor revoked between the read and the write gets no token', async () => {
  const h = harness();
  let injected = false;
  h.store.beforeCommit = () => {
    if (injected) return;
    injected = true;
    // Another writer revokes the editor and moves the head: this exchange's commit conflicts and re-reads.
    writeEditors(h.store, (list) => list.map((e) => ({ ...e, status: 'revoked' as EditorStatus, tokenVersion: e.tokenVersion + 1 })));
    throw new ContentStoreConflictError([EDITORS_KEY]);
  };
  assertRefused(await h.run(await sign(claims(h.clk.sec()))), 'access_denied', 'not_active');
});

test('EMA-22 a store write that fails or conflicts on every attempt returns no token', async () => {
  const failing = harness();
  failing.store.beforeCommit = () => {
    throw new Error('backend down');
  };
  assertRefused(await failing.run(await sign(claims(failing.clk.sec()))), 'invalid_grant', 'store');

  const busy = harness();
  let attempts = 0;
  busy.store.beforeCommit = () => {
    attempts += 1;
    throw new ContentStoreConflictError([EDITORS_KEY]);
  };
  assertRefused(await busy.run(await sign(claims(busy.clk.sec()))), 'invalid_grant', 'store');
  assert.equal(attempts, 5, 'the exchange has its own budget of five attempts');
});

// ── 5. The editor: active, verified, never probed ────────────────────────────────────────────────────────────────

test('EMA-23 unknown, invited and revoked addresses get access_denied with one identical description, and nothing is written', async () => {
  const h = harness({
    editors: [
      editor('e1', 'anna@example.com'),
      editor('e2', 'invited@example.com', { status: 'invited' }),
      editor('e3', 'revoked@example.com', { status: 'revoked' }),
      editor('m1', 'machine@example.com', { kind: 'machine' }),
    ],
  });
  const descriptions = new Set<string>();
  for (const [email, audit] of [
    ['nobody@example.com', 'unknown_editor'],
    ['invited@example.com', 'not_active'],
    ['revoked@example.com', 'not_active'],
    ['machine@example.com', 'unknown_editor'],
  ] as const) {
    const r = await h.run(await sign(claims(h.clk.sec(), { email })));
    assertRefused(r, 'access_denied', audit);
    if (!r.ok) descriptions.add(r.description);
  }
  assert.deepEqual([...descriptions], [EMA_ACCESS_DENIED_DESCRIPTION]);
  assert.deepEqual(h.store.commits, [], 'no editor was created or changed');
  assert.equal(storedEditors(h.store).length, 4);
});

test('EMA-24 two active editors with one address are refused, never guessed', async () => {
  const h = harness({ editors: [editor('e1', 'anna@example.com'), editor('e2', 'ANNA@example.com')] });
  assertRefused(await h.run(await sign(claims(h.clk.sec()))), 'access_denied', 'ambiguous');
});

// ── 6. Auto-connect off, the pinned origin (D11) ─────────────────────────────────────────────────────────────────

test('EMA-25 auto-connect off or never set: unsupported_grant_type, no fetch', async () => {
  for (const autoConnect of [setting(false), null]) {
    const h = harness({ autoConnect });
    assertRefused(await h.run(await sign(claims(h.clk.sec()))), 'unsupported_grant_type', 'off');
    assert.deepEqual(h.fetch.calls, []);
  }
  const broken = harness({ autoConnect: '{"enabled": true, "issuers": ["https://evil.example/issuers/x"]}' });
  assertRefused(await broken.run(await sign(claims(broken.clk.sec()))), 'unsupported_grant_type', 'setting_invalid');
});

test('EMA-26 a forged Host or X-Forwarded-Host whose origin equals aud is refused against the pinned origin', async () => {
  const h = harness();
  const forged = 'https://evil.example';
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { aud: forged })), { requestOrigin: forged }), 'invalid_grant', 'origin_mismatch');
  // On the pinned origin, an assertion minted for the forged origin fails the audience check.
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { aud: forged }))), 'invalid_grant', 'aud');
  assert.deepEqual(h.fetch.calls.filter((u) => u.includes('evil')), []);
});

test('EMA-27 the pin on every grant: none outside Vercel, a malformed pin, and the Vercel rule', async () => {
  // (a) Re-checked on every grant, not only when auto-connect was turned on: the setting is on, the pin is gone.
  for (const env of [{}, { VERCEL: '' }, { VERCEL: 'true' }, { VERCEL: '0' }, { STUDIO_PUBLIC_ORIGIN: 'not a url' }, { STUDIO_PUBLIC_ORIGIN: `${ORIGIN}/studio` }, { STUDIO_PUBLIC_ORIGIN: 'not a url', VERCEL: '1' }]) {
    const h = harness({ env });
    assertRefused(await h.run(await sign(claims(h.clk.sec()))), 'invalid_grant', 'no_pinned_origin');
    assert.deepEqual(h.fetch.calls, [], `no fetch without a pin (${JSON.stringify(env)})`);
  }
  // (b) On Vercel (VERCEL=1) without a pinned value, the request's own origin is the pin: Vercel routes only the
  // project's domains and sets the forwarded host itself.
  const vercel = harness({ env: { VERCEL: '1' } });
  await assertToken(await vercel.run(await sign(claims(vercel.clk.sec(), { aud: 'https://studio.vercel-site.example' })), { requestOrigin: 'https://studio.vercel-site.example' }), 'e1');
  assertRefused(await vercel.run(await sign(claims(vercel.clk.sec(), { aud: ORIGIN })), { requestOrigin: 'https://studio.vercel-site.example' }), 'invalid_grant', 'aud');
  // A pinned value wins over Vercel's request origin.
  const both = harness({ env: { VERCEL: '1', STUDIO_PUBLIC_ORIGIN: ORIGIN } });
  assertRefused(await both.run(await sign(claims(both.clk.sec(), { aud: 'https://old-host.example' })), { requestOrigin: 'https://old-host.example' }), 'invalid_grant', 'origin_mismatch');
  await assertToken(await both.run(await sign(claims(both.clk.sec()))), 'e1');
});

test('EMA-28 the metadata lists the grant only on the pinned origin, and never the setup scope here', () => {
  assert.equal(emaAdvertised(PINNED, ORIGIN), true);
  assert.equal(emaAdvertised(PINNED, 'https://SITE.example:443'), true);
  assert.equal(emaAdvertised(PINNED, 'https://old-host.example'), false);
  assert.equal(emaAdvertised({}, ORIGIN), false);
  assert.equal(emaAdvertised({ VERCEL: '1' }, 'https://any-project-domain.example'), true);
  assert.equal(emaAdvertised({ STUDIO_PUBLIC_ORIGIN: 'bad' }, ORIGIN), false);

  const on = authorizationServerMetadata(ORIGIN, { emaGrant: true });
  const off = authorizationServerMetadata('https://old-host.example', { emaGrant: false });
  assert.deepEqual(on.grant_types_supported, ['authorization_code', 'refresh_token', 'urn:ietf:params:oauth:grant-type:jwt-bearer']);
  assert.deepEqual(off.grant_types_supported, ['authorization_code', 'refresh_token']);
  assert.equal('scopes_supported' in off, false);
  assert.deepEqual(on.authorization_grant_profiles_supported, ['urn:ietf:params:oauth:grant-profile:id-jag']);
  assert.equal('authorization_grant_profiles_supported' in off, false);
  assert.deepEqual(authorizationServerMetadata(ORIGIN).grant_types_supported, ['authorization_code', 'refresh_token'], 'default: no grant');
});

// ── 7. Resource ──────────────────────────────────────────────────────────────────────────────────────────────────

test('EMA-29 resource: the origin and the MCP paths pass, with or without the slash; anything else is invalid_target', async () => {
  for (const r of [ORIGIN, `${ORIGIN}/`, `${ORIGIN}/api/studio/mcp`, `${ORIGIN}/api/studio/mcp/`, `${ORIGIN}/api/mcp`, `${ORIGIN}/api/mcp/`, 'https://SITE.EXAMPLE/api/studio/mcp', 'https://site.example:443/api/studio/mcp']) {
    assert.equal(resourceMatches(r, ORIGIN), true, r);
  }
  for (const r of ['https://other.example', `${ORIGIN}/api/studio/mcp/x`, `${ORIGIN}/api`, `${ORIGIN}/api/studio/mcp?x=1`, `${ORIGIN}/api/studio/mcp#x`, 'http://site.example', 'https://site.example:8443', 'not a url', '']) {
    assert.equal(resourceMatches(r, ORIGIN), false, r);
  }
  const h = harness();
  assertRefused(await h.run(await sign(claims(h.clk.sec())), { resources: ['https://other.example/api/studio/mcp'] }), 'invalid_target', 'resource');
  assertRefused(await h.run(await sign(claims(h.clk.sec())), { resources: [ORIGIN, `${ORIGIN}/api/mcp`] }), 'invalid_target', 'resource');
  await assertToken(await h.run(await sign(claims(h.clk.sec())), { resources: [`${ORIGIN}/api/mcp/`] }), 'e1');
});

// ── 8. Keys: cache, the unknown-kid flood ───────────────────────────────────────────────────────────────────────

test('EMA-30 keys are cached; a flood of unsigned tokens with random kids refetches at most once per 60 s per issuer', async () => {
  const h = harness();
  await assertToken(await h.run(await sign(claims(h.clk.sec()))), 'e1');
  const jwksFetches = () => h.fetch.calls.filter((u) => u.endsWith('/jwks.json')).length;
  assert.equal(jwksFetches(), 1);
  await assertToken(await h.run(await sign(claims(h.clk.sec()), RS)), 'e1');
  assert.equal(jwksFetches(), 1, 'the cached key set served RS256 too');

  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const flood = async () => {
    for (let i = 0; i < 40; i += 1) {
      const t = `${b64({ alg: 'ES256', typ: ID_JAG_TYP, kid: `random-${Math.random()}` })}.${b64(claims(h.clk.sec()))}.${'A'.repeat(86)}`;
      assertRefused(await h.run(t), 'invalid_grant', 'signature');
    }
  };
  await flood();
  assert.ok(jwksFetches() <= 2, `at most one refetch in the window, got ${jwksFetches() - 1}`);
  h.clk.advance((EMA_KEY_REFETCH_COOLDOWN_SECONDS + 1) * 1000);
  const before = jwksFetches();
  await flood();
  assert.ok(jwksFetches() - before <= 1, 'at most one refetch in the next window');
});

test('EMA-31 a rotated key is found by one refetch on its unknown kid', async () => {
  const NEW = await signer('ES256', 'managed-users-jwt-es-2');
  const docs: Record<string, IssuerDocs> = { [ISSUER]: { keys: [ES.jwk] } };
  const h = harness({ docs });
  await assertToken(await h.run(await sign(claims(h.clk.sec()))), 'e1');
  docs[ISSUER] = { keys: [ES.jwk, NEW.jwk] };
  h.clk.advance((EMA_KEY_REFETCH_COOLDOWN_SECONDS + 1) * 1000);
  await assertToken(await h.run(await sign(claims(h.clk.sec()), NEW)), 'e1');
});

test('EMA-32 a key fetch that fails, redirects, or is too large refuses with keys', async () => {
  const cases: Array<(url: string) => Response> = [
    () => new Response('x', { status: 500 }),
    () => new Response(null, { status: 302, headers: { location: 'https://evil.example/jwks.json' } }),
    () => new Response('{"keys":[' + ' '.repeat(70 * 1024) + ']}', { status: 200 }),
    () => new Response('not json', { status: 200 }),
    () => new Response('{"keys": "nope"}', { status: 200 }),
  ];
  for (const respond of cases) {
    const clk = clock();
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof URL ? input.href : input);
      calls.push(url);
      assert.equal(init?.redirect, 'error', 'no redirect is followed');
      if (url.endsWith('/openid-configuration')) return new Response(JSON.stringify({ issuer: ISSUER, jwks_uri: `${ISSUER}/jwks.json` }), { status: 200 });
      return respond(url);
    }) as typeof fetch;
    const store = memStore([editor('e1', 'anna@example.com')]);
    const r = await exchangeIdentityAssertion(
      { assertion: await sign(claims(clk.sec())), clientId: CLAUDE_CIMD_URL, resources: [], requestOrigin: ORIGIN },
      { store, editors: createEditorStore(store), keys: createIssuerKeys({ fetchImpl, now: clk.now }), typedClients: [], secret: SECRET, env: PINNED, now: clk.date },
    );
    assertRefused(r, 'invalid_grant', 'keys');
    assert.equal(calls.some((u) => u.includes('evil')), false);
  }
});

// ── 9. The ledger never leaves the store ────────────────────────────────────────────────────────────────────────

test('EMA-33 emaSeen is validated by the parser and never part of the editor summary', async () => {
  const h = harness();
  await assertToken(await h.run(await sign(claims(h.clk.sec()))), 'e1');
  const e = storedEditors(h.store)[0]!;
  assert.equal(e.emaSeen?.length, 1);
  assert.equal('emaSeen' in editorSummary(e, h.clk.date()), false);

  const doc = (emaSeen: unknown) => new TextEncoder().encode(JSON.stringify({ schema: 1, editors: [{ ...editor('e1', 'a@example.com'), emaSeen }] }));
  for (const bad of ['x', [{ jti: 'a' }], [{ jti: '', exp: 1 }], [{ jti: 'a', exp: 1.5 }], [{ jti: 'a', exp: 1, extra: 1 }], Array.from({ length: 17 }, (_, i) => ({ jti: `j${i}`, exp: 1 }))]) {
    assert.throws(() => parseEditorsDoc(doc(bad)), /emaSeen/);
  }
  assert.deepEqual(parseEditorsDoc(doc([{ jti: 'a', exp: 5 }])).editors[0]!.emaSeen, [{ jti: 'a', exp: 5 }]);
});

test('EMA-34 the editor store honours its own attempt budget and keeps the default for every other caller', async () => {
  const store = memStore([editor('e1', 'anna@example.com')]);
  let attempts = 0;
  store.beforeCommit = () => {
    attempts += 1;
    throw new ContentStoreConflictError([EDITORS_KEY]);
  };
  const editors = createEditorStore(store);
  await assert.rejects(editors.mutate('x', (l) => l), ContentStoreConflictError);
  assert.equal(attempts, 3, 'the default stays three');
  attempts = 0;
  const started = Date.now();
  await assert.rejects(editors.mutate('x', (l) => l, { maxAttempts: 5, pauseMs: [10, 20] }), ContentStoreConflictError);
  assert.equal(attempts, 5);
  assert.ok(Date.now() - started >= 40, 'a pause between attempts');
});

test('EMA-35 the exchange\'s own write budget is five attempts with a 50-250 ms pause; the log holds codes only', () => {
  assert.deepEqual(EMA_MUTATE_OPTIONS, { maxAttempts: 5, pauseMs: [50, 250] });
  const line = emaLogLine('not_active');
  assert.match(line, /^\[studio\/oauth\] ema-grant outcome=refused code=not_active count=\d+$/);
  assert.match(emaLogLine('accepted'), /outcome=accepted code=accepted count=\d+$/);
});

test('EMA-36 an unauthenticated request that fails a stateless check reads no store and fetches nothing (review sac-g4 M1)', async () => {
  const h = harness();
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = h.clk.sec();
  const garbage = [
    '',
    'not-a-jwt',
    `${b64({ alg: 'ES256', typ: ID_JAG_TYP })}.${b64(claims(now, { iss: 'https://evil.example/issuers/x' }))}.AAAA`,
    `${b64({ alg: 'HS256', typ: ID_JAG_TYP })}.${b64(claims(now))}.AAAA`,
    `${b64({ alg: 'ES256', typ: 'JWT' })}.${b64(claims(now))}.AAAA`,
    `${b64({ alg: 'ES256', typ: ID_JAG_TYP })}.${b64(claims(now, { aud: 'https://other.example' }))}.AAAA`,
    `${b64({ alg: 'ES256', typ: ID_JAG_TYP })}.${b64(claims(now, { exp: now - 600, iat: now - 700 }))}.AAAA`,
    `${b64({ alg: 'ES256', typ: ID_JAG_TYP })}.${b64(claims(now, { jti: undefined }))}.AAAA`,
  ];
  for (const t of garbage) assert.equal((await h.run(t)).ok, false);
  assert.equal((await h.run(await sign(claims(now)), { clientId: 'someone-else' })).ok, false);
  assert.equal(h.store.reads.length, 0, 'no store read');
  assert.deepEqual(h.fetch.calls, [], 'no key fetch');
  // A well-formed one with a trusted-looking issuer does read the setting: the exact list lives there.
  await assertToken(await h.run(await sign(claims(now))), 'e1');
  assert.ok(h.store.reads.includes(AUTO_CONNECT_KEY));
});

test('EMA-37 the address is matched by ASCII case only; a non-ASCII address is refused, never folded (review sac-g4 L1)', async () => {
  const h = harness({ editors: [editor('e1', 'kate@example.com'), editor('e2', 'ilona@example.com')] });
  // U+212A KELVIN SIGN lower-cases to "k"; U+0130 to "i̇".
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { email: '\u212Aate@example.com' }))), 'invalid_grant', 'email');
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { email: '\u0130lona@example.com' }))), 'invalid_grant', 'email');
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { email: 'kate @example.com' }))), 'invalid_grant', 'email');
  assertRefused(await h.run(await sign(claims(h.clk.sec(), { email: undefined }))), 'invalid_grant', 'email');
  await assertToken(await h.run(await sign(claims(h.clk.sec(), { email: 'KATE@EXAMPLE.COM' }))), 'e1');
  assert.deepEqual(h.store.commits.length, 1);
});

test('EMA-38 an nbf in the future beyond the skew is refused', async () => {
  const h = harness();
  const now = h.clk.sec();
  assertRefused(await h.run(await sign(claims(now, { nbf: now + 61 }))), 'invalid_grant', 'time');
  assertRefused(await h.run(await sign(claims(now, { nbf: 'soon' }))), 'invalid_grant', 'time');
  await assertToken(await h.run(await sign(claims(now, { nbf: now + 30 }))), 'e1');
});
