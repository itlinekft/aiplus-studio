/**
 * `first-admin --invite`: the core-side writer of an invited first admin (studio-self-host-setup design D3, C2.2).
 *
 * The same invitation as the provisioner's `lepesek/elso-admin.ts` (which core code cannot import): a token of 32
 * random bytes in base64url, its sha256 (`meghivo.ts`'s `meghivoHash`) and an expiry 7 days out in the store, the
 * one-use redemption done by the Studio (`studio/meghivo/actions.ts`). The raw token leaves this module only inside
 * the link the CLI hands to the browser opener; it is never printed or written.
 *
 * - An empty store (no `editors.json`): one invited admin, by a conditional first write.
 * - A list of exactly one editor, an invited admin, and no active one: the invitation is re-issued (new hash and
 *   expiry, a conditional write), so the old link stops working. The e-mail must be that admin's.
 * - Any other list is refused (exit 4), as `first-admin` refuses today.
 */
import { randomUUID } from 'node:crypto';

import { ContentStoreConflictError } from '../../src/lib/content-store/contract.ts';
import { EDITORS_KEY } from '../../src/lib/studio/content-scope.ts';
import { parseEditorsDoc, serializeEditorsDoc } from '../../src/lib/studio/editors/store.ts';
import { azonosCim } from '../../src/lib/studio/editors/jelszo-allitas.ts';
import { meghivoHash } from '../../src/lib/studio/meghivo.ts';
import { AdminError, EXIT } from './exit.mjs';
import { headOrRefuse } from './head.mjs';
import { msg } from './messages.mjs';

// The constants live in the core since `invite-colleague` D1 (shared with the Studio pane); the provisioner's
// `src/lepesek/elso-admin.ts` keeps an equal copy, since core code cannot import it.
import { INVITE_DAYS, INVITE_PATH, INVITE_TOKEN_BYTES, invitationLink, newInviteToken } from '../../src/lib/studio/editors/invitation.ts';

export { INVITE_DAYS, INVITE_PATH, INVITE_TOKEN_BYTES, newInviteToken };

const HOST = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+(:\d{1,5})?$/;

/** The Studio host as given (`studio.pelda.hu`), lower-cased, or null when it is not a bare host name. */
export function studioHostOrNull(value) {
  const h = String(value ?? '').trim().toLowerCase();
  return HOST.test(h) ? h : null;
}

/** The invitation link. Only the opener gets it. */
export function inviteLink(studioHost, token) {
  return invitationLink(`https://${studioHost}`, token);
}

function invitedAdmin({ id, email, displayName, hash, expiresAt }) {
  return { id, kind: 'human', email, displayName, role: 'admin', status: 'invited', tokenVersion: 1, secrets: [], invite: { hash, expiresAt } };
}

/** Whether `list` is the one shape a re-issue serves: exactly one editor, an invited admin. */
export function reissuable(list) {
  return list.length === 1 && list[0].status === 'invited' && list[0].role === 'admin' && list[0].kind === 'human';
}

/**
 * Writes or re-issues the first admin's invitation. Returns `{id, token, expiresAt, reissued, email, displayName}`;
 * the caller builds the link from `token` and hands it to the opener only.
 */
export async function inviteFirstAdmin(store, { email, displayName, now = new Date(), newId = randomUUID, newToken = newInviteToken, branch }) {
  const head = await headOrRefuse(store, branch);
  const existing = await store.read(EDITORS_KEY);
  const token = newToken();
  const hash = meghivoHash(token);
  const expiresAt = new Date(now.getTime() + INVITE_DAYS * 86_400_000).toISOString();
  let doc;
  let reissued = false;
  let editor;
  if (existing === null) {
    editor = invitedAdmin({ id: newId(), email: email.trim(), displayName: displayName.trim(), hash, expiresAt });
    doc = { schema: 1, editors: [editor] };
  } else {
    const current = parseEditorsDoc(existing.bytes);
    if (!reissuable(current.editors)) throw new AdminError(EXIT.REFUSED, msg('editorsExist'));
    if (!azonosCim(current.editors[0].email, email)) throw new AdminError(EXIT.REFUSED, msg('inviteOtherEditor'));
    editor = { ...current.editors[0], invite: { hash, expiresAt } };
    doc = { ...current, editors: [editor] };
    reissued = true;
  }
  try {
    await store.commit([{ op: 'put', path: EDITORS_KEY, bytes: serializeEditorsDoc(doc) }], {
      message: `studio:admin — first-admin ${reissued ? 'invitation re-issued' : 'invited'}: ${editor.id}, expires ${expiresAt}`,
      expectedVersion: head,
    });
  } catch (e) {
    if (e instanceof ContentStoreConflictError) throw new AdminError(EXIT.REFUSED, msg('editorsExist'));
    throw e;
  }
  return { id: editor.id, token, expiresAt, reissued, email: editor.email, displayName: editor.displayName };
}
