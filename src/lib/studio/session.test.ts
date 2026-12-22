import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  SESSION_TTL_SECONDS,
  clearSessionCookieHeader,
  readSessionCookie,
  sessionCookieHeader,
  sessionCookieOptions,
  signSession,
  verifySession,
  type SessionClaims,
} from './session.ts';

// SELFTEST — `studio-editor-identity` 4.1, D6.
//
// A tárgy: az aláírt, EDGE-kompatibilis session. A legfontosabb állítás a CÉL-elkülönítés:
// egy magic-link token nem lehet session cookie.

const SECRET = 'teszt-titok-legalabb-harminckét-karakter-hosszu';
const NOW = new Date('2026-09-24T12:00:00Z');
const at = (s: number) => Math.floor(NOW.getTime() / 1000) + s;

const claims = (over: Partial<SessionClaims> = {}): SessionClaims => ({
  purpose: 'session',
  editorId: 'e1',
  tokenVersion: 1,
  expiresAt: at(3600),
  ...over,
});

test('aláírás és ellenőrzés körbejár', async () => {
  const token = await signSession(claims(), SECRET);
  const back = await verifySession(token, SECRET, NOW);
  assert.deepEqual(back, claims());
});

test('⚠⚠ a MAGIC-LINK token NEM fogadható el session-ként', async () => {
  const magic = await signSession(claims({ purpose: 'magic-link' }), SECRET);
  // Ugyanaz a titok, ugyanaz az alak, ÉRVÉNYES aláírás — és mégis elutasítva.
  assert.equal(await verifySession(magic, SECRET, NOW), null);
  assert.equal(await verifySession(magic, SECRET, NOW, 'session'), null);
  // A saját céljára viszont érvényes.
  assert.equal((await verifySession(magic, SECRET, NOW, 'magic-link'))?.editorId, 'e1');
});

test('⚠ és fordítva: a session token nem váltható be magic linkként', async () => {
  const session = await signSession(claims(), SECRET);
  assert.equal(await verifySession(session, SECRET, NOW, 'magic-link'), null);
});

test('a hamisított payload elbukik', async () => {
  const token = await signSession(claims(), SECRET);
  const [, sig] = token.split('.');
  const forged = `${Buffer.from(JSON.stringify(claims({ editorId: 'admin' }))).toString('base64url')}.${sig}`;
  assert.equal(await verifySession(forged, SECRET, NOW), null);
});

test('a hamisított aláírás elbukik', async () => {
  const token = await signSession(claims(), SECRET);
  const [payload] = token.split('.');
  assert.equal(await verifySession(`${payload}.AAAA`, SECRET, NOW), null);
});

test('MÁS titokkal aláírt token elbukik', async () => {
  const token = await signSession(claims(), 'masik-titok-ami-eleg-hosszu-ahhoz-hogy-jo-legyen');
  assert.equal(await verifySession(token, SECRET, NOW), null);
});

test('a LEJÁRT token elbukik — és a lejárat az ALÁÍRÁS UTÁN ellenőrződik', async () => {
  const token = await signSession(claims({ expiresAt: at(-1) }), SECRET);
  assert.equal(await verifySession(token, SECRET, NOW), null);
  // Egy másodperccel korábban még él.
  const live = await signSession(claims({ expiresAt: at(1) }), SECRET);
  assert.ok((await verifySession(live, SECRET, NOW)) !== null);
});

test('⚠ a rossz ALAK `null`, nem kivétel — egy elrontott cookie 401, nem 500', async () => {
  for (const bad of ['', '.', 'x.', '.x', 'nincs-pont', 'a.b.c', '!!!.###', 'YQ.YQ']) {
    assert.equal(await verifySession(bad, SECRET, NOW), null, JSON.stringify(bad));
  }
});

test('⚠ az ÜRES titok DOB — nincs aláírás, nem gyenge aláírás', async () => {
  await assert.rejects(() => signSession(claims(), ''), /STUDIO_SESSION_SECRET/);
  await assert.rejects(() => verifySession('a.b', '', NOW), /STUDIO_SESSION_SECRET/);
});

test('a cookie-fejlécből olvasás, több cookie közül is', async () => {
  const token = await signSession(claims(), SECRET);
  const request = new Request('https://pelda.hu/studio', {
    headers: { cookie: `_ga=1; ${SESSION_COOKIE}=${token}; other=2` },
  });
  assert.equal((await readSessionCookie(request, SECRET, NOW))?.editorId, 'e1');
});

test('cookie nélkül, és idegen cookie-val: null', async () => {
  assert.equal(await readSessionCookie(new Request('https://pelda.hu/'), SECRET, NOW), null);
  const req = new Request('https://pelda.hu/', { headers: { cookie: 'mas=ertek' } });
  assert.equal(await readSessionCookie(req, SECRET, NOW), null);
});

test('⚠ a Set-Cookie hordozza a HttpOnly, Secure, SameSite és Path attribútumokat', () => {
  const header = sessionCookieHeader('T', 3600);
  for (const needle of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=3600']) {
    assert.ok(header.includes(needle), `hiányzik: ${needle}`);
  }
  // A `__Host-` prefix megköveteli a Secure + Path=/ + domain nélküli alakot.
  assert.ok(header.startsWith('__Host-'), 'a __Host- prefix elveszett');
  assert.ok(!header.includes('Domain='), 'a Domain= megjelenése kizárja a __Host- prefixet');
});

