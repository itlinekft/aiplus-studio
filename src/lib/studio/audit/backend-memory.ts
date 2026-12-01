/**
 * MEMÓRIA-HÁTTÉR a naplóhoz — selftesthez és egy-példányos fejlesztéshez.
 *
 * ⚠ Produkcióra NEM való: a folyamat memóriájában él, tehát a hideg indítás elviszi. A
 * produkciós háttér (`STUDIO_AUDIT_BACKEND=blob`) a `@vercel/blob`-ra épül, ami már a
 * projektben van (`^2.8.0`), tehát nem hoz új függőséget.
 */
import type { AuditBackend, AuditEntry } from './entry.ts';

export function createMemoryAuditBackend(): AuditBackend & { readonly entries: readonly AuditEntry[] } {
  const entries: AuditEntry[] = [];
  return {
    entries,
    async append(entry) {
      // ⚠ APPEND-ONLY: nincs olyan út, ami meglévő bejegyzést módosítana vagy törölne.
      entries.push(entry);
    },
    async list(filter) {
      return entries.filter(
        (e) =>
          (filter?.resource === undefined || e.resource === filter.resource) &&
          (filter?.subjectId === undefined || e.subjectId === filter.subjectId),
      );
    },
  };
}
