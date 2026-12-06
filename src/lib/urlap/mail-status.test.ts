import assert from 'node:assert/strict';
import { test } from 'node:test';

import { publicFormMail } from './mail-status.ts';

const answers = (status: number, body: string): typeof fetch => async () => new Response(body, { status });

test("the public site's answer is read from /api/urlap/", async () => {
  let asked = '';
  const yes: typeof fetch = async (u) => {
    asked = String(u);
    return new Response('{"mail":true}');
  };
  assert.equal(await publicFormMail('https://pelda.test/', yes), true);
  assert.equal(asked, 'https://pelda.test/api/urlap/');
  assert.equal(await publicFormMail('https://pelda.test', answers(200, '{"mail":false}')), false);
});

test('anything else is "not known", never "no mail"', async () => {
  assert.equal(await publicFormMail('https://pelda.test', answers(405, '')), null);
  assert.equal(await publicFormMail('https://pelda.test', answers(200, '<html>')), null);
  assert.equal(await publicFormMail('https://pelda.test', answers(200, '{"mail":"false"}')), null);
  assert.equal(await publicFormMail('https://pelda.test', async () => Promise.reject(new Error('offline'))), null);
});
