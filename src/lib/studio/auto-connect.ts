/**
 * THE TRUSTED-ISSUER SETTING — `studio-auto-connect` group 3, D4.
 *
 * Auto-connect (Claude's Enterprise Managed Auth for connectors) signs an active editor in from an identity assertion that
 * a Claude issuer signed. WHICH issuers the Studio trusts is this setting: `studio/auto-connect.json` in the content
 * store, `{enabled, issuers[], updatedAt, updatedBy}`.
 *
 * - Off by default: a missing document reads as off, so a site that never set it up trusts nobody.
 * - Written ONLY by an editor who holds `editors.manage` (the admin role; `can()`, never a role comparison). The content
 *   write path is denied this key (`content-scope.ts`), exactly as it is denied `editors.json`: a `content.write` holder
 *   that could write the trust anchor could trust an issuer of its choice.
 * - Every issuer must be a Claude issuer (`https://identity.anthropic.com/issuers/<id>`), at most five. A foreign host is
 *   refused here at write time AND on read (a hand-edited document with one fails closed).
 * - Turning it on needs a pinned origin (D11): the assertion's audience is compared with it, never with a request header.
 * - The write is a head compare-and-swap with a bounded retry, like the editor store's.
 *
 * ⚠ This module only holds the SETTING. Reading it to accept an assertion is the JWT bearer grant (group 4).
 */
import { z } from 'zod';

import { ContentStoreConflictError, type ContentStore, type ContentVersion } from '../content-store/contract.ts';
import { can } from './authz.ts';
import { mcpNext, mcpParam } from './mcp-copy.ts';
import type { Subject } from './types.ts';

/** The store key (D4). Denied to every other writer by `content-scope.ts`. */
export const AUTO_CONNECT_KEY = 'studio/auto-connect.json';
/** An organisation per entry; five is more than one Studio has ever needed. */
export const AUTO_CONNECT_MAX_ISSUERS = 5;

/** `https://identity.anthropic.com/issuers/<one segment of [A-Za-z0-9_-]>`, nothing before, after or inside it. */
const CLAUDE_ISSUER = /^https:\/\/identity\.anthropic\.com\/issuers\/[A-Za-z0-9_-]+$/;
export const isClaudeIssuer = (v: unknown): v is string => typeof v === 'string' && CLAUDE_ISSUER.test(v);

export type AutoConnectSetting = {
  readonly enabled: boolean;
  readonly issuers: readonly string[];
  readonly updatedAt: string | null;
  readonly updatedBy: string | null;
};

export const AUTO_CONNECT_OFF: AutoConnectSetting = { enabled: false, issuers: [], updatedAt: null, updatedBy: null };

export class AutoConnectInvalidError extends Error {
  constructor(reason: string) {
    super(`[studio] the auto-connect setting is invalid: ${reason}`);
    this.name = 'AutoConnectInvalidError';
  }
}

