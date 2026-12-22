// studio-session-sliding-renewal 3.2: the proxy's wiring of the renewal, driven through `src/proxy.ts` itself.
//
// Plain Node cannot import the proxy: next-intl's middleware imports `next/server` without the extension, and the
// proxy's own relative imports have none either. A resolve hook adds them; every module that runs is the real one.
// The placement guard (SR-G1 in `session-renewal.test.ts`) still holds the source shape. Secret and editor are invented.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

import { NextRequest } from 'next/server.js';

import { SESSION_COOKIE, signSession, verifySession } from './session.ts';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'next/server') return next('next/server.js', context);
    const ownRelative = /^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier) && !context.parentURL?.includes('/node_modules/');
    return next(ownRelative ? `${specifier}.ts` : specifier, context);
  },
});

// After the hook: a static import would be resolved before it is registered.
const { default: proxy } = await import('../../proxy.ts');

const SECRET = 'test-secret-at-least-thirty-two-characters-long';
const ORIGIN = 'https://site.example';

// Each test file runs in its own process, so these stay in this file.
process.env.STUDIO_ENABLED = 'true';
process.env.STUDIO_SESSION_SECRET = SECRET;
delete process.env.STUDIO_SESSION_TTL_SECONDS;

/** One request with a session cookie that has one hour left, signed in 11 hours ago. */
async function call(path: string) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const claims = { purpose: 'session', editorId: 'e1', tokenVersion: 4, authAt: nowSeconds - 39_600, expiresAt: nowSeconds + 3600 } as const;
  const token = await signSession(claims, SECRET);
  const res = await proxy(new NextRequest(`${ORIGIN}${path}`, { headers: { cookie: `${SESSION_COOKIE}=${token}` } }));
  return { res, claims, session: res.headers.getSetCookie().filter((c) => c.startsWith(`${SESSION_COOKIE}=`)) };
}

test('SR-X1 the proxy renews a 1-hour-left session on a Studio page: exactly one session Set-Cookie', async (t) => {
  t.mock.method(console, 'log', () => {});
  const { res, claims, session } = await call('/studio/?mod=agent');
  assert.equal(res.status, 200);
  assert.equal(session.length, 1, res.headers.getSetCookie().join('\n'));
  const renewed = await verifySession(session[0]!.slice(`${SESSION_COOKIE}=`.length, session[0]!.indexOf(';')), SECRET, new Date());
  assert.equal(renewed?.editorId, claims.editorId);
  assert.equal(renewed?.tokenVersion, claims.tokenVersion);
  assert.equal(renewed?.authAt, claims.authAt);
  assert.ok((renewed?.expiresAt ?? 0) > claims.expiresAt, 'the expiry did not move');
});

test('SR-X2 the proxy writes no session cookie on the sign-in page, the MCP route or a public page', async (t) => {
  t.mock.method(console, 'log', () => {});
  for (const path of ['/studio/belepes/', '/api/studio/mcp/', '/kapcsolat/']) {
    const { res, session } = await call(path);
    // Passed through, not refused by the gate: an early 404 or 503 would carry no cookie for another reason.
    assert.equal(res.status, 200, path);
    assert.deepEqual(session, [], path);
  }
});
