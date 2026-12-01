/**
 * THE READER OF THE TENANT'S EXTENSION MANIFEST — `tenant-extension-points`, task 3.1 (D3).
 *
 * The core reads the tenant's manifest (`src/tenant/bovitmenyek.ts`) in ONE place: here. Missing lists are
 * empty (an older tenant's manifest may carry fewer fields), and the two sources of block types — the theme's
 * `berlo.blokkTipusok` (`tema.ts`, `hosted-tenants` D22) and the manifest's `blokkTipusok` — give ONE list.
 * The same type in both places is an error that names the type (otherwise the order would decide, silently).
 *
 * ⚠ Import ONLY on the server and from Node scripts (like `berlo-tipusok.ts`): the manifest refers to the
 * tenant's `integraciok`, which must not reach the client bundle.
 * ⚠ No gate name with a colon here: Tailwind scans `src/` for class candidates.
 */
import { berlo } from '../tenant/index.ts';
import { bovitmenyek as manifest } from '../tenant/bovitmenyek.ts';
import type { BerloAdat, BerloBlokkTipus, BerloBovitmenyek } from './tenant-szerzodes.ts';

const LABEL = '[bovitmenyek]';

/** The manifest filled in: every list present (empty when absent). */
export type Bovitmenyek = Required<BerloBovitmenyek>;

/**
 * Pure: the manifest's normal form. `temaTipusok` is `berlo.blokkTipusok` (the theme's types); they come
 * BEFORE the manifest's own. A type name declared in both sources throws.
 */
export function normalizal(m: BerloBovitmenyek, temaTipusok: readonly BerloBlokkTipus[] = []): Bovitmenyek {
  const sajat = m.blokkTipusok ?? [];
  const kozos = sajat.filter((t) => temaTipusok.some((x) => x.tipus === t.tipus)).map((t) => t.tipus);
  if (kozos.length > 0) {
    throw new Error(
      `${LABEL} ${kozos.join(', ')}: declared by the theme (berlo.blokkTipusok, tema.ts) AND by the manifest (bovitmenyek.ts) — declare it in one place.`,
    );
  }
  return {
    blokkTipusok: [...temaTipusok, ...sajat],
    sablonok: m.sablonok ?? [],
    lapok: m.lapok ?? [],
    vegpontok: m.vegpontok ?? [],
    kapuk: m.kapuk ?? [],
    skillek: m.skillek ?? [],
    segedek: m.segedek ?? [],
    integraciok: m.integraciok,
    hosztok: m.hosztok,
  };
}

let tar: Bovitmenyek | null = null;

/** The installed tenant's manifest in normal form (computed on the first call; throws on a fault). */
export function bovitmenyekOlvas(): Bovitmenyek {
  tar ??= normalizal(manifest, (berlo as BerloAdat).blokkTipusok ?? []);
  return tar;
}
