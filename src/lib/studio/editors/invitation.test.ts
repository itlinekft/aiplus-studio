import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { meghivoHash, meghivotKeres } from '../meghivo.ts';
import type { Editor } from '../types.ts';
import { INVITE_DAYS, INVITE_PATH, invitationLink, newInvitation, newInviteToken } from './invitation.ts';

const NOW = new Date('2026-11-27T10:00:00.000Z');

test('a new invitation stores only the hash and a 7-day expiry, and the token redeems against it', () => {
  const { token, invite } = newInvitation(NOW);
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(invite.hash, meghivoHash(token));
  assert.notEqual(invite.hash, token);
  assert.equal(invite.expiresAt, '2026-12-04T10:00:00.000Z');
  assert.equal(JSON.stringify(invite).includes(token), false, 'the token leaked into the stored invitation');
  const editor: Editor = { id: 'e1', kind: 'human', email: 'a@pelda.hu', displayName: 'A', role: 'szerkeszto', status: 'invited', tokenVersion: 1, secrets: [], invite };
  assert.equal(meghivotKeres([editor], token, NOW).ok, true);
});

test('two invitations differ', () => {
  assert.notEqual(newInviteToken(), newInviteToken());
});

test('the link sits on the given origin, without a doubled slash', () => {
  assert.equal(invitationLink('https://studio.pelda.hu/', 'abc'), 'https://studio.pelda.hu/studio/meghivo/?token=abc');
});

const PROVISIONER_STEP = new URL('../../../../services/provisioner/src/lepesek/elso-admin.ts', import.meta.url);

// The provisioner lives only in the source repo: a tenant tree and the studio-core extract do not carry it.
test('the provisioner keeps the same days and path (it cannot import the core)', { skip: !existsSync(PROVISIONER_STEP) && 'services/provisioner/ is absent: the provisioner is not shipped in this tree' }, () => {
  const src = readFileSync(PROVISIONER_STEP, 'utf8');
  assert.match(src, new RegExp(`MEGHIVO_NAP = ${INVITE_DAYS};`));
  assert.ok(src.includes(`MEGHIVO_UT = '${INVITE_PATH}';`));
});
