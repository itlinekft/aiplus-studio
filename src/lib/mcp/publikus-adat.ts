/**
 * A NYILVÁNOS MCP ADATFORRÁSAI — DETERMINISZTIKUS, MODELL NÉLKÜL — 6.3.
 *
 * ## ⚠⚠ NINCS NYELVI MODELL A HURKOBAN
 *
 * Minden függvény itt tiszta leképezés a GONDOZOTT, publikus adatmodulokról. Nincs
 * `fetch`, nincs modell-hívás, nincs generálás. Ugyanaz a hívás ugyanazt adja — a
 * `search` „nincs találat"-ot MOND, nem valószínű választ fogalmaz meg.
 *
 * Indok a specből: mérőszám, idézet vagy hivatkozás NEM található ki. Egy agent, ami egy
 * kitalált számot kap egy cég saját MCP-szerveréről, azt hitelesnek fogja idézni.
 *
 * ## ⚠⚠ A KÉT TILALOM, MEZŐNKÉNT KIVÁLASZTVA — SOHA SPREAD-DEL
 *
 * A `REGISZTRÁLT ADATOK` tartalmazzák a `seat` és a `registrationNumber` mezőt (ma
 * `null`, de a `org.ts` kimondja: *„a pillanatban, ahogy ez kitöltődik"*, minden felület
 * állítaná). Egy `{...REGISTERED_DETAILS}` itt ma ártalmatlan volna, és a kitöltés
 * NAPJÁN válna szivárgássá, némán. Ezért **mezőnként** válogatunk, és selftest méri.
 *
 * Ugyanígy: megbízót NEM nevezünk meg. A gondozott források (`llms.ts`, `services.ts`)
 * maguk is ezzel a szabállyal íródtak — ez a réteg nem lazíthat rajtuk.
 */
// ⚠⚠ EZ A MODUL NEM IMPORTÁLJA AZ ADATMODULOKAT — BEFECSKENDEZVE KAPJA ŐKET, ÉS EZ MÉRÉS.
//
// A bérlő-réteg adatmoduljai (2026-09-28-ig `src/data/*`) egymást KITERJESZTÉS NÉLKÜL importálják (`from './geo'`), amit a
// `node --test --experimental-strip-types` nem old fel — mérve: `Cannot find module
// .../src/data/geo`. Ha ez a modul közvetlenül importálná őket, **selftestet nem lehetne
// rá írni**, és a néma zöld pont ott állna elő, ahol a szivárgást mérni kell.
//
// ⚠ És a befecskendezés egy MÁSODIK dolgot is lehetővé tesz, ami enélkül nem menne: a
// selftest KITÖLTÖTT székhellyel is lefuttathatja a leképezést, és megmérheti, hogy a cím
// AKKOR SEM jön ki. Egy mai `null`-ra épülő állítás csak azt mérné, hogy ma üres a mező.
//
// A produkciós összeszerelés: `publikus-forrasok.ts`.
/** A válasz nyelve: a bérlő egyik nyelve (hosted-tenants 1.6; típus-import, a selftest Node-ból fut). */
import type { locales as berloNyelvek } from '../../tenant/nyelvek.ts';

export type Nyelv = (typeof berloNyelvek)[number];

export type Localized = { readonly [K in Nyelv]: string };

/** Amit ez a réteg a gondozott adatmodulokból KÉR. ⚠ Szűken: amit nem kér, nem is adhat ki. */
export type Forrasok = {
  readonly org: {
    readonly name: string;
    readonly taxNumber: string;
    readonly email: string;
    readonly phone: string;
    /**
     * ⚠⚠ ITT VAN, hogy a selftest KITÖLTVE is adhassa — és bizonyíthassa, hogy akkor sem
     * jut ki. A mező nem azért marad benn, mert használjuk.
     */
    readonly seat: { postalCode: string; locality: string; street: string } | null;
    readonly registrationNumber: string | null;
  };
  /** `null`: a bérlő nem adta meg (hosted-tenants D28). */
  readonly alapitva: number | null;
  readonly geoMondat: Localized;
  readonly varosok: readonly string[];
  readonly bemutatkozas: Localized;
  readonly szolgaltatasMondatok: readonly Localized[];
  readonly szolgaltatasok: readonly { id: string; title: Localized; description: Localized }[];
  readonly agak: readonly { path: string; name: Localized; summary: Localized }[];
  readonly technologiak: readonly {
    label: Localized;
    items: readonly { name: string | Localized; description: Localized }[];
  }[];
  readonly lapok: readonly { path: string; role: string }[];
};

