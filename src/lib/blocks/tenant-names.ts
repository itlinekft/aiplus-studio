/**
 * THE TENANT NAME PREFIX AND THE LEGACY READ MAPPING — `english-public-names`, design D4.
 *
 * A tenant block type and a tenant template key are `tenant-<kebab word>`. Documents stored before v0.14 (and every
 * page-history version) still carry `berlo-<word>`; they are read as `tenant-<word>`, and every write stores the new
 * name, because the write path only ever holds mapped documents. This mapping stays until a later major release.
 *
 * Pure and dependency-free (type imports only): the scripts load it with `node --experimental-strip-types`, and the
 * client bundle may import it.
 */
import type { BlockInstance, PageDocument } from './block-model.ts';

/** The prefix of a tenant block type and template key. */
export const TENANT_PREFIX = 'tenant-';
/** The prefix the same names carried before v0.14 (read, never written). */
export const LEGACY_TENANT_PREFIX = 'berlo-';

/** Whether a (mapped) name is a tenant block type or template key. The one prefix test of the core. */
export function isTenantName(t: string): boolean {
  return t.startsWith(TENANT_PREFIX);
}

/** One name: `berlo-x` → `tenant-x`; every other name is returned unchanged. */
export function mapLegacyTenantName<T extends string>(t: T): T {
  return (typeof t === 'string' && t.startsWith(LEGACY_TENANT_PREFIX) ? `${TENANT_PREFIX}${t.slice(LEGACY_TENANT_PREFIX.length)}` : t) as T;
}

/**
 * Pure: a page document with every block `type`, its `template` and every `allow` entry mapped from `berlo-x` to
 * `tenant-x`. The same object is returned when nothing changes, so a caller can compare by identity.
 */
export function mapLegacyTenantNames<D extends Pick<PageDocument, 'template' | 'allow' | 'blocks'>>(doc: D): D {
  const out: Record<string, unknown> = {};
  if (typeof doc.template === 'string') {
    const template = mapLegacyTenantName(doc.template);
    if (template !== doc.template) out.template = template;
  }
  if (Array.isArray(doc.allow)) {
    const allow = doc.allow.map(mapLegacyTenantName);
    if (allow.some((x, i) => x !== doc.allow[i])) out.allow = allow;
  }
  if (Array.isArray(doc.blocks)) {
    const blocks = doc.blocks.map(mapBlock);
    if (blocks.some((x, i) => x !== doc.blocks[i])) out.blocks = blocks;
  }
  return Object.keys(out).length === 0 ? doc : { ...doc, ...out };
}

function mapBlock(b: BlockInstance): BlockInstance {
  if (b === null || typeof b !== 'object' || typeof b.type !== 'string') return b;
  const type = mapLegacyTenantName(b.type);
  return type === b.type ? b : { ...b, type };
}
