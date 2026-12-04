// studio-auto-connect 4.7 and 5.4: the token endpoint's bodies. Which grant carries a refresh token, and the brake's
// 429 with Retry-After.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ACCESS_TOKEN_TTL_SECONDS } from './oauth.ts';
import { accessOnlyResponse, oauthErrorResponse, tokenPairResponse } from './oauth-token-response.ts';

test('TR-1 (5.4) the code and refresh exchanges return an access token and a refresh token', async () => {
  const body = (await tokenPairResponse({ accessToken: 'a', refreshToken: 'r' }).json()) as Record<string, unknown>;
  assert.deepEqual(body, { access_token: 'a', token_type: 'Bearer', expires_in: ACCESS_TOKEN_TTL_SECONDS, refresh_token: 'r' });
});

test('TR-2 (5.4) the JWT bearer grant returns no refresh token', async () => {
  const r = accessOnlyResponse('a');
  const body = (await r.json()) as Record<string, unknown>;
  assert.deepEqual(body, { access_token: 'a', token_type: 'Bearer', expires_in: ACCESS_TOKEN_TTL_SECONDS });
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('TR-4 (4.7) a refusal carries error and error_description, and the headers it is given', async () => {
  const r = oauthErrorResponse('rate_limited', 'Too many.', 'Wait.', 429, { 'retry-after': '60' });
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('retry-after'), '60');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const body = (await r.json()) as Record<string, unknown>;
  assert.equal(body.error, 'rate_limited');
  assert.equal(body.error_description, 'Too many.');
});

// TR-3 and TR-5 (which body each grant gets, the 429's Retry-After) are proved through the token route in `oauth-routes.test.ts` (8.1, R-7, R-11).
