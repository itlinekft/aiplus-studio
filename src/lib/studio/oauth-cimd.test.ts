// studio-auto-connect group 2 (D2): Claude registers through its Client ID Metadata Document, from a closed list.
// Every fetch goes through a stub; no test touches the network.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseOAuthClients } from './oauth-clients.ts';
import {
  CIMD_FETCH_MAX_BYTES,
  CIMD_FETCH_TIMEOUT_MS,
  CIMD_NEGATIVE_CACHE_SECONDS,
  CLAUDE_CIMD_URL,
  createCimdResolver,
  isCimdClientId,
  resolveAuthorizeClient,
} from './oauth-cimd.ts';

const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';

/** Claude's document as fetched on 2026-12-03 (task 2.0). */
const DOC = {
  client_id: CLAUDE_CIMD_URL,
  client_name: 'Claude',
  client_uri: 'https://claude.ai',
  redirect_uris: [CALLBACK],
  grant_types: ['authorization_code', 'refresh_token', 'urn:ietf:params:oauth:grant-type:jwt-bearer'],
  response_types: ['code'],
  token_endpoint_auth_method: 'none',
};

type Call = { url: string; init: RequestInit | undefined };

function stubFetch(
  respond: (url: string, init: RequestInit | undefined) => Response | Promise<Response> = () => json(DOC),
): { fetchImpl: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init });
    return respond(url, init);
  }) as typeof fetch;
  return { fetchImpl, calls };
}

function json(body: unknown, headers: Record<string, string> = { 'cache-control': 'public, max-age=300' }, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

test('the closed list holds exactly Claude’s document URL', () => {
  assert.equal(CLAUDE_CIMD_URL, 'https://claude.ai/oauth/mcp-oauth-client-metadata');
  assert.equal(isCimdClientId(CLAUDE_CIMD_URL), true);
  for (const near of [
    'https://claude.ai/oauth/mcp-oauth-client-metadata/',
    'https://claude.ai/oauth/mcp-oauth-client-metadata?x=1',
    'https://claude.ai/oauth/mcp-oauth-client-metadata#x',
    'https://CLAUDE.ai/oauth/mcp-oauth-client-metadata',
    'http://claude.ai/oauth/mcp-oauth-client-metadata',
    'https://claude.ai/oauth/mcp-oauth-client-metadata/confidential_client',
    'https://claude.ai/oauth/claude-code-client-metadata',
    'https://claude.ai.evil.test/oauth/mcp-oauth-client-metadata',
    'aiplus-studio-claude',
    '',
  ]) {
    assert.equal(isCimdClientId(near), false, near);
  }
});

test('a URL off the list is refused with no fetch at all', async () => {
  const { fetchImpl, calls } = stubFetch();
  const r = createCimdResolver({ fetchImpl });
  for (const id of [
    'https://evil.test/oauth/mcp-oauth-client-metadata',
    'https://claude.ai/oauth/claude-code-client-metadata',
    'https://169.254.169.254/latest/meta-data',
    'http://claude.ai/oauth/mcp-oauth-client-metadata',
  ]) {
    assert.equal(await r.resolve(id, CALLBACK), null, id);
  }
  assert.equal(calls.length, 0, 'no request was made to a URL off the list');
});

test('Claude’s document resolves to a client named Claude with its exact redirect URI', async () => {
  const { fetchImpl, calls } = stubFetch();
  const r = createCimdResolver({ fetchImpl });
  const c = await r.resolve(CLAUDE_CIMD_URL, CALLBACK);
  assert.ok(c !== null);
  assert.equal(c.clientId, CLAUDE_CIMD_URL);
  assert.equal(c.displayName, 'Claude', 'the consent page names Claude, not the URL');
  assert.deepEqual([...c.redirectUris], [CALLBACK]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, CLAUDE_CIMD_URL);
});

test('the fetch follows no redirect, carries a 5 s timeout and sends no credentials', async () => {
  const { fetchImpl, calls } = stubFetch();
  await createCimdResolver({ fetchImpl }).resolve(CLAUDE_CIMD_URL, CALLBACK);
  const init = calls[0]!.init!;
  assert.equal(init.redirect, 'error');
  assert.ok(init.signal instanceof AbortSignal, 'a timeout signal is passed');
  assert.equal(CIMD_FETCH_TIMEOUT_MS, 5000);
  assert.equal(init.credentials, 'omit');
  assert.equal(init.method ?? 'GET', 'GET');
});

test('a redirect answer, a redirected response or a non-200 status refuses', async () => {
  for (const respond of [
    () => new Response(null, { status: 302, headers: { location: 'https://evil.test/doc' } }),
    () => json(DOC, {}, 404),
    () => json(DOC, {}, 500),
    () => {
      const res = json(DOC);
      Object.defineProperty(res, 'redirected', { value: true });
      return res;
    },
    () => {
      throw new TypeError('fetch failed: redirect mode is set to error');
    },
  ]) {
    const { fetchImpl } = stubFetch(respond);
    assert.equal(await createCimdResolver({ fetchImpl }).resolve(CLAUDE_CIMD_URL, CALLBACK), null);
  }
});

test('a timeout refuses, and the typed clients keep working', async () => {
  const { fetchImpl } = stubFetch((_u, init) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('timed out', 'TimeoutError')));
    }),
  );
  const r = createCimdResolver({ fetchImpl, timeoutMs: 20 });
  assert.equal(await r.resolve(CLAUDE_CIMD_URL, CALLBACK), null);
  const typed = parseOAuthClients(`aiplus-studio-claude=${CALLBACK}`);
  const c = await resolveAuthorizeClient(typed, 'aiplus-studio-claude', CALLBACK, r);
  assert.equal(c?.clientId, 'aiplus-studio-claude');
});

