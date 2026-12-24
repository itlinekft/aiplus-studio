/**
 * ÉRTÉK-ALAPÚ MEZŐ-FA — mi szerkeszthető egy blokk props-fájában, és milyen FAJTÁBAN.
 *
 * `studio-editor-fields` 1.1 · D1. Referencia: `a referencia `src/lib/studio/lap-mezo-fa.ts`.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * MIÉRT ÉRTÉK-alapú, és nem típus-katalógus
 * ══════════════════════════════════════════════════════════════════════════
 * A `BlockPropsByType` FORDÍTÁSI idejű típus-map — futásidőben nincs belőle séma. A fa
 * ezért a props ÉRTÉKEIBŐL vezeti le a csomópontokat: string → szöveg, string-tömb →
 * lista, objektum-tömb → kártyák, objektum → csoport, minden más → technikai.
 *
 * ⚠ A referencia `jegyzet` fajtája (`indok` mező) itt NINCS: ilyen kulcs az
 * a tárban nem fordul elő (mérve 2026-09-25, 12 dokumentum).
 *
 * ⚠ TISZTA MODUL, SZÁNDÉKOSAN: a kliens-komponens is importálja, tehát ide NEM kerülhet
 * szerver-oldali függőség. A tár (`ajto-allapot.ts`) és a nyelvi igazítás is innen veszi az
 * út-olvasást, a tömb-fajtát és az ürítést — egy szabály, egy hely.
 */
import type { PropUt } from './ajto.ts';
import { freeKey, isValidKey, KEY_FIELD } from '../blocks/item-key.ts';
import { CASE_STATUSES } from '../blocks/solution-blocks.ts';
import { KAPCSOLAT_TIPUSOK } from '../urlap/mezok.ts';

/**
 * NEM SZERKESZTHETŐ mező-nevek. A tiltás a LEVÉL kulcsnevére néz, bárhol áll a fában.
 *
 * ⚠ MÉRVE, NEM BECSÜLVE (2026-09-24, a `content/pages/` 12 dokumentumán): minden
 * string-levél kulcsát és értékkészletét kigyűjtve. A becslés itt konkrétan tévedett
 * volna — a `basis` és az `emphasis` szerkezeti NÉVNEK hangzik, de mindkettő PRÓZA
 * (több mondatos ügyfél-leírás), tehát szerkeszthető marad.
 *
 * Amit tiltunk, és miért:
 *   `id`, `type`   — azonosság és regiszter-kulcs (28, illetve 13 külön érték). Az
 *                    átírásuk a blokk kötését bontaná el, nem a szövegét.
 *   `key`          — az objektum-tömb elemének nyelvfüggetlen kulcsa (`item-key.ts`).
 *                    A nyelvi igazítás ezen párosít; átírva a fordítás némán elárvulna.
 *   `href`         — útvonal. Az ajtóból írt link a `check:nav`/`check:sitemap`
 *                    kapukat buktatná, és az érték nem próza.
 *   `glyph`, `by`  — ikon-regiszter kulcsok (16, illetve 3 érték).
 *   `backdrop`,
 *   `surfaceStart`,
 *   `status`       — zárt értékkészlet (2-2 érték). Szabad szöveg némán érvénytelen
 *                    értéket adna, amit a renderelő elejt.
 *   `pad`          — Tailwind osztály-string (`py-16 md:py-24`), nem mondat.
 *
 * ⚠ Ez ENGEDÉKENY lista, szándékosan: ami nem szerepel rajta és string-levél, az
 * próza. A fordítottja (engedélylista) minden új blokktípusnál némán letiltaná az
 * új mezőket, és az ajtó szegényebb lenne, mint a felület.
 */
