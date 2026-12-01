/**
 * THE BRAND KIT — `marka-keszlet` D1, D2. The closed shape, its reader, its checks, the merge and the hash.
 *
 * - **Closed** (principle 12): a stored document with another field reads as absent, with a warning naming the key
 *   only, never a value.
 * - **Checks before a save:** the three text pairs reach 4.5:1, the fonts come from the closed list with ő and ű, the
 *   texts stay within their limits. Every finding names the field, the measured value and the fix (principle 6).
 * - The contrast formula is the descriptor validator's (`scripts/berlo/leiro.mjs` `kontraszt`, WCAG 2.x).
 *
 * ⚠ Imports are RELATIVE (Node tests and the provisioner load this module).
 */
import { createHash } from 'node:crypto';

import { betuNevek, tamogatottBetu } from './betuk.ts';

export const MARKA_MAPPA = 'marka';
export const MARKA_ELO_KULCS = `${MARKA_MAPPA}/marka.json`;
export const MARKA_PISZKOZAT_KULCS = `${MARKA_MAPPA}/marka-draft.json`;
export const LOGO_MAPPA = `${MARKA_MAPPA}/logok`;
export const logoKulcs = (nev: string) => `${LOGO_MAPPA}/${nev}`;
export const LOGO_NEV_RE = /^[a-f0-9]{64}\.svg$/;

/** The core's dark ground (`src/tenant/layout/styles/globals.css` `--color-bg-primary`); `accentOnDark` is measured on it. */
export const SOTET_ALAP = '#16161c';
export const AA = 4.5;

export const KORLAT = { leiras: 600, szabaly: 200, szabalyDb: 12, tilos: 80, tilosDb: 30, minta: 400, mintaDb: 6, kepStilus: 400 } as const;

export type Hex = string;
export type MarkaSzinek = { readonly accent: Hex; readonly accentOnDark: Hex; readonly hatter: Hex; readonly tinta: Hex };
export type MarkaBetuk = { readonly cim: string; readonly torzs: string; readonly mono: string | null };
export type MarkaHang = { readonly leiras: string; readonly szabalyok: readonly string[]; readonly tilos: readonly string[]; readonly mintak: readonly string[] };
export type MarkaLogo = { readonly svg: string; readonly jel: string | null };

export type MarkaKeszlet = {
  readonly v: 1;
  readonly logo: MarkaLogo | null;
  readonly szinek: MarkaSzinek;
  readonly betuk: MarkaBetuk;
  readonly hang: MarkaHang;
  readonly kepStilus: string | null;
};

export const KESZLET_MEZOK = ['v', 'logo', 'szinek', 'betuk', 'hang', 'kepStilus'] as const;

/** A save's input: every top-level field optional (D4: merged onto the current kit). */
export type MarkaBemenet = {
  readonly logo?: { readonly svg: string; readonly jel?: string | null } | null;
  readonly szinek?: Partial<MarkaSzinek>;
  readonly betuk?: Partial<MarkaBetuk>;
  readonly hang?: Partial<MarkaHang>;
  readonly kepStilus?: string | null;
};

export type MarkaLelet = { readonly mezo: string; readonly kod: string; readonly uzenet: string };

const obj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const csakEzek = (x: Record<string, unknown>, mezok: readonly string[]) => Object.keys(x).every((k) => mezok.includes(k));
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const szovegLista = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');

// ── contrast (the `check:figures` / `leiro.mjs` formula) ───────────────────────────────────────────────────────

const luminancia = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const s = parseInt(h.slice(i, i + 2), 16) / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

export function kontraszt(a: Hex, b: Hex): number {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (l1! + 0.05) / (l2! + 0.05);
}

export const arany = (x: number) => `${(Math.floor(x * 10) / 10).toFixed(1).replace('.', ',')}:1`;

// ── the reader ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The stored kit, or `null` (with a warning naming the document and the rule) when it is not exactly the shape. */
export function keszletOlvas(x: unknown, hol = 'marka'): MarkaKeszlet | null {
  const rossz = (ok: string) => {
    console.warn(`[marka] ${hol}: the stored brand kit is not the closed shape (${ok}) — treated as absent`);
    return null;
  };
  if (!obj(x) || !csakEzek(x, KESZLET_MEZOK) || x.v !== 1) return rossz('fields or v');
  const l = x.logo;
  if (!(l === null || (obj(l) && csakEzek(l, ['svg', 'jel']) && typeof l.svg === 'string' && LOGO_NEV_RE.test(l.svg) && (l.jel === null || (typeof l.jel === 'string' && LOGO_NEV_RE.test(l.jel))))))
    return rossz('logo');
  const s = x.szinek;
  if (!obj(s) || !csakEzek(s, ['accent', 'accentOnDark', 'hatter', 'tinta']) || !['accent', 'accentOnDark', 'hatter', 'tinta'].every((k) => typeof s[k] === 'string' && HEX_RE.test(s[k] as string)))
    return rossz('szinek');
  const bt = x.betuk;
  if (!obj(bt) || !csakEzek(bt, ['cim', 'torzs', 'mono']) || typeof bt.cim !== 'string' || typeof bt.torzs !== 'string' || !(bt.mono === null || typeof bt.mono === 'string'))
    return rossz('betuk');
  const h = x.hang;
  if (!obj(h) || !csakEzek(h, ['leiras', 'szabalyok', 'tilos', 'mintak']) || typeof h.leiras !== 'string' || !szovegLista(h.szabalyok) || !szovegLista(h.tilos) || !szovegLista(h.mintak))
    return rossz('hang');
  if (!(x.kepStilus === null || typeof x.kepStilus === 'string')) return rossz('kepStilus');
  return {
    v: 1,
    logo: l === null ? null : { svg: (l as { svg: string }).svg, jel: (l as { jel: string | null }).jel },
    szinek: { accent: s.accent as string, accentOnDark: s.accentOnDark as string, hatter: s.hatter as string, tinta: s.tinta as string },
    betuk: { cim: bt.cim, torzs: bt.torzs, mono: bt.mono as string | null },
    hang: { leiras: h.leiras, szabalyok: [...h.szabalyok], tilos: [...h.tilos], mintak: [...h.mintak] },
    kepStilus: x.kepStilus as string | null,
  };
}

