import assert from 'node:assert/strict';
import { test } from 'node:test';

import { siteEnv } from './site-env.ts';

test('SE-01 a VPS production build: SITE_ENV decides without VERCEL_ENV', () => {
  assert.equal(siteEnv({ SITE_ENV: 'production' }), 'production');
  assert.equal(siteEnv({ SITE_ENV: 'preview' }), 'preview');
});

test('SE-02 the Vercel line is unchanged: VERCEL_ENV decides when SITE_ENV is unset', () => {
  assert.equal(siteEnv({ VERCEL_ENV: 'preview' }), 'preview');
  assert.equal(siteEnv({ VERCEL_ENV: 'production' }), 'production');
  assert.equal(siteEnv({ VERCEL_ENV: 'development' }), null);
  assert.equal(siteEnv({}), null);
});

test('SE-03 SITE_ENV wins over VERCEL_ENV where both are set', () => {
  assert.equal(siteEnv({ SITE_ENV: 'preview', VERCEL_ENV: 'production' }), 'preview');
});

test('SE-04 a typo throws and names the two allowed values', () => {
  assert.throws(() => siteEnv({ SITE_ENV: 'prod' }), (e: Error) => /"production" or "preview"/.test(e.message));
});
