import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  SESSION_TTL_SECONDS,
  sessionCookieOptions,
  signSession,
  verifySession,
  type SessionClaims,
} from './session.ts';
import {
  isSessionRenewalPath,
  renewSessionCookie,
  renewedSessionClaims,
  sessionLifetimeSeconds,
  type SessionEnv,
} from './session-renewal.ts';
import { routing } from '../../i18n/routing.ts';

// The locale prefix the tests use: the tenant's second language if it has one, else its default (a hu-only tenant has
// no `/en`, and `isSessionRenewalPath` rightly refuses an unknown prefix there).
const LP = `/${routing.locales.find((l) => l !== routing.defaultLocale) ?? routing.defaultLocale}`;

// SELFTEST — `studio-session-sliding-renewal` 1.6: one test per spec scenario, with an injected `now`.
//
// The subject: the renewal step the proxy runs. The claims that matter most: a renewal never passes the 7-day cap,
// never changes who the token names, and never writes for a token `verifySession` refuses.

const SECRET = 'test-secret-at-least-thirty-two-characters-long';
const NOW = new Date('2026-12-22T12:00:00Z');
const NOW_SECONDS = Math.floor(NOW.getTime() / 1000);
const H = 3600;
const D = 86400;
const at = (s: number) => NOW_SECONDS + s;
const ENV: SessionEnv = { STUDIO_SESSION_SECRET: SECRET };

const TTL_IGNORED_FLAG = Symbol.for('studio.sessionTtlIgnored');
const RENEW_FAILED_FLAG = Symbol.for('studio.sessionRenewFailed');

/** A fresh process, as far as the once-per-process log lines go. */
function resetProcessFlags(): void {
  const g = globalThis as { [key: symbol]: unknown };
  delete g[TTL_IGNORED_FLAG];
  delete g[RENEW_FAILED_FLAG];
}

/** Runs `fn` with `console.warn` and `console.log` captured, and gives back what was written. */
async function captured<T>(fn: () => T | Promise<T>): Promise<{ result: T; warns: string[]; logs: string[] }> {
  const warns: string[] = [];
  const logs: string[] = [];
  const original = { warn: console.warn, log: console.log };
  console.warn = (...args: unknown[]) => void warns.push(args.join(' '));
  console.log = (...args: unknown[]) => void logs.push(args.join(' '));
  try {
    return { result: await fn(), warns, logs };
  } finally {
    console.warn = original.warn;
    console.log = original.log;
  }
}

const claims = (over: Partial<SessionClaims> = {}): SessionClaims => ({
  purpose: 'session',
  editorId: 'e1',
  tokenVersion: 4,
  authAt: at(-2 * D),
  expiresAt: at(5 * H),
  ...over,
});

/** An old-shape token: the four claims a sign-in wrote before this change. */
const oldClaims = (expiresAt: number): SessionClaims => ({ purpose: 'session', editorId: 'e1', tokenVersion: 4, expiresAt });

type RunOptions = {
  readonly env?: SessionEnv;
  readonly path?: string;
  readonly requestHeaders?: Record<string, string>;
  readonly responseHeaders?: Headers;
  readonly now?: Date;
};

/** One request through the renewal step. `session` are the session cookies the step appended. */
async function run(token: string | null, options: RunOptions = {}) {
  const request = new Request(`https://studio.example.test${options.path ?? '/studio/?mod=agent'}`, {
    headers: { ...(token === null ? {} : { cookie: `_ga=1; ${SESSION_COOKIE}=${token}; other=2` }), ...options.requestHeaders },
  });
  const headers = options.responseHeaders ?? new Headers();
  const out = await captured(() => renewSessionCookie(request, headers, options.env ?? ENV, options.now ?? NOW));
  const all = headers.getSetCookie();
  const session = all.filter((c) => c.startsWith(`${SESSION_COOKIE}=`));
  return { all, session, warns: out.warns, logs: out.logs };
}

/** The token and the attributes of one `Set-Cookie` value. */
function parseCookie(header: string) {
  const [pair, ...attributes] = header.split('; ');
  return { token: pair!.slice(pair!.indexOf('=') + 1), attributes };
}

const sign = (c: SessionClaims, secret = SECRET) => signSession(c, secret);

// ── the renewal rule, on a request ───────────────────────────────────────────

