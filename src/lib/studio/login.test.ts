import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  MAGIC_LINK_TTL_SECONDS,
  SESSION_TTL_SECONDS,
  loginWithPassword,
  redeemMagicLink,
  redeemSignInCode,
  requestMagicLink,
  throttleKey,
  type LoginDeps,
} from './login.ts';
import { createThrottle, parseThrottleConfig, describeThrottle, DEFAULT_THROTTLE, PUBLIC_MCP_DEFAULT_THROTTLE } from './login-throttle.ts';
import { hashPassword, verifyPassword } from './password.ts';
import { SESSION_TTL_SECONDS as SESSION_TTL_FROM_SESSION, signSession, verifySession } from './session.ts';
import type { Editor } from './types.ts';
import type { EditorStore } from './editors/store.ts';

// SELFTEST — `studio-editor-identity` 4.2–4.5.
//
// A tárgy: a belépés. A legfontosabb állítás az, hogy a válasz NEM árulja el, létezik-e a cím.

const SECRET = 'teszt-titok-legalabb-harminckét-karakter-hosszu';
const NOW = new Date('2026-09-24T12:00:00Z');

const editor = (over: Partial<Editor> = {}): Editor => ({
  id: 'e1',
  kind: 'human',
  email: 'Szerkeszto@Pelda.hu',
  displayName: 'Sz',
  role: 'szerkeszto',
  status: 'active',
  tokenVersion: 1,
  secrets: [],
  ...over,
});

function deps(editors: readonly Editor[], over: Partial<LoginDeps> = {}) {
  const sent: { to: string; url: string; lang: string }[] = [];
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
  const d: LoginDeps = {
    editors: store,
    throttle: createThrottle({ mode: 'memory', limit: 100, windowSeconds: 300 }),
    sessionSecret: SECRET,
    publicOrigin: 'https://pelda.hu/',
    sendMagicLink: async (to, url, lang) => {
      sent.push({ to, url, lang });
    },
    now: () => NOW,
    ...over,
  };
  return { d, sent };
}

// ── 4.5 — az enumeráció ellen ────────────────────────────────────────────────

test('⚠⚠ a válasz AZONOS létező és nem létező címre', async () => {
  const { d: withUser } = deps([editor()]);
  const { d: without } = deps([]);
  const a = await requestMagicLink('szerkeszto@pelda.hu', withUser);
  const b = await requestMagicLink('nincs-ilyen@pelda.hu', without);
  assert.deepEqual(a, b);
  assert.deepEqual(Object.keys(a), ['throttled']);
});

test('⚠ a levél CSAK létező, nem visszavont szerkesztőnek megy', async () => {
  const live = deps([editor()]);
  await requestMagicLink('szerkeszto@pelda.hu', live.d);
  assert.equal(live.sent.length, 1);

  const none = deps([]);
  await requestMagicLink('nincs-ilyen@pelda.hu', none.d);
  assert.equal(none.sent.length, 0);

  const revoked = deps([editor({ status: 'revoked' })]);
  await requestMagicLink('szerkeszto@pelda.hu', revoked.d);
  assert.equal(revoked.sent.length, 0, 'visszavont szerkesztő kapott magic linket');
});

test('⚠ a MEGHÍVOTT kap magic linket — ez a meghívás elfogadásának útja', async () => {
  const invited = deps([editor({ status: 'invited' })]);
  await requestMagicLink('szerkeszto@pelda.hu', invited.d);
  assert.equal(invited.sent.length, 1);
});

test('a cím nagybetű- és szóköz-toleráns, a fék kulcsa normalizált', async () => {
  const { d, sent } = deps([editor()]);
  await requestMagicLink('  SZERKESZTO@pelda.HU  ', d);
  assert.equal(sent.length, 1);
  assert.equal(throttleKey('  A@B.hu '), throttleKey('a@b.hu'));
});

// ── 4.2 — a magic link ───────────────────────────────────────────────────────

test('a magic link beváltható, és SESSION célú állításokat ad', async () => {
  const { d, sent } = deps([editor()]);
  await requestMagicLink('szerkeszto@pelda.hu', d);
  const token = new URL(sent[0]!.url).searchParams.get('token')!;
  const claims = await redeemMagicLink(token, d);
  assert.equal(claims?.purpose, 'session');
  assert.equal(claims?.editorId, 'e1');
});

