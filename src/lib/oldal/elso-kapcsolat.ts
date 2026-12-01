/**
 * THE FIRST CONNECTION — `first-run-in-desktop` 5.2, design D6. The first successful authenticated MCP call stamps
 * `elsoKapcsolat` into `oldal.json`, ONCE: a read before the write, and later calls write nothing.
 *
 * It never breaks the call (principle 2: a record like this only costs availability when it fails). Two first calls
 * at once: the store's compare-and-swap lets one write; the other gets a conflict and skips.
 * A missing or invalid `oldal.json` is left alone: this stamp never creates or repairs the site's state.
 *
 * ⚠ Imports are RELATIVE with extensions.
 */
import { ContentStoreConflictError, type ContentStore } from '../content-store/contract.ts';

import { assertContentWriteScope } from '../studio/content-scope.ts';
import { OLDAL_KULCS, oldalHibai, oldalJson, type OldalAllapot } from './allapot.ts';

export type ElsoKapcsolatEredmeny = 'irva' | 'megvan' | 'kihagyva';

export async function elsoKapcsolatRogzit(store: ContentStore, most: Date = new Date()): Promise<ElsoKapcsolatEredmeny> {
  const verzio = await store.head();
  const found = await store.read(OLDAL_KULCS);
  if (found === null) {
    console.warn(`[oldal] WARNING nincs ${OLDAL_KULCS} — az első kapcsolat nincs rögzítve (a fájlt ez nem hozza létre)`);
    return 'kihagyva';
  }
  let doc: unknown = null;
  try {
    doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(found.bytes));
  } catch {
    /* reported below as invalid */
  }
  if (oldalHibai(doc).length > 0) {
    console.warn(`[oldal] WARNING ${OLDAL_KULCS} érvénytelen — az első kapcsolat nincs rögzítve`);
    return 'kihagyva';
  }
  const o = doc as OldalAllapot;
  if (o.elsoKapcsolat) return 'megvan';
  assertContentWriteScope([OLDAL_KULCS]);
  try {
    await store.commit([{ op: 'put', path: OLDAL_KULCS, bytes: new TextEncoder().encode(oldalJson({ ...o, elsoKapcsolat: most.toISOString() })) }], {
      message: 'oldal: első kapcsolat (MCP)',
      expectedVersion: verzio,
    });
  } catch (err) {
    if (err instanceof ContentStoreConflictError) {
      console.info(`[oldal] első kapcsolat: konfliktus (${err.contendedPaths.join(', ')}) — egy másik hívás írta, kihagyva`);
      return 'kihagyva';
    }
    throw err;
  }
  console.info(`[oldal] első kapcsolat rögzítve: ${most.toISOString()} (az oldal ${o.allapot})`);
  return 'irva';
}