/** Validation stays in the reader: a document written around the writer (a git push) must not widen trust. */
export function parseAutoConnect(bytes: Uint8Array): AutoConnectSetting {
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new AutoConnectInvalidError('not valid JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new AutoConnectInvalidError('the root is not an object');
  const r = raw as Record<string, unknown>;
  if (typeof r.enabled !== 'boolean') throw new AutoConnectInvalidError('"enabled" is not a boolean');
  if (!Array.isArray(r.issuers)) throw new AutoConnectInvalidError('"issuers" is not a list');
  if (r.issuers.length > AUTO_CONNECT_MAX_ISSUERS) throw new AutoConnectInvalidError(`more than ${AUTO_CONNECT_MAX_ISSUERS} issuers`);
  const issuers: string[] = [];
  for (const i of r.issuers) {
    if (!isClaudeIssuer(i)) throw new AutoConnectInvalidError('an issuer is not a Claude issuer');
    if (issuers.includes(i)) throw new AutoConnectInvalidError('an issuer is listed twice');
    issuers.push(i);
  }
  for (const f of ['updatedAt', 'updatedBy'] as const) {
    if (r[f] !== null && typeof r[f] !== 'string') throw new AutoConnectInvalidError(`"${f}" is neither text nor null`);
  }
  return { enabled: r.enabled, issuers, updatedAt: r.updatedAt as string | null, updatedBy: r.updatedBy as string | null };
}

export function serializeAutoConnect(s: AutoConnectSetting): Uint8Array {
  const doc = { enabled: s.enabled, issuers: [...s.issuers], updatedAt: s.updatedAt, updatedBy: s.updatedBy };
  return new TextEncoder().encode(`${JSON.stringify(doc, null, 2)}\n`);
}

/** The setting from the store's current head; a missing document is off, a malformed one throws. */
export async function readAutoConnect(store: ContentStore): Promise<AutoConnectSetting> {
  const found = await store.read(AUTO_CONNECT_KEY);
  return found === null ? AUTO_CONNECT_OFF : parseAutoConnect(found.bytes);
}

type Env = Readonly<Record<string, string | undefined>>;

/** A bare http(s) origin (`URL.origin`: scheme and host lower-cased, a default port dropped), or `null` for anything else. */
export function bareOrigin(value: string): string | null {
  let u: URL;
  try {
    u = new URL(value.trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '')) return null;
  return u.origin;
}

/** Vercel sets `VERCEL=1` on every deployment, at build and at run time; nothing else counts as Vercel here. */
const onVercel = (env: Env): boolean => env.VERCEL?.trim() === '1';

/**
 * D11: the origin an identity assertion's audience is compared with, or `null` when there is none.
 *
 * - `STUDIO_PUBLIC_ORIGIN`, when set: the hosted provisioner and the VPS kit write it. A malformed value is NOT a pin and
 *   never falls back to anything (fail closed), also on Vercel.
 * - Unset, on Vercel only (`VERCEL=1`): the request's own origin. The trust basis is Vercel's router: it routes only the
 *   domains attached to the project to its deployment and sets the forwarded host itself, so the request's origin is
 *   one of the Studio's own hosts. The own-Vercel line's setup writes no `STUDIO_PUBLIC_ORIGIN`.
 * - Unset anywhere else (a VPS, a hand-built host, local development): `null`. Its forwarded host comes from a proxy
 *   file the person may edit, and an audience checked against it would accept an assertion minted for another server.
 */
export function pinnedOrigin(env: Env, requestOrigin: string): string | null {
  const raw = env.STUDIO_PUBLIC_ORIGIN?.trim();
  if (raw) return bareOrigin(raw);
  return onVercel(env) ? bareOrigin(requestOrigin) : null;
}

/** Is there an origin the audience can be compared with (D11)? The same rule as `pinnedOrigin`, before any request. */
export function autoConnectOriginPinned(env: Env): boolean {
  const raw = env.STUDIO_PUBLIC_ORIGIN?.trim();
  if (raw) return bareOrigin(raw) !== null;
  return onVercel(env);
}

export type AutoConnectDeps = {
  readonly store: ContentStore;
  readonly subject: Subject;
  readonly env?: Env;
  readonly now?: () => Date;
  /**
   * The MCP tool's mode (`studio-auto-connect` 8.3, security S1): the write may only NARROW trust: switch it off, or take
   * issuers out. Switching it on or adding an issuer is a person's approval on a page (the pane, the express setup).
   */
  readonly narrowOnly?: boolean;
};

// ── Read (every editor) ───────────────────────────────────────────────────────────────────────────────────────────

export type AutoConnectView = AutoConnectSetting & { readonly originPinned: boolean };

/** What every editor may see: the state and the issuer URLs (public identifiers, not secrets) and whether it can be on. */
export async function getAutoConnect(deps: AutoConnectDeps): Promise<{ readonly ok: true; readonly autoConnect: AutoConnectView; readonly nextStep: string }> {
  const setting = await readAutoConnect(deps.store);
  const originPinned = autoConnectOriginPinned(deps.env ?? process.env);
  return { ok: true, autoConnect: { ...setting, originPinned }, nextStep: mcpNext('autoConnect.getNext') };
}

export const SetAutoConnectSchema = {
  enabled: z.boolean().optional().describe(mcpParam('studio_set_auto_connect', 'enabled')),
  issuers: z.array(z.string()).max(AUTO_CONNECT_MAX_ISSUERS + 1).optional().describe(mcpParam('studio_set_auto_connect', 'issuers')),
};

// ── Write (admin only) ────────────────────────────────────────────────────────────────────────────────────────────

export type AutoConnectCode = 'not_allowed' | 'invalid_issuer' | 'too_many_issuers' | 'no_pinned_origin' | 'nothing_to_change' | 'conflict' | 'needs_pane';

export type SetAutoConnectResult =
  | { readonly ok: true; readonly changed: boolean; readonly autoConnect: AutoConnectSetting; readonly nextStep: string }
  | { readonly ok: false; readonly error: AutoConnectCode; readonly message: string };

const refuse = (error: AutoConnectCode): SetAutoConnectResult => ({ ok: false, error, message: mcpNext(`autoConnect.${error}`, { max: AUTO_CONNECT_MAX_ISSUERS }) });

/** A conflict is retried on a fresh read, a few times, never forever (the editor store's rule). */
const MAX_ATTEMPTS = 3;

/**
 * Turn auto-connect on or off and / or replace the trusted issuers (`enabled`, `issuers`, both optional, at least one).
 * `issuers` is the WHOLE new list (with `narrowOnly`, a subset of the current one). The admin check is `can(subject, 'editors.manage')`: a role comparison here would be
 * a second, drifting copy of the table (`check:authz`).
 */
export async function setAutoConnect(deps: AutoConnectDeps, input: { readonly enabled?: boolean; readonly issuers?: readonly string[] }): Promise<SetAutoConnectResult> {
  // The trust anchor is a person's act (principle 9; the invite and revoke path's precedent): an agent-secret subject never writes it.
  if (deps.subject.origin !== 'human' || !can(deps.subject, 'editors.manage')) return refuse('not_allowed');
  if (input.enabled === undefined && input.issuers === undefined) return refuse('nothing_to_change');
  // Narrow-only (the MCP tool): turning trust ON is the pane's or the express setup's, where a person approves it on a page.
  if (deps.narrowOnly && input.enabled === true) return refuse('needs_pane');

  let wanted: string[] | undefined;
  if (input.issuers !== undefined) {
    wanted = [];
    for (const raw of input.issuers) {
      const i = typeof raw === 'string' ? raw.trim() : raw;
      if (!isClaudeIssuer(i)) return refuse('invalid_issuer');
      if (!wanted.includes(i)) wanted.push(i);
    }
    if (wanted.length > AUTO_CONNECT_MAX_ISSUERS) return refuse('too_many_issuers');
  }
  if (input.enabled === true && !autoConnectOriginPinned(deps.env ?? process.env)) return refuse('no_pinned_origin');

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const found = await deps.store.read(AUTO_CONNECT_KEY);
    // A malformed stored document reads as off here, so the admin can overwrite it (the reader still fails closed).
    let current = AUTO_CONNECT_OFF;
    if (found !== null) {
      try {
        current = parseAutoConnect(found.bytes);
      } catch (err) {
        if (!(err instanceof AutoConnectInvalidError)) throw err;
      }
    }
    const version: ContentVersion = found === null ? await deps.store.head() : found.version;
    const next = { enabled: input.enabled ?? current.enabled, issuers: wanted ?? current.issuers };
    // Adding an issuer widens trust; so does a list the stored one does not contain (a re-ordered subset is fine).
    if (deps.narrowOnly && next.issuers.some((i) => !current.issuers.includes(i))) return refuse('needs_pane');
    // Turning ON with the list left as it was is covered above; an edit that leaves it on needs the pin too.
    if (next.enabled && !autoConnectOriginPinned(deps.env ?? process.env)) return refuse('no_pinned_origin');
    const same = next.enabled === current.enabled && next.issuers.length === current.issuers.length && next.issuers.every((v, i) => v === current.issuers[i]);
    if (same) return { ok: true, changed: false, autoConnect: current, nextStep: mcpNext('autoConnect.setNext') };
    const updated: AutoConnectSetting = { enabled: next.enabled, issuers: next.issuers, updatedAt: (deps.now?.() ?? new Date()).toISOString(), updatedBy: deps.subject.editor.id };
    try {
      await deps.store.commit([{ op: 'put', path: AUTO_CONNECT_KEY, bytes: serializeAutoConnect(updated) }], {
        message: `Studio: auto-connect ${updated.enabled ? 'on' : 'off'}, ${updated.issuers.length} issuer(s)`,
        expectedVersion: version,
      });
      return { ok: true, changed: true, autoConnect: updated, nextStep: mcpNext('autoConnect.setNext') };
    } catch (err) {
      if (!(err instanceof ContentStoreConflictError)) throw err;
    }
  }
  return refuse('conflict');
}