export const NEM_SZERKESZTHETO_MEZOK: ReadonlySet<string> = new Set([
  'id',
  'type',
  KEY_FIELD,
  'glyph',
  // `solution-video` — fájl-útvonal, nem mondat; elgépelve halott lejátszót adna.
  'src',
  'poster',
  // The YouTube link carries an id, not a sentence; mistyped, the player would vanish.
  'youtube',
  'by',
  'backdrop',
  'surfaceStart',
  // A termék-jel kulcsa (`termek-jelek.ts`) — zárt értékkészlet, nem mondat.
  'mark',
  'status',
  'pad',
  // `content-page-blocks` 1.3. `kind`, `tone`, `accent` — ZÁRT értékkészlet (4, 6, 2 érték):
  // a renderelő ismeretlen `kind`/`tone`-ra DOB, tehát szabad szöveg itt a lapot törné.
  // `slug`, `npmPackage`, `repoBase` — a táblázat URL-jeit ezekből építi a renderelő;
  // nem próza, és átírva a sor némán rossz repóra mutatna.
  'kind',
  'tone',
  'accent',
  'slug',
  'npmPackage',
  'repoBase',
  // `content-pages-wave2`: zárt értékkészletek és mért margók — szabad szöveg a lapot törné.
  'emphasisStyle',
  'gap',
  // `first-tenant-fixes` D1: a kapcsolat-űrlap mező-fajtája — zárt lista (`urlap/mezok.ts`), nem mondat.
  'fajta',
  'meta',
  'side',
  'figure',
  // `content-pages-wave3`: horgony-azonosító, mért levegő, kódok és dátum — nem próza.
  'anchor',
  'heroPad',
  'tag',
  'date',
  'thumbnail',
  // `design-hero-and-photo-fidelity` D1: closed values the theme run reads from the design; free text would be ignored.
  'pictureLayout',
  'pictureSpan',
  'pictureCaption',
]);

/**
 * LINK FIELDS — `link-target-edit` D4. Written like a text, but checked for their form (`link/link-form.ts`) in the
 * door and again on the page save. Until 2026-11-27 `href` was on the list above (a free link could break
 * `check:nav`/`check:sitemap`); the save's link check now carries that guard.
 */
export const LINK_MEZOK: ReadonlySet<string> = new Set(['href']);

/**
 * `form-field-types` D2: a form field's option list is kept on a clone, in the source language until translated; an
 * emptied list would make the clone invalid (a choice field needs 1–20 options).
 */
const MEGTARTOTT_LISTAK: ReadonlySet<string> = new Set(['opciok']);

/** `map-embed` D5: a map's embed address is kept on a clone, like a link (it is an address, not a text to rewrite). */
export const MEGTARTOTT_CIMEK: ReadonlySet<string> = new Set(['embed']);

/** A clone or an emptied block keeps these values (the non-editable keys, the links, `link-target-edit` D4, and the option lists). */
const MEGTARTOTT = (kulcs: string | null): boolean =>
  kulcs !== null && (NEM_SZERKESZTHETO_MEZOK.has(kulcs) || LINK_MEZOK.has(kulcs) || MEGTARTOTT_LISTAK.has(kulcs) || MEGTARTOTT_CIMEK.has(kulcs));

/**
 * RÖGZÍTETT SZERKEZETŰ ÁGAK — a tömbjeik POZICIONÁLISAK, nem elem-listák.
 *
 * ⚠ MÉRVE 2026-09-25: a `solution-figure` ábráján soronként `links.length === nodes.length - 1`
 * (20/20 sor) — a `links[i]` az `i`. és `i+1`. csomópont KÖZTI nyíl, az üres `{}` a sima nyíl.
 * Egy csomópont felvétele vagy egy nyíl törlése egymagában SZÉTTÖRNÉ az ábrát, és a
 * nyilaknak nincs címük, amiből kulcs képződhetne (a `keyArray` joggal megállt rajtuk).
 *
 * Ami következik: az ág alatti tömbök NEM kapnak kulcsot, NINCS rajtuk elem-művelet, és a
 * nyelvi igazítás NEM nyúl hozzájuk. A SZÖVEG (csomópont-feliratok, képaláírás) szerkeszthető
 * marad — eltérés a referencia `TECHNIKAI_AGAK`-jától, ahol a szöveg is zárt: itt a
 * feliratok látható próza.
 */
