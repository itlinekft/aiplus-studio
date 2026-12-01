/**
 * A CLAUDE „DESIGN SYSTEM" → THE BRAND KIT — `marka-keszlet` D5.
 *
 * From 2026-12-14 a brand identity designed in Claude is a „Design System" artifact; its `project/tokens.json` holds
 * the colours (`color.tokens[]`: `{ name, value: hex | { <theme>: hex }, usage }`, the themes in `color.themes[]`) and
 * the font families (`type.families`: `{ sans: "…", … }`). This module maps them onto the kit's roles by a fixed name
 * table. It never guesses between two candidates: a role with differing candidates is ambiguous, a role with none is
 * missing, and both are returned with what was found, so the client's Claude asks the person (the skill's job).
 *
 * ⚠ PURE. The input is untrusted JSON: anything not of the expected shape is ignored, never thrown on.
 */
import type { MarkaBemenet } from './keszlet.ts';

export type LekepezesSzerep = 'szinek.accent' | 'szinek.accentOnDark' | 'szinek.hatter' | 'szinek.tinta' | 'betuk.torzs' | 'betuk.cim' | 'betuk.mono';
export type Jelolt = { readonly token: string; readonly ertek: string };
export type Lekepezes = {
  readonly javaslat: MarkaBemenet;
  /** Roles with differing candidates: the person decides. */
  readonly ketseges: readonly { readonly mezo: LekepezesSzerep; readonly jeloltek: readonly Jelolt[] }[];
  /** Roles with no candidate in the tokens. */
  readonly hianyzik: readonly LekepezesSzerep[];
};

const obj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const kulcs = (s: string) => s.toLowerCase().replace(/[\s_]+/g, '-');
const HEX6 = /^#[0-9a-f]{6}$/i;
const HEX3 = /^#[0-9a-f]{3}$/i;

function hex(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (HEX6.test(s)) return s.toLowerCase();
  if (HEX3.test(s)) return `#${[...s.slice(1)].map((c) => c + c).join('')}`.toLowerCase();
  return null;
}

/** The names per role, in order (D5's table). A name matches exactly or with a `-500` / `-main` / `-default` tail. */
const SZIN_NEVEK: Readonly<Record<'accent' | 'accentOnDark' | 'hatter' | 'tinta', readonly string[]>> = {
  accent: ['accent', 'brand', 'primary', 'kiemelo', 'elsodleges'],
  accentOnDark: ['accent-on-dark', 'accent-dark', 'brand-dark', 'primary-dark', 'primary-on-dark'],
  hatter: ['background', 'bg', 'surface', 'paper', 'canvas', 'hatter'],
  tinta: ['foreground', 'fg', 'text', 'ink', 'on-background', 'tinta', 'szoveg'],
};
const VEG = ['', '-500', '-main', '-default', '-base'];
const illik = (nev: string, lista: readonly string[]) => lista.some((n) => VEG.some((v) => kulcs(nev) === `${n}${v}` || kulcs(nev) === `color-${n}${v}`));

type Token = { readonly nev: string; readonly vilagos: string | null; readonly sotet: string | null };

function tokenekOlvas(t: Record<string, unknown>): Token[] {
  const szin = obj(t.color) ? t.color : {};
  const temak = Array.isArray(szin.themes) ? szin.themes.filter(obj).map((x) => String(x.id ?? '')) : [];
  const vilagosTema = temak.find((x) => /light|vilagos/i.test(x)) ?? temak[0] ?? null;
  const sotetTema = temak.find((x) => /dark|sotet/i.test(x)) ?? null;
  const ki: Token[] = [];
  for (const x of Array.isArray(szin.tokens) ? szin.tokens : []) {
    if (!obj(x) || typeof x.name !== 'string') continue;
    const v = x.value;
    if (obj(v)) {
      const vil = hex(vilagosTema ? v[vilagosTema] : undefined) ?? hex(Object.values(v)[0]);
      ki.push({ nev: x.name, vilagos: vil, sotet: sotetTema ? hex(v[sotetTema]) : null });
    } else ki.push({ nev: x.name, vilagos: hex(v), sotet: null });
  }
  return ki;
}

