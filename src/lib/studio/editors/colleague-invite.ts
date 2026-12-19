/**
 * INVITING A COLLEAGUE FROM THE STUDIO PANE (`invite-colleague` D2–D5, D7).
 *
 * The pane's server actions are thin wrappers around these; kept free of Next so the security claims are measured
 * without it:
 * - only a HUMAN subject with `editors.manage` acts (a machine subject is refused even with an admin's token);
 * - the raw token leaves only inside the returned link, shown once to that admin; the store keeps the hash and the
 *   expiry, the audit and the log carry the editor id, never the e-mail, the token or the hash;
 * - a re-issue gives a new hash, so the old link stops redeeming;
 * - the last active admin cannot be revoked;
 * - no admin link is made here (security review H-1): in Cowork the person's Claude drives this pane with the person's
 *   session, so a "human" request may be the model's. An admin is added by the Studio's provider (`studio:admin`);
 * - every link, new or re-issued, needs the signed-in admin's own password (`invitation-step-up`, `invite-step-up.ts`).
 */
import { withAudit, type AuditContext } from '../audit/index.ts';
import { requireCapability } from '../authz.ts';
import type { Editor, EditorRole, Subject } from '../types.ts';
import { azonosCim } from './jelszo-allitas.ts';
import { EditorAccessError, inviteInList, isRole, revokeInList } from './editor-access.ts';
import { invitationLink, newInvitation, newInviteToken } from './invitation.ts';
import type { StepUp } from './invite-step-up.ts';
import type { EditorStore } from './store.ts';

/** At most this many invited editors per site, expired ones included (D2): bounds a runaway; the refusal names the way out. */
export const MAX_INVITED_EDITORS = 20;
export const MAX_NAME_LENGTH = 80;
export const MAX_EMAIL_LENGTH = 254;
/** The roles the pane may hand out; `admin` stays with the Studio's provider (H-1). */
export const PANE_ROLES: readonly EditorRole[] = ['szerkeszto', 'publikalo', 'olvaso'];

export type InviteErrorCode =
  | 'not_allowed'
  | 'invalid_name'
  | 'invalid_email'
  | 'invalid_role'
  | 'admin_not_from_pane'
  | 'editor_exists'
  | 'not_invited'
  | 'unknown_editor'
  | 'last_active_admin'
  | 'too_many_invitations'
  | 'wrong_password'
  | 'password_required';

export type InviteFailure = { readonly ok: false; readonly error: InviteErrorCode; readonly editorId?: string };

export type EditorSummary = {
  readonly id: string;
  readonly displayName: string;
  readonly email: string;
  readonly role: EditorRole;
  readonly status: Editor['status'];
  readonly invitationExpiresAt?: string;
  readonly invitationExpired?: boolean;
};

export type InviteSuccess = { readonly ok: true; readonly link: string; readonly expiresAt: string; readonly editor: EditorSummary; readonly reissued: boolean };

