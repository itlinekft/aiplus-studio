/**
 * THE INVITATION — token, stored hash, expiry and link (`invite-colleague` D1, D3). One source for the operator CLI
 * (`scripts/studio-admin/invite.mjs` imports these) and the Studio pane. The provisioner keeps its own copy
 * (`services/provisioner/src/lepesek/elso-admin.ts`), which core code cannot import; the values must stay equal.
 *
 * The raw token leaves this module only inside the link handed to the person; only the sha256 (`meghivoHash`) and the
 * expiry are stored, and `meghivo.ts` redeems it once before the expiry.
 */
import { randomBytes } from 'node:crypto';

import type { EditorInvite } from '../types.ts';
import { meghivoHash } from '../meghivo.ts';

export const INVITE_TOKEN_BYTES = 32;
export const INVITE_DAYS = 7;
export const INVITE_PATH = '/studio/meghivo/';

export const newInviteToken = (): string => randomBytes(INVITE_TOKEN_BYTES).toString('base64url');

/** A fresh invitation: the raw token (for the link only) and what the store keeps. */
export function newInvitation(now: Date, newToken: () => string = newInviteToken): { token: string; invite: EditorInvite } {
  const token = newToken();
  return { token, invite: { hash: meghivoHash(token), expiresAt: new Date(now.getTime() + INVITE_DAYS * 86_400_000).toISOString() } };
}

/** The invitation link on the Studio's own origin (`https://studio.pelda.hu`, no trailing slash). */
export function invitationLink(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, '')}${INVITE_PATH}?token=${token}`;
}
