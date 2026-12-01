/**
 * `invite-editor`, `revoke-editor`, `restore-editor`: the shipped path to add, revoke and restore an editor.
 *
 * The rule itself lives in the core since `invite-colleague` D1 (`src/lib/studio/editors/editor-access.ts`), shared with
 * the Studio pane; this file maps its refusal codes to the CLI's exit codes and messages.
 *
 * Before this, `inviteEditor` and `revokeEditorAccess` (`src/lib/studio/editors/operations.ts`) had no caller, and a
 * revoked status came only from a hand edit of `editors.json`. These are pure list transforms; the CLI runs them
 * inside `EditorStore.mutate`, which re-reads and retries on a conflict.
 *
 * - invite: a new editor in the `invited` status with a one-use invitation (the hash and expiry `meghivo.ts` redeems,
 *   the same shape `first-admin --invite` writes). An address that is already invited gets a re-issued invitation, so
 *   the old link stops working. An active or revoked address is refused (exit 4): restore is its own command.
 * - revoke: the status `revoked`, `tokenVersion` stepped (every session and token ends), live keys stamped
 *   `revokedAt`, an open invitation dropped. The record stays, for the audit trail (operations.ts 7.7). The last
 *   active admin is refused, so a site never locks itself out.
 * - restore: a revoked editor becomes `invited` again with a fresh invitation; the old password hash is cleared and
 *   `tokenVersion` stepped, so nothing from before the revocation signs in. The person sets a new password through
 *   the link.
 */
import { AdminError, EXIT } from './exit.mjs';
import { msg } from './messages.mjs';
import {
  DEFAULT_ROLE,
  EditorAccessError,
  ROLES,
  inviteInList as coreInvite,
  restoreInList as coreRestore,
  revokeInList as coreRevoke,
} from '../../src/lib/studio/editors/editor-access.ts';

export { DEFAULT_ROLE, ROLES };

/** The CLI message key of each core refusal code. */
const MESSAGE_KEY = { editor_exists: 'editorExists', last_active_admin: 'lastActiveAdmin', editor_not_revoked: 'editorNotRevoked' };

/** Runs a core transform; a core refusal becomes the CLI's `AdminError` (exit 4) with its message. */
function asAdmin(run) {
  try {
    return run();
  } catch (e) {
    if (e instanceof EditorAccessError) throw new AdminError(EXIT.REFUSED, msg(MESSAGE_KEY[e.code], { id: e.editorId }));
    throw e;
  }
}

/** The role from `--role`, the default when empty; a refusal (exit 2) for any other value. */
export function roleOrRefuse(value) {
  const v = String(value ?? '').trim();
  if (v === '') return DEFAULT_ROLE;
  if (!ROLES.includes(v)) throw new AdminError(EXIT.USAGE, msg('roleInvalid', { roles: ROLES.join(', ') }));
  return v;
}

/** Adds an invited editor or re-issues an invited one's invitation. Returns `{list, editor, reissued}`. */
export const inviteInList = (list, input) => asAdmin(() => coreInvite(list, input));

/** Revokes an editor's access. Returns `{list, editor, already}`. */
export const revokeInList = (list, email, now) => asAdmin(() => coreRevoke(list, email, now));

/** Restores a revoked editor as invited, with a fresh invitation. Returns `{list, editor}`. */
export const restoreInList = (list, email, invite) => asAdmin(() => coreRestore(list, email, invite));