test('⚠ a link az ORIGIN-re mutat, dupla perjel nélkül', async () => {
  const { d, sent } = deps([editor()]);
  await requestMagicLink('szerkeszto@pelda.hu', d);
  assert.ok(sent[0]!.url.startsWith('https://pelda.hu/studio/belepes?token='), sent[0]!.url);
});

test('⚠ SESSION célú token NEM váltható be magic linkként', async () => {
  const { d } = deps([editor()]);
  const sessionToken = await signSession(
    { purpose: 'session', editorId: 'e1', tokenVersion: 1, expiresAt: Math.floor(NOW.getTime() / 1000) + 600 },
    SECRET,
  );
  assert.equal(await redeemMagicLink(sessionToken, d), null);
});

test('⚠ a VISSZAVONÁS a már kiküldött, még élő magic linket is érvényteleníti', async () => {
  const before = deps([editor()]);
  await requestMagicLink('szerkeszto@pelda.hu', before.d);
  const token = new URL(before.sent[0]!.url).searchParams.get('token')!;

  // A szerkesztő tokenVersion-je közben léptetve (7.4).
  const { d: after } = deps([editor({ tokenVersion: 2 })]);
  assert.equal(await redeemMagicLink(token, after), null);
});

test('a lejárt magic link nem váltható be', async () => {
  const { d, sent } = deps([editor()]);
  await requestMagicLink('szerkeszto@pelda.hu', d);
  const token = new URL(sent[0]!.url).searchParams.get('token')!;
  const late = deps([editor()], { now: () => new Date(NOW.getTime() + (MAGIC_LINK_TTL_SECONDS + 1) * 1000) });
  assert.equal(await redeemMagicLink(token, late.d), null);
});

// ── 4.3 — a jelszavas ág ─────────────────────────────────────────────────────

test('jelszó: hash és ellenőrzés körbejár, a rossz jelszó false', async () => {
  const stored = await hashPassword('helyes-jelszo');
  assert.equal(await verifyPassword('helyes-jelszo', stored), true);
  assert.equal(await verifyPassword('rossz', stored), false);
});

test('⚠ a jelszó NFKC-normalizált — a vizuálisan azonos alak is belép', async () => {
  const stored = await hashPassword('ábc'.normalize('NFD'));
  assert.equal(await verifyPassword('ábc', stored), true);
});

test('a törött tárolt alak false, nem kivétel', async () => {
  for (const bad of ['', 'nemjo', 'scrypt$x$8$1$AA==$AA==', 'bcrypt$1$2$3$AA==$AA==', 'scrypt$16384$8$1$$']) {
    assert.equal(await verifyPassword('barmi', bad), false, bad);
  }
});

test('jelszavas belépés csak AKTÍV szerkesztőnek, helyes jelszóval', async () => {
  const stored = await hashPassword('jelszo123');
  const hashes = (id: string) => (id === 'e1' ? stored : undefined);

  const { d } = deps([editor()]);
  assert.equal((await loginWithPassword('szerkeszto@pelda.hu', 'jelszo123', hashes, d))?.editorId, 'e1');
  assert.equal(await loginWithPassword('szerkeszto@pelda.hu', 'rossz', hashes, d), null);

  const { d: inv } = deps([editor({ status: 'invited' })]);
  assert.equal(await loginWithPassword('szerkeszto@pelda.hu', 'jelszo123', hashes, inv), null);
});

test('⚠⚠ a nem létező cím is elvégzi az ÁL-ellenőrzést — a válaszidő nem oracle', async () => {
  const stored = await hashPassword('jelszo123');
  const hashes = (id: string) => (id === 'e1' ? stored : undefined);

  const time = async (email: string, d: LoginDeps) => {
    const t0 = process.hrtime.bigint();
    await loginWithPassword(email, 'akarmi', hashes, d);
    return Number(process.hrtime.bigint() - t0) / 1e6;
  };

  const exists = await time('szerkeszto@pelda.hu', deps([editor()]).d);
  const missing = await time('nincs-ilyen@pelda.hu', deps([]).d);

  // A scrypt nagyságrendje ms; ha az ál-ellenőrzés kimaradna, a nem létező cím
  // nagyságrenddel gyorsabb volna. Laza küszöb, mert a CI zajos — de egy KIMARADT
  // scrypt ezt is átlépné.
  assert.ok(missing > exists / 10, `a nem létező cím gyanúsan gyors: ${missing.toFixed(1)}ms vs ${exists.toFixed(1)}ms`);
});

