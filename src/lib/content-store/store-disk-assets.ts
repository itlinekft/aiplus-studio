/**
 * LEMEZES BINÁRIS TÁR — a `file` backend párja (D5).
 *
 * Ugyanaz a tartalom-hash név, mint a Bloboné, hogy a két úton KÉPZETT NÉV azonos
 * legyen. Enélkül a fejlesztésben írt dokumentum a produkcióban nem találná meg a
 * képét, és a hiba csak a backend-váltáskor derülne ki.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

import type { AssetStore } from './contract.ts';
import { assetName } from './store-blob.ts';

export function createDiskAssetStore(dir: string, prefix = ''): AssetStore {
  const abs = resolve(dir);
  // ⚠ A prefix a KULCSBAN (`studio-images` D2) — a visszaadott név prefix nélküli.
  const pathFor = (name: string) => {
    const full = resolve(abs, `${prefix}${name}`);
    if (full !== abs && !full.startsWith(abs + sep)) {
      throw new Error(`[asset-store] az útvonal kilép a tárból: ${name}`);
    }
    return full;
  };

  return {
    async exists(name) {
      return existsSync(pathFor(name));
    },
    async read(name) {
      const full = pathFor(name);
      return existsSync(full) ? new Uint8Array(readFileSync(full)) : null;
    },
    async put(bytes, contentType) {
      const name = assetName(bytes, contentType);
      const full = pathFor(name);
      // Ugyanaz a no-op, ugyanabból az okból: a név a tartalomból jön.
      if (existsSync(full)) return name;
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, bytes);
      void join;
      return name;
    },
  };
}
