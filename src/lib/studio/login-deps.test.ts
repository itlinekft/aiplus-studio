import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { EditorStore } from './editors/store.ts';
import { loginWithPassword, requestMagicLink } from './login.ts';
import { studioLoginDeps, type StudioLoginConfig } from './login-deps.ts';
import { hashPassword } from './password.ts';
import type { Editor } from './types.ts';

// SELFTEST — `studio-password-login` 4.3.
//
// ⚠⚠ A fék a `studioLoginDeps` KÜLÖN HÍVÁSAI között is EGY — mert a route és a server
// action kérésenként hívja. Mérve 2026-09-25: eddig minden hívás ÚJ számlálót kapott, és a
// `memory` fék így egyetlen kérésen túl semmit nem látott. Az állítás ezért KÉT külön
// `studioLoginDeps`-hívással mér, és KÉT külön belépési úttal.

const EMAIL = 'fek@pelda.hu';
const JELSZO = 'fek-selftest-jelszo';

const editor = (hash: string): Editor => ({
  id: 'e1',
  kind: 'human',
  email: EMAIL,
  displayName: 'Fék',
  role: 'szerkeszto',
  status: 'active',
  tokenVersion: 1,
  secrets: [],
  passwordHash: hash,
});

const store = (e: Editor): EditorStore => ({
  async list() {
    return [e];
  },
  async get(id) {
    return id === e.id ? e : null;
  },
  async mutate() {
    throw new Error('nem ír');
  },
});

// ⚠ Selftest-egyedi limit: a megosztott példány konfigurációnként jön létre, tehát más
// selftest nem örököl innen számlálót.
const config: StudioLoginConfig = {
  sessionSecret: 'selftest-secret',
  throttle: { mode: 'memory', limit: 2, windowSeconds: 60 },
  mail: 'off',
  resend: null,
};

test('⚠⚠ 4.3 — a fék a KÉRÉSEK és a KÉT belépési út között EGY számláló', async () => {
  const e = editor(await hashPassword(JELSZO));
  const hashOf = (id: string) => (id === e.id ? (e.passwordHash ?? undefined) : undefined);

  // Két JÓ jelszavas belépés, két KÜLÖN deps-példánnyal — mindkettő sikerül.
  assert.notEqual(await loginWithPassword(EMAIL, JELSZO, hashOf, studioLoginDeps(config, store(e), '')), null);
  assert.notEqual(await loginWithPassword(EMAIL, JELSZO, hashOf, studioLoginDeps(config, store(e), '')), null);

  // A harmadik kísérlet a MÁSIK úton, HARMADIK deps-példánnyal: a fékbe fut.
  const r = await requestMagicLink(EMAIL, studioLoginDeps(config, store(e), ''));
  assert.equal(r.throttled, true, 'a fék nem látta a korábbi kísérleteket — kérésenként új számláló?');

  // ⚠ És a jó jelszó is elutasítódik — a fék a jelszavas ágon is fog, nem csak számol.
  assert.equal(await loginWithPassword(EMAIL, JELSZO, hashOf, studioLoginDeps(config, store(e), '')), null);
});

test('ML-05 review fix: the magic-link send does not delay the answer — outside a request it runs in the background', async () => {
  const { hatterben } = await import('./login-deps.ts');
  let kesz = false;
  const lassu = hatterben(async () => {
    await new Promise((ok) => setTimeout(ok, 200));
    kesz = true;
  });
  const t0 = Date.now();
  await lassu('a@b.hu', 'https://x/', 'hu', 'KD7Q-3MZP');
  assert.ok(Date.now() - t0 < 50, 'the caller waited for the send');
  assert.equal(kesz, false);
  await new Promise((ok) => setTimeout(ok, 250));
  assert.equal(kesz, true, 'the send still ran');
});

test('F27-01 the magic link is built on the pinned STUDIO_PUBLIC_ORIGIN, not the forwarded headers; a malformed pin stops', async () => {
  const { belepoEredet } = await import('./login-deps.ts');
  const fejlecbol = 'https://tamado.example';
  assert.equal(belepoEredet(fejlecbol, {}), fejlecbol, 'without a pin the request origin is used');
  assert.equal(belepoEredet(fejlecbol, { STUDIO_PUBLIC_ORIGIN: ' https://proba-studio.example.hu/ ' }), 'https://proba-studio.example.hu');
  for (const rossz of ['proba-studio.example.hu', 'ftp://x.example', 'https://x.example/studio', 'https://u:p@x.example', 'https://x.example/?a=1']) {
    assert.throws(() => belepoEredet(fejlecbol, { STUDIO_PUBLIC_ORIGIN: rossz }), /STUDIO_PUBLIC_ORIGIN/, rossz);
  }
});

// ── studio-session-sliding-renewal 1.3: the configured session lifetime reaches the sign-in deps ──

test('SR-D1 the sign-in config reads the session lifetime from the env (shorten-only), and the deps carry it', async () => {
  const { readStudioLoginConfig } = await import('./login-deps.ts');
  const base = { STUDIO_SESSION_SECRET: 'selftest-secret' };
  assert.equal(readStudioLoginConfig(base).sessionLifetimeSeconds, 43200);
  assert.equal(readStudioLoginConfig({ ...base, STUDIO_SESSION_TTL_SECONDS: '600' }).sessionLifetimeSeconds, 600);

  // A longer value is refused: 43200 applies. The one log line is captured here, and carries a code, not the value.
  const flag = Symbol.for('studio.sessionTtlIgnored');
  delete (globalThis as { [key: symbol]: unknown })[flag];
  const warns: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => void warns.push(args.join(' '));
  try {
    assert.equal(readStudioLoginConfig({ ...base, STUDIO_SESSION_TTL_SECONDS: '604800' }).sessionLifetimeSeconds, 43200);
  } finally {
    console.warn = original;
    delete (globalThis as { [key: symbol]: unknown })[flag];
  }
  assert.deepEqual(warns, ['[studio.session] ttl ignored — code=out-of-range']);

  const e = editor(await hashPassword(JELSZO));
  const hashOf = (id: string) => (id === e.id ? (e.passwordHash ?? undefined) : undefined);
  // Its own throttle configuration, so the counter of the test above is not shared.
  const own: StudioLoginConfig = { ...config, throttle: { mode: 'memory', limit: 5, windowSeconds: 61 } };

  // A config built by hand has no lifetime: the deps have none either, and the sign-in lives 43200 s.
  const plain = studioLoginDeps(own, store(e), '');
  assert.equal('sessionLifetimeSeconds' in plain, false);
  const byDefault = await loginWithPassword(EMAIL, JELSZO, hashOf, plain);
  assert.ok(byDefault !== null && byDefault.authAt !== undefined);
  assert.equal(byDefault.expiresAt - byDefault.authAt, 43200);

  const short = await loginWithPassword(EMAIL, JELSZO, hashOf, studioLoginDeps({ ...own, sessionLifetimeSeconds: 600 }, store(e), ''));
  assert.ok(short !== null && short.authAt !== undefined);
  assert.equal(short.expiresAt - short.authAt, 600);
});
