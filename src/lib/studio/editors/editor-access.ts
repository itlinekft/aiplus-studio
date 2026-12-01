/**
 * EDITOR ACCESS — the one rule for adding, re-inviting, revoking and restoring an editor (`invite-colleague` D1).
 *
 * Pure list transforms, run inside `EditorStore.mutate` (which re-reads and retries on a conflict). Both doors use
 * them: the operator CLI (`scripts/studio-admin/editor-access.mjs`, a wrapper that maps the refusal codes to its exit
 * codes) and the Studio pane's server actions.
 *
 * - invite: a new editor in the `invited` status with a one-use invitation (the hash and expiry `meghivo.ts` redeems).
 *   An address that is already invited gets a re-issued invitation, so the old link stops working. An active or
 *   revoked address is refused (`editor_exists`): restore is its own operation.
 * - revoke: the status `revoked`, `tokenVersion` stepped (every session and token ends), live keys stamped
 *   `revokedAt`, an open invitation dropped. The record stays, for the audit trail (operations.ts 7.7). The last active
 *   admin is refused (`last_active_admin`), so a site never locks itself out.
 * - restore: a revoked editor becomes `invited` again with a fresh invitation; the old password hash is cleared and
 *   `tokenVersion` stepped, so nothing from before the revocation signs in.
 */
import type { Editor, EditorInvite, EditorRole } from '../types.ts';
import { can } from '../authz.ts';
import { azonosCim } from './jelszo-allitas.ts';

/** The roles an invitation may carry (`EditorRole`, the stored names kept verbatim). */
export const ROLES: readonly EditorRole[] = Object.freeze(['admin', 'publikalo', 'szerkeszto', 'olvaso']);
export const DEFAULT_ROLE: EditorRole = 'szerkeszto';

export type EditorAccessCode = 'editor_exists' | 'last_active_admin' | 'editor_not_revoked';

export class EditorAccessError extends Error {
  readonly code: EditorAccessCode;
  readonly editorId: string;
  constructor(code: EditorAccessCode, editorId: string) {
    super(`[studio/editors] ${code}: ${editorId}`);
    this.name = 'EditorAccessError';
    this.code = code;
    this.editorId = editorId;
  }
}

export function isRole(value: unknown): value is EditorRole {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

const findByEmail = (list: readonly Editor[], email: string): Editor | undefined => list.find((e) => azonosCim(e.email, email));

export type InviteInput = {
  readonly email: string;
  readonly displayName: string;
  readonly role: EditorRole;
  readonly id: string;
  readonly invite: EditorInvite;
};

/** Adds an invited editor or re-issues an invited one's invitation. */
export function inviteInList(list: readonly Editor[], input: InviteInput): { list: Editor[]; editor: Editor; reissued: boolean } {
  const current = findByEmail(list, input.email);
  if (current !== undefined) {
    if (current.status !== 'invited') throw new EditorAccessError('editor_exists', current.id);
    const editor: Editor = { ...current, invite: input.invite };
    return { list: list.map((e) => (e.id === current.id ? editor : e)), editor, reissued: true };
  }
  const editor: Editor = {
    id: input.id,
    kind: 'human',
    email: input.email.trim(),
    displayName: input.displayName.trim(),
    role: input.role,
    status: 'invited',
    tokenVersion: 1,
    secrets: [],
    invite: input.invite,
  };
  return { list: [...list, editor], editor, reissued: false };
}

/**
 * An active editor who can manage editors (an admin), through the one capability entry (`can`).
 */
const isActiveAdmin = (e: Editor): boolean => can({ editor: e, origin: 'human' }, 'editors.manage');

/** Revokes an editor's access; `already` when it was revoked before (no change), `editor` undefined when unknown. */
export function revokeInList(list: readonly Editor[], email: string, now: Date): { list: Editor[]; editor: Editor | undefined; already: boolean } {
  const current = findByEmail(list, email);
  if (current === undefined) return { list: list as Editor[], editor: undefined, already: false };
  if (current.status === 'revoked') return { list: list as Editor[], editor: current, already: true };
  if (isActiveAdmin(current) && list.filter(isActiveAdmin).length === 1) throw new EditorAccessError('last_active_admin', current.id);
  const stamp = now.toISOString();
  const { invite: _dropped, ...rest } = current;
  const editor: Editor = {
    ...rest,
    status: 'revoked',
    tokenVersion: current.tokenVersion + 1,
    secrets: current.secrets.map((s) => (s.revokedAt ? s : { ...s, revokedAt: stamp })),
  };
  return { list: list.map((e) => (e.id === current.id ? editor : e)), editor, already: false };
}

/** Restores a revoked editor as invited, with a fresh invitation; `editor` undefined when unknown. */
export function restoreInList(list: readonly Editor[], email: string, invite: EditorInvite): { list: Editor[]; editor: Editor | undefined } {
  const current = findByEmail(list, email);
  if (current === undefined) return { list: list as Editor[], editor: undefined };
  if (current.status !== 'revoked') throw new EditorAccessError('editor_not_revoked', current.id);
  const editor: Editor = { ...current, status: 'invited', tokenVersion: current.tokenVersion + 1, passwordHash: null, passwordSetAt: null, invite };
  return { list: list.map((e) => (e.id === current.id ? editor : e)), editor };
}