const L = (v: Localized, nyelv: Nyelv): string => v[nyelv];

/** Márka-token VAGY fordított név — a `TechItem.name` mindkettő lehet. */
const nev = (n: string | Localized, nyelv: Nyelv): string => (typeof n === 'string' ? n : n[nyelv]);

export type CegAdatok = {
  readonly nev: string;
  /** `null`: a bérlő nem adta meg (hosted-tenants D28). */
  readonly alapitva: number | null;
  readonly bemutatkozas: string;
  readonly mukodesiTerulet: string;
  readonly varosok: readonly string[];
  readonly email: string;
  readonly telefon: string;
  readonly adoszam: string;
  /** ⚠ KIMONDOTT hiány, nem üres mező: a székhely szándékosan nincs közzétéve. */
  readonly szekhely: 'nem publikus';
};

export function cegAdatok(f: Forrasok, nyelv: Nyelv): CegAdatok {
  return {
    nev: f.org.name,
    alapitva: f.alapitva,
    bemutatkozas: L(f.bemutatkozas, nyelv),
    mukodesiTerulet: L(f.geoMondat, nyelv),
    varosok: f.varosok,
    email: f.org.email,
    telefon: f.org.phone,
    adoszam: f.org.taxNumber,
    // ⚠⚠ NEM a `seatLine()` eredménye. Az ma `null`-t ad, de a kitöltés napján címet
    // adna — ez a mező KIMONDJA a döntést, nem tükrözi az adat pillanatnyi állapotát.
    szekhely: 'nem publikus',
  };
}

export type Szolgaltatas = {
  readonly id: string;
  readonly cim: string;
  readonly leiras: string;
  /** A publikus lap útvonala, ha van ága. ⚠ `null`, ha csak a szolgáltatás-listán szerepel. */
  readonly ut: string | null;
};

export function szolgaltatasok(f: Forrasok, nyelv: Nyelv): readonly Szolgaltatas[] {
  // ⚠ A `summary` és nem a `situation`: a `solutionsIndex.ts` kimondja, hogy a
  // helyzet-mondat a LÁTOGATÓNAK szól, a summary „a keresőnek és az AI-válasznak" —
  // vagyis pontosan ennek a felületnek. Az ág NEVE a cím, ahogy a menüben is.
  const agak: Szolgaltatas[] = f.agak.map((c) => ({
    id: c.path,
    cim: L(c.name, nyelv),
    leiras: L(c.summary, nyelv),
    ut: c.path,
  }));
  const soroltak: Szolgaltatas[] = f.szolgaltatasok.map((s) => ({
    id: s.id,
    cim: L(s.title, nyelv),
    leiras: L(s.description, nyelv),
    ut: null,
  }));
  return [...agak, ...soroltak];
}

/** A gondozott, egy mondatos szolgáltatás-sorok — ugyanaz, amit az `llms.txt` hirdet. */
export function szolgaltatasMondatok(f: Forrasok, nyelv: Nyelv): readonly string[] {
  return f.szolgaltatasMondatok.map((s) => L(s, nyelv));
}

export type TechKategoria = {
  readonly kategoria: string;
  readonly elemek: readonly { readonly nev: string; readonly leiras: string }[];
};

export function technologiak(f: Forrasok, nyelv: Nyelv): readonly TechKategoria[] {
  return f.technologiak.map((k) => ({
    kategoria: L(k.label, nyelv),
    elemek: k.items.map((i) => ({ nev: nev(i.name, nyelv), leiras: L(i.description, nyelv) })),
  }));
}

export type Lap = { readonly ut: string; readonly szerep: string };

export type PublicPageInput = {
  readonly path: string;
  readonly nodeRole?: string;
};

export type PublicArticleInput = {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
};

/**
 * Combine live public pages (`nyilvanosLapok`) and published articles (`readPublishedArticles`) into the
 * deduplicated canonical page list returned by `pages_<site>`.
 * Unlisted routes are dropped, and template sample articles (`MINTA:` / `SAMPLE:`) are omitted on non-demo sites
 * to match `sitemap.xml` and `llms.txt`.
 */