// ── Write from the express admin setup (D8) ───────────────────────────────────────────────────────────────────────

/** The express setup's write could not be done; the caller answers with a server error and writes nothing else. */
export class AutoConnectWriteError extends Error {
  constructor(reason: string) {
    super(`[studio] the auto-connect setting was not written: ${reason}`);
    this.name = 'AutoConnectWriteError';
  }
}

/**
 * The express admin setup's write (`studio-auto-connect` D8): the issuer Claude sent becomes the ONLY trusted issuer and
 * auto-connect is turned on. Anthropic: "store it as the only trusted issuer … turn on Enterprise Managed Auth"; the
 * consent page said that approval replaces the current issuers.
 *
 * ⚠ The caller has already checked everything that decides WHETHER to write: the setup token, the approver's
 * `editors.manage` on the fresh record (`requireCapability`, never a role comparison), the pin (D11), and it has
 * recorded the token's `jti` first. This function checks the issuer's form again (D4: a non-Claude issuer is refused
 * even when an admin approved) and does the compare-and-swap.
 */
export async function writeExpressIssuer(store: ContentStore, issuer: string, approverId: string, now: Date = new Date()): Promise<AutoConnectSetting> {
  if (!isClaudeIssuer(issuer)) throw new AutoConnectWriteError('not a Claude issuer');
  const updated: AutoConnectSetting = { enabled: true, issuers: [issuer], updatedAt: now.toISOString(), updatedBy: approverId };
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const found = await store.read(AUTO_CONNECT_KEY);
    const version: ContentVersion = found === null ? await store.head() : found.version;
    try {
      await store.commit([{ op: 'put', path: AUTO_CONNECT_KEY, bytes: serializeAutoConnect(updated) }], {
        message: 'Studio: auto-connect on from the express setup, 1 issuer',
        expectedVersion: version,
      });
      return updated;
    } catch (err) {
      if (!(err instanceof ContentStoreConflictError)) throw new AutoConnectWriteError((err as Error)?.name ?? 'store');
    }
  }
  throw new AutoConnectWriteError('conflict');
}