// ── the merge (D4) ─────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The input merged onto the current kit, top-level fields and their members: an omitted value keeps the current one.
 * The result may still lack fields (a first kit); `keszletHibak` names them.
 */
export function osszefesul(alap: MarkaKeszlet | null, be: MarkaBemenet): Record<string, unknown> {
  const logo =
    be.logo === undefined ? (alap?.logo ?? null) : be.logo === null ? null : { svg: be.logo.svg, jel: be.logo.jel === undefined ? (alap?.logo?.jel ?? null) : be.logo.jel };
  return {
    v: 1,
    logo,
    szinek: { ...(alap?.szinek ?? {}), ...definialt(be.szinek) },
    betuk: { mono: null, ...(alap?.betuk ?? {}), ...definialt(be.betuk) },
    hang: { szabalyok: [], tilos: [], mintak: [], ...(alap?.hang ?? {}), ...definialt(be.hang) },
    kepStilus: be.kepStilus === undefined ? (alap?.kepStilus ?? null) : be.kepStilus,
  };
}

const definialt = <T extends object>(x: T | undefined): Partial<T> =>
  x ? (Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)) as Partial<T>) : {};

// ── the checks (D2) ────────────────────────────────────────────────────────────────────────────────────────────

const SZIN_MEZOK = ['accent', 'accentOnDark', 'hatter', 'tinta'] as const;

/**
 * Every finding of a merged kit; an empty list means it is a valid `MarkaKeszlet` (fonts in their canonical spelling
 * through `kanonikus`). `logoVan` tells whether a named logo file is stored (the store answers it; tests pass a set).
 */