// ── 4.4 — a fék ──────────────────────────────────────────────────────────────

test('a memory-fék a limit felett elutasít', () => {
  const t = createThrottle({ mode: 'memory', limit: 2, windowSeconds: 300 });
  assert.equal(t.tryConsume('k', NOW), true);
  assert.equal(t.tryConsume('k', NOW), true);
  assert.equal(t.tryConsume('k', NOW), false);
  assert.equal(t.tryConsume('masik', NOW), true, 'a kulcsok nem keverednek');
});

test('⚠ a BLOKKOLT kísérlet nem hosszabbítja az ablakot', () => {
  const t = createThrottle({ mode: 'memory', limit: 1, windowSeconds: 10 });
  assert.equal(t.tryConsume('k', NOW), true);
  // Folyamatos támadás az ablakon belül...
  for (let i = 1; i <= 5; i += 1) t.tryConsume('k', new Date(NOW.getTime() + i * 1000));
  // ...az ablak végén a jogos felhasználó VISSZAKAPJA a jogát.
  assert.equal(t.tryConsume('k', new Date(NOW.getTime() + 11_000)), true);
});

test('a platform és az off mód NO-OP', () => {
  for (const mode of ['platform', 'off'] as const) {
    const t = createThrottle({ mode, limit: 1, windowSeconds: 300 });
    for (let i = 0; i < 50; i += 1) assert.equal(t.tryConsume('k', NOW), true);
  }
});

test('⚠ az ELGÉPELT mód DOB — nem esik vissza alapértelmezésre', () => {
  assert.throws(() => parseThrottleConfig('memry'), /STUDIO_LOGIN_THROTTLE/);
  assert.throws(() => parseThrottleConfig('memory:0:300'), /positive integer/);
  assert.throws(() => parseThrottleConfig('memory:5:0'), /positive integer/);
  assert.deepEqual(parseThrottleConfig(undefined), DEFAULT_THROTTLE);
  assert.deepEqual(parseThrottleConfig(undefined, 'PUBLIC_MCP_THROTTLE', PUBLIC_MCP_DEFAULT_THROTTLE), PUBLIC_MCP_DEFAULT_THROTTLE);
  assert.deepEqual(parseThrottleConfig('memory', 'PUBLIC_MCP_THROTTLE', PUBLIC_MCP_DEFAULT_THROTTLE), PUBLIC_MCP_DEFAULT_THROTTLE);
  assert.deepEqual(parseThrottleConfig('memory:3:60'), { mode: 'memory', limit: 3, windowSeconds: 60 });
});

test('⚠ a memory-mód leírása KIMONDJA, hogy serverlessen gyenge', () => {
  assert.match(describeThrottle({ mode: 'memory', limit: 5, windowSeconds: 300 }), /PER-INSTANCE/);
  assert.match(describeThrottle({ mode: 'off', limit: 1, windowSeconds: 1 }), /OFF/);
});

test('a fék a magic linkre is hat, és a válasz ezt MEGMONDJA', async () => {
  const { d, sent } = deps([editor()], { throttle: createThrottle({ mode: 'memory', limit: 1, windowSeconds: 300 }) });
  assert.equal((await requestMagicLink('szerkeszto@pelda.hu', d)).throttled, false);
  assert.equal((await requestMagicLink('szerkeszto@pelda.hu', d)).throttled, true);
  assert.equal(sent.length, 1, 'a fékezett kérés is küldött levelet');
});

// ── studio-editor-ui-lang 3.2: the mail goes out in the editor's stored language ──