test('a document above 64 KB refuses, by its declared length and by its streamed length', async () => {
  assert.equal(CIMD_FETCH_MAX_BYTES, 64 * 1024);
  const pad = 'x'.repeat(CIMD_FETCH_MAX_BYTES + 1);
  const declared = stubFetch(() => json({ ...DOC, pad }, { 'content-length': String(CIMD_FETCH_MAX_BYTES + 100) }));
  assert.equal(await createCimdResolver({ fetchImpl: declared.fetchImpl }).resolve(CLAUDE_CIMD_URL, CALLBACK), null);

  // No content-length: the body is streamed and cut at the cap.
  const streamed = stubFetch(() => {
    const bytes = new TextEncoder().encode(JSON.stringify({ ...DOC, pad }));
    const body = new ReadableStream<Uint8Array>({
      start(ctl) {
        for (let i = 0; i < bytes.length; i += 4096) ctl.enqueue(bytes.slice(i, i + 4096));
        ctl.close();
      },
    });
    return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
  });
  assert.equal(await createCimdResolver({ fetchImpl: streamed.fetchImpl }).resolve(CLAUDE_CIMD_URL, CALLBACK), null);
});

test('the document’s client_id must equal the URL it was fetched from', async () => {
  for (const client_id of ['https://evil.test/doc', `${CLAUDE_CIMD_URL}/`, undefined, 42]) {
    const { fetchImpl } = stubFetch(() => json({ ...DOC, client_id }));
    assert.equal(await createCimdResolver({ fetchImpl }).resolve(CLAUDE_CIMD_URL, CALLBACK), null, String(client_id));
  }
});

