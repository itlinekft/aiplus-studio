import assert from 'node:assert/strict';
import { test } from 'node:test';

import { GET } from '../../app/api/block-types/route.ts';
import { MAX_ASKED_TYPES, presenceAnswer } from './block-types-presence.ts';

// SELFTEST — live-block-types 1.2 (design D1). Made-up type names.

const REGISTERED = ['definition', 'tenant-size-chart', 'tenant-gallery'];
const BAD = { schema: 1, error: 'bad-types' };

test('an asked type the build registers is present, one it lacks is not', () => {
  const a = presenceAnswer('tenant-size-chart,tenant-x', REGISTERED);
  assert.equal(a.status, 200);
  assert.deepEqual(a.body, { schema: 1, present: ['tenant-size-chart'] });
});

test('nothing is listed that was not asked, and a repeated name answers once', () => {
  assert.deepEqual(presenceAnswer('tenant-gallery,tenant-gallery', REGISTERED).body, { schema: 1, present: ['tenant-gallery'] });
  assert.deepEqual(presenceAnswer('tenant-nothing', REGISTERED).body, { schema: 1, present: [] });
});

test('a legacy berlo- name is mapped first', () => {
  assert.deepEqual(presenceAnswer('berlo-size-chart', REGISTERED).body, { schema: 1, present: ['tenant-size-chart'] });
});

test('a bad name, a core name, an empty or missing ask is a 400 with the fixed body', () => {
  for (const raw of ['../etc', 'definition', 'tenant-X', 'tenant-', `tenant-${'a'.repeat(61)}`, 'tenant-a,,tenant-b', 'tenant-a,x', '', null]) {
    const a = presenceAnswer(raw, REGISTERED);
    assert.equal(a.status, 400, String(raw));
    assert.deepEqual(a.body, BAD, String(raw));
  }
});

test('20 names pass, 21 are refused, and the body never echoes the request', () => {
  const names = (n: number) => Array.from({ length: n }, (_, i) => `tenant-t${i}`).join(',');
  assert.equal(MAX_ASKED_TYPES, 20);
  assert.equal(presenceAnswer(names(20), REGISTERED).status, 200);
  const over = presenceAnswer(names(21), REGISTERED);
  assert.equal(over.status, 400);
  assert.deepEqual(over.body, BAD);
  assert.ok(!JSON.stringify(over.body).includes('tenant-t'));
});

test('the route answers JSON with no-store, for a present, an absent and a bad ask', async () => {
  const ask = (q: string) => GET(new Request(`https://site.example.test/api/block-types/${q}`));
  const absent = await ask('?types=tenant-not-built-here');
  assert.equal(absent.status, 200);
  assert.equal(absent.headers.get('cache-control'), 'no-store');
  assert.match(absent.headers.get('content-type') ?? '', /^application\/json/);
  assert.deepEqual(await absent.json(), { schema: 1, present: [] });

  const bad = await ask('?types=../etc');
  assert.equal(bad.status, 400);
  assert.equal(bad.headers.get('cache-control'), 'no-store');
  const text = await bad.text();
  assert.deepEqual(JSON.parse(text), BAD);
  assert.ok(!text.includes('etc'));

  assert.equal((await ask('')).status, 400);
});
