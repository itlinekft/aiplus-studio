import assert from 'node:assert/strict';
import test from 'node:test';

import { ISMERETLEN_KERO, keroIp, ratakorlatValasz, throttleAddressKey, type PublicMcpRateLimitError } from './rata-fek.ts';

// `studio-auto-connect` 4.7 (review sac-g4 MINOR-1): an IPv6 caller owns a whole /64, so a brake keyed by the full
// address gives every request a fresh bucket. The key is the /64; IPv4 stays the full address.

const req = (xff: string) => new Request('https://x/', { headers: { 'x-forwarded-for': xff } });

test('IPv4 is keyed by the full address', () => {
  assert.equal(throttleAddressKey('203.0.113.7'), '203.0.113.7');
  assert.equal(keroIp(req('203.0.113.7, 10.0.0.1')), '203.0.113.7');
});

test('two addresses of one IPv6 /64 share one key', () => {
  const a = keroIp(req('2001:db8:1:2::1'));
  const b = keroIp(req('2001:db8:1:2:ffff:abcd:1234:5'));
  assert.equal(a, b);
  assert.equal(a, '2001:db8:1:2::/64');
});

test('another /64 gets another key', () => {
  assert.notEqual(throttleAddressKey('2001:db8:1:2::1'), throttleAddressKey('2001:db8:1:3::1'));
});

test('the written forms of one /64 are one key (zeros, letter case, brackets, zone)', () => {
  const k = '2001:db8:0:0::/64';
  for (const form of ['2001:DB8::1', '2001:0db8:0000:0000:0000:0000:0000:0001', '[2001:db8::1]', '2001:db8::1%eth0', '2001:db8:0:0:1::']) {
    assert.equal(throttleAddressKey(form), k, form);
  }
});

test('an IPv4-mapped IPv6 address is keyed as the IPv4 address', () => {
  assert.equal(throttleAddressKey('::ffff:203.0.113.7'), '203.0.113.7');
});

test('an embedded IPv4 tail is expanded', () => {
  assert.equal(throttleAddressKey('64:ff9b::203.0.113.7'), '64:ff9b:0:0::/64');
});

test('a value that is no address is kept as it is (never a fresh random key)', () => {
  assert.equal(throttleAddressKey('not:an:address:zz'), 'not:an:address:zz');
  assert.equal(keroIp(new Request('https://x/')), ISMERETLEN_KERO);
});

test('BH-2a — ratakorlatValasz returns HTTP 429 with Retry-After and JSON-RPC 2.0 error envelope', async () => {
  const response = ratakorlatValasz({ mode: 'memory', limit: 60, windowSeconds: 60 });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('retry-after'), '60');
  assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
  const body = (await response.json()) as PublicMcpRateLimitError;
  assert.deepEqual(Object.keys(body).sort(), ['error', 'id', 'jsonrpc']);
  assert.equal(body.jsonrpc, '2.0');
  assert.equal(body.id, null);
  assert.equal(body.error.code, -32029);
  assert.equal(body.error.data.error, 'rate_limited');
  assert.equal(body.error.data.retryAfterSeconds, 60);
  assert.ok(body.error.message.length > 0);
  assert.ok(body.error.data.nextStep.includes('60'));
});