test('SR-R1 an active editor is renewed: 5 h left on a 12-hour session signed in 2 days ago', async () => {
  const before = claims();
  const r = await run(await sign(before));
  assert.equal(r.session.length, 1);
  assert.equal(r.all.length, 1);

  const { token, attributes } = parseCookie(r.session[0]!);
  assert.deepEqual(attributes, ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=43200']);

  // The same editor, token version and sign-in time; only the expiry moved, to a full lifetime from now.
  const renewed = await verifySession(token, SECRET, NOW);
  assert.deepEqual(renewed, { ...before, expiresAt: at(SESSION_TTL_SECONDS) });
  assert.deepEqual(r.logs, ['[studio.session] renewed — e1']);
  assert.deepEqual(r.warns, []);
});

test('SR-R2 the same holds for an RSC request and a server action POST under a locale prefix', async () => {
  const token = await sign(claims());
  for (const path of [`${LP}/studio/`, `${LP}/studio/oldalak/x/?mod=agent`, `/${routing.defaultLocale}/studio/`]) {
    const rsc = await run(token, { path, requestHeaders: { rsc: '1' } });
    assert.equal(rsc.session.length, 1, `RSC ${path}`);
  }
  const request = new Request(`https://studio.example.test${LP}/studio/?tab=menu&mod=agent`, {
    method: 'POST',
    headers: { cookie: `${SESSION_COOKIE}=${token}`, 'next-action': 'abc123' },
    body: '[]',
  });
  const headers = new Headers();
  await captured(() => renewSessionCookie(request, headers, ENV, NOW));
  assert.equal(headers.getSetCookie().length, 1, 'the head-watch poll is a server action POST, and it renews');
});

test('SR-R3 no renewal with more than half left: 7 h, and exactly half', async () => {
  for (const left of [7 * H, 6 * H]) {
    const r = await run(await sign(claims({ expiresAt: at(left) })));
    assert.deepEqual(r.all, [], `${left} s left`);
    assert.deepEqual(r.logs, []);
  }
  // One second under half: renewed.
  assert.equal((await run(await sign(claims({ expiresAt: at(6 * H - 1) })))).session.length, 1);
});

test('SR-R4 a renewal is clamped to the cap: authAt 6 d 20 h ago, 3 h left → authAt + 7 days, 4 h from now', async () => {
  const authAt = at(-(6 * D + 20 * H));
  const r = await run(await sign(claims({ authAt, expiresAt: at(3 * H) })));
  assert.equal(r.session.length, 1);
  const { token, attributes } = parseCookie(r.session[0]!);
  assert.ok(attributes.includes('Max-Age=14400'), attributes.join('; '));
  const renewed = await verifySession(token, SECRET, NOW);
  assert.equal(renewed?.expiresAt, authAt + SESSION_MAX_AGE_SECONDS);
  assert.equal(renewed?.expiresAt, at(4 * H));
  assert.equal(renewed?.authAt, authAt);
});

test('SR-R5 the cap is reached: expiresAt already equals authAt + 7 days → no cookie, and the token ends at its own time', async () => {
  const authAt = at(-(6 * D + 20 * H));
  const token = await sign(claims({ authAt, expiresAt: at(4 * H) }));
  const r = await run(token);
  assert.deepEqual(r.all, []);
  assert.deepEqual(r.logs, []);

  // Used right up to the cap, it is never renewed; at the cap it no longer verifies, so the next load is not signed in.
  const lastSecond = new Date((authAt + SESSION_MAX_AGE_SECONDS - 1) * 1000);
  assert.deepEqual((await run(token, { now: lastSecond })).all, []);
  assert.ok((await verifySession(token, SECRET, lastSecond)) !== null);
  const atCap = new Date((authAt + SESSION_MAX_AGE_SECONDS) * 1000);
  assert.equal(await verifySession(token, SECRET, atCap), null);
  assert.deepEqual((await run(token, { now: atCap })).all, []);
});

test('SR-R6 an open, visible pane is use: renewed poll after poll, never past authAt + 7 days', async () => {
  // A sign-in at NOW, then a request every 5 h (under half the lifetime is left each time) for 8 days.
  const authAt = NOW_SECONDS;
  let token = await sign(claims({ authAt, expiresAt: authAt + SESSION_TTL_SECONDS }));
  let lastExpiry = authAt + SESSION_TTL_SECONDS;
  let renewals = 0;
  for (let t = authAt + 7 * H; t < authAt + 8 * D; t += 5 * H) {
    const now = new Date(t * 1000);
    const r = await run(token, { now });
    if (r.session.length === 0) continue;
    token = parseCookie(r.session[0]!).token;
    const c = await verifySession(token, SECRET, now);
    assert.ok(c !== null, `renewal at +${t - authAt} s wrote a token that does not verify`);
    assert.equal(c.authAt, authAt);
    assert.ok(c.expiresAt > lastExpiry, 'a renewal only ever moves the expiry later');
    assert.ok(c.expiresAt <= authAt + SESSION_MAX_AGE_SECONDS, 'a renewal passed the cap');
    lastExpiry = c.expiresAt;
    renewals += 1;
  }
  assert.equal(lastExpiry, authAt + SESSION_MAX_AGE_SECONDS, 'a session in use lives up to the cap, exactly');
  // Every second request renews at this pace (7 h left after one, 2 h after the next): at +7 h, +17 h … +157 h, the
  // last one clamped to the cap. Most requests carry no `Set-Cookie`.
  assert.equal(renewals, 16);
  assert.equal(await verifySession(token, SECRET, new Date((authAt + SESSION_MAX_AGE_SECONDS) * 1000)), null);
});

test('SR-R7 an idle session still lapses: an expired cookie is not renewed', async () => {
  const token = await sign(claims({ expiresAt: at(5 * H) }));
  for (const later of [5 * H, 5 * H + 1, 13 * H]) {
    const r = await run(token, { now: new Date((NOW_SECONDS + later) * 1000) });
    assert.deepEqual(r.all, [], `+${later} s`);
  }
});

test('SR-R8 an old token without authAt is accepted, and its renewal gets authAt = expiresAt − 12 h', async () => {
  const before = oldClaims(at(3 * H));
  const r = await run(await sign(before));
  assert.equal(r.session.length, 1);
  const renewed = await verifySession(parseCookie(r.session[0]!).token, SECRET, NOW);
  assert.deepEqual(renewed, { ...before, authAt: before.expiresAt - 43200, expiresAt: at(SESSION_TTL_SECONDS) });
  // Its real issue time, 9 h ago: not a fresh sign-in.
  assert.equal(renewed?.authAt, at(-9 * H));
});

// The refusal itself, through `resolveSubject` and the stored editor, is in `api-auth.test.ts`: 'a renewed session
// cookie is refused by the revocation check: a stepped tokenVersion, or an editor no longer active'.
test('SR-R9 a revoked editor\'s cookie: the renewed token carries the same stale tokenVersion, so the route refuses it as before', async () => {
  const r = await run(await sign(claims({ tokenVersion: 4, expiresAt: at(2 * H) })));
  assert.equal(r.session.length, 1);
  const renewed = await verifySession(parseCookie(r.session[0]!).token, SECRET, NOW);
  assert.equal(renewed?.tokenVersion, 4);
  assert.equal(renewed?.editorId, 'e1');
});

test('SR-R10 a forged or foreign token: nothing is appended', async () => {
  const good = await sign(claims({ expiresAt: at(H) }));
  const [payload, signature] = good.split('.');
  const otherEditor = Buffer.from(JSON.stringify(claims({ editorId: 'admin', expiresAt: at(H) }))).toString('base64url');
  const cases: Record<string, string> = {
    'forged signature': `${payload}.AAAA`,
    'forged payload': `${otherEditor}.${signature}`,
    'another secret': await sign(claims({ expiresAt: at(H) }), 'another-secret-that-is-long-enough-to-be-fine'),
    'magic-link purpose': await sign(claims({ purpose: 'magic-link', expiresAt: at(H) })),
    'future authAt': await sign(claims({ authAt: at(61), expiresAt: at(H) })),
    'authAt after expiresAt': await sign(claims({ authAt: at(30), expiresAt: at(20) })),
    'authAt not an integer': await sign(claims({ authAt: at(-100) + 0.5, expiresAt: at(H) })),
    'authAt 7 days old': await sign(claims({ authAt: at(-7 * D), expiresAt: at(H) })),
    'authAt older than 7 days': await sign(claims({ authAt: at(-30 * D), expiresAt: at(H) })),
    'not a token': 'garbage',
  };
  for (const [name, token] of Object.entries(cases)) {
    const r = await run(token);
    assert.deepEqual(r.all, [], name);
    assert.deepEqual(r.logs, [], name);
    assert.deepEqual(r.warns, [], name);
  }
  assert.deepEqual((await run(null)).all, [], 'no cookie');
});

test('SR-R11 a throwing verify: nothing appended, no throw, and one `renew failed` line per process with a code only', async () => {
  resetProcessFlags();
  const token = await sign(claims());
  // An empty secret makes `verifySession` throw (the gate answers 503 before the proxy gets here).
  const first = await run(token, { env: { STUDIO_SESSION_SECRET: '   ' } });
  assert.deepEqual(first.all, []);
  assert.deepEqual(first.warns, ['[studio.session] renew failed — code=Error']);
  const second = await run(token, { env: {} });
  assert.deepEqual(second.all, []);
  assert.deepEqual(second.warns, [], 'the line is written once per process');

  // A fault while writing is caught the same way: the response headers stay as they were.
  resetProcessFlags();
  const frozen = new Headers({ 'x-kept': '1' });
  frozen.append = () => {
    throw new TypeError('immutable — with a message that must not reach the log');
  };
  const third = await run(token, { responseHeaders: frozen });
  assert.deepEqual(third.all, []);
  assert.equal(frozen.get('x-kept'), '1');
  assert.deepEqual(third.warns, ['[studio.session] renew failed — code=TypeError']);
  assert.deepEqual(third.logs, [], 'no `renewed` line for a cookie that was not written');
  resetProcessFlags();
});

test('SR-R12 append, never set: an existing Set-Cookie stays beside the renewed one', async () => {
  const headers = new Headers();
  headers.append('Set-Cookie', 'NEXT_LOCALE=en; Path=/; SameSite=Lax');
  headers.set('x-other', 'kept');
  const r = await run(await sign(claims()), { responseHeaders: headers });
  assert.equal(r.all.length, 2);
  assert.equal(r.all[0], 'NEXT_LOCALE=en; Path=/; SameSite=Lax');
  assert.ok(r.all[1]!.startsWith(`${SESSION_COOKIE}=`));
  assert.equal(headers.get('x-other'), 'kept');

  // And with nothing to renew, the response is left exactly as it was.
  const untouched = new Headers();
  untouched.append('Set-Cookie', 'NEXT_LOCALE=en; Path=/; SameSite=Lax');
  const none = await run(await sign(claims({ expiresAt: at(7 * H) })), { responseHeaders: untouched });
  assert.deepEqual(none.all, ['NEXT_LOCALE=en; Path=/; SameSite=Lax']);
});

test('SR-R13 the renewed cookie has the sign-in cookie\'s attributes (`sessionCookieOptions`)', async () => {
  const r = await run(await sign(claims()));
  const { attributes } = parseCookie(r.session[0]!);
  const o = sessionCookieOptions(SESSION_TTL_SECONDS);
  assert.equal(o.httpOnly, true);
  assert.equal(o.secure, true);
  assert.deepEqual(attributes, ['HttpOnly', 'Secure', `SameSite=${o.sameSite === 'lax' ? 'Lax' : o.sameSite}`, `Path=${o.path}`, `Max-Age=${o.maxAge}`]);
  assert.ok(r.session[0]!.startsWith('__Host-'));
  for (const never of ['Domain=', 'Partitioned', 'Expires=']) assert.ok(!r.session[0]!.includes(never), never);
});

test('SR-R14 a router prefetch is not renewed; the same request without the header is', async () => {
  const token = await sign(claims({ expiresAt: at(H) }));
  const prefetches: Record<string, Record<string, string>> = {
    'Next-Router-Prefetch: 1': { 'Next-Router-Prefetch': '1' },
    'Next-Router-Prefetch: 2': { 'Next-Router-Prefetch': '2' },
    'Next-Router-Prefetch with another value': { 'Next-Router-Prefetch': 'later-value' },
    'Next-Router-Prefetch, empty': { 'Next-Router-Prefetch': '' },
    'only Next-Router-Segment-Prefetch': { 'Next-Router-Segment-Prefetch': '/_tree' },
    'both': { 'Next-Router-Prefetch': '1', 'Next-Router-Segment-Prefetch': '/_tree' },
  };
  for (const [name, requestHeaders] of Object.entries(prefetches)) {
    const r = await run(token, { requestHeaders: { rsc: '1', ...requestHeaders } });
    assert.deepEqual(r.all, [], name);
    assert.deepEqual(r.logs, [], name);
  }
  const next = await run(token, { requestHeaders: { rsc: '1' } });
  assert.equal(next.session.length, 1, 'the next request without the header renews');
});

// ── the pure rule ────────────────────────────────────────────────────────────

test('SR-P1 renewedSessionClaims: the threshold, the copy of authAt, the clamp, and no write at the cap', () => {
  const c = claims();
  assert.deepEqual(renewedSessionClaims(c, NOW, 43200), { ...c, expiresAt: at(43200) });
  assert.equal(renewedSessionClaims(claims({ expiresAt: at(7 * H) }), NOW, 43200), null);
  assert.equal(renewedSessionClaims(claims({ expiresAt: at(6 * H) }), NOW, 43200), null);

  const authAt = at(-(6 * D + 20 * H));
  assert.equal(renewedSessionClaims(claims({ authAt, expiresAt: at(3 * H) }), NOW, 43200)?.expiresAt, authAt + 7 * D);
  assert.equal(renewedSessionClaims(claims({ authAt, expiresAt: at(4 * H) }), NOW, 43200), null);
  // A token whose expiry is already past its cap (only the secret's holder could sign one) is never moved.
  assert.equal(renewedSessionClaims(claims({ authAt, expiresAt: at(5 * H) }), NOW, 43200), null);
});

test('SR-P2 renewedSessionClaims never brings back an expired token and never renews a magic-link token', () => {
  assert.equal(renewedSessionClaims(claims({ expiresAt: at(0) }), NOW, 43200), null);
  assert.equal(renewedSessionClaims(claims({ expiresAt: at(-H) }), NOW, 43200), null);
  assert.equal(renewedSessionClaims(claims({ purpose: 'magic-link', expiresAt: at(60) }), NOW, 43200), null);
});

test('SR-P3 renewedSessionClaims on an old token: authAt = expiresAt − 43200, whatever the configured lifetime', () => {
  const old = oldClaims(at(100));
  assert.deepEqual(renewedSessionClaims(old, NOW, 43200), { ...old, authAt: at(100) - 43200, expiresAt: at(43200) });
  assert.deepEqual(renewedSessionClaims(old, NOW, 600), { ...old, authAt: at(100) - 43200, expiresAt: at(600) });
  const renewed = renewedSessionClaims(old, NOW, 43200);
  assert.deepEqual(Object.keys(renewed ?? {}).sort(), ['authAt', 'editorId', 'expiresAt', 'purpose', 'tokenVersion']);
});

// ── the lifetime: shorten-only ───────────────────────────────────────────────

test('SR-T1 sessionLifetimeSeconds: unset and empty mean 43200, silently', async () => {
  resetProcessFlags();
  for (const env of [{}, { STUDIO_SESSION_TTL_SECONDS: undefined }, { STUDIO_SESSION_TTL_SECONDS: '' }, { STUDIO_SESSION_TTL_SECONDS: '   ' }]) {
    const { result, warns } = await captured(() => sessionLifetimeSeconds(env));
    assert.equal(result, 43200, JSON.stringify(env));
    assert.deepEqual(warns, [], JSON.stringify(env));
  }
});

test('SR-T2 sessionLifetimeSeconds: a whole number from 300 to 43200 is the lifetime, silently', async () => {
  resetProcessFlags();
  const accepted: Record<string, number> = { '600': 600, '300': 300, '0300': 300, '43200': 43200, ' 600 ': 600, '21600': 21600 };
  for (const [value, expected] of Object.entries(accepted)) {
    const { result, warns } = await captured(() => sessionLifetimeSeconds({ STUDIO_SESSION_TTL_SECONDS: value }));
    assert.equal(result, expected, JSON.stringify(value));
    assert.deepEqual(warns, [], JSON.stringify(value));
  }
});

test('SR-T3 sessionLifetimeSeconds: any other value keeps 43200 and names a code, never the value', async () => {
  const refused: Record<string, 'out-of-range' | 'not-integer'> = {
    '299': 'out-of-range',
    '43201': 'out-of-range',
    '604800': 'out-of-range',
    '30': 'out-of-range',
    '0': 'out-of-range',
    '12h': 'not-integer',
    '6e2': 'not-integer',
    '-600': 'not-integer',
    '+600': 'not-integer',
    '600.0': 'not-integer',
    '0x258': 'not-integer',
    '99999999999999999999': 'not-integer',
    'Infinity': 'not-integer',
  };
  for (const [value, code] of Object.entries(refused)) {
    resetProcessFlags();
    const { result, warns } = await captured(() => sessionLifetimeSeconds({ STUDIO_SESSION_TTL_SECONDS: value }));
    assert.equal(result, 43200, JSON.stringify(value));
    assert.deepEqual(warns, [`[studio.session] ttl ignored — code=${code}`], JSON.stringify(value));
    assert.ok(!warns[0]!.includes(value), `the value ${JSON.stringify(value)} reached the log`);
  }
  resetProcessFlags();
});

test('SR-T4 the `ttl ignored` line is written once per process, also across two module instances sharing globalThis', async () => {
  resetProcessFlags();
  // A second instance of the module, as the proxy's and the route layer's separate bundles are.
  const specifier = './session-renewal.ts?instance=2';
  const second = (await import(specifier)) as typeof import('./session-renewal.ts');
  assert.notEqual(second.sessionLifetimeSeconds, sessionLifetimeSeconds, 'the second import is the same module instance');

  const { warns } = await captured(() => {
    assert.equal(sessionLifetimeSeconds({ STUDIO_SESSION_TTL_SECONDS: '604800' }), 43200);
    assert.equal(sessionLifetimeSeconds({ STUDIO_SESSION_TTL_SECONDS: '604800' }), 43200);
    assert.equal(second.sessionLifetimeSeconds({ STUDIO_SESSION_TTL_SECONDS: '604800' }), 43200);
    assert.equal(second.sessionLifetimeSeconds({ STUDIO_SESSION_TTL_SECONDS: '12h' }), 43200);
    assert.equal(sessionLifetimeSeconds({ STUDIO_SESSION_TTL_SECONDS: '30' }), 43200);
  });
  assert.deepEqual(warns, ['[studio.session] ttl ignored — code=out-of-range']);
  resetProcessFlags();
});

test('SR-T5 a shorter lifetime for a proof: with 600, a token with 200 s left renews to 600', async () => {
  const env: SessionEnv = { ...ENV, STUDIO_SESSION_TTL_SECONDS: '600' };
  const before = claims({ authAt: at(-400), expiresAt: at(200) });
  const r = await run(await sign(before), { env });
  assert.equal(r.session.length, 1);
  const { token, attributes } = parseCookie(r.session[0]!);
  assert.ok(attributes.includes('Max-Age=600'), attributes.join('; '));
  assert.deepEqual(await verifySession(token, SECRET, NOW), { ...before, expiresAt: at(600) });

  // Renewal below half of the shorter lifetime: 300 s left is not renewed, 299 s is.
  assert.deepEqual((await run(await sign(claims({ authAt: at(-300), expiresAt: at(300) })), { env })).all, []);
  assert.equal((await run(await sign(claims({ authAt: at(-301), expiresAt: at(299) })), { env })).session.length, 1);
});

test('SR-T6 a longer value is refused: the renewal uses 43200 s and the cap does not move', async () => {
  resetProcessFlags();
  const env: SessionEnv = { ...ENV, STUDIO_SESSION_TTL_SECONDS: '604800' };
  const r = await run(await sign(claims()), { env });
  assert.ok(parseCookie(r.session[0]!).attributes.includes('Max-Age=43200'));
  assert.deepEqual(r.warns, ['[studio.session] ttl ignored — code=out-of-range']);

  // The cap with a short lifetime too: 100 s before authAt + 7 days, a 600 s lifetime is clamped to 100 s.
  const authAt = at(-(7 * D - 100));
  const short = await run(await sign(claims({ authAt, expiresAt: at(50) })), { env: { ...ENV, STUDIO_SESSION_TTL_SECONDS: '600' } });
  assert.ok(parseCookie(short.session[0]!).attributes.includes('Max-Age=100'));
  resetProcessFlags();
});

// ── the paths ────────────────────────────────────────────────────────────────

test('SR-PATH1 isSessionRenewalPath is true for the Studio\'s pages, with any known locale prefix', () => {
  for (const path of ['/studio/', '/studio', `/${routing.defaultLocale}/studio/`, `${LP}/studio/x`, `${LP}/studio/`, '/studio/oldalak/kapcsolat/', '/studio/belepesek/', '/studio/x/belepes/']) {
    assert.equal(isSessionRenewalPath(path), true, path);
  }
});

test('SR-PATH2 isSessionRenewalPath is false for the sign-in and invitation pages, the API, public pages and a malformed path', () => {
  const excluded = [
    '/studio/belepes/',
    '/studio/belepes',
    '/en/studio/belepes',
    '/hu/studio/belepes/',
    '/studio/%62elepes',
    '/studio/%62%65%6C%65%70%65%73/',
    '/%73tudio/belepes/',
    '/studio//belepes',
    '//studio///belepes//',
    '/studio%2Fbelepes',
    '/studio/meghivo/x',
    '/studio/meghivo/',
    '/en/studio/meghivo',
    '/studio/%6Deghivo/',
    '/studio/%E0%A4%A',
    '/studio/%',
    '/api/studio/mcp/',
    '/api/studio/belepes/valto/',
    '/',
    '',
    '/en/',
    '/kapcsolat/',
    '/studiox/',
    '/en/en/studio/',
    '/de/studio/',
  ];
  for (const path of excluded) assert.equal(isSessionRenewalPath(path), false, JSON.stringify(path));
});

// ── source guards (the files read as text) ───────────────────────────────────

const source = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8');

/** Every module specifier a source file imports from, statically or dynamically, or re-exports. */
function importedSpecifiers(text: string): string[] {
  const out: string[] = [];
  const patterns = [
    /\b(?:import|export)\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const re of patterns) for (const m of text.matchAll(re)) out.push(m[1]!);
  return out;
}

test('SR-G1 placement: in src/proxy.ts the renewal sits on the pass branch after intl(, gets res.headers, gated by isSessionRenewalPath', () => {
  const proxy = source('../../proxy.ts');
  assert.match(proxy, /import \{ isSessionRenewalPath, renewSessionCookie \} from '\.\/lib\/studio\/session-renewal';/);
  assert.match(proxy, /export default async function proxy\(/);

  const intlAt = proxy.indexOf('const res = intl(');
  assert.ok(intlAt > 0, '`const res = intl(` not found in src/proxy.ts');
  const call =
    /if \(verdict\.kind === 'pass' && isSessionRenewalPath\(url\.pathname\)\) \{\s*await renewSessionCookie\(request, res\.headers, process\.env, new Date\(\)\);\s*\}/.exec(proxy);
  assert.ok(call, 'the gated, awaited renewal call was not found in src/proxy.ts');
  assert.ok(call.index > intlAt, 'the renewal runs before `intl(`');
  assert.ok(proxy.indexOf('return res;', call.index) > call.index, 'the renewal is not followed by `return res;`');

  // One call and one gate in the file: no second, ungated renewal, and no path that renews an API or public request.
  assert.equal(proxy.split('renewSessionCookie(').length - 1, 1);
  assert.equal(proxy.split('isSessionRenewalPath(').length - 1, 1);
  // The early return for `/api/…` and the other non-locale paths stays ahead of it.
  const early = proxy.indexOf('if (!INTL_UT.test(url.pathname)');
  assert.ok(early > 0 && early < intlAt, 'the `INTL_UT` early return no longer precedes the renewal');
});

test('SR-G2 imports: session.ts and session-renewal.ts stay out of the sign-in modules and node:crypto', () => {
  const session = importedSpecifiers(source('./session.ts'));
  const renewal = importedSpecifiers(source('./session-renewal.ts'));

  const forbidden = /(^|\/)(login|password|login-deps)(\.ts)?$|^(node:)?crypto$/;
  for (const [file, specifiers] of Object.entries({ 'session.ts': session, 'session-renewal.ts': renewal })) {
    for (const s of specifiers) assert.ok(!forbidden.test(s), `${file} imports ${s}`);
  }
  assert.deepEqual(session, [], 'session.ts imports nothing: it is in the proxy bundle');
  assert.deepEqual([...renewal].sort(), ['../../i18n/routing.ts', './gate.ts', './session.ts']);

  // The guard's own reader sees the forms it must catch.
  assert.deepEqual(
    importedSpecifiers("import a from './login.ts';\nexport { b } from './password.ts';\nimport 'node:crypto';\nconst c = await import('./login-deps.ts');\nconst d = require('crypto');"),
    ['./login.ts', './password.ts', 'node:crypto', './login-deps.ts', 'crypto'],
  );
  for (const s of ['./login.ts', './password.ts', './login-deps.ts', '../studio/login', 'node:crypto', 'crypto']) assert.ok(forbidden.test(s), s);
  for (const s of ['./session.ts', './gate.ts', './login-throttle.ts']) assert.ok(!forbidden.test(s), s);
});
