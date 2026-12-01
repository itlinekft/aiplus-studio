import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DUMMY_HASH } from '../login.ts';
import { createThrottle } from '../login-throttle.ts';
import { stepUpFor, stepUpKey } from './invite-step-up.ts';

/*
 * SELFTEST — `invitation-step-up` D2. The claims: the right password passes; a wrong, empty or non-string one fails;
 * a throttled attempt answers exactly like a wrong password, the right one included, and still runs the check (on the
 * dummy hash, for timing); no password set spends no try; the key is not the login's.
 */

const STORED = 'scrypt$stored';
const NOW = new Date('2026-11-27T10:00:00.000Z');

function spyVerify() {
  const calls: { password: string; stored: string }[] = [];
  const verify = async (password: string, stored: string) => {
    calls.push({ password, stored });
    return stored === STORED && password === 'helyes';
  };
  return { calls, verify };
}

test('SU-1 the right password passes; wrong, empty and non-string fail', async () => {
  const { verify } = spyVerify();
  const stepUp = stepUpFor({ editorId: 'a1', passwordHash: STORED, throttle: createThrottle({ mode: 'memory', limit: 10, windowSeconds: 300 }), now: () => NOW, verify });
  assert.equal(await stepUp('helyes'), 'ok');
  assert.equal(await stepUp('rossz'), 'wrong_password');
  assert.equal(await stepUp(''), 'wrong_password');
  assert.equal(await stepUp(42), 'wrong_password');
  assert.equal(await stepUp(undefined), 'wrong_password');
});

test('SU-2 a throttled attempt answers like a wrong password, the right one included, and still runs the check on the dummy hash', async () => {
  const { calls, verify } = spyVerify();
  const stepUp = stepUpFor({ editorId: 'a1', passwordHash: STORED, throttle: createThrottle({ mode: 'memory', limit: 2, windowSeconds: 300 }), now: () => NOW, verify });
  assert.equal(await stepUp('rossz'), 'wrong_password');
  assert.equal(await stepUp('rossz'), 'wrong_password');
  assert.equal(await stepUp('helyes'), 'wrong_password', 'the right password passed while throttled');
  assert.equal(calls.length, 3, 'a throttled attempt skipped the check (a timing oracle)');
  assert.equal(calls[2]?.stored, DUMMY_HASH);
  // After the window the right password passes again.
  const later = stepUpFor({ editorId: 'a1', passwordHash: STORED, throttle: createThrottle({ mode: 'memory', limit: 2, windowSeconds: 300 }), now: () => new Date(NOW.getTime() + 301_000), verify });
  assert.equal(await later('helyes'), 'ok');
});

test('SU-3 no password set answers password_required and spends no try; the key is not an e-mail key of the login', async () => {
  const throttle = createThrottle({ mode: 'memory', limit: 1, windowSeconds: 300 });
  const { calls, verify } = spyVerify();
  const none = stepUpFor({ editorId: 'a1', passwordHash: undefined, throttle, now: () => NOW, verify });
  assert.equal(await none('helyes'), 'password_required');
  assert.equal(await stepUpFor({ editorId: 'a1', passwordHash: null, throttle, now: () => NOW, verify })('x'), 'password_required');
  assert.equal(calls.length, 0);
  // The one try of the window is still there.
  assert.equal(await stepUpFor({ editorId: 'a1', passwordHash: STORED, throttle, now: () => NOW, verify })('helyes'), 'ok');
  assert.equal(stepUpKey('a1'), 'invite-step-up:a1');
  assert.equal(stepUpKey('a1').includes('@'), false);
});

test('SU-4 the step-up throttle: platform falls back to the in-process limits, only off turns it off; its own instance', async () => {
  const { stepUpThrottle, stepUpThrottleConfig } = await import('./invite-step-up.ts');
  const { sharedThrottle } = await import('../login-deps.ts').catch(() => ({ sharedThrottle: null }));
  assert.deepEqual(stepUpThrottleConfig({ mode: 'platform', limit: 5, windowSeconds: 300 }), { mode: 'memory', limit: 5, windowSeconds: 300 });
  assert.deepEqual(stepUpThrottleConfig({ mode: 'off', limit: 5, windowSeconds: 300 }), { mode: 'off', limit: 5, windowSeconds: 300 });
  const platform = stepUpThrottle({ mode: 'platform', limit: 2, windowSeconds: 300 });
  assert.equal(platform.tryConsume('k', NOW), true);
  assert.equal(platform.tryConsume('k', NOW), true);
  assert.equal(platform.tryConsume('k', NOW), false, 'platform mode left the step-up unthrottled');
  assert.equal(stepUpThrottle({ mode: 'platform', limit: 2, windowSeconds: 300 }), platform, 'not one process-wide instance');
  const off = stepUpThrottle({ mode: 'off', limit: 1, windowSeconds: 300 });
  assert.equal(off.tryConsume('k', NOW) && off.tryConsume('k', NOW), true);
  // The login's shared instance is a different object, so neither drops the other's counts.
  if (sharedThrottle) assert.notEqual(sharedThrottle({ mode: 'memory', limit: 2, windowSeconds: 300 }), stepUpThrottle({ mode: 'memory', limit: 2, windowSeconds: 300 }));
});
