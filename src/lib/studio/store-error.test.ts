import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';

import { GITHUB_ID, githubInternalError } from './__fixtures__/store-host-error.ts';
import { ContentStoreConflictError, ContentStoreOutcomeUnknownError } from '../content-store/contract.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { PageOpError } from '../pages/lifecycle.ts';
import { storeErrorSentence } from './store-error.ts';

// `selfhost-design-handover-fixes` 1.5 — the shared sentence of a failed store write.

const warnings = (t: TestContext) => t.mock.method(console, 'warn', () => {}).mock;

test('an internal host error gives the catalogue sentence; the log has the id and no English text', (t) => {
  const warn = warnings(t);
  const hu = storeErrorSentence(githubInternalError(), 'hu');
  assert.equal(hu, resolveCopy('studio.save.storeFailed', null, 'hu'));
  assert.match(hu ?? '', /piszkozatod megmaradt/);
  assert.equal(warn.callCount(), 1);
  assert.deepEqual(warn.calls[0].arguments, ['[save] store_failed', { status: null, graphqlType: null, ghId: GITHUB_ID }]);
  assert.doesNotMatch(JSON.stringify(warn.calls[0].arguments), /went wrong|reporting/i);
  assert.match(storeErrorSentence(githubInternalError(), 'en') ?? '', /^The service that stores the content/);
});

test('a gateway status gives the sentence too, and the log carries the status and the type', (t) => {
  const warn = warnings(t);
  const err = Object.assign(new Error('<html>Bad gateway</html>'), { status: 502, graphqlType: 'INTERNAL' });
  assert.equal(storeErrorSentence(err), resolveCopy('studio.save.storeFailed', null, 'hu'));
  assert.deepEqual(warn.calls[0].arguments[1], { status: 502, graphqlType: 'INTERNAL', ghId: null });
});

test('an unknown outcome has its own sentence: reload and look', (t) => {
  const warn = warnings(t);
  const s = storeErrorSentence(new ContentStoreOutcomeUnknownError(), 'hu');
  assert.equal(s, resolveCopy('studio.save.storeOutcomeUnknown', null, 'hu'));
  assert.match(s ?? '', /Töltsd újra/);
  assert.equal(warn.callCount(), 0);
});

test('every other failure is `null`: its own sentence stays', (t) => {
  const warn = warnings(t);
  for (const err of [
    Object.assign(new Error('[content-store] GitHub HTTP 401'), { status: 401 }),
    Object.assign(new Error('[content-store] GitHub HTTP 403'), { status: 403 }),
    Object.assign(new Error('rate limit'), { status: 403, rateLimited: true }),
    new ContentStoreConflictError(['pages/a.hu.json']),
    new PageOpError('[page] nincs ilyen lap'),
    new Error('network'),
    'not an error',
  ]) {
    assert.equal(storeErrorSentence(err), null);
  }
  assert.equal(warn.callCount(), 0);
});
