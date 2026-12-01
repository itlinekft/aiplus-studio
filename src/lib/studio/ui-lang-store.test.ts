/** `studio-editor-ui-lang` review group 5: the switch's action branches and the fail-open sign-in restore. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { OperationDeps } from './editors/operations.ts';
import { createThrottle } from './login-throttle.ts';
import type { Editor, Subject } from './types.ts';
import { restoreUiLangCookie, storeOwnUiLang, type StoreOwnUiLangDeps } from './ui-lang-store.ts';

const ed: Editor = {
  id: 'ed-1',
  kind: 'human',
  email: 'ed@pelda.hu',
  displayName: 'Ed',
  role: 'olvaso',
  status: 'active',
  tokenVersion: 2,
  secrets: [],
};

function harness(opts: { subject?: Subject | null; failWith?: Error; limit?: number } = {}) {
  const writes: string[] = [];
  const logs: string[] = [];
  let doc: Editor[] = [ed];
  const editors = {
    async list() {
      return doc;
    },
    async get(id: string) {
      return doc.find((e) => e.id === id) ?? null;
    },
    async mutate(message: string, fn: (l: readonly Editor[]) => readonly Editor[]) {
      if (opts.failWith) throw opts.failWith;
      doc = [...fn(doc)];
      writes.push(message);
      return { oid: `h${writes.length}` };
    },
  };
  const operationDeps = (): OperationDeps =>
    ({ editors, audit: { backend: { append: async () => {} }, now: () => new Date(0), newId: () => 'c' } }) as unknown as OperationDeps;
  const deps: StoreOwnUiLangDeps = {
    subject: async () => (opts.subject === undefined ? { editor: ed, origin: 'human' } : opts.subject),
    operationDeps,
    throttle: createThrottle({ mode: 'memory', limit: opts.limit ?? 10, windowSeconds: 300 }),
    log: (l) => logs.push(l),
  };
  return { deps, writes, logs, doc: () => doc };
}

test('storeOwnUiLang: an unknown value is refused and nothing is written', async () => {
  const h = harness();
  for (const raw of ['de', '', null, 1, 'HU']) {
    assert.deepEqual(await storeOwnUiLang(raw, h.deps), { ok: false, stored: false });
  }
  assert.deepEqual(h.writes, []);
});

test('storeOwnUiLang: without a session it answers ok and writes nothing', async () => {
  const h = harness({ subject: null });
  assert.deepEqual(await storeOwnUiLang('en', h.deps), { ok: true, stored: false });
  assert.deepEqual(h.writes, []);
});

test('storeOwnUiLang: a signed-in editor, the read-only role included, stores the choice', async () => {
  const h = harness();
  assert.deepEqual(await storeOwnUiLang('en', h.deps), { ok: true, stored: true });
  assert.equal(h.doc()[0]?.uiLang, 'en');
  assert.equal(h.writes.length, 1);
});

test('storeOwnUiLang: a store error answers "not stored" and logs the id and the error name only', async () => {
  const err = new Error('backend down at ed@pelda.hu');
  err.name = 'ContentStoreUnavailableError';
  const h = harness({ failWith: err });
  assert.deepEqual(await storeOwnUiLang('en', h.deps), { ok: false, stored: false });
  assert.deepEqual(h.logs, ['[studio.uiLang] not stored — ed-1 ContentStoreUnavailableError']);
  assert.ok(!h.logs.join('').includes('@'));
});

test('storeOwnUiLang: over the per-editor limit it answers "not stored" without writing', async () => {
  const h = harness({ limit: 2 });
  assert.equal((await storeOwnUiLang('en', h.deps)).stored, true);
  assert.equal((await storeOwnUiLang('hu', h.deps)).stored, true);
  assert.deepEqual(await storeOwnUiLang('en', h.deps), { ok: false, stored: false });
  assert.equal(h.writes.length, 2);
  assert.deepEqual(h.logs, ['[studio.uiLang] not stored — ed-1 throttled']);
});

test('restoreUiLangCookie: a stored value gives the cookie, none gives null', async () => {
  const withLang = await restoreUiLangCookie('ed-1', async () => ({ ...ed, uiLang: 'en' }), () => assert.fail('no log'));
  assert.equal(withLang?.value, 'en');
  assert.match(withLang?.line ?? '', /^studio_ui_lang=en; Path=\/; SameSite=Lax; Max-Age=\d+$/);
  assert.equal(await restoreUiLangCookie('ed-1', async () => ed, () => assert.fail('no log')), null);
  assert.equal(await restoreUiLangCookie('ed-1', async () => null, () => assert.fail('no log')), null);
});

test('restoreUiLangCookie: a failed read never fails the sign-in', async () => {
  const logs: string[] = [];
  const err = new Error('rate limited');
  err.name = 'ContentStoreUnavailableError';
  const got = await restoreUiLangCookie('ed-1', async () => { throw err; }, (l) => logs.push(l));
  assert.equal(got, null);
  assert.deepEqual(logs, ['[studio.login] uiLang not restored — ed-1 ContentStoreUnavailableError']);
});