export type InviteDeps = {
  readonly editors: EditorStore;
  readonly subject: Subject;
  readonly audit: AuditContext;
  /** The Studio's own origin the link is built on (`linkOrigin`), never a raw request header. */
  readonly origin: string;
  readonly now?: () => Date;
  readonly newId?: () => string;
  readonly newToken?: () => string;
  /**
   * The step-up check (`invitation-step-up` D1): the signed-in admin's own password before a link is made. Missing on a
   * caller that makes a link is a wiring defect, and the call throws rather than make a link unchecked (principle 2).
   */
  readonly stepUp?: StepUp;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What a reader may see of an editor (D5): never the hashes, the keys or the token version. */
export function editorSummary(e: Editor, now: Date): EditorSummary {
  const base = { id: e.id, displayName: e.displayName, email: e.email, role: e.role, status: e.status };
  if (e.status !== 'invited' || e.invite === undefined) return base;
  return { ...base, invitationExpiresAt: e.invite.expiresAt, invitationExpired: Date.parse(e.invite.expiresAt) <= now.getTime() };
}

/** Human subject with `editors.manage`, else `not_allowed` (D2). */
function allowed(subject: Subject): boolean {
  if (subject.origin !== 'human') return false;
  try {
    requireCapability(subject, 'editors.manage');
    return true;
  } catch {
    return false;
  }
}

/** Every invited record counts, an expired one too (D2): the way out is the pane's „Visszavonás…”. */
const openInvitations = (list: readonly Editor[]): number => list.filter((e) => e.status === 'invited').length;

function failure(error: InviteErrorCode, editorId?: string): InviteFailure {
  return editorId === undefined ? { ok: false, error } : { ok: false, error, editorId };
}

/** A refusal thrown out of the store transform, so nothing is committed and the audit records the attempt as failed. */
class InviteRefusal extends Error {
  readonly failure: InviteFailure;
  constructor(f: InviteFailure) {
    super(`[studio/editors] refused: ${f.error}`);
    this.name = 'InviteRefusal';
    this.failure = f;
  }
}

const refuse = (error: InviteErrorCode, editorId?: string): never => {
  throw new InviteRefusal(failure(error, editorId));
};

/**
 * The link's origin (D3): the configured public origin, else the request host only when it is one of the site's own
 * hosts, else the site URL. A forged host header never lands in a link. A configured value that is not a bare http(s)
 * origin stops the action (principle 2), as the magic link's pin does: a broken link would be sent on silently.
 */
export function linkOrigin(input: {
  configured?: string;
  requestHost?: string | null;
  ownHosts: readonly string[];
  siteUrl: string;
  /** A loopback request host counts as ours only off production (a dev server); review L-2. */
  allowLoopback?: boolean;
}): string {
  const configured = input.configured?.trim();
  if (configured) {
    const origin = bareOrigin(configured);
    if (origin === null) throw new Error('[studio/editors] STUDIO_PUBLIC_ORIGIN is not a bare http(s) origin — fix it like this: https://<studio-host>');
    return origin;
  }
  const host = input.requestHost?.trim().toLowerCase();
  // `sajatHostok()` gives bare host names; a dev server's host carries a port, and a loopback host is always ours.
  const bare = host?.replace(/:\d{1,5}$/, '');
  const loopback = input.allowLoopback === true && bare !== undefined && /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(bare);
  if (host && bare && (loopback || input.ownHosts.map((h) => h.toLowerCase()).includes(bare))) {
    // Plain http only on a loopback host (a dev server); every real host is https.
    return `${/^(localhost|127\.|\[::1\])/.test(host) ? 'http' : 'https'}://${host}`;
  }
  return input.siteUrl.replace(/\/+$/, '');
}

/** A bare http(s) origin (`https://host[:port]`), else null: no path, query, fragment or credentials. */
export function bareOrigin(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '')) return null;
  return u.origin;
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/**
 * Invites a colleague from the pane's form. An address that is already invited gets a new link with the name and the
 * role the admin has just entered (the form is the correction), audited as a re-issue of that record. The token leaves
 * only in `link`.
 */
export async function inviteColleague(
  deps: InviteDeps,
  input: { readonly displayName: string; readonly email: string; readonly role: string; readonly password?: string },
): Promise<InviteSuccess | InviteFailure> {
  if (!allowed(deps.subject)) return failure('not_allowed');
  const displayName = text(input.displayName).trim();
  const email = text(input.email).trim();
  const role = text(input.role);
  if (displayName === '' || [...displayName].length > MAX_NAME_LENGTH || /[\r\n]/.test(displayName)) return failure('invalid_name');
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL.test(email)) return failure('invalid_email');
  if (!isRole(role)) return failure('invalid_role');
  if (!PANE_ROLES.includes(role)) return failure('admin_not_from_pane');
  // Resolved before the audit opens, so a re-invite is recorded as `editor.invite-reissue` on the record it changes.
  const invited = (await deps.editors.list()).find((e) => e.status === 'invited' && azonosCim(e.email, email));
  return issue(deps, { email, displayName, role, reissueOf: invited?.id ?? null, fromForm: true, password: input.password });
}

