/**
 * A BÉRLŐ-SAJÁT BLOKKTÍPUSOK — `hosted-tenants` 5.4a (D22).
 *
 * A regiszter (`registry.ts`) a mag 34 típusát ismeri, zártan. Egy téma (D22) hozhat saját
 * blokkot (pl. galéria): a bérlő a `berlo.blockTypes`-ban deklarálja, a renderelőt a saját
 * `BLOCK_COMPONENTS`-táblájába teszi (a layout a bérlőé, D2). A mag innen tudja meg, hogy a típus
 * LÉTEZIK (`validatePage`), melyik sablon ENGEDI (`allowFor`), és mi a Studio-CÍMKÉJE.
 *
 * A deklaráció hibája (`tenant-` előtag nélküli név, mag-típussal ütköző név, kettőzés, ismeretlen sablon)
 * az első olvasáskor DOB, a hiba nevével — egy némán eldobott típus a Studióban „ismeretlen
 * blokktípus"-ként bukna, a forrás megnevezése nélkül.
 *
 * A referencia-bérlő ma nem deklarál ilyet: a mag-kimenete bájtra azonos (`check:azonossag`).
 *
 * `tenant-extension-points`, tasks 3.1/3.3 (D3): the types arrive through the tenant's extension manifest
 * (`src/lib/tenant-extensions.ts`: the theme's `berlo.blockTypes` + the manifest's `blockTypes`), and a tenant may
 * bring its OWN TEMPLATES too (`tenant-*` key, `TenantTemplate`): `validatePage`, `allowFor` and the Studio know them alike.
 *
 * ⚠ CSAK SZERVER-OLDALRÓL importálandó. A `block-model.ts` és a `templates.ts` NEM hívja ezt:
 * mindkettőt a nyilvános layout-komponensek is importálják, és a bérlő-belépő (`tenant/index.ts`,
 * a szabály-JSON-okkal) így a kliens-csomagba kerülne. A szerver-hívók (`read.ts`, `lifecycle.ts`,
 * `lap-olvasas.ts`, `sablon-muvelet.ts`) adják át a bővített készletet; a Studio-szerkesztő a
 * címkéket propként kapja (`studio/page.tsx`).
 */
import { berlo } from '../../tenant/index.ts';
import { readTenantExtensions } from '../tenant-extensions.ts';
import type { BerloAdat, TenantBlockType, TenantTemplate } from '../tenant-szerzodes.ts';
import { routing } from '../../i18n/routing.ts';
import { validatePage } from './block-model.ts';
import { KNOWN_TYPES } from './registry.ts';
import { TEMPLATES, allowFor } from './templates.ts';
import { isTenantName } from './tenant-names.ts';

// ⚠ Kettőspont NÉLKÜL: a Tailwind a `src/`-t osztály-jelöltekért olvassa, és a szögletes zárójeles, kettőspontos szóból
// CSS-szabályt gyárt (mérve 2026-10-04: `check:azonossag` A1 a `_css.txt`-ben).
const LABEL = '[berlo-tipusok]';
const NEV = /^tenant-[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * A deklaráció ellenőrzése — tiszta függvény, hogy a teszt a saját listájával mérhessen.
 * @param sablonKulcsok a létező sablon-kulcsok (`TEMPLATES` kulcsai)
 */
export function ellenorizBerloTipusokat(
  lista: readonly TenantBlockType[],
  magTipusok: readonly string[],
  sablonKulcsok: readonly string[],
): readonly TenantBlockType[] {
  const latott = new Set<string>();
  for (const t of lista) {
    if (!NEV.test(t.type)) {
      throw new Error(`${LABEL} „${t.type}": a bérlő-típus neve tenant-előtagú kebab-szó (${NEV}).`);
    }
    if (magTipusok.includes(t.type)) throw new Error(`${LABEL} „${t.type}" ütközik egy mag-típussal.`);
    if (latott.has(t.type)) throw new Error(`${LABEL} „${t.type}" kétszer deklarálva.`);
    latott.add(t.type);
    if (!t.label.trim()) throw new Error(`${LABEL} „${t.type}": üres Studio-címke.`);
    const ismeretlen = t.templates.filter((s) => !sablonKulcsok.includes(s));
    if (ismeretlen.length > 0) {
      throw new Error(`${LABEL} „${t.type}": ismeretlen sablon(ok): ${ismeretlen.join(', ')}. Ismert: ${sablonKulcsok.join(', ')}.`);
    }
    if (t.samples !== undefined) ellenorizMintakat(t, magTipusok);
  }
  return lista;
}

const sima = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v));

