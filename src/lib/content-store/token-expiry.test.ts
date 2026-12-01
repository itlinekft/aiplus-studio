import { test } from 'node:test';
import assert from 'node:assert/strict';

import { TOKEN_EXPIRY_WARN_DAYS, contentTokenExpiry, expiryNotice, parseExpiryHeader, resetTokenExpiryMemo } from './token-expiry.ts';

const TOKEN = ['github', 'pat', 'INVENTED0123456789abcdefghijklmnopqrstuv'].join('_');
const OWN = { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: 'pelda/tartalom', STUDIO_CONTENT_BRANCH: 'main', STUDIO_CONTENT_GITHUB_TOKEN: TOKEN };

function fakeFetch(header: string | null, { ok = true, throws = false } = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (throws) throw new Error(`network down for ${TOKEN}`);
    const headers = new Headers();
    if (header !== null) headers.set('github-authentication-token-expiration', header);
    return new Response('{}', { status: ok ? 200 : 401, headers });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

test('the expiry header parses in its UTC and offset forms, and nothing else', () => {
  assert.equal(parseExpiryHeader('2026-12-31 00:00:00 UTC')?.toISOString(), '2026-12-31T00:00:00.000Z');
  assert.equal(parseExpiryHeader('2026-12-31 01:00:00 +0100')?.toISOString(), '2026-12-31T00:00:00.000Z');
  for (const bad of [null, '', '2026-12-31', 'tomorrow', '2026-13-45 00:00:00 UTC']) assert.equal(parseExpiryHeader(bad), null, String(bad));
});

test('the notice: within the warning window or lapsed, never earlier', () => {
  const now = new Date('2026-12-01T12:00:00Z');
  assert.equal(expiryNotice(null, now), null);
  assert.equal(expiryNotice(new Date('2027-01-01T00:00:00Z'), now), null);
  const edge = new Date(now.getTime() + TOKEN_EXPIRY_WARN_DAYS * 86_400_000 + 3_600_000);
  assert.deepEqual(expiryNotice(edge, now), { date: edge.toISOString().slice(0, 10), days: TOKEN_EXPIRY_WARN_DAYS });
  assert.deepEqual(expiryNotice(new Date('2026-12-01T20:00:00Z'), now), { date: '2026-12-01', days: 0 });
  assert.equal(expiryNotice(new Date('2026-11-30T00:00:00Z'), now)?.days, -2);
});

test('own line: one call with the token in the Authorization header only, memoised for an hour', async () => {
  resetTokenExpiryMemo();
  const f = fakeFetch('2026-12-31 00:00:00 UTC');
  let now = Date.parse('2026-12-20T00:00:00Z');
  const first = await contentTokenExpiry({ env: OWN, fetchFn: f.fn, now: () => now });
  assert.equal(first?.toISOString(), '2026-12-31T00:00:00.000Z');
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].url, 'https://api.github.com/rate_limit');
  assert.ok(!f.calls[0].url.includes(TOKEN));
  assert.equal((f.calls[0].init.headers as Record<string, string>).Authorization, `Bearer ${TOKEN}`);
  now += 30 * 60_000;
  await contentTokenExpiry({ env: OWN, fetchFn: f.fn, now: () => now });
  assert.equal(f.calls.length, 1, 'within the hour: no second call');
  now += 31 * 60_000;
  await contentTokenExpiry({ env: OWN, fetchFn: f.fn, now: () => now });
  assert.equal(f.calls.length, 2, 'after the hour: read again');
});

test('fail open: no own line, no header, a refusal or a network error is null and never throws', async () => {
  const cases: [Record<string, string>, string | null, { ok?: boolean; throws?: boolean }][] = [
    [{ STUDIO_CONTENT_BACKEND: 'file', STUDIO_CONTENT_DIR: '/tmp/x' }, '2026-12-31 00:00:00 UTC', {}],
    [OWN, null, {}],
    [OWN, '2026-12-31 00:00:00 UTC', { ok: false }],
    [OWN, null, { throws: true }],
  ];
  for (const [env, header, opts] of cases) {
    resetTokenExpiryMemo();
    const f = fakeFetch(header, opts);
    assert.equal(await contentTokenExpiry({ env, fetchFn: f.fn }), null);
  }
  resetTokenExpiryMemo();
  const f = fakeFetch('2026-12-31 00:00:00 UTC');
  assert.equal(await contentTokenExpiry({ env: { STUDIO_CONTENT_BACKEND: 'file' }, fetchFn: f.fn }), null);
  assert.equal(f.calls.length, 0, 'the operator line makes no call');
});