/** A new link for an invited colleague (D3): the old link stops redeeming. */
export async function reissueInvitation(deps: InviteDeps, input: { readonly editorId: string; readonly password?: string }): Promise<InviteSuccess | InviteFailure> {
  if (!allowed(deps.subject)) return failure('not_allowed');
  const current = (await deps.editors.list()).find((e) => e.id === text(input.editorId));
  if (current === undefined) return failure('unknown_editor');
  if (current.status !== 'invited') return failure('not_invited', current.id);
  if (!PANE_ROLES.includes(current.role)) return failure('admin_not_from_pane', current.id);
  return issue(deps, { email: current.email, displayName: current.displayName, role: current.role, reissueOf: current.id, fromForm: false, password: input.password });
}

async function issue(
  deps: InviteDeps,
  input: { email: string; displayName: string; role: EditorRole; reissueOf: string | null; fromForm: boolean; password: unknown },
): Promise<InviteSuccess | InviteFailure> {
  const stepUp = deps.stepUp;
  if (stepUp === undefined) throw new Error('[studio/editors] no step-up check is wired: no link is made unchecked');
  const now = deps.now?.() ?? new Date();
  const id = deps.newId?.() ?? globalThis.crypto.randomUUID();
  const { token, invite } = newInvitation(now, deps.newToken ?? newInviteToken);
  const action = input.reissueOf === null ? 'editor.invite' : 'editor.invite-reissue';
  let done: { editor: Editor; reissued: boolean } | undefined;
  try {
    await withAudit(deps.subject, { action, resource: `editor/${input.reissueOf ?? id}` }, deps.audit, async () => {
      // Inside the audit (D3): a refused step-up is recorded as a failed attempt, the code only, never the password.
      const step = await stepUp(input.password);
      if (step !== 'ok') refuse(step, input.reissueOf ?? undefined);
      return deps.editors.mutate(`studio: ${action}`, (list) => {
        const existing = list.find((e) => azonosCim(e.email, input.email));
        // The transform re-checks what was resolved before it (a conflict retry runs it again): a re-issue must still
        // find the same invited record, and a new invitation must still find no record with that address.
        if (input.reissueOf !== null && existing?.id !== input.reissueOf) {
          refuse(input.fromForm && existing !== undefined ? 'editor_exists' : 'unknown_editor', existing?.id);
        }
        if (input.reissueOf === null && existing !== undefined) refuse('editor_exists', existing.id);
        if (existing === undefined && openInvitations(list) >= MAX_INVITED_EDITORS) refuse('too_many_invitations');
        // A plain „Új link” keeps the stored role, so it must not be an admin's (H-1), checked on what is committed.
        if (!input.fromForm && existing !== undefined && !PANE_ROLES.includes(existing.role)) refuse('admin_not_from_pane', existing.id);
        try {
          const r = inviteInList(list, { email: input.email, displayName: input.displayName, role: input.role, id, invite });
          if (!(input.fromForm && r.reissued)) {
            done = { editor: r.editor, reissued: r.reissued };
            return r.list;
          }
          // The pane's door only: the form's name and role replace the stored ones (the CLI rule keeps them).
          const editor: Editor = { ...r.editor, displayName: input.displayName, role: input.role };
          done = { editor, reissued: true };
          return r.list.map((e) => (e.id === editor.id ? editor : e));
        } catch (e) {
          if (e instanceof EditorAccessError) return refuse(input.fromForm ? 'editor_exists' : 'not_invited', e.editorId);
          throw e;
        }
      });
    });
  } catch (e) {
    if (e instanceof InviteRefusal) {
      console.info(`[studio/editors] ${action} refused: ${e.failure.error} editor=${e.failure.editorId ?? '-'}`);
      return e.failure;
    }
    console.warn(`[studio/editors] WARNING ${action} failed: ${e instanceof Error ? e.name : 'unknown'}`);
    throw e;
  }
  if (done === undefined) throw new Error('[studio/editors] the invitation transform did not run');
  console.info(`[studio/editors] ${action} editor=${done.editor.id} reissued=${done.reissued}`);
  return { ok: true, link: invitationLink(deps.origin, token), expiresAt: invite.expiresAt, editor: editorSummary(done.editor, now), reissued: done.reissued };
}

