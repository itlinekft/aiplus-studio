/**
 * A NAPLÓ HASZNÁLATA — `studio-editor-identity` 6.3–6.5.
 *
 * A `withAudit` a KÖTELEZŐ belépő minden író művelethez. L. `entry.ts` a sorrend
 * indoklásáért.
 */
import { requireCapability } from '../authz.ts';
import type { Subject } from '../types.ts';
import { AuditWriteError, type AuditBackend, type AuditEntry } from './entry.ts';

export * from './entry.ts';
export { createMemoryAuditBackend } from './backend-memory.ts';

/**
 * `shared-studio-plugin` D4: what a check inside the call hands to its outcome entry. The check pushes codes; `refused`
 * makes the outcome `failed` although the call returned a refusal instead of throwing. Codes only, never a value.
 */
export type AuditNotes = { codes: string[]; refused: boolean };

export function auditNotes(): AuditNotes {
  return { codes: [], refused: false };
}

export type AuditContext = {
  readonly backend: AuditBackend;
  readonly now?: () => Date;
  /** ⚠ Injektálható, hogy a selftest determinisztikus korrelációs azonosítót lásson. */
  readonly newId?: () => string;
};

/**
 * Egy író művelet naplózva.
 *
 * ⚠⚠ A `pending` bejegyzés ELŐBB megy ki. Ha AZ bukik, a `fn` MEG SEM HÍVÓDIK, és a hívó
 * `AuditWriteError`-t kap — a művelet elutasítva.
 *
 * ⚠ A kimenet-bejegyzés írása már NEM állíthatja meg a műveletet (az lefutott). Ha az
 * bukik, a hiba felszáll, de a `pending` bejegyzés akkor is ott van: a művelet ténye nem
 * vész el, csak a kimenete marad ismeretlen. Ez a KISEBB rossz — a `pending` látszik.
 */
export async function withAudit<T>(
  subject: Subject,
  what: { action: string; resource: string; tervAzonosito?: string; scheduledFor?: string; notes?: AuditNotes },
  ctx: AuditContext,
  fn: () => Promise<T>,
): Promise<T> {
  const now = ctx.now?.() ?? new Date();
  const correlationId = ctx.newId?.() ?? globalThis.crypto.randomUUID();

  const base = {
    at: now.toISOString(),
    subjectId: subject.editor.id,
    // ⚠ A SZÁRMAZTATOTT eredet, nem a hívó állítása.
    origin: subject.origin,
    action: what.action,
    resource: what.resource,
    correlationId,
    // ⚠ A KIHAGYÁS és az `undefined` nem ugyanaz a naplóban: a `...(x ? {x} : {})` alak azt
    // adja, hogy a terv nélküli (emberi) művelet sora NEM hordoz üres mezőt.
    ...(what.tervAzonosito === undefined ? {} : { tervAzonosito: what.tervAzonosito }),
    ...(what.scheduledFor === undefined ? {} : { scheduledFor: what.scheduledFor }),
  } as const;

  try {
    await ctx.backend.append({ ...base, outcome: 'pending' });
  } catch (cause) {
    // A művelet EL SEM INDUL.
    throw new AuditWriteError(cause);
  }

  try {
    const result = await fn();
    await ctx.backend.append({
      ...base,
      at: (ctx.now?.() ?? new Date()).toISOString(),
      outcome: what.notes?.refused ? 'failed' : 'ok',
      ...noteCodes(what.notes),
    });
    return result;
  } catch (err) {
    // ⚠ A kimenet rögzítése nem nyelheti el az EREDETI hibát: a szerkesztőnek azt kell
    // látnia, ami valójában elromlott, nem a naplózás másodlagos baját.
    try {
      await ctx.backend.append({ ...base, at: (ctx.now?.() ?? new Date()).toISOString(), outcome: 'failed', ...noteCodes(what.notes) });
    } catch {
      // szándékosan elnyelve — az eredeti hiba a fontosabb, és a `pending` bejegyzés áll
    }
    throw err;
  }
}

const noteCodes = (notes: AuditNotes | undefined): { codes?: readonly string[] } =>
  notes && notes.codes.length > 0 ? { codes: [...notes.codes] } : {};

/**
 * A napló OLVASÁSA — `audit.read` képességhez kötve.
 *
 * ⚠ A képesség-ellenőrzés ITT van, nem a hívóban: egy naplót, amit bárki olvashat, nem
 * érdemes naplónak hívni.
 */
export async function readAuditLog(
  subject: Subject,
  filter: { resource?: string; subjectId?: string } | undefined,
  ctx: AuditContext,
): Promise<readonly AuditEntry[]> {
  requireCapability(subject, 'audit.read');
  return ctx.backend.list(filter);
}
