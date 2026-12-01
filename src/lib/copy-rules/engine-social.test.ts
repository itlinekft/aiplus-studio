import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkSocial, selftest, socialProfil, type Spec } from './engine.ts';

// SELFTEST — `social-drafts` D5: the social profile of the copy rules.

test('CRS-01 the tenant rules run their own test cases, the social ones included', () => {
  const r = selftest();
  assert.equal(r.ok, true, r.hibak.join('\n'));
  assert.ok(r.n > 0);
});

test('CRS-02 a banned claim in a post is a hit with the rule id and the matched words', () => {
  const h = checkSocial('Nálunk minden GDPR-megfelelő, kérj ajánlatot!');
  assert.deepEqual(h.map((x) => x.id), ['A1']);
  assert.match(h[0]!.msg, /gdpr-megfelelő/);
  assert.deepEqual(checkSocial('Új bejegyzés a blogon a konyhabútorokról.'), []);
});

test('CRS-03 a tenant whose rules predate the social profile is checked against its web rules (the protected reading)', () => {
  const regi: Spec = { version: 1, lists: {}, rules: [{ id: 'A1', what: 'x', profiles: ['web'], kind: 'substrings', list: 'L' }], tests: [] };
  assert.equal(socialProfil(regi), 'web');
  const uj: Spec = { ...regi, rules: [{ ...regi.rules[0]!, profiles: ['web', 'social'] }] };
  assert.equal(socialProfil(uj), 'social');
});
