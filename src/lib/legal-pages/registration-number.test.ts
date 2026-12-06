import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkRegistrationNumber, registrationNumberKind } from './registration-number.ts';

// The family kit's cégjegyzékszám vectors (aiplus-platform kit/hu-ids/vectors.json, kind `cegjegyzekszam`), all
// shape-only literals with an all-zero or invented serial: the copy must agree with the kit on every one.
const KIT_CASES: { id: string; input: string; valid: boolean; reason?: string }[] = [
  { id: 'cegjegyzekszam-valid', input: '01-09-000000', valid: true },
  { id: 'cegjegyzekszam-valid-prefix', input: 'Cg. 13-09-000000', valid: true },
  { id: 'cegjegyzekszam-court', input: '21-09-123456', valid: false, reason: 'court' },
  { id: 'cegjegyzekszam-form', input: '01-24-123456', valid: false, reason: 'form' },
  { id: 'cegjegyzekszam-format', input: '01-09-12345', valid: false, reason: 'format' },
];

for (const c of KIT_CASES) {
  test(`kit vector ${c.id}`, () => {
    const r = checkRegistrationNumber(c.input);
    assert.equal(r.valid, c.valid);
    if (!r.valid) assert.equal(r.reason, c.reason);
    else assert.equal(r.kind, 'company');
  });
}

test('a company number is stored in its dashed form, the prefix and separators dropped', () => {
  assert.deepEqual(checkRegistrationNumber('Cg.01 09 000000'), { valid: true, kind: 'company', normalized: '01-09-000000' });
  assert.deepEqual(checkRegistrationNumber('cg 20.23.000000'), { valid: true, kind: 'company', normalized: '20-23-000000' });
});

test('a sole trader number is 8 digits', () => {
  assert.deepEqual(checkRegistrationNumber('12345678'), { valid: true, kind: 'soleTrader', normalized: '12345678' });
  assert.deepEqual(checkRegistrationNumber('1234 5678'), { valid: true, kind: 'soleTrader', normalized: '12345678' });
  assert.equal(checkRegistrationNumber('1234567').valid, false);
  assert.equal(checkRegistrationNumber('123456789').valid, false);
});

test('court 00 and form 00 are refused; non-strings never throw', () => {
  assert.deepEqual(checkRegistrationNumber('00-09-000000'), { valid: false, reason: 'court' });
  assert.deepEqual(checkRegistrationNumber('01-00-000000'), { valid: false, reason: 'form' });
  for (const v of [null, undefined, 12345678, {}, [], 'x'.repeat(41), 'MINTA: 01-09-000000']) {
    assert.equal(checkRegistrationNumber(v).valid, false);
  }
});

test('the kind of a stored value', () => {
  assert.equal(registrationNumberKind('01-09-000000'), 'company');
  assert.equal(registrationNumberKind('12345678'), 'soleTrader');
  assert.equal(registrationNumberKind(null), null);
  assert.equal(registrationNumberKind(''), null);
  assert.equal(registrationNumberKind('abc'), null);
});
