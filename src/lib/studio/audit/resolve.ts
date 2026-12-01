/**
 * A NAPLÓ HÁTTERÉNEK FELOLDÁSA — FAIL-CLOSED — `studio-editor-identity` 6.3.
 *
 * ⚠ Ugyanaz az elv, mint a tár backend-feloldásánál (`content-store/backend-resolve.ts`):
 * az ELGÉPELT érték DOB, nem esik vissza alapértelmezésre. Egy naplózás, ami
 * bekapcsoltnak látszik és a memóriába ír, rosszabb, mint a kimondott hiánya — a hideg
 * indítás elviszi, és senki nem tudja meg.
 */
import { createMemoryAuditBackend } from './backend-memory.ts';
import { createBlobAuditBackend, type AuditBlobTransport } from './backend-blob.ts';
import type { AuditBackend } from './entry.ts';

export type AuditBackendKind = 'memory' | 'blob';

const KINDS: readonly AuditBackendKind[] = ['memory', 'blob'];

export function resolveAuditBackend(
  env: Record<string, string | undefined>,
  options: { blobTransport?: AuditBlobTransport } = {},
): { kind: AuditBackendKind; backend: AuditBackend } {
  const declared = env.STUDIO_AUDIT_BACKEND?.trim();
  const kind = (declared === undefined || declared === '' ? 'memory' : declared) as AuditBackendKind;

  if (!KINDS.includes(kind)) {
    throw new Error(
      `[studio/audit] STUDIO_AUDIT_BACKEND must be one of ${KINDS.join(' | ')}, got: ${JSON.stringify(declared)}. ` +
        'A mistyped value must NOT fall back to memory: auditing would look switched on, and the entries ' +
        'would vanish at the next cold start.',
    );
  }

  if (kind === 'blob') {
    if (options.blobTransport === undefined) {
      // ⚠ FAIL-CLOSED: a deklarált `blob` háttér transport nélkül NEM esik vissza
      // memóriára. A visszaesés csendben tenné vakká az auditot.
      throw new Error(
        '[studio/audit] the declared "blob" backend needs a transport, and none was given. ' +
          'It does NOT fall back to memory: that would lose the log without a word.',
      );
    }
    return { kind, backend: createBlobAuditBackend(options.blobTransport) };
  }

  return { kind, backend: createMemoryAuditBackend() };
}
