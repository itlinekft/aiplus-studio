/**
 * Key-order-free JSON for comparing two documents: a document read back from a file and the same document built in
 * memory may carry their keys in another order, and a key whose value is `undefined` is dropped, as JSON does.
 * For equality only, never for an identifier (`studio/terv.ts` `kanonikus` is the strict one that refuses odd values).
 *
 * ⚠ No imports: loaded by Node tests and by client components.
 */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}