export const ROGZITETT_AGAK: ReadonlySet<string> = new Set(['figure']);

/** Rögzített szerkezetű ág alatt áll-e az út (bármely string-szegmense). */
export function rogzitettUton(ut: PropUt): boolean {
  return ut.some((sz) => typeof sz === 'string' && ROGZITETT_AGAK.has(sz));
}

export type MezoCsomopont =
  /** Egy string prop. `szerkesztheto: false` = tiltólistás, olvashatóan, szerkesztés nélkül.
   *  `ertekek` = választható mező (D3): a felület listából választ, szabad szöveg nincs. */
  | { fajta: 'szoveg'; mezo: string; ut: PropUt; ertek: string; szerkesztheto: boolean; ertekek?: readonly string[] }
  /** Szám, logikai, vegyes tömb — kiírva, nem szerkeszthető. */
  | { fajta: 'technikai'; mezo: string; ut: PropUt; ertek: string }
  /** `string[]` — sorok. */
  | { fajta: 'lista'; mezo: string; ut: PropUt; rogzitett: boolean; elemek: { ut: PropUt; ertek: string }[] }
  /** Objektum-tömb — kártyák. */
  | {
      fajta: 'kartyak';
      mezo: string;
      ut: PropUt;
      /** Rögzített szerkezetű ág alatt: szöveg igen, elem-művelet nem (`ROGZITETT_AGAK`). */
      rogzitett: boolean;
      elemek: { ut: PropUt; kulcs: string | null; gyerekek: MezoCsomopont[] }[];
    }
  /** Beágyazott objektum. */
  | { fajta: 'csoport'; mezo: string; ut: PropUt; gyerekek: MezoCsomopont[] };

/**
 * A VÁLASZTHATÓ MEZŐK — `studio-door-1-7` D3. Blokktípus → tiltólistás kulcs → a megengedett értékek.
 *
 * ⚠ KIVÉTEL a tiltólista alól, nem a tiltólista gyengítése: a kulcs a `NEM_SZERKESZTHETO_MEZOK`-on
 * marad, és CSAK az itt felsorolt (típus, kulcs) párok válnak választhatóvá — a lista egyik elemére.
 * A szabad szöveg itt a renderelőt némán törné (ismeretlen `status` → nincs címke), a lista ezt zárja ki.
 *
 * ⚠ MÉRVE 2026-09-27: a `backdrop` és a `surfaceStart` a lap FEJLÉCÉBEN él (sablon-szint), nem
 * blokk-propban — ez a regiszter nem fedi őket. Következő jelöltek: `kind`, `tone`, `accent`.
 */
export const VALASZTHATO_MEZOK: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  'solution-cases': { status: CASE_STATUSES },
};

/** A (blokktípus, kulcs) megengedett értékei, vagy `null`, ha a mező nem választható. */
export function valaszthatoErtekek(tipus: string | undefined, kulcs: string): readonly string[] | null {
  if (tipus === undefined) return null;
  return VALASZTHATO_MEZOK[tipus]?.[kulcs] ?? null;
}

type Rekord = Record<string, unknown>;

export const objektum = (v: unknown): v is Rekord =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * A TÖMB ALAKJA — egyetlen helyen: a fa (mit rendereljen) és a tár (`elemFelvesz`: milyen
 * elemet fűzzön a végére) is ezt kérdezi.
 *
 * ⚠ Az ÜRES tömb `lista` — `every()` üresen igaz —, és ez szándékos (referencia): üres
 * tömbbe üres SZÖVEG fűzhető, kártya-sablon viszont nem klónozható a semmiből.
 * `null` = vegyes elemtartalom: nem szerkesztjük, a néma átalakítás volna a rossz alak.
 */
