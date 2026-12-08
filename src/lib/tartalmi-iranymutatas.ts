/**
 * TARTALMI IRÁNYMUTATÁS A BLOKK-MEZŐKÖN — a FELOLDÓ és a MÉRŐ (`hosted-tenants` 3.1, design D2/D6).
 *
 * Egy mezőhöz (blokk-típus + mező-út + a lap sablonja) egy KERETET ad: `maxKarakter`, `sortores`,
 * `maxSor`, `stilus`, `utkozes`. A minta a referencia `tartalmi-iranymutatas` change-e (2026-10-03):
 * ugyanaz a négy kulcs, ugyanaz a feloldási szabály, ugyanaz a mérés.
 *
 * ⚠ A TÁBLA NEM ITT ÁLL. A mag a feloldót és a típusokat adja; a preset-blokkok kereteit tartalmazó
 * TÁBLA bérlő-adat (`BerloAdat.tartalmiIranymutatas`, a bérlő `src/tenant/`-jében), mert a keret a
 * bérlő layoutjáról szól (D2: a layout a magon kívül él), és egy bérlő-blokk a saját sorát kapja. Ez a
 * modul ezért SEMMIT nem importál: minden függvény paraméterben kapja a táblát, és egy semleges,
 * kitalált táblán mérhető (`tartalmi-iranymutatas.test.ts`). A bérlő táblájára kötött változat a
 * `tartalmi-iranymutatas-berlo.ts`.
 *
 * ⚠ AMIT A MÉRŐ NEM BIZONYÍT: grafémát és KÉNYSZERÍTETT sortörést (`\n`, U+2028) számol, nem
 * renderelt sort. A renderelt sor a betűtől, a hasáb szélességétől és az elválasztástól függ: egy
 * `maxSor`-on belüli szöveg keskeny hasábon így is három sorba törhet. A keret a szerkesztő korai
 * jelzése, nem layout-bizonyíték. A `[szöveg](/út)` link-jelölés a forrás hosszába beleszámít.
 *
 * Mindenhol FIGYELMEZTETÉS, sehol elutasítás: a keret túllépése miatt egyetlen író sem utasít el.
 */

/** Egy mező kerete. Minden kulcs elhagyható, kivéve a `forras`-t. */
export type Iranymutatas = {
  /** Legfeljebb ennyi graféma; a kényszerített sortörés nem számít bele. */
  maxKarakter?: number;
  /** Megengedett-e egyáltalán kényszerített sortörés (`\n` / U+2028). */
  sortores?: 'tilos' | 'megengedett';
  /** Legfeljebb ennyi kényszerített sor (törések + 1). A renderelt sor HELYETTESÍTŐJE, l. a fejlécet. */
  maxSor?: number;
  /** Kulcs a bérlő hangnem-szabályainak `stilusok` térképébe (pl. `bizonyitek`). */
  stilus?: string;
  /** Mi romlik el a lapon, ha a szabály sérül — a figyelmeztetés mellé kerül. */
  utkozes?: string;
  /** Honnan jön az érték: mérés, szabály vagy döntés. A szerkesztőhöz nem megy ki. */
  forras: string;
};

/** A keret, ahogy az MCP és a Studio adja egy mező mellé: a szabály-kulcsok, `forras` nélkül. */
export type IranymutatasValasz = Omit<Iranymutatas, 'forras'>;

/** Blokk-típus → mező-minta (`/`-út, listaelemre `*`) → keret. */
export type BlokkIranymutatasok = Readonly<Record<string, Readonly<Record<string, Iranymutatas>>>>;

/** Sablon-kulcs → blokk-típus → mező-minta → a felülírt kulcsok. */
export type SablonFeluliras = Readonly<
  Record<string, Readonly<Record<string, Readonly<Record<string, Partial<Iranymutatas>>>>>>
>;

/** A bérlő teljes keret-táblája (`BerloAdat.tartalmiIranymutatas`). */
export type IranymutatasTabla = {
  blokkok: BlokkIranymutatasok;
  sablonFeluliras?: SablonFeluliras;
};

/* ── út → minta ─────────────────────────────────────────────────────────────── */

/** `items/3/a` → `items/*\/a`: a konkrét út minta-alakja (a szám-szegmens `*` lesz). */
export function mintaBol(mezoUt: string): string {
  return mezoUt
    .split('/')
    .map((resz) => (/^\d+$/.test(resz) ? '*' : resz))
    .join('/');
}

