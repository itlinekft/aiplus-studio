/**
 * SZERKESZTŐ-MŰVELETEK — `studio-editor-identity` 7.1–7.7.
 *
 * Titok-kiadás és -visszavonás, hozzáférés-visszavonás (a meghívás: `editor-access.ts`, `colleague-invite.ts`). Minden művelet
 * `editors.manage` képességhez kötött, és MINDEGYIK naplózva fut (`withAudit`).
 *
 * ## ⚠⚠ A VISSZAVONÁS A HOZZÁFÉRÉST SZÜNTETI MEG, NEM A TÖRTÉNETET (7.7)
 *
 * A visszavont szerkesztő REKORDJA megmarad (`status: 'revoked'`), a szereplő-nyoma a
 * lap-dokumentumokban változatlan, és a naplóbejegyzései állnak. A törlés azt jelentené,
 * hogy a korábbi írásai gazdátlanná válnak — és pont az auditálhatóság veszne el, amiért
 * az egész réteg épül.
 *
 * ## ⚠ NINCS DEPLOY-ABLAK (7.6)
 *
 * A referenciánál a visszavonás a következő deploy után hatott, mert ott az `editors.json`
 * a deploy-bundle read-only lemezéről olvasódott. Nálunk a tár futásidejű: a `commit()`
 * után a KÖVETKEZŐ kérés már az új `tokenVersion`-t olvassa, és az `api-auth.ts` minden
 * kérés útján egyezteti. Deployra nincs szükség.
 */
import { withAudit, type AuditContext } from '../audit/index.ts';
import { requireCapability } from '../authz.ts';
import { hashSecret } from '../api-auth.ts';
import { resolveCopy, type CopyLang } from '../../copy-resolver.ts';
import type { Editor, EditorRole, EditorSecret, Subject } from '../types.ts';
import type { EditorStore } from './store.ts';
import { DEFAULT_UI_LANG, type StudioUiLang } from '../ui-lang.ts';

export type OperationDeps = {
  readonly editors: EditorStore;
  readonly audit: AuditContext;
  readonly now?: () => Date;
  /** ⚠ Injektálható, hogy a selftest determinisztikus azonosítót és titkot lásson. */
  readonly newId?: () => string;
  readonly newSecret?: () => string;
};

/** 256 bit véletlen, base64url. ⚠ Web Crypto, hogy edge-en is működjön. */
function randomToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export class EditorOperationError extends Error {
  constructor(message: string) {
    super(`[studio/editors] ${message}`);
    this.name = 'EditorOperationError';
  }
}

/*
 * The invitation (7.1) moved to `editor-access.ts` (the rule) and `colleague-invite.ts` (the pane's door), shared with
 * the operator CLI (`invite-colleague` D1). The former `inviteEditor` / `acceptInvitation` wrote an invited editor with
 * no invitation, who could never sign in, and had no caller; redemption is `meghivo.ts`.
 */

/**
 * An editor's own Studio language (`studio-editor-ui-lang` D4).
 *
 * Needs no capability beyond being signed in and active: it is the editor's own preference. Only the record with
 * `subject.editor.id` changes, and only `uiLang`: `tokenVersion`, `status`, `secrets` and `invite` stay.
 */
export async function setOwnUiLang(subject: Subject, lang: StudioUiLang, deps: OperationDeps): Promise<void> {
  if (subject.origin !== 'human') throw new EditorOperationError('only a browser session may set the UI language');
  if (subject.editor.status !== 'active') throw new EditorOperationError('only an active editor may set the UI language');
  const id = subject.editor.id;
  // A pick equal to the effective choice (stored, else the default) writes nothing: no commit, no audit entry.
  const effective = (await deps.editors.get(id))?.uiLang ?? DEFAULT_UI_LANG;
  if (effective === lang) return;

  await withAudit(subject, { action: 'editor.uiLang', resource: id }, deps.audit, async () => {
    await deps.editors.mutate(`szerkesztő nyelve: ${id} → ${lang}`, (list) => {
      if (!list.some((e) => e.id === id)) throw new EditorOperationError(`no such editor: ${id}`);
      return list.map((e) => (e.id === id ? { ...e, uiLang: lang } : e));
    });
  });
}

export type IssuedSecret = {
  readonly id: string;
  /** ⚠⚠ A TELJES ÉRTÉK — kizárólag MOST. A tárba csak a hash megy. */
  readonly value: string;
  readonly expiresAt: string;
};

/**
 * AGENT-TITOK KIADÁSA (7.2).
 *
 * ⚠⚠ A teljes érték CSAK a visszatérésben létezik. A tárba a hash kerül, tehát utólag
 * senki — sem admin, sem a tár olvasója — nem tudja előállítani.
 */
export async function issueSecret(
  subject: Subject,
  targetEditorId: string,
  ttlSeconds: number,
  deps: OperationDeps,
): Promise<IssuedSecret> {
  requireCapability(subject, 'editors.manage');
  const now = deps.now?.() ?? new Date();
  const id = deps.newId?.() ?? globalThis.crypto.randomUUID();
  const value = deps.newSecret?.() ?? randomToken();
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000).toISOString();

  return withAudit(subject, { action: 'secret.issue', resource: targetEditorId }, deps.audit, async () => {
    await deps.editors.mutate(`agent-titok kiadva: ${targetEditorId}`, (list) => {
      const target = list.find((e) => e.id === targetEditorId);
      if (target === undefined) throw new EditorOperationError(resolveCopy('studio.editorOps.editorNotFound', { id: targetEditorId }, 'hu'));
      if (target.status === 'revoked') throw new EditorOperationError(resolveCopy('studio.editorOps.revokedEditorSecret', null, 'hu'));

      const secret: EditorSecret = { id, hash: hashSecret(value), createdAt: now.toISOString(), expiresAt };
      return list.map((e) => (e.id === targetEditorId ? { ...e, secrets: [...e.secrets, secret] } : e));
    });
    return { id, value, expiresAt };
  });
}

