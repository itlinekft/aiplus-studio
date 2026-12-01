/**
 * THE BRAND APPLY RECORD — `marka-keszlet` D6. One closed JSON document, `content/marka/munka.json`
 * (`marka/munka.json` in the store). The Studio (save, read, the go-live request) and the provisioner's worker
 * (`services/provisioner/src/marka-munka.ts`, through the GitHub API) read and write the same shape from here.
 *
 * - **Closed** (principle 12): another field or state reads as absent, with a warning.
 * - **States:** `varakozik → fut → elonezeten → elesites-kerve → elesitve`; `hiba` from `fut` and `elesites-kerve`;
 *   `elonezeten → elesitve` when a design go-live took the brand along. A new draft replaces the record (D4), except
 *   while `fut` or `elesites-kerve`.
 * - **No free text from a runner:** an error is a code; its sentence comes from `MARKA_HIBAK`.
 *
 * ⚠ PURE and dependency-free; imports are RELATIVE.
 */
import { HASH_RE } from './keszlet.ts';

export const MUNKA_KULCS = 'marka/munka.json';
export const MUNKA_REPO_UT = `content/${MUNKA_KULCS}`;

export const MARKA_ALLAPOTOK = ['varakozik', 'fut', 'elonezeten', 'elesites-kerve', 'elesitve', 'hiba'] as const;
export type MarkaAllapot = (typeof MARKA_ALLAPOTOK)[number];

/** While in one of these the worker uses the draft: a new save is refused. */
export const FOGLALT_ALLAPOTOK: readonly MarkaAllapot[] = ['fut', 'elesites-kerve'];
/** A `fut` record older than this with no live lock is a crashed run. */
export const ELAVULT_ORA = 6;

const ATMENETEK: Readonly<Record<MarkaAllapot, readonly MarkaAllapot[]>> = {
  varakozik: ['fut'],
  fut: ['elonezeten', 'hiba'],
  elonezeten: ['elesites-kerve', 'elesitve'],
  'elesites-kerve': ['elesitve', 'hiba'],
  elesitve: [],
  hiba: [],
};

export const atmenetEngedett = (honnan: MarkaAllapot, hova: MarkaAllapot) => ATMENETEK[honnan].includes(hova);

export const MARKA_HIBA_KODOK = ['alkalmazas_bukott', 'elesites_bukott', 'kinezet_elonezeten', 'elonezet_elavult', 'piszkozat_hianyzik', 'futtato_megszakadt'] as const;
export type MarkaHibaKod = (typeof MARKA_HIBA_KODOK)[number];

export type MarkaMunka = {
  readonly v: 1;
  readonly allapot: MarkaAllapot;
  /** The draft's hash (`markaHash`) this record applies. */
  readonly hash: string;
  readonly kerte: string;
  readonly kerve: string;
  readonly frissitve: string;
  readonly lepesek: readonly { readonly allapot: MarkaAllapot; readonly ido: string }[];
  readonly elonezet: string | null;
  readonly hiba: { readonly kod: MarkaHibaKod } | null;
  readonly elesites: { readonly kerte: string; readonly kerve: string } | null;
  readonly elesitve: string | null;
};

export const MUNKA_MEZOK = ['v', 'allapot', 'hash', 'kerte', 'kerve', 'frissitve', 'lepesek', 'elonezet', 'hiba', 'elesites', 'elesitve'] as const;

const iso = (x: unknown): x is string => typeof x === 'string' && !Number.isNaN(Date.parse(x));
const allapot = (x: unknown): x is MarkaAllapot => (MARKA_ALLAPOTOK as readonly string[]).includes(String(x));
const obj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const csakEzek = (x: Record<string, unknown>, mezok: readonly string[]) => Object.keys(x).every((k) => mezok.includes(k));

export function munkaOlvas(x: unknown): MarkaMunka | null {
  const rossz = (ok: string) => {
    console.warn(`[marka] munka.json: the stored record is not the closed shape (${ok}) — treated as absent`);
    return null;
  };
  if (!obj(x) || !csakEzek(x, MUNKA_MEZOK) || x.v !== 1) return rossz('fields or v');
  if (!allapot(x.allapot) || typeof x.hash !== 'string' || !HASH_RE.test(x.hash)) return rossz('allapot or hash');
  if (typeof x.kerte !== 'string' || !iso(x.kerve) || !iso(x.frissitve)) return rossz('kerte, kerve or frissitve');
  if (!Array.isArray(x.lepesek) || !x.lepesek.every((l) => obj(l) && csakEzek(l, ['allapot', 'ido']) && allapot(l.allapot) && iso(l.ido))) return rossz('lepesek');
  if (!(x.elonezet === null || (typeof x.elonezet === 'string' && /^https:\/\//.test(x.elonezet)))) return rossz('elonezet');
  const h = x.hiba;
  if (!(h === null || (obj(h) && csakEzek(h, ['kod']) && (MARKA_HIBA_KODOK as readonly string[]).includes(String(h.kod))))) return rossz('hiba');
  const e = x.elesites;
  if (!(e === null || (obj(e) && csakEzek(e, ['kerte', 'kerve']) && typeof e.kerte === 'string' && iso(e.kerve)))) return rossz('elesites');
  if (!(x.elesitve === null || iso(x.elesitve))) return rossz('elesitve');
  return {
    v: 1,
    allapot: x.allapot,
    hash: x.hash,
    kerte: x.kerte,
    kerve: x.kerve,
    frissitve: x.frissitve,
    lepesek: (x.lepesek as { allapot: MarkaAllapot; ido: string }[]).map((l) => ({ allapot: l.allapot, ido: l.ido })),
    elonezet: x.elonezet as string | null,
    hiba: h === null ? null : { kod: (h as { kod: MarkaHibaKod }).kod },
    elesites: e === null ? null : { kerte: (e as { kerte: string }).kerte, kerve: (e as { kerve: string }).kerve },
    elesitve: x.elesitve as string | null,
  };
}

export const munkaJson = (m: MarkaMunka) => `${JSON.stringify(m, null, 2)}\n`;

export function ujMunka(be: { hash: string; kerte: string; most: Date }): MarkaMunka {
  const ido = be.most.toISOString();
  return { v: 1, allapot: 'varakozik', hash: be.hash, kerte: be.kerte, kerve: ido, frissitve: ido, lepesek: [{ allapot: 'varakozik', ido }], elonezet: null, hiba: null, elesites: null, elesitve: null };
}

/** A state change; throws on a move the table forbids. */
export function atmenet(m: MarkaMunka, hova: MarkaAllapot, most: Date, extra: Partial<Pick<MarkaMunka, 'elonezet' | 'hiba' | 'elesites' | 'elesitve'>> = {}): MarkaMunka {
  if (!atmenetEngedett(m.allapot, hova)) throw new Error(`[marka] ${m.hash}: ${m.allapot} → ${hova} is not an allowed move`);
  const ido = most.toISOString();
  return { ...m, ...extra, allapot: hova, frissitve: ido, lepesek: [...m.lepesek, { allapot: hova, ido }] };
}

/** The marker the worker writes as the first line of `src/tenant/szomarka.ts` (D6). */
export const markaJelolo = (hash: string) => `/* marka-keszlet: ${hash} — a Studio márkakészletéből (scripts/berlo/marka.mjs) */`;
export function jeloloOlvas(szomarka: string | null | undefined): string | null {
  return szomarka ? (/^\/\* marka-keszlet: ([a-f0-9]{16}) /.exec(szomarka)?.[1] ?? null) : null;
}