test('a malformed document refuses: no JSON, no redirect_uris, a non-string entry, a non-none auth method', async () => {
  const bodies: (() => Response)[] = [
    () => new Response('not json', { status: 200 }),
    () => json([DOC]),
    () => json({ ...DOC, redirect_uris: undefined }),
    () => json({ ...DOC, redirect_uris: CALLBACK }),
    () => json({ ...DOC, redirect_uris: [CALLBACK, 7] }),
    () => json({ ...DOC, redirect_uris: ['http://claude.ai/api/mcp/auth_callback'] }),
    () => json({ ...DOC, token_endpoint_auth_method: 'private_key_jwt' }),
  ];
  for (const b of bodies) {
    const { fetchImpl } = stubFetch(b);
    assert.equal(await createCimdResolver({ fetchImpl }).resolve(CLAUDE_CIMD_URL, CALLBACK), null);
  }
});

test('the redirect URI must equal one of the document’s exactly', async () => {
  const { fetchImpl } = stubFetch();
  const r = createCimdResolver({ fetchImpl });
  for (const uri of [
    `${CALLBACK}/`,
    `${CALLBACK}?x=1`,
    `${CALLBACK}#x`,
    'https://CLAUDE.ai/api/mcp/auth_callback',
    'https://claude.ai/api/mcp/auth_callback.evil.test',
    'https://evil.test/api/mcp/auth_callback',
    'http://localhost:1234/callback',
    '',
  ]) {
    assert.equal(await r.resolve(CLAUDE_CIMD_URL, uri), null, uri);
  }
  assert.ok((await r.resolve(CLAUDE_CIMD_URL, CALLBACK)) !== null);
});

test('the cache keeps the document for its max-age, never longer than one hour', async () => {
  const t = clock();
  const short = stubFetch(() => json(DOC, { 'cache-control': 'public, max-age=300' }));
  const r = createCimdResolver({ fetchImpl: short.fetchImpl, now: t.now });
  await r.resolve(CLAUDE_CIMD_URL, CALLBACK);
  t.advance(299_000);
  await r.resolve(CLAUDE_CIMD_URL, CALLBACK);
  assert.equal(short.calls.length, 1, 'cached inside max-age');
  t.advance(2_000);
  await r.resolve(CLAUDE_CIMD_URL, CALLBACK);
  assert.equal(short.calls.length, 2, 'refetched after max-age');

  const t2 = clock();
  const long = stubFetch(() => json(DOC, { 'cache-control': 'public, max-age=86400' }));
  const r2 = createCimdResolver({ fetchImpl: long.fetchImpl, now: t2.now });
  await r2.resolve(CLAUDE_CIMD_URL, CALLBACK);
  t2.advance(3_599_000);
  await r2.resolve(CLAUDE_CIMD_URL, CALLBACK);
  assert.equal(long.calls.length, 1);
  t2.advance(2_000);
  await r2.resolve(CLAUDE_CIMD_URL, CALLBACK);
  assert.equal(long.calls.length, 2, 'one hour is the ceiling');
});

test('no-store, no-cache or no max-age is not cached; a refusal is remembered for 30 s only', async () => {
  for (const cc of ['no-store', 'no-cache, max-age=300', 'no-cache="set-cookie", max-age=300', 'public', 'max-age=0', 'max-age=abc']) {
    const s = stubFetch(() => json(DOC, { 'cache-control': cc }));
    const r = createCimdResolver({ fetchImpl: s.fetchImpl });
    await r.resolve(CLAUDE_CIMD_URL, CALLBACK);
    await r.resolve(CLAUDE_CIMD_URL, CALLBACK);
    assert.equal(s.calls.length, 2, cc);
  }
  let first = true;
  const flaky = stubFetch(() => {
    if (first) {
      first = false;
      return json(DOC, {}, 503);
    }
    return json(DOC);
  });
  const t = clock();
  const r = createCimdResolver({ fetchImpl: flaky.fetchImpl, now: t.now });
  assert.equal(await r.resolve(CLAUDE_CIMD_URL, CALLBACK), null);
  t.advance(29_000);
  assert.equal(await r.resolve(CLAUDE_CIMD_URL, CALLBACK), null, 'inside the window: refused with no fetch');
  assert.equal(flaky.calls.length, 1);
  t.advance(2_000);
  assert.ok((await r.resolve(CLAUDE_CIMD_URL, CALLBACK)) !== null, 'after 30 s the next authorize fetches again');
  assert.equal(flaky.calls.length, 2);
  assert.equal(CIMD_NEGATIVE_CACHE_SECONDS, 30);
});

