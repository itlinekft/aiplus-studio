/**
 * A SAROKKÁRTYA — `sarokkartya` change, D2/D3 (`openspec/changes/sarokkartya/design.md`).
 *
 * A legyezett kártya a képernyő jobb alsó sarkában. A TARTALMA tár-dokumentum
 * (`sarokkartyak/<kulcs>.<nyelv>.json`), az oldal-alapértelmezés a gyökéren (`sarokkartya.json`),
 * a lap választása a lap-dokumentum felső szintű `sarokkartya` mezője. Ez a modul a típus, a kulcsok
 * és a validálás — React és tár-hozzáférés NÉLKÜL, mert a `check:sarokkartya` kapu Node-ból tölti.
 *
 * ⚠ Az importok RELATÍVAK és kiterjesztésesek: Node `--experimental-strip-types` tölti.
 */

/**
 * A NÉVVEL ELLÁTOTT JEL-KÉSZLET. A rajzok a `src/tenant/layout/components/sarokkartya/jelek.tsx`-ben élnek, UGYANEZEKKEL
 * a nevekkel — a kettő egyezését teszt méri (`jelek.test.ts`). Új jel = új név itt ÉS rajz ott.
 */
export const JEL_NEVEK = ['tablazat-rendszer'] as const;
export type JelNev = (typeof JEL_NEVEK)[number];

export const isJelNev = (v: unknown): v is JelNev =>
  typeof v === 'string' && (JEL_NEVEK as readonly string[]).includes(v);

/** Egy kártya egy nyelven. Minden mező kötelező — a kártya nem tud „félig" megjelenni. */
export type Sarokkartya = {
  kulcs: string;
  /** A kártya fő sora („Szabadulnál az Exceltől?"). */
  felirat: string;
  /** Az alsó, akcentusos sor, nyíllal („Nézd meg, mit javaslunk"). */
  alcim: string;
  /** A cél NYILVÁNOS útja, vezető `/`-rel, nyelvi előtag nélkül (`/excel-helyett`). */
  cel: string;
  jel: JelNev;
  /** Az elrejtő gomb akadálymentes neve („Elrejtés"). */
  bezar: string;
};

/** Az oldal-alapértelmezés. `alap: null` = alapból nincs kártya. */
export type SarokkartyaBeallitas = { alap: string | null };

/**
 * FOGLALT kulcsok: a Studio/MCP választás két nem-kártya értéke (`none` = nincs, `default` = az
 * oldal-alapértelmezés). Kártya nem viselheti őket — különben a választás kétértelmű volna.
 */
export const FOGLALT_KULCSOK = ['none', 'default'] as const;

/** A kártya-kulcs alakja: kisbetű, szám, kötőjel — ugyanaz, mint egy út-szegmens. */
export const KARTYA_KULCS_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const KARTYAK_PREFIX = 'sarokkartyak/';
export const BEALLITAS_KULCS = 'sarokkartya.json';
export const kartyaKulcs = (kulcs: string, nyelv: string): string => `${KARTYAK_PREFIX}${kulcs}.${nyelv}.json`;

/** A mezők, amik NEM üres stringek kell legyenek. */
const SZOVEG_MEZOK = ['felirat', 'alcim', 'bezar'] as const;

/**
 * Egy kártya-dokumentum hibái, NEVESÍTETT kóddal (a kapu `ERROR SK-<kód>` sort ír belőlük).
 * Üres tömb = érvényes. A `vart` a fájlnévből jövő kulcs: a dokumentum `kulcs` mezője ezzel egyezzen.
 */
export type KartyaHiba = { kod: 'SK-MEZO' | 'SK-JEL' | 'SK-KULCS'; uzenet: string };

export function kartyaHibai(raw: unknown, vart: string): KartyaHiba[] {
  const hibak: KartyaHiba[] = [];
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return [{ kod: 'SK-MEZO', uzenet: 'a dokumentum nem objektum' }];
  }
  const d = raw as Record<string, unknown>;
  if ((FOGLALT_KULCSOK as readonly string[]).includes(vart)) {
    hibak.push({ kod: 'SK-KULCS', uzenet: `a "${vart}" foglalt kulcs (${FOGLALT_KULCSOK.join(', ')}) — kártya nem viselheti` });
  }
  if (d.kulcs !== vart) {
    hibak.push({ kod: 'SK-KULCS', uzenet: `a "kulcs" mező ${JSON.stringify(d.kulcs)}, a fájlnév szerint "${vart}"` });
  }
  for (const m of SZOVEG_MEZOK) {
    if (typeof d[m] !== 'string' || (d[m] as string).trim() === '') {
      hibak.push({ kod: 'SK-MEZO', uzenet: `hiányzó vagy üres "${m}"` });
    }
  }
  if (typeof d.cel !== 'string' || !d.cel.startsWith('/')) {
    hibak.push({ kod: 'SK-MEZO', uzenet: `a "cel" nyilvános út kell legyen, vezető "/"-rel — ez: ${JSON.stringify(d.cel)}` });
  }
  if (!isJelNev(d.jel)) {
    hibak.push({ kod: 'SK-JEL', uzenet: `ismeretlen jel: ${JSON.stringify(d.jel)} — ismert: ${JEL_NEVEK.join(', ')}` });
  }
  return hibak;
}

/** Futásidejű validálás: érvényes kártya, vagy DOB a nevesített hibákkal. */
export function validateSarokkartya(raw: unknown, vart: string, forras: string): Sarokkartya {
  const hibak = kartyaHibai(raw, vart);
  if (hibak.length > 0) {
    throw new Error(
      `[sarokkartya] érvénytelen kártya-dokumentum — ${forras}: ` + hibak.map((h) => `${h.kod} ${h.uzenet}`).join('; '),
    );
  }
  return raw as Sarokkartya;
}

/** Az oldal-beállítás validálása: `{ alap: string | null }`, a kulcs alakjával. */
export function validateBeallitas(raw: unknown, forras: string): SarokkartyaBeallitas {
  const d = raw as Record<string, unknown> | null;
  const alap = d?.alap;
  if (d === null || typeof d !== 'object' || !('alap' in d) || (alap !== null && (typeof alap !== 'string' || !KARTYA_KULCS_RE.test(alap)))) {
    throw new Error(`[sarokkartya] érvénytelen oldal-beállítás — ${forras}: az "alap" kártya-kulcs vagy null kell legyen.`);
  }
  return { alap: alap as string | null };
}
