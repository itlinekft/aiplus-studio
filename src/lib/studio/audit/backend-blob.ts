/**
 * BLOB-HÁTTÉR a naplóhoz — a produkciós alak.
 *
 * ## ⚠ Miért EGY BLOB EGY BEJEGYZÉS, és nem egy növekvő fájl
 *
 * A kézenfekvő alak egy napi `.jsonl` volna, amihez hozzáfűzünk. Az viszont
 * olvasás-módosítás-írás, tehát NEM ATOMI: két egyidejű művelet közül az egyik
 * bejegyzése némán elveszne — pont egy AUDIT-naplóból, ahol a hiányzó sor a legrosszabb
 * hibafajta.
 *
 * Egy blob egy bejegyzés: az írás önmagában atomi, és nincs mit ütköztetni.
 *
 * ## ⚠ Saját transport, és ez SZÁNDÉKOS
 *
 * A `content-store` `BlobTransport`-ja GET/PUT/HEAD-et tud, LIST-et nem — a naplónak
 * viszont listáznia KELL. Azt a fájlt nem bővítem: a tár-réteg másik change tulajdona, és
 * egy megosztott interfész bővítése ott törhetne, ahol nem is látom.
 *
 * Ez a transport is INJEKTÁLT, tehát a selftest hálózat nélkül méri a viselkedést.
 */
import type { AuditBackend, AuditEntry } from './entry.ts';

export type AuditBlobTransport = {
  put(name: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** A prefixszel kezdődő objektumok neve. */
  list(prefix: string): Promise<readonly string[]>;
  get(name: string): Promise<Uint8Array | null>;
};

/**
 * ⚠ A név RENDEZHETŐ, és ez nem kozmetika: a listázás lexikografikus sorrendet ad, és a
 * napló akkor olvasható, ha az időrend ebből következik. Ezért ISO-időbélyeg elöl, fix
 * szélességű sorszám nélkül — az ISO alak önmagában rendezhető.
 *
 * A korreláció és a kimenet is a NÉVBEN van, hogy a `pending`/`ok` pár listázáskor is
 * összetartozzon, tartalom-olvasás nélkül.
 */
export function entryName(prefix: string, entry: AuditEntry): string {
  const clean = prefix === '' ? '' : `${prefix.replace(/\/+$/, '')}/`;
  return `${clean}${entry.at}-${entry.correlationId}-${entry.outcome}.json`;
}

export function createBlobAuditBackend(transport: AuditBlobTransport, prefix = 'audit'): AuditBackend {
  return {
    async append(entry) {
      // ⚠ Nincs „létezik-e már" ellenőrzés: append-only tár, és az egyedi név (időbélyeg +
      // korreláció + kimenet) ütközést nem termel. Egy `exists` kör csak késleltetne.
      const bytes = new TextEncoder().encode(JSON.stringify(entry));
      await transport.put(entryName(prefix, entry), bytes, 'application/json');
    },

    async list(filter) {
      const names = await transport.list(prefix === '' ? '' : `${prefix.replace(/\/+$/, '')}/`);
      const entries: AuditEntry[] = [];

      for (const name of [...names].sort()) {
        const bytes = await transport.get(name);
        // ⚠ A hiányzó objektum KIMARAD, nem dob: egy listázás és egy olvasás között a
        // tár állapota változhat, és egy fél napló jobb, mint egy dobás.
        if (bytes === null) continue;
        try {
          entries.push(JSON.parse(new TextDecoder().decode(bytes)) as AuditEntry);
        } catch {
          // ⚠ A TÖRÖTT bejegyzést sem nyeljük el némán: nem dobunk (az egész naplót
          // olvashatatlanná tenné), de megjelöljük, hogy a hiány LÁTSZÓDJON.
          entries.push({
            at: name,
            subjectId: '(olvashatatlan)',
            origin: 'machine',
            action: '(olvashatatlan bejegyzés)',
            resource: name,
            outcome: 'failed',
            correlationId: '(olvashatatlan)',
          });
        }
      }

      return entries.filter(
        (e) =>
          (filter?.resource === undefined || e.resource === filter.resource) &&
          (filter?.subjectId === undefined || e.subjectId === filter.subjectId),
      );
    },
  };
}