// Security review of group 2, M1: an unauthenticated request loop must not drive a fetch per request.
test('concurrent cold requests share one fetch', async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const s = stubFetch(async () => {
    await gate;
    return json(DOC);
  });
  const r = createCimdResolver({ fetchImpl: s.fetchImpl });
  const all = Promise.all(Array.from({ length: 20 }, () => r.resolve(CLAUDE_CIMD_URL, CALLBACK)));
  release();
  const out = await all;
  assert.equal(s.calls.length, 1);
  assert.ok(out.every((c) => c?.clientId === CLAUDE_CIMD_URL));
});

test('concurrent requests during a failing fetch share it, and the refusal holds after', async () => {
  const s = stubFetch(() => json(DOC, {}, 503));
  const r = createCimdResolver({ fetchImpl: s.fetchImpl });
  const out = await Promise.all(Array.from({ length: 10 }, () => r.resolve(CLAUDE_CIMD_URL, CALLBACK)));
  assert.ok(out.every((c) => c === null));
  await r.resolve(CLAUDE_CIMD_URL, CALLBACK);
  assert.equal(s.calls.length, 1);
});

test('a redirect_uri that is not an https URL is refused before any fetch', async () => {
  const s = stubFetch();
  const r = createCimdResolver({ fetchImpl: s.fetchImpl });
  for (const uri of ['', 'x', 'http://claude.ai/api/mcp/auth_callback', 'javascript:alert(1)', 'http://localhost:1234/callback']) {
    assert.equal(await r.resolve(CLAUDE_CIMD_URL, uri), null, uri);
  }
  assert.equal(s.calls.length, 0);
});

test('an Age header shortens the cache (review m1)', async () => {
  const t = clock();
  const s = stubFetch(() => json(DOC, { 'cache-control': 'max-age=300', age: '250' }));
  const r = createCimdResolver({ fetchImpl: s.fetchImpl, now: t.now });
  await r.resolve(CLAUDE_CIMD_URL, CALLBACK);
  t.advance(49_000);
  await r.resolve(CLAUDE_CIMD_URL, CALLBACK);
  assert.equal(s.calls.length, 1, 'cached for max-age minus age');
  t.advance(2_000);
  await r.resolve(CLAUDE_CIMD_URL, CALLBACK);
  assert.equal(s.calls.length, 2);

  const old = stubFetch(() => json(DOC, { 'cache-control': 'max-age=300', age: '900' }));
  const r2 = createCimdResolver({ fetchImpl: old.fetchImpl });
  await r2.resolve(CLAUDE_CIMD_URL, CALLBACK);
  await r2.resolve(CLAUDE_CIMD_URL, CALLBACK);
  assert.equal(old.calls.length, 2, 'an older copy than its max-age is not cached');
});

test('a body that stalls mid-stream is cut by the read deadline, even when the fetch ignores its signal (review m3)', async () => {
  const s = stubFetch(() => {
    const body = new ReadableStream<Uint8Array>({
      start(ctl) {
        ctl.enqueue(new TextEncoder().encode('{"client_id":'));
        // never closes, never errors
      },
    });
    return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
  });
  const started = Date.now();
  const r = createCimdResolver({ fetchImpl: s.fetchImpl, timeoutMs: 50 });
  assert.equal(await r.resolve(CLAUDE_CIMD_URL, CALLBACK), null);
  assert.ok(Date.now() - started < 2000, 'answered near the deadline');
});