/**
 * Egy blokk-azonosítós mező-út (az MCP és az ajtó alakja: `<blockId>/<mező>`, pl. `faq/items/2/q`)
 * → a tábla mintája (`items/*\/q`). Az első szegmens a blokk azonosítója, az elesik.
 */
export function mintaMezoUtbol(ut: string): string {
  const per = ut.indexOf('/');
  return mintaBol(per < 0 ? '' : ut.slice(per + 1));
}

/**
 * The kit text block's paragraphs are running text: a limit the design run MEASURED on a sample never caps them below
 * what one field write takes (`MAX_VALUE_CHARS`, `studio/page-fields.ts`; a test keeps them equal). A site with a
 * design installed keeps the measured row (paragraph 20 once refused every legal page).
 */
const RUNNING_TEXT_BLOCKS: readonly string[] = ['tenant-text', 'berlo-text'];
const RUNNING_TEXT_MAX = 5000;

/* ── a feloldó ─────────────────────────────────────────────────────────────── */

/**
 * A FELOLDÓ: a blokk-bejegyzés, rá kulcsonként a sablon felülírása. Nincs öröklés és nincs
 * alapérték: a táblában nem szereplő mező → `null` (nincs keret, nincs figyelmeztetés). A konkrét
 * utat is elfogadja (`items/0/q`) — a minta-alakra hozás itt történik.
 */
export function feloldIranymutatas(
  tabla: IranymutatasTabla,
  blokkTipus: string,
  mezoUt: string,
  sablon?: string,
): Iranymutatas | null {
  const minta = mintaBol(mezoUt);
  const alap = tabla.blokkok[blokkTipus]?.[minta];
  if (!alap) return null;
  const felul = sablon ? tabla.sablonFeluliras?.[sablon]?.[blokkTipus]?.[minta] : undefined;
  const ir = felul ? { ...alap, ...felul } : { ...alap };
  const running = minta === 'paragraphs/*' && RUNNING_TEXT_BLOCKS.includes(blokkTipus) && ir.forras.startsWith('measured:');
  if (running && ir.maxKarakter !== undefined) ir.maxKarakter = Math.max(ir.maxKarakter, RUNNING_TEXT_MAX);
  return ir;
}

/** A keret, ahogy kimegy: `forras` nélkül. `null` marad `null`. */
export function iranymutatasValasz(ir: Iranymutatas | null): IranymutatasValasz | null {
  if (!ir) return null;
  const { forras: _forras, ...tobbi } = ir;
  void _forras;
  return tobbi;
}

/**
 * A TELJES tábla egy sablonra feloldva — amit a Studio egy lappal együtt a kliensnek küld: a
 * kliens a saját sablonjára feloldott értékeket kapja, nem a táblát és a felülírásait.
 */
export function sablonIranymutatasai(
  tabla: IranymutatasTabla,
  sablon?: string,
): Record<string, Record<string, IranymutatasValasz>> {
  const ki: Record<string, Record<string, IranymutatasValasz>> = {};
  for (const [tipus, mezok] of Object.entries(tabla.blokkok)) {
    for (const minta of Object.keys(mezok)) {
      const ir = iranymutatasValasz(feloldIranymutatas(tabla, tipus, minta, sablon));
      if (ir) (ki[tipus] ??= {})[minta] = ir;
    }
  }
  return ki;
}

/* ── a mérő ────────────────────────────────────────────────────────────────── */

export type IranymutatasSzabaly = 'maxKarakter' | 'sortores' | 'maxSor';

export type Lelet = {
  szabaly: IranymutatasSzabaly;
  /** Amit mértünk: grafémák, kényszerített sorok vagy a törések száma. */
  mert: number;
  /** A határ, amit átlépett (`0` a tiltott törésnél). */
  hatar: number;
  utkozes?: string;
};

const TORES = /\n|\u2028/g;
const szegmentalo =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('hu', { granularity: 'grapheme' }) : null;

/** A szöveg grafémái a kényszerített sortörései NÉLKÜL. */
export function karakterSzam(szoveg: string): number {
  const toresNelkul = szoveg.replace(TORES, '');
  if (!szegmentalo) return [...toresNelkul.normalize('NFC')].length;
  return Array.from(szegmentalo.segment(toresNelkul)).length;
}

/** A kényszerített sortörések száma (`\n` vagy U+2028). */
export function toresSzam(szoveg: string): number {
  return (szoveg.match(TORES) ?? []).length;
}

