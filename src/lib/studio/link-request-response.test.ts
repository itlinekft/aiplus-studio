import assert from 'node:assert/strict';
import { test } from 'node:test';

import { linkRequestResponse } from './link-request-response.ts';

test('a JSON request keeps the bare 204', () => {
  const r = linkRequestResponse(true, '/studio/', { 'set-cookie': 'x=1' });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('location'), null);
  assert.equal(r.headers.get('set-cookie'), 'x=1');
});

test('the HTML form goes to the sign-in page with the link-sent flag', () => {
  const r = linkRequestResponse(false, null, {});
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/studio/belepes/?kuldve=1');
});

test('a whitelisted return path rides along, encoded, and the cookie header stays', () => {
  const r = linkRequestResponse(false, '/studio/oauth/authorize?client_id=a&state=b', { 'set-cookie': 'v=1' });
  assert.equal(r.status, 303);
  const loc = new URL(String(r.headers.get('location')), 'https://example.invalid');
  assert.equal(loc.pathname, '/studio/belepes/');
  assert.equal(loc.searchParams.get('kuldve'), '1');
  assert.equal(loc.searchParams.get('vissza'), '/studio/oauth/authorize?client_id=a&state=b');
  assert.equal(r.headers.get('set-cookie'), 'v=1');
});

test('the answer does not depend on the address: no address input exists', () => {
  // Anti-enumeration: the function takes only the request shape and the whitelisted return path.
  assert.equal(linkRequestResponse.length, 3);
});
