import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CIKK_NYELV } from './cikk-nyelv.ts';
import { cikkKeret } from '../../tenant/cikk-keret.ts';
import { defaultLocale } from '../../tenant/nyelvek.ts';

// SELFTEST — `hosted-tenants` 1.7 (D16): a cikk nyelve a bérlő cikk-keretéből, hiányában az alapnyelv.

test('CIKKNYELV a cikk-keret `nyelv` mezője nyer; hiányában a bérlő alapnyelve', () => {
  const kimondott = (cikkKeret as { nyelv?: string }).nyelv;
  assert.equal(CIKK_NYELV, kimondott ?? defaultLocale);
});

test('CIKKNYELV a mag által támogatott nyelv', () => {
  assert.ok((['hu', 'en'] as const).includes(CIKK_NYELV), CIKK_NYELV);
});
