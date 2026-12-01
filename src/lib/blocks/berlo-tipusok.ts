/**
 * A BÉRLŐ-SAJÁT BLOKKTÍPUSOK — `hosted-tenants` 5.4a (D22).
 *
 * A regiszter (`registry.ts`) a mag 34 típusát ismeri, zártan. Egy téma (D22) hozhat saját
 * blokkot (pl. galéria): a bérlő a `berlo.blokkTipusok`-ban deklarálja, a renderelőt a saját
 * `BLOCK_COMPONENTS`-táblájába teszi (a layout a bérlőé, D2). A mag innen tudja meg, hogy a típus
 * LÉTEZIK (`validatePage`), melyik sablon ENGEDI (`allowFor`), és mi a Studio-CÍMKÉJE.
 *
 * A deklaráció hibája (előtag nélküli név, mag-típussal ütköző név, kettőzés, ismeretlen sablon)
 * az első olvasáskor DOB, a hiba nevével — egy némán eldobott típus a Studióban „ismeretlen
 * blokktípus"-ként bukna, a forrás megnevezése nélkül.
 *
 * A referencia-bérlő ma nem deklarál ilyet: a mag-kimenete bájtra azonos (`check:azonossag`).
 *
 * `tenant-extension-points`, tasks 3.1/3.3 (D3): the types arrive through the tenant's extension manifest
 * (`src/lib/bovitmenyek.ts`: the theme's `berlo.blokkTipusok` + the manifest's `blokkTipusok`), and a tenant may
 * bring its OWN TEMPLATES too (`berlo-*` key, `BerloSablon`): `validatePage`, `allowFor` and the Studio know them alike.
 *
 * ⚠ CSAK SZERVER-OLDALRÓL importálandó. A `block-model.ts` és a `templates.ts` NEM hívja ezt:
 * mindkettőt a nyilvános layout-komponensek is importálják, és a bérlő-belépő (`tenant/index.ts`,
 * a szabály-JSON-okkal) így a kliens-csomagba kerülne. A szerver-hívók (`read.ts`, `lifecycle.ts`,
 * `lap-olvasas.ts`, `sablon-muvelet.ts`) adják át a bővített készletet; a Studio-szerkesztő a
 * címkéket propként kapja (`studio/page.tsx`).
 */
import { berlo } from '../../tenant/index.ts';
import { bovitmenyekOlvas } from '../bovitmenyek.ts';
import type { BerloAdat, BerloBlokkTipus, BerloSablon } from '../tenant-szerzodes.ts';
import { KNOWN_TYPES } from './registry.ts';
import { TEMPLATES, allowFor } from './templates.ts';