export function tombFajta(elemek: readonly unknown[]): 'lista' | 'kartyak' | null {
  if (elemek.every((e) => typeof e === 'string')) return 'lista';
  if (elemek.every(objektum)) return 'kartyak';
  return null;
}

function csomopont(mezo: string, ertek: unknown, ut: PropUt, tipus?: string): MezoCsomopont {
  // ⚠ A KÉP nem szöveg-fa (`studio-images` D1): a belső `url`/`alt`/`forras` string-levelei itt
  // SZERKESZTHETŐ prózának látszanának, és egy `mezoIr` a mért képet kitalált úttal írná felül.
  // A képet a `kepBeallit` / `set_block_image` írja, egészben.
  if (mezo === 'kep' && ertek !== null && typeof ertek === 'object' && !Array.isArray(ertek)) {
    const url = (ertek as Rekord).url;
    return { fajta: 'technikai', mezo, ut, ertek: typeof url === 'string' ? url : '(kép)' };
  }
  if (typeof ertek === 'string') {
    const ertekek = valaszthatoErtekek(tipus, mezo);
    if (ertekek !== null) return { fajta: 'szoveg', mezo, ut, ertek, szerkesztheto: true, ertekek };
    return { fajta: 'szoveg', mezo, ut, ertek, szerkesztheto: !NEM_SZERKESZTHETO_MEZOK.has(mezo) };
  }
  if (Array.isArray(ertek)) {
    const tomb = tombFajta(ertek);
    // ⚠ A tiltólistás kulcs alatti string-tömb (mérve: `glyph` 2×) NEM lista: a sorai
    // ikon-kulcsok, nem próza — a mezoIr is elutasítaná őket.
    if (tomb === 'lista' && !NEM_SZERKESZTHETO_MEZOK.has(mezo)) {
      return {
        fajta: 'lista',
        mezo,
        ut,
        rogzitett: rogzitettUton(ut),
        elemek: ertek.map((e, i) => ({ ut: [...ut, i], ertek: e as string })),
      };
    }
    if (tomb === 'kartyak' && ertek.length > 0) {
      return {
        fajta: 'kartyak',
        mezo,
        ut,
        rogzitett: rogzitettUton(ut),
        elemek: ertek.map((e, i) => {
          const k = (e as Rekord)[KEY_FIELD];
          return {
            ut: [...ut, i],
            kulcs: typeof k === 'string' && k.trim() !== '' ? k : null,
            gyerekek: objektumFa(e as Rekord, [...ut, i], tipus),
          };
        }),
      };
    }
    return { fajta: 'technikai', mezo, ut, ertek: ertek.map(String).join(', ') || '(üres)' };
  }
  if (objektum(ertek)) {
    return { fajta: 'csoport', mezo, ut, gyerekek: objektumFa(ertek, ut, tipus) };
  }
  return { fajta: 'technikai', mezo, ut, ertek: ertek === undefined ? '—' : String(ertek) };
}

function objektumFa(props: Rekord, ut: PropUt, tipus?: string): MezoCsomopont[] {
  return Object.entries(props).map(([mezo, ertek]) => csomopont(mezo, ertek, [...ut, mezo], tipus));
}

/** Egy blokk props-fájának szerkesztő-nézete — a felület EZT rendereli. A `tipus` a választható
 *  mezőkhöz kell (D3); nélküle minden tiltólistás mező csak olvasható. */
export function mezoFa(props: Record<string, unknown>, tipus?: string): MezoCsomopont[] {
  // `studio-form-panel` D4: a contact block's form has its own panel; the generic list keeps everything else
  if (tipus !== undefined && KAPCSOLAT_TIPUSOK.includes(tipus) && Object.hasOwn(props, 'urlap')) {
    const { urlap: _panelE, ...tobbi } = props;
    return objektumFa(tobbi, [], tipus);
  }
  return objektumFa(props, [], tipus);
}