/** The mapping. `tokens` is the parsed `project/tokens.json`. */
export function designSystemLekepez(tokens: unknown): Lekepezes {
  const t = obj(tokens) ? tokens : {};
  const lista = tokenekOlvas(t);
  const ketseges: { mezo: LekepezesSzerep; jeloltek: Jelolt[] }[] = [];
  const hianyzik: LekepezesSzerep[] = [];
  const szinek: Record<string, string> = {};

  const dont = (mezo: LekepezesSzerep, jeloltek: Jelolt[]): string | null => {
    const kulonbozo = [...new Set(jeloltek.map((j) => j.ertek))];
    if (kulonbozo.length === 1) return kulonbozo[0]!;
    if (kulonbozo.length === 0) hianyzik.push(mezo);
    else ketseges.push({ mezo, jeloltek });
    return null;
  };

  for (const szerep of ['accent', 'hatter', 'tinta'] as const) {
    const j = lista.filter((x) => x.vilagos && illik(x.nev, SZIN_NEVEK[szerep])).map((x) => ({ token: x.nev, ertek: x.vilagos! }));
    const v = dont(`szinek.${szerep}`, j);
    if (v) szinek[szerep] = v;
  }
  // accentOnDark: its own token names first; else the accent tokens' dark-theme value.
  const sajat = lista.filter((x) => illik(x.nev, SZIN_NEVEK.accentOnDark)).map((x) => ({ token: x.nev, ertek: (x.sotet ?? x.vilagos)! })).filter((x) => x.ertek);
  const sotetbol = lista.filter((x) => x.sotet && illik(x.nev, SZIN_NEVEK.accent)).map((x) => ({ token: `${x.nev} (sötét téma)`, ertek: x.sotet! }));
  const aod = dont('szinek.accentOnDark', sajat.length ? sajat : sotetbol);
  if (aod) szinek.accentOnDark = aod;

  const tipus = obj(t.type) ? t.type : {};
  const csaladok = obj(tipus.families) ? tipus.families : {};
  const csalad = (nevek: readonly string[]): Jelolt[] =>
    nevek.flatMap((n) => (typeof csaladok[n] === 'string' && (csaladok[n] as string).trim() ? [{ token: `type.families.${n}`, ertek: (csaladok[n] as string).trim() }] : []));
  const elso = (j: Jelolt[]) => j[0]?.ertek ?? null;
  const betuk: Record<string, string | null> = {};
  const torzs = elso(csalad(['body', 'text', 'sans', 'serif']));
  if (torzs) betuk.torzs = torzs;
  else hianyzik.push('betuk.torzs');
  const cim = elso(csalad(['heading', 'display', 'title'])) ?? torzs;
  if (cim) betuk.cim = cim;
  else hianyzik.push('betuk.cim');
  betuk.mono = elso(csalad(['mono', 'code']));

  return {
    javaslat: {
      ...(Object.keys(szinek).length ? { szinek } : {}),
      betuk: betuk as MarkaBemenet['betuk'],
    },
    ketseges,
    hianyzik,
  };
}

/**
 * The explicit input over the mapping: an explicit field settles its role. Returns the merged input and the roles
 * still unsettled (ambiguous or missing and not given explicitly).
 */
export function lekepezesEsBemenet(l: Lekepezes, be: MarkaBemenet): { readonly bemenet: MarkaBemenet; readonly nyitott: Lekepezes['ketseges']; readonly hianyzik: readonly LekepezesSzerep[] } {
  const megadva = (m: LekepezesSzerep) => {
    const [cs, k] = m.split('.') as ['szinek' | 'betuk', string];
    const x = be[cs] as Record<string, unknown> | undefined;
    return x !== undefined && x[k] !== undefined;
  };
  const bemenet: MarkaBemenet = {
    ...be,
    szinek: { ...(l.javaslat.szinek ?? {}), ...(be.szinek ?? {}) },
    betuk: { ...(l.javaslat.betuk ?? {}), ...(be.betuk ?? {}) },
  };
  return { bemenet, nyitott: l.ketseges.filter((k) => !megadva(k.mezo)), hianyzik: l.hianyzik.filter((m) => !megadva(m)) };
}