// ⚠ Kettőspont NÉLKÜL: a Tailwind a `src/`-t osztály-jelöltekért olvassa, és a szögletes zárójeles, kettőspontos szóból
// CSS-szabályt gyárt (mérve 2026-10-04: `check:azonossag` A1 a `_css.txt`-ben).
const LABEL = '[berlo-tipusok]';
const NEV = /^berlo-[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * A deklaráció ellenőrzése — tiszta függvény, hogy a teszt a saját listájával mérhessen.
 * @param sablonKulcsok a létező sablon-kulcsok (`TEMPLATES` kulcsai)
 */
export function ellenorizBerloTipusokat(
  lista: readonly BerloBlokkTipus[],
  magTipusok: readonly string[],
  sablonKulcsok: readonly string[],
): readonly BerloBlokkTipus[] {
  const latott = new Set<string>();
  for (const t of lista) {
    if (!NEV.test(t.tipus)) {
      throw new Error(`${LABEL} „${t.tipus}": a bérlő-típus neve berlo-előtagú kebab-szó (${NEV}).`);
    }
    if (magTipusok.includes(t.tipus)) throw new Error(`${LABEL} „${t.tipus}" ütközik egy mag-típussal.`);
    if (latott.has(t.tipus)) throw new Error(`${LABEL} „${t.tipus}" kétszer deklarálva.`);
    latott.add(t.tipus);
    if (!t.cimke.trim()) throw new Error(`${LABEL} „${t.tipus}": üres Studio-címke.`);
    const ismeretlen = t.sablonok.filter((s) => !sablonKulcsok.includes(s));
    if (ismeretlen.length > 0) {
      throw new Error(`${LABEL} „${t.tipus}": ismeretlen sablon(ok): ${ismeretlen.join(', ')}. Ismert: ${sablonKulcsok.join(', ')}.`);
    }
  }
  return lista;
}

/**
 * Checks the tenant's templates (`tenant-extension-points`, task 3.3) — a pure function, in the style of the type check.
 * @param magTipusok the core's block types (`KNOWN_TYPES`)
 * @param berloTipusok the names of the tenant's declared types
 * @param magSablonKulcsok the core's template keys (the keys of `TEMPLATES`)
 */
export function ellenorizBerloSablonokat(
  lista: readonly BerloSablon[],
  magTipusok: readonly string[],
  berloTipusok: readonly string[],
  magSablonKulcsok: readonly string[],
): readonly BerloSablon[] {
  const latott = new Set<string>();
  for (const s of lista) {
    if (!NEV.test(s.kulcs)) throw new Error(`${LABEL} template „${s.kulcs}": a tenant template key is a berlo- prefixed kebab word (${NEV}).`);
    if (magSablonKulcsok.includes(s.kulcs)) throw new Error(`${LABEL} template „${s.kulcs}" collides with a core template.`);
    if (latott.has(s.kulcs)) throw new Error(`${LABEL} template „${s.kulcs}" declared twice.`);
    latott.add(s.kulcs);
    if (!s.cimke.trim()) throw new Error(`${LABEL} template „${s.kulcs}": empty Studio label.`);
    if (s.allow.length === 0) throw new Error(`${LABEL} template „${s.kulcs}": empty allow list — the template would allow no block.`);
    const ismeretlen = s.allow.filter((t) => !magTipusok.includes(t) && !berloTipusok.includes(t));
    if (ismeretlen.length > 0) {
      throw new Error(`${LABEL} template „${s.kulcs}": unknown block type(s) on the allow list: ${ismeretlen.join(', ')}.`);
    }
    const ketszer = s.allow.filter((t, i) => s.allow.indexOf(t) !== i);
    if (ketszer.length > 0) throw new Error(`${LABEL} template „${s.kulcs}": type(s) allowed twice: ${[...new Set(ketszer)].join(', ')}.`);
  }
  return lista;
}

/**
 * The tenant's image-slot patterns (`design-import-complete` 4.1) — pure, so the test measures its own lists. A key must
 * be a declared tenant type; a path is `/`-separated segments (a word or `*`) ending in `kep`.
 */
export function ellenorizKepMintakat(
  mintak: Readonly<Record<string, readonly string[]>>,
  tipusok: readonly BerloBlokkTipus[],
): Readonly<Record<string, readonly string[]>> {
  const deklaralt = new Set(tipusok.map((t) => t.tipus));
  for (const [tipus, utak] of Object.entries(mintak)) {
    if (!deklaralt.has(tipus as BerloBlokkTipus['tipus'])) {
      throw new Error(`${LABEL} kepMintak „${tipus}": csak a bérlő deklarált típusára állhat kép-minta (blokkTipusok).`);
    }
    for (const ut of utak) {
      const reszek = ut.split('/');
      if (reszek.at(-1) !== 'kep' || reszek.some((r) => r !== '*' && !/^[A-Za-z][A-Za-z0-9_]*$/.test(r))) {
        throw new Error(`${LABEL} kepMintak „${tipus}": a(z) „${ut}" út szavakból és *-ból áll, és kep-re végződik.`);
      }
    }
  }
  return mintak;
}

let kepMintaTar: Readonly<Record<string, readonly string[]>> | null = null;

/** The tenant's image-slot patterns, checked (the first call checks; a fault throws). `{}` without any. */
export function berloKepMintak(): Readonly<Record<string, readonly string[]>> {
  kepMintaTar ??= ellenorizKepMintakat((berlo as BerloAdat).kepMintak ?? {}, berloBlokkTipusok());
  return kepMintaTar;
}

let gyorsitotar: readonly BerloBlokkTipus[] | null = null;

/** A bérlő deklarált típusai, ellenőrizve (az első hívás ellenőriz, hiba esetén dob). */
export function berloBlokkTipusok(): readonly BerloBlokkTipus[] {
  // A szerződés típusán át: a friss bérlő, akinek nincs ilyen mezője, így is fordul.
  // Through the manifest (the theme's types + the manifest's); the templates are the core's AND the tenant's.
  gyorsitotar ??= ellenorizBerloTipusokat(bovitmenyekOlvas().blokkTipusok, KNOWN_TYPES, [
    ...Object.keys(TEMPLATES),
    ...bovitmenyekOlvas().sablonok.map((s) => s.kulcs),
  ]);
  return gyorsitotar;
}

let sablonTar: readonly BerloSablon[] | null = null;

/** The tenant's declared templates, checked (the first call checks; a fault throws). */
export function berloSablonok(): readonly BerloSablon[] {
  sablonTar ??= ellenorizBerloSablonokat(
    bovitmenyekOlvas().sablonok,
    KNOWN_TYPES,
    berloBlokkTipusok().map((t) => t.tipus),
    Object.keys(TEMPLATES),
  );
  return sablonTar;
}

/** The core's templates + the tenant's — what the Studio's template operation accepts. */
export function osszesSablonKulcs(): readonly string[] {
  return [...Object.keys(TEMPLATES), ...berloSablonok().map((s) => s.kulcs)];
}

/** Template key → Studio label for the tenant's templates (a core template's label is in `TEMPLATES`). */
export function berloSablonCimkek(): Readonly<Record<string, string>> {
  return Object.fromEntries(berloSablonok().map((s) => [s.kulcs, s.cimke]));
}

/** A mag 34 típusa + a bérlő típusai — a `validatePage` második argumentuma a szerver-hívóknál. */
export function osszesBlokkTipus(): readonly string[] {
  return [...KNOWN_TYPES, ...berloBlokkTipusok().map((t) => t.tipus)];
}

/** Tiszta: a sablon engedélylistája, bővítve az ezt a sablont engedő bérlő-típusokkal. */
export function allowBovitve(alap: readonly string[], kulcs: string, tipusok: readonly BerloBlokkTipus[]): readonly string[] {
  const sajat = tipusok.filter((t) => t.sablonok.includes(kulcs)).map((t) => t.tipus);
  return sajat.length === 0 ? alap : [...alap, ...sajat];
}

/**
 * `templates.ts`'s `allowFor` with the tenant's types AND templates — the server callers use this. A `berlo-` key
 * is a tenant template; an undeclared `berlo-` key throws with the declared list (not the core's key-shape error).
 */
export function allowForBerlo(kulcs: string): readonly string[] {
  const sajat = berloSablonok().find((s) => s.kulcs === kulcs);
  if (!sajat && kulcs.startsWith('berlo-')) {
    const ismert = berloSablonok().map((s) => s.kulcs);
    throw new Error(`${LABEL} unknown tenant template: ${JSON.stringify(kulcs)}. Declared (bovitmenyek.ts sablonok): ${ismert.join(', ') || '—'}.`);
  }
  return allowBovitve(sajat ? sajat.allow : allowFor(kulcs), kulcs, berloBlokkTipusok());
}

/** Típus → Studio-címke a bérlő típusaira (a szerkesztő propja; a mag-típusok címkéje a sajátja). */
export function berloTipusCimkek(): Readonly<Record<string, string>> {
  return Object.fromEntries(berloBlokkTipusok().map((t) => [t.tipus, t.cimke]));
}
