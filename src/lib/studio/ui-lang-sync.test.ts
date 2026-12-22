import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { UiLangStoreReply } from './ui-lang-store.ts';
import { createUiLangSync } from './ui-lang-sync.ts';
import type { StudioUiLang } from './ui-lang.ts';

const OK: UiLangStoreReply = { ok: true, stored: true };
const FAILED: UiLangStoreReply = { ok: false, stored: false };

/** A `send` whose promises the test resolves by hand. */
function setup() {
  const calls: { lang: StudioUiLang; answer: (r: UiLangStoreReply) => Promise<void>; reject: () => Promise<void> }[] = [];
  const results: boolean[] = [];
  // Lets the helper's continuation run after a hand-made answer.
  const settle = () => new Promise<void>((done) => setImmediate(done));
  const sync = createUiLangSync(
    (lang) =>
      new Promise<UiLangStoreReply>((resolve, reject) => {
        calls.push({
          lang,
          answer: (r) => {
            resolve(r);
            return settle();
          },
          reject: () => {
            reject(new TypeError('network'));
            return settle();
          },
        });
      }),
    (r) => results.push(r.ok),
  );
  const sent = () => calls.map((c) => c.lang);
  return { sync, calls, results, sent };
}

test('one pick is one request', async () => {
  const { sync, calls, results, sent } = setup();
  sync.pick('en');
  assert.deepEqual(sent(), ['en']);
  await calls[0].answer(OK);
  assert.deepEqual(sent(), ['en']);
  assert.deepEqual(results, [true]);
});

test('a pick during a request is sent after it', async () => {
  const { sync, calls, results, sent } = setup();
  sync.pick('en');
  sync.pick('hu');
  assert.deepEqual(sent(), ['en'], 'one request in flight');
  await calls[0].answer(OK);
  assert.deepEqual(sent(), ['en', 'hu']);
  assert.deepEqual(results, [], 'the earlier answer is not the latest pick\'s');
  await calls[1].answer(OK);
  assert.deepEqual(results, [true]);
});

test('back and forth during one request sends exactly one more, the last pick', async () => {
  const { sync, calls, sent } = setup();
  sync.pick('hu');
  sync.pick('en');
  sync.pick('hu');
  sync.pick('en');
  await calls[0].answer(OK);
  assert.deepEqual(sent(), ['hu', 'en']);
  await calls[1].answer(OK);
  assert.deepEqual(sent(), ['hu', 'en']);
});

test('a last pick equal to the one in flight sends nothing more, and its answer counts', async () => {
  const { sync, calls, results, sent } = setup();
  sync.pick('en');
  sync.pick('hu');
  sync.pick('en');
  await calls[0].answer(OK);
  assert.deepEqual(sent(), ['en']);
  assert.deepEqual(results, [true]);
});

test('a failed earlier answer after a later pick is not reported', async () => {
  const { sync, calls, results } = setup();
  sync.pick('en');
  sync.pick('hu');
  await calls[0].answer(FAILED);
  assert.deepEqual(results, []);
  await calls[1].answer(OK);
  assert.deepEqual(results, [true]);
});

test('a rejected earlier request still sends the later pick', async () => {
  const { sync, calls, results, sent } = setup();
  sync.pick('en');
  sync.pick('hu');
  await calls[0].reject();
  assert.deepEqual(sent(), ['en', 'hu']);
  assert.deepEqual(results, []);
});

test('a rejected request of the latest pick is {ok: false}, and the same pick can be sent again', async () => {
  const { sync, calls, results, sent } = setup();
  sync.pick('en');
  await calls[0].reject();
  assert.deepEqual(results, [false]);
  sync.pick('en');
  assert.deepEqual(sent(), ['en', 'en']);
  await calls[1].answer(OK);
  assert.deepEqual(results, [false, true]);
});

test('the last request always carries the last pick', async () => {
  const picks: StudioUiLang[] = ['en', 'hu', 'en', 'en', 'hu'];
  // Every point at which the first request can end, among the picks.
  for (let answerAfter = 1; answerAfter <= picks.length; answerAfter += 1) {
    const { sync, calls, sent } = setup();
    for (const [i, lang] of picks.entries()) {
      sync.pick(lang);
      if (i + 1 === answerAfter) await calls[0].answer(OK);
    }
    for (let i = 1; i < calls.length; i += 1) await calls[i].answer(OK);
    assert.equal(sent().at(-1), picks.at(-1), `first answer after pick ${answerAfter}`);
  }
});