test('a kijelentkezés cookie-ja azonnal lejár', () => {
  assert.match(clearSessionCookieHeader(), /Max-Age=0/);
});

test('⚠ a server action süti-opciói és a Set-Cookie fejléc UGYANAZT mondják (studio-password-login 3.6)', () => {
  const o = sessionCookieOptions(3600.7);
  const h = sessionCookieHeader('tok', 3600.7);
  assert.equal(o.httpOnly && /(^|; )HttpOnly(;|$)/.test(h), true);
  assert.equal(o.secure && /(^|; )Secure(;|$)/.test(h), true);
  assert.match(h, new RegExp(`SameSite=${o.sameSite}`, 'i'));
  assert.match(h, new RegExp(`Path=${o.path}(;|$)`));
  assert.match(h, new RegExp(`Max-Age=${o.maxAge}(;|$)`));
});

// ── studio-session-sliding-renewal 1.1: the signed `authAt` claim and the cap (design D2) ──

test('SR-V0 the declared times: a 12-hour lifetime and a 7-day cap since the sign-in', () => {
  assert.equal(SESSION_TTL_SECONDS, 43200);
  assert.equal(SESSION_MAX_AGE_SECONDS, 604800);
});

test('SR-V1 authAt present: the token verifies and the claims carry it', async () => {
  const c = claims({ authAt: at(-2 * 86400) });
  assert.deepEqual(await verifySession(await signSession(c, SECRET), SECRET, NOW), c);
  // The sign-in second itself, and a clock up to 60 s behind the signer's.
  for (const authAt of [at(0), at(60)]) {
    const back = await verifySession(await signSession(claims({ authAt }), SECRET), SECRET, NOW);
    assert.equal(back?.authAt, authAt, String(authAt));
  }
});

test('SR-V2 authAt absent: an old token verifies as before, and its claims have no authAt key', async () => {
  const back = await verifySession(await signSession(claims(), SECRET), SECRET, NOW);
  assert.ok(back !== null);
  assert.equal('authAt' in back, false);
  assert.deepEqual(Object.keys(back).sort(), ['editorId', 'expiresAt', 'purpose', 'tokenVersion']);
});

test('SR-V3 authAt in the future (past the 60 s skew) is refused', async () => {
  const token = await signSession(claims({ authAt: at(61) }), SECRET);
  assert.equal(await verifySession(token, SECRET, NOW), null);
});

test('SR-V4 authAt later than expiresAt is refused', async () => {
  // Within the skew, so only the `authAt ≤ expiresAt` rule can refuse it.
  const token = await signSession(claims({ authAt: at(30), expiresAt: at(20) }), SECRET);
  assert.equal(await verifySession(token, SECRET, NOW), null);
  const equal = await signSession(claims({ authAt: at(30), expiresAt: at(30) }), SECRET);
  assert.equal((await verifySession(equal, SECRET, NOW))?.authAt, at(30));
});

test('SR-V5 at the cap the token is refused, whatever its expiresAt says; one second before it still verifies', async () => {
  const atCap = await signSession(claims({ authAt: at(-SESSION_MAX_AGE_SECONDS), expiresAt: at(3600) }), SECRET);
  assert.equal(await verifySession(atCap, SECRET, NOW), null);
  const past = await signSession(claims({ authAt: at(-SESSION_MAX_AGE_SECONDS - 86400), expiresAt: at(3600) }), SECRET);
  assert.equal(await verifySession(past, SECRET, NOW), null);
  const before = await signSession(claims({ authAt: at(-SESSION_MAX_AGE_SECONDS + 1), expiresAt: at(3600) }), SECRET);
  assert.equal((await verifySession(before, SECRET, NOW))?.editorId, 'e1');
});

test('SR-V6 authAt that is not an integer is refused, null too', async () => {
  for (const bad of [at(-100) + 0.5, '1790000000', null, true, [at(-100)], { v: 1 }]) {
    const token = await signSession({ ...claims(), authAt: bad } as unknown as SessionClaims, SECRET);
    assert.equal(await verifySession(token, SECRET, NOW), null, JSON.stringify(bad));
  }
});

test('SR-V7 a magic-link token ignores authAt: any value verifies as before and is not returned', async () => {
  for (const authAt of [at(-100), at(99999), 'x', null]) {
    const token = await signSession({ ...claims({ purpose: 'magic-link' }), authAt } as unknown as SessionClaims, SECRET);
    const back = await verifySession(token, SECRET, NOW, 'magic-link');
    assert.deepEqual(back, claims({ purpose: 'magic-link' }), JSON.stringify(authAt));
    // And it is still no session, with or without the claim.
    assert.equal(await verifySession(token, SECRET, NOW), null);
  }
});

test('SR-V8 the cookie reader refuses a session cookie past its cap', async () => {
  const token = await signSession(claims({ authAt: at(-SESSION_MAX_AGE_SECONDS), expiresAt: at(3600) }), SECRET);
  const request = new Request('https://pelda.hu/studio', { headers: { cookie: `${SESSION_COOKIE}=${token}` } });
  assert.equal(await readSessionCookie(request, SECRET, NOW), null);
});