/** Revokes a colleague's access (D4); the last active admin is refused. */
export async function revokeColleague(
  deps: InviteDeps,
  input: { readonly editorId: string },
): Promise<{ readonly ok: true; readonly editor: EditorSummary; readonly already: boolean } | InviteFailure> {
  if (!allowed(deps.subject)) return failure('not_allowed');
  const now = deps.now?.() ?? new Date();
  // Resolved before the audit opens, so the audit and the log name only a record that exists (D7), never a raw argument.
  const known = (await deps.editors.list()).find((e) => e.id === text(input.editorId));
  if (known === undefined) return failure('unknown_editor');
  if (known.status === 'revoked') return { ok: true, editor: editorSummary(known, now), already: true };
  let done: { editor: Editor; already: boolean } | undefined;
  try {
    await withAudit(deps.subject, { action: 'editor.revoke', resource: `editor/${known.id}` }, deps.audit, () =>
      deps.editors.mutate('studio: editor.revoke', (list) => {
        const current = list.find((e) => e.id === known.id);
        if (current === undefined) return refuse('unknown_editor');
        try {
          const r = revokeInList(list, current.email, now);
          done = { editor: r.editor ?? current, already: r.already };
          return r.list;
        } catch (e) {
          if (e instanceof EditorAccessError) return refuse('last_active_admin', current.id);
          throw e;
        }
      }),
    );
  } catch (e) {
    if (e instanceof InviteRefusal) {
      console.info(`[studio/editors] editor.revoke refused: ${e.failure.error} editor=${e.failure.editorId ?? known.id}`);
      return e.failure;
    }
    console.warn(`[studio/editors] WARNING editor.revoke failed: ${e instanceof Error ? e.name : 'unknown'}`);
    throw e;
  }
  if (done === undefined) throw new Error('[studio/editors] the revoke transform did not run');
  console.info(`[studio/editors] editor.revoke editor=${done.editor.id} already=${done.already}`);
  return { ok: true, editor: editorSummary(done.editor, now), already: done.already };
}

/**
 * The read tool's list (D5): an admin only, the pane's door; a connector subject of an admin holds `editors.manage`.
 * Throws `MissingCapabilityError` otherwise, which the tool runner turns into a named refusal.
 */
export async function listEditorsFor(subject: Subject, editors: EditorStore, now: Date = new Date()): Promise<EditorSummary[]> {
  requireCapability(subject, 'editors.manage');
  return listEditors(editors, now);
}

/**
 * The `studio_list_editors` answer (D5), kept here so the gate is tested where the route calls it: an admin only
 * (`listEditorsFor`), the closed summary fields, and the next step. Throws `MissingCapabilityError` for any other role.
 */
export async function listEditorsAnswer(
  subject: Subject,
  editors: EditorStore,
  nextStep: string,
  now: Date = new Date(),
): Promise<{ readonly ok: true; readonly editors: EditorSummary[]; readonly nextStep: string }> {
  return { ok: true, editors: await listEditorsFor(subject, editors, now), nextStep };
}

/** The editor list for the pane (D5); the caller has checked who may see it. */
export async function listEditors(editors: EditorStore, now: Date = new Date()): Promise<EditorSummary[]> {
  return (await editors.list()).map((e) => editorSummary(e, now));
}

/**
 * The display names of the GIVEN editor ids, for a person who may not list the editors (the page history's "last edited
 * by" column, `studio-ui-gaps` D3). Only the asked ids come back, only their display name (no e-mail, role, status or
 * the other editors), and an unknown id is absent: the caller shows "not recorded" for it, never an invented name.
 */
export async function editorDisplayNames(editors: EditorStore, ids: readonly string[]): Promise<Map<string, string>> {
  const wanted = new Set(ids);
  const out = new Map<string, string>();
  if (wanted.size === 0) return out;
  for (const e of await editors.list()) {
    if (wanted.has(e.id)) out.set(e.id, e.displayName);
  }
  return out;
}
