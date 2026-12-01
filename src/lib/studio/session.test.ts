import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  SESSION_COOKIE,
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