export function buildPublicPages(
  pages: readonly PublicPageInput[],
  articles: readonly PublicArticleInput[],
  options: { readonly demo: boolean; readonly isSample?: (value: string) => boolean },
): { path: string; role: string }[] {
  const seen = new Set<string>();
  const out: { path: string; role: string }[] = [];
  for (const page of pages) {
    if (page.nodeRole === 'unlisted' || seen.has(page.path)) continue;
    seen.add(page.path);
    out.push({ path: page.path, role: page.nodeRole ?? 'page' });
  }
  const isSample = options.isSample ?? (() => false);
  for (const article of articles) {
    if (!options.demo && (isSample(article.title) || isSample(article.summary))) continue;
    const path = `/articles/${article.slug}.html`;
    if (seen.has(path)) continue;
    seen.add(path);
    out.push({ path, role: 'article' });
  }
  return out;
}

/**
 * Path formatting note emitted by `pages_<site>`.
 * Omits locale-prefix guidance on single-locale sites so callers do not prepend `/hu/` unnecessarily.
 */
export function pagesPathNote(locales: readonly string[]): string {
  if (locales.length <= 1) {
    return (
      'Az útvonalak kanonikus alakok. A lapok publikus URL-je ZÁRÓ PERJELLEL áll elő ' +
      '(a site `trailingSlash: true`). A cikkek (`/articles/*.html`) közvetlenül ezen az úton élnek.'
    );
  }
  return (
    'Az útvonalak locale nélküli, kanonikus alakok. Az alapértelmezett nyelv előtag nélkül, ' +
    'a többi nyelv nyelvi előtaggal és ZÁRÓ PERJELLEL érhető el (a site `trailingSlash: true`). ' +
    'A cikkek (`/articles/*.html`) közvetlenül ezen az úton élnek.'
  );
}

/**
 * ⚠ CSAK az indexelhető, publikus útvonalak (tárbeli lapok, kódbeli lapok és publikált cikkek).
 * A `unlisted` szerepűek szándékosan nincsenek listázva — egy MCP-felület, ami kiadja őket,
 * pont azt a döntést vonná vissza.
 */
export function lapok(f: Forrasok): readonly Lap[] {
  return f.lapok.map((n) => ({ ut: n.path, szerep: n.role }));
}

export type Talalat = {
  readonly forras: 'szolgaltatas' | 'technologia' | 'lap' | 'ceg';
  readonly cim: string;
  readonly reszlet: string;
  readonly ut: string | null;
};

/** Ékezet- és kisbetű-érzéketlen illeszkedés. ⚠ Egy ékezeten múló kereső nem kereső. */
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * DETERMINISZTIKUS keresés a gondozott korpuszban (6.3).
 *
 * ⚠⚠ Nincs rangsorolás modellel, nincs kiegészítés, nincs „hasonló találat". Ami
 * illeszkedik, az jön vissza, a korpusz sorrendjében. Ha semmi nem illeszkedik, a hívó
 * ÜRES listát kap, és a tool ebből mond kimondott „nincs találat"-ot.
 */
export function kereses(f: Forrasok, kifejezes: string, nyelv: Nyelv): readonly Talalat[] {
  const q = norm(kifejezes.trim());
  if (q === '') return [];

  const talal = (...mezok: string[]) => mezok.some((m) => norm(m).includes(q));
  const ki: Talalat[] = [];

  for (const s of szolgaltatasok(f, nyelv)) {
    if (talal(s.cim, s.leiras)) {
      ki.push({ forras: 'szolgaltatas', cim: s.cim, reszlet: s.leiras, ut: s.ut });
    }
  }
  for (const k of technologiak(f, nyelv)) {
    for (const e of k.elemek) {
      if (talal(e.nev, e.leiras, k.kategoria)) {
        ki.push({ forras: 'technologia', cim: e.nev, reszlet: `${k.kategoria}: ${e.leiras}`, ut: null });
      }
    }
  }
  for (const l of lapok(f)) {
    if (talal(l.ut)) ki.push({ forras: 'lap', cim: l.ut, reszlet: `szerep: ${l.szerep}`, ut: l.ut });
  }
  const ceg = cegAdatok(f, nyelv);
  if (talal(ceg.nev, ceg.bemutatkozas)) {
    ki.push({ forras: 'ceg', cim: ceg.nev, reszlet: ceg.bemutatkozas, ut: '/' });
  }
  return ki;
}
