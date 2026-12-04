import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ContentStore } from '../content-store/contract.ts';
import { ContentTokenRejectedError, resetTokenState, tokenRejected } from '../content-store/token-state.ts';

import { readOldal } from './read.ts';

const storeThatThrows = (err: unknown) => ({ read: async () => { throw err; } }) as unknown as ContentStore;
const authErr = (status: number) => Object.assign(new Error('x'), { status });

for (const status of [401, 403]) {
  test(`TK-${status} a refused content read throws and flags the token, it does not read as epul`, async () => {
    resetTokenState();
    await assert.rejects(readOldal(storeThatThrows(authErr(status))), ContentTokenRejectedError);
    assert.equal(tokenRejected(), true);
    resetTokenState();
  });
}

test('TK-500 another read failure still reads as the protected epul and does not flag the token', async () => {
  resetTokenState();
  const o = await readOldal(storeThatThrows(authErr(500)));
  assert.equal(o.allapot, 'epul');
  assert.equal(tokenRejected(), false);
});

test('TK-RL a 403 with the rate limit spent is not a lapsed token: it reads as epul and does not flag', async () => {
  resetTokenState();
  const o = await readOldal(storeThatThrows(Object.assign(new Error('x'), { status: 403, rateLimited: true })));
  assert.equal(o.allapot, 'epul');
  assert.equal(tokenRejected(), false);
});