/** Minden szabály, amit a szöveg sért. Üres tömb = a kereten belül. */
export function ellenoriz(szoveg: string, ir: Iranymutatas): Lelet[] {
  const leletek: Lelet[] = [];
  const extra = ir.utkozes ? { utkozes: ir.utkozes } : {};
  const karakter = karakterSzam(szoveg);
  const toresek = toresSzam(szoveg);
  if (ir.maxKarakter !== undefined && karakter > ir.maxKarakter) {
    leletek.push({ szabaly: 'maxKarakter', mert: karakter, hatar: ir.maxKarakter, ...extra });
  }
  if (ir.sortores === 'tilos' && toresek > 0) {
    leletek.push({ szabaly: 'sortores', mert: toresek, hatar: 0, ...extra });
  }
  if (ir.maxSor !== undefined && toresek + 1 > ir.maxSor) {
    leletek.push({ szabaly: 'maxSor', mert: toresek + 1, hatar: ir.maxSor, ...extra });
  }
  return leletek;
}

/* ── egy lap-dokumentum bejárása ───────────────────────────────────────────── */

/** Minden string egy érték alatt, `/`-úttal (listaelem indexszel). */
function* szovegMezok(ertek: unknown, ut: string): Generator<[string, string]> {
  if (typeof ertek === 'string') yield [ut, ertek];
  else if (Array.isArray(ertek)) for (let i = 0; i < ertek.length; i++) yield* szovegMezok(ertek[i], ut ? `${ut}/${i}` : String(i));
  else if (ertek && typeof ertek === 'object')
    for (const [k, v] of Object.entries(ertek)) yield* szovegMezok(v, ut ? `${ut}/${k}` : k);
}

/** A lap-dokumentum annyija, amennyit a mérő olvas (a `PageDocument` szűkebb alakja). */
export type IranymutatasLap = {
  template?: string;
  blocks?: readonly { id: string; type: string; props?: unknown }[];
};

export type MezoLelet = Lelet & {
  blokkId: string;
  blokkTipus: string;
  /** `/`-út a blokk propjain belül, listaelem indexszel (`items/0/q`). */
  mezo: string;
};

/** Egy lap-dokumentum minden keret-lelete, és hány keretes mezőt mért. */
export function lapLeletei(tabla: IranymutatasTabla, lap: IranymutatasLap): { leletek: MezoLelet[]; mezoSzam: number } {
  const leletek: MezoLelet[] = [];
  let mezoSzam = 0;
  for (const blokk of lap.blocks ?? []) {
    for (const [mezo, szoveg] of szovegMezok(blokk.props ?? {}, '')) {
      const ir = feloldIranymutatas(tabla, blokk.type, mezo, lap.template);
      if (!ir) continue;
      mezoSzam++;
      for (const l of ellenoriz(szoveg, ir)) leletek.push({ ...l, blokkId: blokk.id, blokkTipus: blokk.type, mezo });
    }
  }
  return { leletek, mezoSzam };
}

/**
 * Egy író tool tanácsadó figyelmeztetése (az írás ettől még megtörténik). Angol kulcsok, mint az
 * MCP-felület többi része; a `rule` a keret kulcsa.
 */
export type IranymutatasFigyelmeztetes = {
  field: string;
  rule: IranymutatasSzabaly;
  measured: number;
  limit: number;
  risk?: string;
};

export function figyelmeztetes(field: string, l: Lelet): IranymutatasFigyelmeztetes {
  return { field, rule: l.szabaly, measured: l.mert, limit: l.hatar, ...(l.utkozes ? { risk: l.utkozes } : {}) };
}

/**
 * Figyelmeztetések blokk-azonosítós mező-értékekre (`<blockId>/<mező>` → szöveg) egy lapon: a
 * blokk-típus a lapból jön, a minta az útból. Ismeretlen blokk vagy keret nélküli mező: csend.
 */
export function mezokFigyelmeztetesei(
  tabla: IranymutatasTabla,
  lap: IranymutatasLap,
  ertekek: Readonly<Record<string, string>>,
): IranymutatasFigyelmeztetes[] {
  const ki: IranymutatasFigyelmeztetes[] = [];
  for (const [ut, szoveg] of Object.entries(ertekek)) {
    const blokkId = ut.slice(0, Math.max(0, ut.indexOf('/')));
    const blokk = lap.blocks?.find((b) => b.id === blokkId);
    if (!blokk) continue;
    const ir = feloldIranymutatas(tabla, blokk.type, mintaMezoUtbol(ut), lap.template);
    if (!ir) continue;
    for (const l of ellenoriz(szoveg, ir)) ki.push(figyelmeztetes(ut, l));
  }
  return ki;
}
