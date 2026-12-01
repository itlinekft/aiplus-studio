import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Editor } from '../types.ts';
import { EditorAccessError, inviteInList, isRole, restoreInList, revokeInList } from './editor-access.ts';

const NOW = new Date('2026-11-27T10:00:00.000Z');
const INV = { hash: 'a'.repeat(64), expiresAt: '2026-12-04T10:00:00.000Z' };
const INV2 = { hash: 'b'.repeat(64), expiresAt: '2026-12-05T10:00:00.000Z' };

const editor = (over: Partial<Editor>): Editor => ({ id: 'e1', kind: 'human', email: 'a@pelda.hu', displayName: 'A', role: 'admin', status: 'active', tokenVersion: 1, secrets: [], ...over });

const code = (run: () => unknown): string | undefined => {
  try {
    run();
  } catch (e) {
    return e instanceof EditorAccessError ? e.code : 'other';
  }
  return undefined;
};

test('invite adds an invited editor with the invitation', () => {
  const r = inviteInList([editor({})], { email: ' Anna@Pelda.hu ', displayName: ' Anna ', role: 'szerkeszto', id: 'e2', invite: INV });
  assert.equal(r.reissued, false);
  assert.deepEqual(r.editor, { id: 'e2', kind: 'human', email: 'Anna@Pelda.hu', displayName: 'Anna', role: 'szerkeszto', status: 'invited', tokenVersion: 1, secrets: [], invite: INV });
  assert.equal(r.list.length, 2);
});

test('inviting an invited address again re-issues: the old hash is gone', () => {
  const first = inviteInList([], { email: 'anna@pelda.hu', displayName: 'Anna', role: 'szerkeszto', id: 'e2', invite: INV });
  const again = inviteInList(first.list, { email: 'ANNA@pelda.hu', displayName: 'X', role: 'admin', id: 'e3', invite: INV2 });
  assert.equal(again.reissued, true);
  assert.equal(again.list.length, 1);
  assert.deepEqual(again.editor.invite, INV2);
  assert.equal(again.editor.role, 'szerkeszto', 'a re-issue changed the role');
});

test('an active or revoked address is refused by code', () => {
  assert.equal(code(() => inviteInList([editor({})], { email: 'a@pelda.hu', displayName: 'A', role: 'admin', id: 'x', invite: INV })), 'editor_exists');
  assert.equal(code(() => inviteInList([editor({ status: 'revoked' })], { email: 'a@pelda.hu', displayName: 'A', role: 'admin', id: 'x', invite: INV })), 'editor_exists');
});

test('revoke steps the token version, stamps keys, drops the invitation; the last active admin stays', () => {
  const list = [editor({}), editor({ id: 'e2', email: 'b@pelda.hu', role: 'szerkeszto', status: 'invited', invite: INV, secrets: [{ id: 'k1', hash: 'h', createdAt: 'c', expiresAt: 'x' } as never] })];
  const r = revokeInList(list, 'B@pelda.hu', NOW);
  assert.equal(r.editor?.status, 'revoked');
  assert.equal(r.editor?.tokenVersion, 2);
  assert.equal(r.editor && 'invite' in r.editor, false);
  assert.equal((r.editor?.secrets[0] as { revokedAt?: string }).revokedAt, NOW.toISOString());
  assert.equal(code(() => revokeInList(list, 'a@pelda.hu', NOW)), 'last_active_admin');
  assert.equal(revokeInList(r.list, 'b@pelda.hu', NOW).already, true);
  assert.equal(revokeInList(list, 'nincs@pelda.hu', NOW).editor, undefined);
});

test('restore makes a revoked editor invited again, without the old password', () => {
  const r = restoreInList([editor({ status: 'revoked', tokenVersion: 3, passwordHash: 'x', passwordSetAt: 'y' })], 'a@pelda.hu', INV);
  assert.equal(r.editor?.status, 'invited');
  assert.equal(r.editor?.tokenVersion, 4);
  assert.equal(r.editor?.passwordHash, null);
  assert.equal(code(() => restoreInList([editor({})], 'a@pelda.hu', INV)), 'editor_not_revoked');
});

test('isRole accepts the four stored role names only', () => {
  assert.equal(isRole('szerkeszto'), true);
  assert.equal(isRole('owner'), false);
  assert.equal(isRole(undefined), false);
});
