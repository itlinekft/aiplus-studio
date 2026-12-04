import assert from 'node:assert/strict';
import { test } from 'node:test';

import { healthResponse } from './health.ts';

test('HL-01 a resolving store answers 200 {"ok":true}, uncached', async () => {
  const r = await healthResponse(() => ({}));
  assert.equal(r.status, 200);
  assert.equal(await r.text(), '{"ok":true}');
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('HL-02 a misconfigured store answers 503 with exactly {"ok":false}: no message, path or secret', async () => {
  const orig = console.error;
  const logged: string[] = [];
  console.error = (m: string) => logged.push(m);
  try {
    const r = await healthResponse(() => {
      throw new Error('[content-store] secret ghp_LEAK at /srv/x');
    });
    assert.equal(r.status, 503);
    assert.equal(await r.text(), '{"ok":false}');
    assert.ok(logged.every((l) => !l.includes('ghp_LEAK') && !l.includes('/srv/x')), 'the log carries no message text');
  } finally {
    console.error = orig;
  }
});

test('HL-03 a rejected content token answers 503 with the closed code and nothing else', async () => {
  const { noteTokenRejected, noteTokenOk } = await import('./content-store/token-state.ts');
  noteTokenRejected();
  try {
    const r = await healthResponse(() => ({}));
    assert.equal(r.status, 503);
    assert.equal(await r.text(), '{"ok":false,"code":"content_token_rejected"}');
  } finally {
    noteTokenOk();
  }
  assert.equal((await healthResponse(() => ({}))).status, 200, 'a later good read clears it');
});
