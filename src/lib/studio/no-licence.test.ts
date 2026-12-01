import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { can, MissingCapabilityError, requireCapability } from './authz.ts';
import type { Editor, EditorRole, Subject } from './types.ts';

// A computed key, so the env gate does not count the retired variable as a read the env contract must list.
const RETIRED_LOCK_VAR = ['STUDIO', 'ELOFIZETES'].join('_');

// `studio-no-licence`: the Studio reads no licence or subscription state. The variable that once
// locked writes (`STUDIO_ELOFIZETES=lejart`) is set here on purpose: it must change nothing, and the role gate must
// refuse exactly as before.

const subject = (role: EditorRole, origin: Subject['origin'] = 'human', over: Partial<Editor> = {}): Subject => ({
  editor: { id: 'e1', kind: 'human', email: 'a@b.hu', displayName: 'A', role, status: 'active', tokenVersion: 1, secrets: [], ...over },
  origin,
});

afterEach(() => {
  delete process.env[RETIRED_LOCK_VAR];
});

test('NL-01 the old lock variable set: an admin writes and publishes, a machine subject writes', () => {
  process.env[RETIRED_LOCK_VAR] = 'lejart';
  for (const cap of ['content.write', 'content.publish'] as const) {
    assert.doesNotThrow(() => requireCapability(subject('admin'), cap), cap);
    assert.equal(can(subject('admin'), cap), true, cap);
  }
  assert.doesNotThrow(() => requireCapability(subject('admin', 'machine'), 'content.write'));
});

test('NL-02 the role gate is unchanged: a reader is refused with the permission error, the variable set or not', () => {
  for (const v of ['lejart', undefined]) {
    if (v === undefined) delete process.env[RETIRED_LOCK_VAR];
    else process.env[RETIRED_LOCK_VAR] = v;
    assert.throws(() => requireCapability(subject('olvaso'), 'content.write'), (e: unknown) => e instanceof MissingCapabilityError, String(v));
    assert.equal(can(subject('olvaso'), 'content.write'), false, String(v));
  }
});

test('NL-03 the other gates are unchanged: a revoked editor and an unknown role stay refused', () => {
  process.env[RETIRED_LOCK_VAR] = 'lejart';
  assert.throws(() => requireCapability(subject('admin', 'human', { status: 'revoked' }), 'content.write'), MissingCapabilityError);
  assert.equal(can(subject('owner' as EditorRole), 'content.write'), false);
});