test("UL-L1 an editor with uiLang en gets an English mail; one without uiLang gets today's Hungarian mail", async () => {
  const { belepesiLevel } = await import('./mail.ts');
  const en = deps([editor({ uiLang: 'en' })]);
  await requestMagicLink('szerkeszto@pelda.hu', en.d);
  assert.equal(en.sent[0]!.lang, 'en');
  const enMail = belepesiLevel(en.sent[0]!.url, 10, en.sent[0]!.lang as 'en');
  assert.equal(enMail.targy, 'Sign in to the Studio');
  assert.match(enMail.szoveg, /^Hi,/);
  assert.match(enMail.html, /^<p>Hi,<\/p>/);

  const none = deps([editor()]);
  await requestMagicLink('szerkeszto@pelda.hu', none.d);
  assert.equal(none.sent[0]!.lang, 'hu');
  const url = none.sent[0]!.url;
  const huMail = belepesiLevel(url, 10, 'hu');
  assert.equal(huMail.targy, 'Belépés a Studióba');
  assert.equal(
    huMail.szoveg,
    `Szia!\n\nEzzel a linkkel léphetsz be a Studióba:\n${url}\n\nA link 10 percig érvényes. Ha nem te kérted, nyugodtan töröld ezt a levelet.\n`,
  );
  assert.equal(
    huMail.html,
    `<p>Szia!</p><p>Ezzel a linkkel léphetsz be a Studióba:<br><a href="${url.replace(/&/g, '&amp;')}">Belépés a Studióba</a></p>` +
      '<p>A link 10 percig érvényes. Ha nem te kérted, nyugodtan töröld ezt a levelet.</p>',
  );
});

// ── studio-session-sliding-renewal 1.2–1.3: every sign-in sets `authAt` and uses the configured lifetime ──

const NOW_SECONDS = Math.floor(NOW.getTime() / 1000);

/** The three sign-in paths of this module, each returning the session claims it wrote. */
async function signInThreeWays(over: Partial<LoginDeps>) {
  const stored = await hashPassword('jelszo123');
  const hashes = (id: string) => (id === 'e1' ? stored : undefined);

  const link = deps([editor()], over);
  await requestMagicLink('szerkeszto@pelda.hu', link.d);
  const byLink = await redeemMagicLink(new URL(link.sent[0]!.url).searchParams.get('token')!, link.d);

  const byPassword = await loginWithPassword('szerkeszto@pelda.hu', 'jelszo123', hashes, deps([editor()], over).d);

  // The code path writes the editor list once; this store accepts the write.
  const editors: readonly Editor[] = [editor()];
  let code = '';
  const codeDeps = deps(editors, {
    ...over,
    editors: {
      async list() {
        return editors;
      },
      async get(id) {
        return editors.find((e) => e.id === id) ?? null;
      },
      async mutate(_message, fn) {
        fn(editors);
        return { oid: 'v2' } as Awaited<ReturnType<EditorStore['mutate']>>;
      },
    },
    sendMagicLink: async (_to, _url, _lang, c) => {
      code = c;
    },
  }).d;
  await requestMagicLink('szerkeszto@pelda.hu', codeDeps);
  const r = await redeemSignInCode('szerkeszto@pelda.hu', code, codeDeps);
  const byCode = r.ok ? r.claims : null;

  return { byLink, byPassword, byCode };
}

test('SR-L1 the lifetime constant is the one in session.ts, re-exported', () => {
  assert.equal(SESSION_TTL_SECONDS, SESSION_TTL_FROM_SESSION);
  assert.equal(SESSION_TTL_SECONDS, 43200);
});

test('SR-L2 a sign-in by link, by password and by code sets authAt = now; without a configured lifetime it lives 43200 s', async () => {
  const claims = await signInThreeWays({});
  for (const [path, c] of Object.entries(claims)) {
    assert.deepEqual(
      c,
      { purpose: 'session', editorId: 'e1', tokenVersion: 1, authAt: NOW_SECONDS, expiresAt: NOW_SECONDS + 43200 },
      path,
    );
  }
});

test('SR-L3 a configured lifetime is the new session\'s on all three paths, and the token verifies with its authAt', async () => {
  const claims = await signInThreeWays({ sessionLifetimeSeconds: 600 });
  for (const [path, c] of Object.entries(claims)) {
    assert.ok(c !== null, path);
    assert.equal(c.authAt, NOW_SECONDS, path);
    assert.equal(c.expiresAt, NOW_SECONDS + 600, path);
    assert.deepEqual(await verifySession(await signSession(c, SECRET), SECRET, NOW), c, path);
  }
});

test('SR-L4 the mailed link itself carries no authAt: it is no session', async () => {
  const { d, sent } = deps([editor()]);
  await requestMagicLink('szerkeszto@pelda.hu', d);
  const token = new URL(sent[0]!.url).searchParams.get('token')!;
  const payload = JSON.parse(Buffer.from(token.split('.')[0]!, 'base64url').toString('utf8')) as Record<string, unknown>;
  assert.equal(payload.purpose, 'magic-link');
  assert.equal('authAt' in payload, false);
});
