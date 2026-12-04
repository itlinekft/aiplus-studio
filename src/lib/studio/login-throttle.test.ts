import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { createThrottle, THROTTLE_MAX_KEYS } from './login-throttle.ts';

// `studio-auto-connect` 4.7 (review sac-g4 MINOR-1): an address-keyed brake's map is bounded on request (`maxKeys`). A key
// whose hits have all expired is dropped, and when the map is full of live keys a NEW key is refused rather than the map
// growing. The cap is opt-in (review sac-g5 M1): a brake keyed by something the caller chooses (an e-mail address) is
// never capped, or a flood of invented keys would lock every editor out.

const at = (s: number) => new Date(Date.UTC(2026, 11, 3, 12, 0, s));

test('the default key cap is ten thousand', () => {
  assert.equal(THROTTLE_MAX_KEYS, 10_000);
});

test('a full map refuses a new key and keeps serving the keys it holds', () => {
  const t = createThrottle({ mode: 'memory', limit: 5, windowSeconds: 60 }, { maxKeys: 3 });
  for (const k of ['a', 'b', 'c']) assert.equal(t.tryConsume(k, at(0)), true);
  assert.equal(t.tryConsume('d', at(1)), false, 'a fourth live key is refused');
  assert.equal(t.tryConsume('a', at(1)), true, 'a key already held still works');
});

test('expired keys are swept, so a new key fits again after the window', () => {
  const t = createThrottle({ mode: 'memory', limit: 5, windowSeconds: 60 }, { maxKeys: 3 });
  for (const k of ['a', 'b', 'c']) assert.equal(t.tryConsume(k, at(0)), true);
  assert.equal(t.tryConsume('d', at(1)), false);
  const later = new Date(at(0).getTime() + 61_000);
  assert.equal(t.tryConsume('d', later), true, 'the expired keys were dropped');
  assert.equal(t.tryConsume('e', later), true);
});

test('a refused new key is not counted', () => {
  const t = createThrottle({ mode: 'memory', limit: 1, windowSeconds: 60 }, { maxKeys: 1 });
  assert.equal(t.tryConsume('a', at(0)), true);
  assert.equal(t.tryConsume('b', at(1)), false);
  const later = new Date(at(0).getTime() + 61_000);
  assert.equal(t.tryConsume('b', later), true, 'b gets its full limit once there is room');
});

test('the limit per key is unchanged', () => {
  const t = createThrottle({ mode: 'memory', limit: 2, windowSeconds: 60 });
  assert.equal(t.tryConsume('k', at(0)), true);
  assert.equal(t.tryConsume('k', at(0)), true);
  assert.equal(t.tryConsume('k', at(0)), false);
});

test('(sac-g5 M1) an uncapped brake serves a real key after 10,001 invented ones in its window', () => {
  const t = createThrottle({ mode: 'memory', limit: 5, windowSeconds: 300 });
  for (let i = 0; i <= THROTTLE_MAX_KEYS; i += 1) t.tryConsume(`login:fake${i}@example.test`, at(0));
  assert.equal(t.tryConsume('login:editor@example.test', at(1)), true, 'the editor still gets a sign-in attempt');
  assert.equal(t.tryConsume(`login:fake0@example.test`, at(2)), true, 'a held key keeps its count');
});

test('(sac-g5 M1) an uncapped brake still drops expired keys and keeps each key\'s count', () => {
  const t = createThrottle({ mode: 'memory', limit: 2, windowSeconds: 60 });
  for (let i = 0; i <= THROTTLE_MAX_KEYS; i += 1) t.tryConsume(`k${i}`, at(0));
  assert.equal(t.tryConsume('k0', at(1)), true);
  assert.equal(t.tryConsume('k0', at(1)), false, 'the limit per key holds through a sweep');
});

test('(sac-g5 M1) only the address-keyed JWT bearer brake takes the key cap; the sign-in and invitation brakes do not', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.match(read('../../app/api/studio/oauth/token/route.ts'), /createThrottle\(EMA_THROTTLE, \{ maxKeys: THROTTLE_MAX_KEYS \}\)/);
  for (const p of [
    './login-deps.ts',
    './editors/invite-step-up.ts',
    '../../app/api/urlap/route.ts',
    '../../app/api/[transport]/route.ts',
    '../../app/[locale]/(studio)/studio/ui-lang-actions.ts',
  ]) {
    assert.doesNotMatch(read(p), /maxKeys/, `${p} stays uncapped`);
  }
});
