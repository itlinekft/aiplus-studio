import assert from 'node:assert/strict';
import { test } from 'node:test';

import { siteUrlFeloldas } from './site-url.ts';

// hosted-tenants D29 / 6.3a — a verified own domain becomes canonical through STUDIO_SITE_URL.

const ALAP = 'https://proba.hoszt.example';

test('SU-01 no override: the identity URL', () => {
  assert.equal(siteUrlFeloldas({}, ALAP), ALAP);
  assert.equal(siteUrlFeloldas({ STUDIO_SITE_URL: '' }, ALAP), ALAP);
  assert.equal(siteUrlFeloldas({ STUDIO_SITE_URL: '   ' }, ALAP), ALAP);
});

test('SU-02 a valid override wins', () => {
  assert.equal(siteUrlFeloldas({ STUDIO_SITE_URL: 'https://pelda.hu' }, ALAP), 'https://pelda.hu');
  assert.equal(siteUrlFeloldas({ STUDIO_SITE_URL: 'https://www.kovacs-muhely.hu' }, ALAP), 'https://www.kovacs-muhely.hu');
});

test('SU-03 a malformed override fails loudly, naming the value', () => {
  for (const rossz of ['https://pelda.hu/', 'http://pelda.hu', 'https://pelda.hu/x', 'https://Pelda.hu', 'https://pelda.hu:8443', 'https://localhost', 'pelda.hu', 'https://-pelda.hu']) {
    assert.throws(() => siteUrlFeloldas({ STUDIO_SITE_URL: rossz }, ALAP), new RegExp(`STUDIO_SITE_URL.*${JSON.stringify(rossz).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}`), rossz);
  }
});
