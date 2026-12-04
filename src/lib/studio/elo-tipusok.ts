/**
 * The publish guard of a pending design (`design-to-site` D5).
 *
 * A converted design is installed on the Studio branch first (`design-telepit`); the live site keeps the old
 * layout until a person approves the go-live. A draft that uses one of the new design's own block types
 * (`tenant-*`) would break the live page if it were published before that: the live layout does not declare
 * the type, and its renderer refuses it. So the store holds `design/elo.json`, the tenant block types the
 * LIVE layout declares, written by the install and updated by the go-live, and publishing checks against it.
 *
 * - No file: no design install is pending, and nothing is checked (every tenant before this change).
 * - An unreadable file: fail closed (principle 2). Only the core's own types may be published, because what
 *   is live cannot be told.
 * The refusal is one fixed sentence that names the way out (principle 6); the type names go to the log.
 */
import type { ContentStore } from '../content-store/contract.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { isTenantName, mapLegacyTenantName } from '../blocks/tenant-names.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

const LABEL = '[studio:elo-tipusok]';
export const ELO_KULCS = 'design/elo.json';
/** The Hungarian refusal sentence (`studio.publishGate.newDesignNotLive`), kept for the callers and tests that compare. */
export const ELO_MONDAT = resolveCopy('studio.publishGate.newDesignNotLive', {}, 'hu');

export type EloTipusok = { readonly schema: 1; readonly blokkTipusok: readonly string[] };

/**
 * The tenant block types the live layout declares, or `null` when no design install is pending. The list values are
 * mapped from the legacy `berlo-` spelling (`english-public-names` D4); the key stays `blokkTipusok`.
 */
export async function eloBlokkTipusok(store: ContentStore): Promise<ReadonlySet<string> | null> {
  const d = await store.read(ELO_KULCS);
  if (d === null) return null;
  try {
    const j = JSON.parse(new TextDecoder().decode(d.bytes)) as Partial<EloTipusok>;
    if (!Array.isArray(j.blokkTipusok)) throw new Error('no blokkTipusok array');
    return new Set(j.blokkTipusok.map((t) => mapLegacyTenantName(String(t))));
  } catch (e) {
    console.warn(`${LABEL} ${ELO_KULCS} unreadable (${e instanceof Error ? e.message : 'unknown'}): only core block types may be published`);
    return new Set();
  }
}

/** The fixed refusal when the document uses a tenant block type the live layout lacks, otherwise `null`. */
export function eloTipusHiba(
  doc: PageDocument,
  elo: ReadonlySet<string> | null,
  page: string,
  locale: string,
  lang: CopyLang = 'hu',
): string | null {
  if (elo === null) return null;
  const hianyzo = [...new Set(doc.blocks.map((b) => b.type).filter((t) => isTenantName(t) && !elo.has(t)))];
  if (hianyzo.length === 0) return null;
  console.warn(`${LABEL} publish refused: ${page} (${locale}) uses ${hianyzo.length} type(s) the live layout lacks: ${hianyzo.join(', ')}`);
  return resolveCopy('studio.publishGate.newDesignNotLive', {}, lang);
}