/** Az út végigolvasása. `undefined`, ha bárhol elakad. */
export function olvassUt(gyoker: unknown, ut: PropUt): unknown {
  let hol: unknown = gyoker;
  for (const szegmens of ut) {
    if (hol === null || typeof hol !== 'object') return undefined;
    if (typeof szegmens === 'number') {
      if (!Array.isArray(hol) || szegmens < 0 || szegmens >= hol.length) return undefined;
      hol = hol[szegmens];
      continue;
    }
    if (Array.isArray(hol)) return undefined;
    if (!Object.hasOwn(hol as object, szegmens)) return undefined;
    hol = (hol as Rekord)[szegmens];
  }
  return hol;
}

/**
 * Az út mentén MÁSOLVA csere: a `fn` a régi értékből az újat adja. A nem érintett ágak
 * megosztottak maradnak. Csak LÉTEZŐ úton ír — a hívó előbb `olvassUt`-tal ellenőriz.
 */
export function csereljUt(gyoker: unknown, ut: PropUt, fn: (regi: unknown) => unknown): unknown {
  if (ut.length === 0) return fn(gyoker);
  const [fej, ...farok] = ut;
  if (typeof fej === 'number') {
    if (!Array.isArray(gyoker)) return gyoker;
    const masolat = [...gyoker];
    masolat[fej] = csereljUt(masolat[fej], farok, fn);
    return masolat;
  }
  if (!objektum(gyoker)) return gyoker;
  return { ...gyoker, [fej]: csereljUt(gyoker[fej], farok, fn) };
}

/**
 * A szövegek ÜRÍTÉSE egy klónban — a kártya-sablon ÉS a nyelvi igazítás új eleme is ezt
 * használja (két ürítő a rosszabbik irányba csúszna szét).
 *
 * A tiltólistás kulcsok (ikon, zárt értékkészlet, `key`, `id`) és a linkek (`LINK_MEZOK`) MEGMARADNAK; a
 * nem-string levelek (szám, logikai) is. A string-tömbök kiürülnek — egy klónozott
 * kártya ne vigye át a forrás bekezdéseit.
 */
export function uritSzovegeket(ertek: unknown, kulcs: string | null = null): unknown {
  if (typeof ertek === 'string') {
    return MEGTARTOTT(kulcs) ? ertek : '';
  }
  if (Array.isArray(ertek)) {
    if (MEGTARTOTT(kulcs)) return [...ertek];
    if (tombFajta(ertek) === 'lista') return [];
    return ertek.map((e) => uritSzovegeket(e, kulcs));
  }
  if (objektum(ertek)) {
    // ⚠ A `kep` az üres klónból KIESIK (a referencia viselkedése): egy üresített `url` érvénytelen
    // képet hagyna, a megtartott pedig a forrás képét vinné át — a slot a deklarált mintából újra megvan.
    return Object.fromEntries(
      Object.entries(ertek)
        .filter(([k]) => k !== 'kep')
        .map(([k, v]) => [k, uritSzovegeket(v, k)]),
    );
  }
  return ertek;
}

/**
 * Clones the first card/row in an object array into an empty template element with a fresh unique `key` (and `id`,
 * when present). Shared by the Studio door (`elemFelvesz`) and MCP (`studio_set_page_fields` sequential append).
 */
export function klonozKartyaElemet(elemek: readonly unknown[]): Record<string, unknown> {
  const foglalt = new Set<string>();
  for (const e of elemek) {
    if (objektum(e)) {
      const k = e[KEY_FIELD];
      if (isValidKey(k)) foglalt.add(k);
      if (typeof e.id === 'string') foglalt.add(e.id);
    }
  }
  const kulcs = freeKey('uj-elem', foglalt);
  const klon = uritSzovegeket(elemek[0]) as Record<string, unknown>;
  return {
    ...klon,
    ...(typeof klon.id === 'string' ? { id: kulcs } : {}),
    [KEY_FIELD]: kulcs,
  };
}