/**
 * EGY titok visszavonása.
 *
 * ⚠ A többi titkot NEM érinti — a `revokedAt` bélyeg egyetlen bejegyzésre kerül.
 */
export async function revokeSecret(
  subject: Subject,
  targetEditorId: string,
  secretId: string,
  deps: OperationDeps,
): Promise<void> {
  requireCapability(subject, 'editors.manage');
  const now = deps.now?.() ?? new Date();

  await withAudit(subject, { action: 'secret.revoke', resource: targetEditorId }, deps.audit, async () => {
    await deps.editors.mutate(`agent-titok visszavonva: ${secretId}`, (list) =>
      list.map((e) =>
        e.id !== targetEditorId
          ? e
          : {
              ...e,
              secrets: e.secrets.map((s) => (s.id === secretId ? { ...s, revokedAt: now.toISOString() } : s)),
            },
      ),
    );
  });
}

/**
 * A HOZZÁFÉRÉS VISSZAVONÁSA (7.4, 7.6, 7.7).
 *
 * ⚠⚠ EGYETLEN művelet, külön visszavonási lista NÉLKÜL: a `tokenVersion` léptetése minden
 * kiadott tokent és sessiont érvénytelenít, mert az `api-auth.ts` minden kérés útján
 * egyezteti. A titkokat a `revokedAt` bélyeg zárja.
 *
 * ⚠ MÁS szerkesztőt nem érint — a művelet egyetlen rekordot ír.
 *
 * ⚠ A TÖRTÉNET MEGMARAD: a rekord `revoked` státuszú lesz, nem törlődik. A lapok
 * szereplő-nyoma és a naplóbejegyzések változatlanok.
 */
export async function revokeEditorAccess(
  subject: Subject,
  targetEditorId: string,
  deps: OperationDeps,
): Promise<void> {
  requireCapability(subject, 'editors.manage');
  const now = deps.now?.() ?? new Date();

  await withAudit(subject, { action: 'editor.revoke', resource: targetEditorId }, deps.audit, async () => {
    await deps.editors.mutate(`hozzáférés visszavonva: ${targetEditorId}`, (list) => {
      if (!list.some((e) => e.id === targetEditorId)) {
        throw new EditorOperationError(resolveCopy('studio.editorOps.editorNotFound', { id: targetEditorId }, 'hu'));
      }
      return list.map((e) =>
        e.id !== targetEditorId
          ? e
          : {
              ...e,
              status: 'revoked' as const,
              tokenVersion: e.tokenVersion + 1,
              secrets: e.secrets.map((s) => (s.revokedAt === undefined ? { ...s, revokedAt: now.toISOString() } : s)),
            },
      );
    });
  });
}

/**
 * A SZERKESZTŐ-KEZELÉS ÜZEMMÓDJA (7.3) — `STUDIO_EDITORS_ADMIN`.
 *
 * ⚠ Ez a KIADÁS ÚTJÁRÓL szól, nem a tár backendjéről. A kettő független: a backend a
 * `STUDIO_CONTENT_BACKEND`-ből következik (1.2).
 *
 * `ui` — a szerkesztő a profil-oldalán maga állít elő és von vissza titkot.
 * `script` — a kiadás sávon kívül történik (parancs → commit → deploy), és a felület
 * NEM kínálhat olyan vezérlőt, ami nem tud hatni: a pontos, futtatható PARANCSOT nevezi
 * meg helyette.
 */
export type EditorAdminMode = 'ui' | 'script';

const ADMIN_MODES: readonly EditorAdminMode[] = ['ui', 'script'];

export function resolveAdminMode(env: Record<string, string | undefined>): EditorAdminMode {
  const declared = env.STUDIO_EDITORS_ADMIN?.trim();
  // ⚠ Az alapértelmezés `script`, a SZIGORÚBB: egy hiányzó konfiguráció ne kínáljon
  // olyan gombot, amiről nem tudjuk, hogy hat-e.
  if (declared === undefined || declared === '') return 'script';
  if (!ADMIN_MODES.includes(declared as EditorAdminMode)) {
    throw new Error(
      `[studio/editors] a STUDIO_EDITORS_ADMIN csak ${ADMIN_MODES.join(' | ')} lehet, ez: ${JSON.stringify(declared)}.`,
    );
  }
  return declared as EditorAdminMode;
}

/**
 * A `script` mód felületi szövege: a futtatható PARANCS, nem egy tehetetlen gomb.
 *
 * ⚠⚠ A szöveg NEM állítja, hogy a hatás deployhoz kötött — mert nálunk NEM az. A parancs a
 * tartalom-tárba commitol, és a következő kérés már azt olvassa. A referencia szövege itt
 * félrevezető volna: ott az `editors.json` a deploy-bundle read-only lemezéről jön, nálunk
 * nem.
 */
export function scriptModeInstruction(action: 'issue' | 'revoke', email: string, lang?: CopyLang): string {
  // first-tenant-fixes D10: the command that exists (`scripts/studio-admin.mjs`); a test reads package.json for it
  const cmd = action === 'issue' ? `kulcs --email ${email} --nap <1–30>` : `kulcs-vissza --email ${email} [--id <kulcs-azonosító>]`;
  return resolveCopy('studio.editorOps.scriptModeInstruction', { cmd }, lang);
}