/** Is the value JSON data all the way down (no function, undefined, symbol, bigint, class instance, cycle-free by depth)? */
const jsonAdat = (v: unknown, melyseg = 0): boolean => {
  if (melyseg > 50) return false;
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.every((x) => jsonAdat(x, melyseg + 1));
  return sima(v) && Object.values(v).every((x) => jsonAdat(x, melyseg + 1));
};

/**
 * `live-block-types` D6: a declared sample is a plain JSON object, under a language of the site, and a one-block page
 * with it passes `validatePage` (type, allow list, id, the shapes it knows — no props schema exists at runtime).
 */
function ellenorizMintakat(t: TenantBlockType, magTipusok: readonly string[]): void {
  if (!sima(t.samples)) throw new Error(`${LABEL} „${t.type}": samples is an object keyed by language.`);
  for (const [nyelv, minta] of Object.entries(t.samples)) {
    if (!(routing.locales as readonly string[]).includes(nyelv)) {
      throw new Error(`${LABEL} „${t.type}": samples names the language "${nyelv}", which the site does not serve (${routing.locales.join(', ')}).`);
    }
    if (t.templates.length === 0) throw new Error(`${LABEL} „${t.type}": a type with samples names at least one template.`);
    if (!sima(minta) || !jsonAdat(minta)) throw new Error(`${LABEL} „${t.type}": the "${nyelv}" sample is not a plain JSON object.`);
    try {
      validatePage(
        {
          path: 'sample-check',
          template: t.templates[0] as never,
          allow: [t.type],
          blocks: [{ id: 'sample', type: t.type, props: structuredClone(minta) }],
        },
        [...magTipusok, t.type],
      );
    } catch (e) {
      throw new Error(`${LABEL} „${t.type}": the "${nyelv}" sample fails validatePage: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
    }
  }
}

/**
 * Checks the tenant's templates (`tenant-extension-points`, task 3.3) — a pure function, in the style of the type check.
 * @param magTipusok the core's block types (`KNOWN_TYPES`)
 * @param berloTipusok the names of the tenant's declared types
 * @param magSablonKulcsok the core's template keys (the keys of `TEMPLATES`)
 */
export function ellenorizBerloSablonokat(
  lista: readonly TenantTemplate[],
  magTipusok: readonly string[],
  berloTipusok: readonly string[],
  magSablonKulcsok: readonly string[],
): readonly TenantTemplate[] {
  const latott = new Set<string>();
  for (const s of lista) {
    if (!NEV.test(s.key)) throw new Error(`${LABEL} template „${s.key}": a tenant template key is a tenant- prefixed kebab word (${NEV}).`);
    if (magSablonKulcsok.includes(s.key)) throw new Error(`${LABEL} template „${s.key}" collides with a core template.`);
    if (latott.has(s.key)) throw new Error(`${LABEL} template „${s.key}" declared twice.`);
    latott.add(s.key);
    if (!s.label.trim()) throw new Error(`${LABEL} template „${s.key}": empty Studio label.`);
    if (s.allow.length === 0) throw new Error(`${LABEL} template „${s.key}": empty allow list — the template would allow no block.`);
    const ismeretlen = s.allow.filter((t) => !magTipusok.includes(t) && !berloTipusok.includes(t));
    if (ismeretlen.length > 0) {
      throw new Error(`${LABEL} template „${s.key}": unknown block type(s) on the allow list: ${ismeretlen.join(', ')}.`);
    }
    const ketszer = s.allow.filter((t, i) => s.allow.indexOf(t) !== i);
    if (ketszer.length > 0) throw new Error(`${LABEL} template „${s.key}": type(s) allowed twice: ${[...new Set(ketszer)].join(', ')}.`);
  }
  return lista;
}

/**
 * The tenant's image-slot patterns (`design-import-complete` 4.1) — pure, so the test measures its own lists. A key must
 * be a declared tenant type; a path is `/`-separated segments (a word or `*`) ending in `kep`.
 */
export function ellenorizKepMintakat(
  mintak: Readonly<Record<string, readonly string[]>>,
  tipusok: readonly TenantBlockType[],
): Readonly<Record<string, readonly string[]>> {
  // self-install image slot: a core type too: its renderer is the tenant's layout, so the theme that draws its image declares it
  // (the preset's `landing-contact`). The core's own `DEKLARALT_KEP_MINTAK` stays for the core-drawn prose sections.
  const deklaralt = new Set<string>([...tipusok.map((t) => t.type), ...KNOWN_TYPES]);
  for (const [tipus, utak] of Object.entries(mintak)) {
    if (!deklaralt.has(tipus)) {
      throw new Error(`${LABEL} kepMintak „${tipus}": an image pattern may name only a core type or a declared tenant type (blockTypes).`);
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

let gyorsitotar: readonly TenantBlockType[] | null = null;

/** A bérlő deklarált típusai, ellenőrizve (az első hívás ellenőriz, hiba esetén dob). */
export function berloBlokkTipusok(): readonly TenantBlockType[] {
  // A szerződés típusán át: a friss bérlő, akinek nincs ilyen mezője, így is fordul.
  // Through the manifest (the theme's types + the manifest's); the templates are the core's AND the tenant's.
  gyorsitotar ??= ellenorizBerloTipusokat(readTenantExtensions().blockTypes, KNOWN_TYPES, [
    ...Object.keys(TEMPLATES),
    ...readTenantExtensions().templates.map((s) => s.key),
  ]);
  return gyorsitotar;
}

let sablonTar: readonly TenantTemplate[] | null = null;

/** The tenant's declared templates, checked (the first call checks; a fault throws). */
export function berloSablonok(): readonly TenantTemplate[] {
  sablonTar ??= ellenorizBerloSablonokat(
    readTenantExtensions().templates,
    KNOWN_TYPES,
    berloBlokkTipusok().map((t) => t.type),
    Object.keys(TEMPLATES),
  );
  return sablonTar;
}

/** The core's templates + the tenant's — what the Studio's template operation accepts. */
export function osszesSablonKulcs(): readonly string[] {
  return [...Object.keys(TEMPLATES), ...berloSablonok().map((s) => s.key)];
}

/** Template key → Studio label for the tenant's templates (a core template's label is in `TEMPLATES`). */
export function berloSablonCimkek(): Readonly<Record<string, string>> {
  return Object.fromEntries(berloSablonok().map((s) => [s.key, s.label]));
}

/** A mag 34 típusa + a bérlő típusai — a `validatePage` második argumentuma a szerver-hívóknál. */
export function osszesBlokkTipus(): readonly string[] {
  return [...KNOWN_TYPES, ...berloBlokkTipusok().map((t) => t.type)];
}

/** Tiszta: a sablon engedélylistája, bővítve az ezt a sablont engedő bérlő-típusokkal. */
export function allowBovitve(alap: readonly string[], kulcs: string, tipusok: readonly TenantBlockType[]): readonly string[] {
  const sajat = tipusok.filter((t) => t.templates.includes(kulcs)).map((t) => t.type);
  return sajat.length === 0 ? alap : [...alap, ...sajat];
}

/**
 * `templates.ts`'s `allowFor` with the tenant's types AND templates — the server callers use this. A `tenant-` key
 * is a tenant template; an undeclared `tenant-` key throws with the declared list (not the core's key-shape error).
 */
export function allowForBerlo(kulcs: string): readonly string[] {
  const sajat = berloSablonok().find((s) => s.key === kulcs);
  if (!sajat && isTenantName(kulcs)) {
    const ismert = berloSablonok().map((s) => s.key);
    throw new Error(`${LABEL} unknown tenant template: ${JSON.stringify(kulcs)}. Declared (extensions.ts templates): ${ismert.join(', ') || '—'}.`);
  }
  return allowBovitve(sajat ? sajat.allow : allowFor(kulcs), kulcs, berloBlokkTipusok());
}

/** Típus → Studio-címke a bérlő típusaira (a szerkesztő propja; a mag-típusok címkéje a sajátja). */
export function berloTipusCimkek(): Readonly<Record<string, string>> {
  return Object.fromEntries(berloBlokkTipusok().map((t) => [t.type, t.label]));
}