test('a wrong redirect URI against a cached document still refuses, with no new fetch', async () => {
  const s = stubFetch();
  const r = createCimdResolver({ fetchImpl: s.fetchImpl });
  await r.resolve(CLAUDE_CIMD_URL, CALLBACK);
  assert.equal(await r.resolve(CLAUDE_CIMD_URL, 'https://evil.test/cb'), null);
  assert.equal(s.calls.length, 1);
});

test('the typed STUDIO_OAUTH_CLIENTS client is unchanged and needs no fetch', async () => {
  const s = stubFetch();
  const r = createCimdResolver({ fetchImpl: s.fetchImpl });
  const typed = parseOAuthClients(`aiplus-studio-claude=${CALLBACK},aiplus-studio-code=http://localhost:33418/callback`);
  const c = await resolveAuthorizeClient(typed, 'aiplus-studio-claude', CALLBACK, r);
  assert.equal(c?.clientId, 'aiplus-studio-claude');
  assert.equal(c?.displayName, undefined, 'a typed client is still shown by its id');
  assert.equal(await resolveAuthorizeClient(typed, 'aiplus-studio-claude', 'https://evil.test/cb', r), null);
  assert.equal(await resolveAuthorizeClient(typed, 'ismeretlen', CALLBACK, r), null);
  assert.equal(s.calls.length, 0, 'typed clients never fetch');

  const viaDoc = await resolveAuthorizeClient(typed, CLAUDE_CIMD_URL, CALLBACK, r);
  assert.equal(viaDoc?.clientId, CLAUDE_CIMD_URL);
  assert.equal(s.calls.length, 1);
});

test('the CIMD client works with no typed client configured at all', async () => {
  const s = stubFetch();
  const r = createCimdResolver({ fetchImpl: s.fetchImpl });
  const c = await resolveAuthorizeClient([], CLAUDE_CIMD_URL, CALLBACK, r);
  assert.equal(c?.clientId, CLAUDE_CIMD_URL);
  assert.equal(await resolveAuthorizeClient([], 'https://evil.test/doc', CALLBACK, r), null);
  assert.equal(s.calls.length, 1);
});

// D2: the code exchange does no fetch. The signed code carries the CIMD client ID and its redirect URI, so a foreign
// client ID is refused there by a string comparison, and the token route never loads this module.
test('a code issued to the CIMD client is redeemed with no fetch; a foreign client URL is refused', async () => {
  const { issueAuthorizationCode, exchangeAuthorizationCode, deriveChallenge, exchangeRefreshToken } = await import('./oauth.ts');
  const secret = 'test-secret-cimd-0123456789abcdef';
  const verifier = 'v'.repeat(43);
  const code = await issueAuthorizationCode(
    {
      editorId: 'e1',
      tokenVersion: 1,
      clientId: CLAUDE_CIMD_URL,
      redirectUri: CALLBACK,
      codeChallenge: await deriveChallenge(verifier),
      codeChallengeMethod: 'S256',
    },
    secret,
  );
  await assert.rejects(
    exchangeAuthorizationCode(code, { clientId: 'https://evil.test/doc', redirectUri: CALLBACK, codeVerifier: verifier }, secret),
    /different client/,
  );
  const pair = await exchangeAuthorizationCode(code, { clientId: CLAUDE_CIMD_URL, redirectUri: CALLBACK, codeVerifier: verifier }, secret);
  assert.ok(pair.accessToken !== '' && pair.refreshToken !== '');
  const editor = { id: 'e1', tokenVersion: 1, status: 'active' } as never;
  await assert.rejects(exchangeRefreshToken(pair.refreshToken, { clientId: 'https://evil.test/doc' }, async () => editor, secret));
  const again = await exchangeRefreshToken(pair.refreshToken, { clientId: CLAUDE_CIMD_URL }, async () => editor, secret);
  assert.ok(again.accessToken !== '');
});

test('the token route makes no metadata-document fetch: it does not load the CIMD module', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../app/api/studio/oauth/token/route.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /oauth-cimd|fetch\(/);
});
