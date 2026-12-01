/**
 * Shared fixtures of the social post store tests (`social-poszt-tar.test.ts`, `social-kep-tar.test.ts`,
 * `social-kep-keres.test.ts`): an in-memory content store with the contract's version check, a subject, and a quiet
 * console. ⚠ Imports are RELATIVE (Node tests load this module).
 */
import { ContentStoreConflictError, type ContentStore, type ContentWrite } from '../../content-store/contract.ts';
import { posztKulcs } from '../social-poszt.ts';
import type { EditorRole, Subject } from '../types.ts';

/** An in-memory ContentStore with the contract's version check: a protected path changed after the anchor ⇒ conflict. */
export function memoriaTar() {
  const fajlok = new Map<string, Uint8Array>();
  const valtozott = new Map<string, number>();
  let fej = 0;
  const alkalmaz = (writes: readonly ContentWrite[]) => {
    fej += 1;
    for (const w of writes) {
      if (w.op === 'put') fajlok.set(w.path, w.bytes);
      else fajlok.delete(w.path);
      valtozott.set(w.path, fej);
    }
    return { oid: String(fej) };
  };
  const store: ContentStore = {
    async read(path) {
      const bytes = fajlok.get(path);
      return bytes ? { bytes, version: { oid: String(fej) } } : null;
    },
    async list(prefix) {
      return [...fajlok.keys()].filter((k) => k.startsWith(prefix)).sort();
    },
    async head() {
      return { oid: String(fej) };
    },
    async commit(writes, o) {
      if (o.expectedVersion) {
        const horgony = Number(o.expectedVersion.oid);
        const vedett = [...writes.map((w) => w.path), ...(o.dependentPaths ?? [])];
        const utkozo = vedett.filter((p) => (valtozott.get(p) ?? -1) > horgony);
        if (utkozo.length > 0) throw new ContentStoreConflictError(utkozo);
      }
      return alkalmaz(writes);
    },
  };
  const json = (id: string) => {
    const b = fajlok.get(posztKulcs(id));
    return b ? JSON.parse(new TextDecoder().decode(b)) : null;
  };
  return { store, json, kulsoIras: (path: string, ertek: unknown) => alkalmaz([{ op: 'put', path, bytes: new TextEncoder().encode(JSON.stringify(ertek)) }]) };
}

export const alany = (origin: Subject['origin'], role: EditorRole = 'admin'): Subject => ({
  origin,
  editor: { id: `${origin}-${role}`, kind: 'human', email: 'x@pelda.hu', displayName: 'X', role, status: 'active', tokenVersion: 1, secrets: [] },
});

export const csendben = async <T>(fn: () => Promise<T>) => {
  const [i, w] = [console.info, console.warn];
  console.info = console.warn = () => {};
  try {
    return await fn();
  } finally {
    [console.info, console.warn] = [i, w];
  }
};