export function keszletHibak(k: Record<string, unknown>, logoVan: (nev: string) => boolean): MarkaLelet[] {
  const h: MarkaLelet[] = [];
  const add = (mezo: string, kod: string, uzenet: string) => h.push({ mezo, kod, uzenet });

  const s = (obj(k.szinek) ? k.szinek : {}) as Record<string, unknown>;
  const jo: Record<string, string> = {};
  for (const m of SZIN_MEZOK) {
    const v = s[m];
    if (v === undefined) add(`szinek.${m}`, 'hianyzik', `A szinek.${m} hiányzik. Adj meg egy hatjegyű hex színt, például #1f6feb.`);
    else if (typeof v !== 'string' || !HEX_RE.test(v)) add(`szinek.${m}`, 'rossz_szin', `A szinek.${m} nem hatjegyű hex szín. Így add meg: #rrggbb.`);
    else jo[m] = v;
  }
  const par = (elo: string, hat: string, mezo: string, mit: string) => {
    if (!jo[elo] || !(hat.startsWith('#') || jo[hat])) return;
    const alap = hat.startsWith('#') ? hat : jo[hat]!;
    const x = kontraszt(jo[elo]!, alap);
    if (x < AA)
      add(
        mezo,
        'kontraszt',
        `${mit} kontrasztja ${arany(x)}, legalább ${String(AA).replace('.', ',')}:1 kell, hogy a szöveg olvasható legyen. Válassz sötétebb vagy világosabb árnyalatot.`,
      );
  };
  par('tinta', 'hatter', 'szinek.tinta', `A szöveg színének (${jo.tinta}) a háttéren (${jo.hatter})`);
  par('accent', 'hatter', 'szinek.accent', `A kiemelő színnek (${jo.accent}) a háttéren (${jo.hatter})`);
  par('accentOnDark', SOTET_ALAP, 'szinek.accentOnDark', `A sötét alapra szánt kiemelő színnek (${jo.accentOnDark}) az oldal sötét alapján (${SOTET_ALAP})`);

  const bt = (obj(k.betuk) ? k.betuk : {}) as Record<string, unknown>;
  for (const m of ['cim', 'torzs'] as const) {
    const v = bt[m];
    if (typeof v !== 'string' || v.trim() === '') add(`betuk.${m}`, 'hianyzik', `A betuk.${m} hiányzik. Válassz a támogatott betűcsaládok közül: ${betuNevek().join(', ')}.`);
    else if (!tamogatottBetu(v))
      add(`betuk.${m}`, 'ismeretlen_betu', `A(z) „${v.slice(0, 60)}” nincs a támogatott betűcsaládok között. Ezek közül válassz, mind hordozza az ő és az ű betűt: ${betuNevek().join(', ')}.`);
  }
  if (bt.mono !== null && bt.mono !== undefined) {
    const t = typeof bt.mono === 'string' ? tamogatottBetu(bt.mono) : null;
    if (!t) add('betuk.mono', 'ismeretlen_betu', `A betuk.mono nincs a támogatott betűcsaládok között. Ezek közül válassz: ${betuNevek('mono').join(', ')}, vagy hagyd null értéken.`);
    else if (t.fajta !== 'mono') add('betuk.mono', 'nem_mono', `A betuk.mono csak egyforma szélességű betű lehet: ${betuNevek('mono').join(', ')}, vagy null.`);
  }

  const hg = (obj(k.hang) ? k.hang : {}) as Record<string, unknown>;
  if (typeof hg.leiras !== 'string' || hg.leiras.trim() === '') add('hang.leiras', 'hianyzik', 'A hang.leiras hiányzik. Két-három mondatban írd le, hogyan szól a márka.');
  else if (hg.leiras.length > KORLAT.leiras) add('hang.leiras', 'tul_hosszu', `A hang.leiras ${hg.leiras.length} karakter, legfeljebb ${KORLAT.leiras} lehet. Rövidítsd.`);
  const lista = (mezo: 'szabalyok' | 'tilos' | 'mintak', db: number, hossz: number) => {
    const v = hg[mezo];
    if (!szovegLista(v)) return add(`hang.${mezo}`, 'rossz_lista', `A hang.${mezo} szövegek listája kell legyen.`);
    if (v.length > db) add(`hang.${mezo}`, 'tul_sok', `A hang.${mezo} ${v.length} elemű, legfeljebb ${db} lehet. Tartsd meg a legfontosabbakat.`);
    v.forEach((e, i) => {
      if (e.trim() === '') add(`hang.${mezo}[${i}]`, 'ures', `A hang.${mezo} ${i + 1}. eleme üres. Töröld vagy írd meg.`);
      else if (e.length > hossz) add(`hang.${mezo}[${i}]`, 'tul_hosszu', `A hang.${mezo} ${i + 1}. eleme ${e.length} karakter, legfeljebb ${hossz} lehet.`);
    });
  };
  lista('szabalyok', KORLAT.szabalyDb, KORLAT.szabaly);
  lista('tilos', KORLAT.tilosDb, KORLAT.tilos);
  lista('mintak', KORLAT.mintaDb, KORLAT.minta);

  if (typeof k.kepStilus === 'string' && k.kepStilus.length > KORLAT.kepStilus)
    add('kepStilus', 'tul_hosszu', `A kepStilus ${k.kepStilus.length} karakter, legfeljebb ${KORLAT.kepStilus} lehet.`);

  const l = k.logo;
  if (l !== null && l !== undefined) {
    const lo = (obj(l) ? l : {}) as Record<string, unknown>;
    for (const m of ['svg', 'jel'] as const) {
      const v = lo[m];
      if (m === 'jel' && (v === null || v === undefined)) continue;
      if (typeof v !== 'string' || !LOGO_NEV_RE.test(v)) add(`logo.${m}`, 'rossz_logo_nev', `A logo.${m} a create_brand_upload feltöltésének válaszában kapott név legyen (64 hexa jegy és .svg).`);
      else if (!logoVan(v)) add(`logo.${m}`, 'logo_nincs', `A(z) ${v} logó nincs a Studio tárában. Töltsd fel a create_brand_upload jegyével, és a válaszban kapott nevet add meg.`);
    }
  }
  return h;
}

/** The fonts in their canonical spelling (the list's), once the checks passed. */
export function kanonikus(k: Record<string, unknown>): MarkaKeszlet {
  const kit = keszletOlvas(k, 'mentes');
  if (!kit) throw new Error('[marka] kanonikus: the kit is not the closed shape — call keszletHibak first');
  const nev = (n: string) => tamogatottBetu(n)?.nev ?? n;
  return { ...kit, betuk: { cim: nev(kit.betuk.cim), torzs: nev(kit.betuk.torzs), mono: kit.betuk.mono === null ? null : nev(kit.betuk.mono) } };
}

export const keszletJson = (k: MarkaKeszlet) => `${JSON.stringify(k, null, 2)}\n`;

/** The kit's identity: the canonical JSON plus the logo and mark bytes (D2). 16 hex characters. */
export function markaHash(k: MarkaKeszlet, logo: Uint8Array | null, jel: Uint8Array | null): string {
  const h = createHash('sha256').update(keszletJson(k));
  h.update('\0logo\0');
  if (logo) h.update(logo);
  h.update('\0jel\0');
  if (jel) h.update(jel);
  return h.digest('hex').slice(0, 16);
}

export const HASH_RE = /^[a-f0-9]{16}$/;
