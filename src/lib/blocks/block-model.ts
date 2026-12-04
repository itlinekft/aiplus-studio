import type { Localized } from '@/lib/blocks/types';
import type { TemplateKey } from './template-key.ts';
import { KNOWN_TYPES, type BlockPropsByType } from './registry.ts';
import { routing } from '../../i18n/routing.ts';
import { kapcsolatBlokkHibak } from '../urlap/mezok.ts';
import { hasNewsletter, newsletterErrors } from '../newsletter/block.ts';

// A LAP MINT DOKUMENTUM — a blokk-modell szerződése.
//
// Tézis: `openspec/changes/block-model-foundation/design.md` D1 · D2 · D3 · D4.
// Referencia: `a referencia `src/components/blokkok/blokk-modell.ts`.
//
// ⚠ A REFERENCIA SAJÁT MAGÁT DEMÓ-ARTEFAKTNAK NEVEZI („a rendes keret-change ezt
// a fájlt LECSERÉLI; ne épülj rá"). Ezért innen a SZERZŐDÉS jön át — a `{ id,
// type, name?, props }` alak, a két tengely és a hangos validáció —, nem a kód.
// Ahol eltérünk, az alább külön ki van mondva.
//
// ─────────────────────────────────────────────────────────────────────────────
// MIÉRT DOKUMENTUM, ÉS NEM KOMPONENS-HÍVÁS (D1)
// ─────────────────────────────────────────────────────────────────────────────
// Ma a nyilvános oldal szekciói MAGUK szedik össze a tartalmukat: minden szekció
// szignatúrája `({ locale })`, a szöveg egy `src/data` singletonból vagy a
// `next-intl` katalógusból jön. Ettől a főoldal ma „tipizált blokk-AZONOSÍTÓK
// rendezett listája", nem „tipizált blokkoké": újrarendezni lehet, ugyanazt a
// blokkot két különböző tartalommal példányosítani NEM.
//
// A dokumentum ezt fordítja meg: a tartalom a `props`-ban ÁLL, tehát van hova
// írni. Ez az egyetlen ok; az elegánsabb kód a másik oldalon van.
//
// ─────────────────────────────────────────────────────────────────────────────
// ⚠ AMIT EZ A MODUL NEM BIZONYÍT
// ─────────────────────────────────────────────────────────────────────────────
//   · Hogy a modell JÓ. Ez a change semmit nem használ, amit létrehoz — az első
//     fogyasztó a `solution-page-blocks`, öt valódi lappal. Ha a modell rossz,
//     ott derül ki, nem hat hónap múlva.
//   · Hogy a `props` alakja helyes. A `validatePage` a típus LÉTEZÉSÉT és az
//     `allow`-t méri; a propok alakját a fordító, futásidőben SEMMI.
//   · Hogy a dokumentum JSON-ból jött. A round-trip teszt a sorosíthatóságot
//     méri, nem azt, hogy a forrás JSON volt.

export type { Localized };

/** A lap SEO-mezői. Ami hiányzik, ott a lap tartalmából kell visszaesni — nem kitalálni. */
export type PageSeo = {
  /** A `<title>`. Hiányában a lap első címe. */
  title?: Localized;
  /** A `<meta name="description">`. Hiányában a lap ledje. */
  description?: Localized;
  /** OG/Twitter kép — a projekt `public/` útja vagy abszolút URL. */
  ogImage?: string;
  /** Kanonikus URL, ha eltér a sajátjától. */
  canonical?: string;
  /** `true` → `noindex, nofollow`. */
  noindex?: boolean;
};

/**
 * Egy blokk-PÉLDÁNY, lazán tipizálva — ezt méri a futásidejű validáció.
 *
 * ⚠ Az `id` FÜGGETLEN a típustól (D4). Nem „a szekció neve": egy lapon ugyanaz a
 * típus többször is állhat, külön tartalommal, és a kettőt az `id` különbözteti
 * meg. A `name` ezen felül EMBER-adta címke, ami se a típust, se az id-t nem
 * helyettesíti.
 */
export type BlockInstance = {
  /** Stabil, a lapon belül EGYEDI azonosító. A dokumentumban TÁROLT mező (D4). */
  id: string;
  /** A gépi típus — a regiszter kulcsa. */
  type: string;
  /** Ember-adta név. Elhagyható. */
  name?: string;
  /** A blokk saját propjai. Adat, nem JSX. */
  props: Record<string, unknown>;
  /**
   * MÉRT LAYOUT-KIVÉTEL erre az EGY blokkra. A renderelő TÍPUS-szintű
   * alapértelmezéseket használ; ez felülírja őket.
   *
   * ⚠⚠ EZ EGY KIMONDOTT ADÓSSÁG, NEM SZOLGÁLTATÁS. Azért létezik, mert az öt lap
   * kézzel íródott, és a szekció-paraméterek LAPONKÉNT elcsúsztak. Mérve 2026-09-23:
   *   `vallalatiranyitas` — a `cta` szekciónak NINCS `span`-je, a másik háromnak van
   *   `ugyviteli-rend`    — MINDEN szekciója kiírt `pad`-et visz, és az ábra `pad`-je
   *                         is más (`pb-16 md:pb-24` a `pb-14 md:pb-16` helyett)
   * Összesen 7 kivétel. Nélkülük a lapok képe elmozdulna, a 6.1 „pixelre azonos"
   * feltétele pedig épp azt tiltja.
   *
   * ⚠ AMI EBBŐL KÖVETKEZIK: aki ide ÚJ értéket ír, az layoutot tárol tartalomban —
   * pontosan azt, amit a D5 el akart kerülni. Ezért a mező NEM a szerkesztőnek szól,
   * és a Studio-nak sem szabad felajánlania. Csak a migráció írja.
   *
   * ⚠ KILÉPÉSI FELTÉTEL: ha az öt lap szekció-rendje egyszer egységesül, mind a hét
   * kivétel eltűnik, és ezt a mezőt törölni kell. Amíg van benne érték, addig a
   * családon MÉRHETŐ sodródás van.
   */
  layout?: {
    /** A `PageSection` `pad` propja, ha a típus-alapértelmezéstől eltér. */
    pad?: string;
    /** A `PageSection` `span` propja, ha a típus-alapértelmezéstől eltér. */
    span?: boolean;
    /**
     * A blokk a MEGELŐZŐ szakasz BELSEJÉBE renderelődik, nem külön szakaszba.
     *
     * ⚠ MIÉRT PÉLDÁNY-SZINTŰ, ÉS MIÉRT NEM TÍPUS-SZINTŰ. Mérve 2026-09-23: ugyanaz a
     * típus (`solution-prose`) az egyik lapon BELÜL áll, a másikon KÜLÖN szakasz.
     *   `tartalom-agentekkel` — a `publishLimit` a `build` szakaszán BELÜL
     *   `agent-vezerelt-feluletek` — az `integrations`/`measurement`/`operations`
     *      mindegyike SAJÁT `PageSection`
     * Tehát nem a típus dönti el, hanem a lap — és ez is a kézzel írt lapok
     * sodródása, nem szándékolt szabály.
     *
     * ⚠ AMIT ELMOZDÍT, HA ELROMLIK: egy inline blokk külön szakaszként eggyel több
     * háttér-váltást ad, és onnantól a lap EGÉSZ váltakozása elcsúszik.
     */
    inline?: boolean;
    /**
     * A `content-section` ELSŐ bekezdésének margója, ha eltér a `mt-6 lg:mt-0`
     * szabálytól (`content-page-blocks` D4).
     *
     * ⚠ MÉRT SODRÓDÁS, nem szolgáltatás: az `open-source` „Miért" és a
     * `kutatas-fejlesztes` „A háttér" szakasza `map()`-pel írta ki a bekezdéseit, és az
     * első elemről lemaradt a `lg:mt-0` — széles kijelzőn 1,5rem-mel lejjebb indul.
     * Egységesíteni tulajdonosi döntés (látható változás); addig a kép marad.
     */
    leadGap?: string;
    /**
     * `content-pages-wave2` — a `kinek-nem-valo`, `mibe-kerul`, `hogyan-dolgozunk/folytonossag`
     * kézzel írt szekció-paraméterei, ahol eltértek a tartalmi terv szabályától. MÉRT SODRÓDÁS,
     * ugyanazzal a kilépési feltétellel, mint fent.
     *
     *   `alt`     — háttér, ha eltér a váltakozástól
     *   `surface` — `human`: a szakasz ember-felületen ül (a `kinek-nem-valo` döntés-szakaszai)
     *   `seam`    — varrat a szakasz ELŐTT (felület-váltás)
     *   `measure` — a törzs egy `measure` burokban áll, és a burok viszi a nyitó margót
     */
    alt?: boolean;
    surface?: 'human';
    seam?: boolean;
    measure?: boolean;
  };
};

/**
 * A lap-dokumentum, lazán tipizálva — ezt méri a futásidejű validáció.
 *
 * A szigorú, regiszterhez kötött változat a `PageOf<R>` (l. lejjebb).
 */
/**
 * A fejléc-mezők horgonyának ÁL-blokk-azonosítója az előnézetben (`Mezo b={FEJ_BLOKK}`) — a Studio a
 * `header`-re írja (`fejIr`), nem a blokkokra.
 * ⚠ Az ütközést a tár zárja ki, nem a konvenció: a `@`-os azonosító a `fejIr`-re megy, soha a
 * blokkokra (mérve 2026-09-26: a tükör blokk-azonosítói közt `@`-os nincs).
 */
export const FEJ_BLOKK = '@fej';

/** A menü-kivétel indoka. Ma egy van: a hirdetésből elérhető kampány-lap. */
export const MENU_KIVETEL_INDOKOK = ['kampany'] as const;
export type MenuKivetelIndok = (typeof MENU_KIVETEL_INDOKOK)[number];

/** Ki, mikor, miért élesíthető a lap menüpont nélkül — `publish-menu-placement` D2. */
export type MenuKivetel = {
  readonly indok: MenuKivetelIndok;
  /** A döntő szerkesztő azonosítója (`editors.json` `id`). */
  readonly ki: string;
  /** ISO-időpont. */
  readonly mikor: string;
};

export type PageDocument = {
  /**
   * A lap TELJES útvonala a nyelvi prefix alatt, vezető `/` NÉLKÜL:
   * `megoldasok/ugyviteli-rend` → `/megoldasok/ugyviteli-rend` (hu) és
   * `/en/megoldasok/ugyviteli-rend` (en).
   *
   * ⚠ EGY mező, nem `slug` + `parentPath`. Az útvonalat ma öt fogyasztó olvassa
   * (a route-feloldó, a `generateStaticParams`, a `siteMap`, a `sitemap.xml` és
   * az `llms.txt`); két mező esetén az összefűzés MINDEGYIKBEN külön kód volna,
   * és a szétcsúszásuk némán rossz URL-t adna.
   */
  path: string;
  /** A sablon kulcsa — `l<1-9>-<név>`, l. `template-key.ts`. */
  template: TemplateKey;
  /** Ember-olvasható sablon-címke. A hibaüzenetek ezt nevezik meg, ha van. */
  templateLabel?: string;
  /** Az ENGEDÉLYLISTA: mi állhat ezen a sablonon. A sablon tulajdonsága (D2). */
  allow: readonly string[];
  /** A blokk-példányok, SORRENDBEN. A tömb sorrendje a lap sorrendje. */
  blocks: readonly BlockInstance[];
  /**
   * A KÖZZÉTÉTEL IDEJE.
   *
   * ⚠⚠ A HIÁNYZÓ MEZŐ = PUBLIKÁLT. Ezt ki kell mondani, mert a fordítottja néma
   * kárt okozna: ha a hiányt „draft"-nak vennénk, minden `publishAt` nélküli lap
   * eltűnne egy deploy alatt, hibaüzenet nélkül.
   *
   *   undefined  → publikált
   *   null       → draft, nem jelenik meg a nyilvános oldalon
   *   ISO-dátum  → publikált, ha `<= most`; egyébként ÜTEMEZETT (még nem látszik)
   */
  publishAt?: string | null;
  /**
   * A MENÜ-KIVÉTEL — `publish-menu-placement` D2 (tulajdonosi döntés, 2026-10-04).
   *
   * Tár-lap csak ELHELYEZVE élesíthető: fejléc-menüpont mutat rá, VAGY ez a mező áll rajta. A
   * kivétel kimondott és naplózott (ki, mikor), és CSAK a dedikált művelet írja
   * (`menuKivetelRogzit`) — a tartalom-mentés a változtatását elutasítja, a meglévőt megőrzi.
   */
  menuKivetel?: MenuKivetel;
  /** Lap-szintű SEO. Minden mezője elhagyható. */
  seo?: PageSeo;
  /**
   * LAP-SZINTŰ FEJLÉC-MEZŐK — ami a lapról szól, nem egy szekcióról.
   *
   * ⚠ MIÉRT VAN, és miért nem blokk (`solution-page-blocks` 1.3). A megoldás-
   * családon mérve három ilyen slot él: `eyebrow`, `branchName`, `backToIndex`.
   * Ezek nem szekciók: nincs helyük a lap sorrendjében, a héj rendereli őket
   * (a morzsa fölött, a címsor körül). Blokként a szerkesztő a szekciók KÖZÉ
   * tehetné az `eyebrow`-t, és a héj onnan nem látná — a lap némán elveszítené
   * a fölcímkéjét, a `blocks` tömb meg érvényes maradna.
   *
   * ⚠ MIÉRT `Record<string, unknown>` ÉS NEM NEVESÍTETT MEZŐK. Ez a típus MINDEN
   * laptípus szerződése; az `eyebrow`/`branchName`/`backToIndex` a megoldás-
   * családé. Nevesítve a családspecifikus mezők beköltöznének a generikus
   * típusba, és a következő laptípus is beköltöztetné a magáét. Ugyanaz a minta,
   * amit a `BlockInstance.props` már használ: futásidőben laza, TÍPUSSZINTEN a
   * sablon szűkíti (l. `templates.ts` `SolutionHeader`).
   *
   * ⚠ AMIT EZ NEM AD: futásidejű mező-validációt. A `validatePage` a típus
   * LÉTEZÉSÉT és az `allow`-t méri, a fejléc alakját NEM — ahogy a propokat sem.
   * Ha kell, az külön mező és külön change, ahogy a `block-model.ts` D3 mondja.
   */
  header?: Record<string, unknown>;
  /**
   * Ki HOZTA LÉTRE, illetve ki írta UTOLJÁRA a dokumentumot.
   *
   * ⚠ A referencia lap-típusa mindkettőt viszi (a referencia-implementáció
   * `src/components/blokkok/blokk-modell.ts`, `Lap`), itt pedig EGYIK SEM
   * létezett. Tulajdonosi döntés vette fel őket 2026-09-24-én, a Studio MEGÉPÍTÉSE
   * ELŐTT: additív és opcionális, tehát a meglévő 12 dokumentumot nem érinti —
   * utólag viszont már élő szerkesztői tartalom ellen kellene migrálni.
   *
   * ⚠ Ma SEMMI nem írja őket; a Studio fogja. Addig a hiányuk a helyes állapot,
   * nem hiányosság.
   */
  createdBy?: string;
  updatedBy?: string;
  /**
   * A LAP SAROKKÁRTYÁJA — `sarokkartya` D4. Három állapot, három szándék:
   *
   *   undefined  → a szerkesztő nem döntött: az oldal-alapértelmezés (`sarokkartya.json`)
   *   null       → ezen a lapon NINCS kártya
   *   '<kulcs>'  → az a kártya (`sarokkartyak/<kulcs>.<nyelv>.json`)
   *
   * ⚠ A FELSŐ szinten, nem a `header`-ben: a fejléc alakja sablononként más, ez a mező
   * minden sablonon ugyanaz. A feloldás: `src/lib/sarokkartya/resolve.ts`.
   */
  sarokkartya?: string | null;
};

/**
 * A SZIGORÚ blokk-unió: a `props` típusa PÉLDÁNYONKÉNT a megnevezett blokk saját
 * propjaira szűkül. Üres regiszter mellett `never` — ma nincs mit példányosítani.
 */
/** A `BlockOf` / `PageOf` megszorítása: típusnév → prop-típus. */
export type BlockPropsMap = Readonly<Record<string, unknown>>;

export type BlockOf<M extends BlockPropsMap> = {
  [K in keyof M & string]: {
    id: string;
    type: K;
    name?: string;
    props: M[K];
  };
}[keyof M & string];

/** A szigorú lap-típus: az `allow` és a blokkok is a regiszterhez kötöttek. */
export type PageOf<M extends BlockPropsMap> = Omit<PageDocument, 'allow' | 'blocks'> & {
  allow: readonly (keyof M & string)[];
  blocks: readonly BlockOf<M>[];
};

/** A LIVE regiszterhez kötött alakok — ezeket használja a termék-kód. */
export type Block = BlockOf<BlockPropsByType>;
export type Page = PageOf<BlockPropsByType>;

const LABEL = '[blocks.model]';

function pageLabel(page: PageDocument): string {
  const template = page.templateLabel
    ? `sablon: "${page.template}" ("${page.templateLabel}"), `
    : `sablon: "${page.template}", `;
  return `lap: "${page.path}", ${template}engedélylista: [${page.allow.join(', ')}]`;
}

function blockLabel(block: BlockInstance, index: number): string {
  const name = block.name ? `, név: "${block.name}"` : '';
  return `${index + 1}. blokk (id: "${block.id}", típus: "${block.type}"${name})`;
}

function knownTypesOf(knownTypes: readonly string[]): string {
  return knownTypes.length ? `[${knownTypes.join(', ')}]` : '[] (a regiszter ÜRES)';
}

/**
 * BETÖLTÉSKORI ellenőrzés. NÉGY ág, és MINDEGYIK DOB (D3).
 *
 *   (a) az ENGEDÉLYLISTÁN álló ismeretlen típus,
 *   (b) a blokk ismeretlen típusa,
 *   (c) a sablon nem engedélyezi a blokkot,
 *   (d) üres vagy ÜTKÖZŐ blokk-id.
 *
 * ⚠ MIÉRT DOB, ÉS MIÉRT NEM HAGYJA KI A ROSSZ BLOKKOT. Az üres szekció pontosan
 * úgy néz ki, mint egy szándékosan rövid lap. Egy agent, amelyik rossz típusnevet
 * ír, ZÖLD visszajelzést kapna, és a hibát a szerkesztő venné észre két héttel
 * később az élő oldalon. Ugyanez a hibaosztály futott négy hónapig a nav és a
 * sitemap között (`scripts/check-sitemap.mjs` fejléce) — azért, mert semmi nem bukott.
 *
 * ⚠ MIÉRT DOB AZ (a) IS. Egy elgépelt típus az ENGEDÉLYLISTÁN nem törne el
 * semmit: csak SOSEM engedélyezne semmit. Vagyis némán viselkedne rosszul —
 * a szerkesztő azt látná, hogy „ez a blokk itt nem vehető fel", és nem tudná, miért.
 *
 * ⚠ MIÉRT DOB A (d). A renderelés `key={block.id}`-t használ. Két azonos id
 * mellett a React produkcióban NÉMÁN rossz DOM-újrahasznosítást ad — pont a D4
 * invariánsa sérülne csendben, és erre gépi kapu sincs.
 *
 * Visszaadja UGYANAZT a lapot, hogy a dokumentum-modulok MODUL-SZINTEN hívhassák
 * (`export const page = validatePage({…})`) — így a törött dokumentum már az
 * importáláskor, vagyis a buildben elbukik, nem az ügyfél előtt.
 *
 * @param knownTypes a mérendő típus-készlet. Alapértelmezésben a globális `KNOWN_TYPES`;
 *   a paraméter azért van, hogy a selftest a sajátjával mérhessen (a globális ma
 *   üres, és egy üres regiszter ellen minden ág triviálisan bukna).
 */
export function validatePage<P extends PageDocument>(
  page: P,
  knownTypes: readonly string[] = KNOWN_TYPES,
): P {
  // (a) Az engedélylista maga is elgépelhető.
  for (const allowed of page.allow) {
    if (!knownTypes.includes(allowed)) {
      throw new Error(
        `${LABEL} Ismeretlen blokktípus az ENGEDÉLYLISTÁN: "${allowed}" — ${pageLabel(page)}. ` +
          `A regiszter ismert típusai: ${knownTypesOf(knownTypes)}. ` +
          `Vedd fel a típust a BlockPropsByType-ba ÉS a KNOWN_TYPES-ba (src/lib/blocks/registry.ts), vagy javítsd az "allow" listát.`,
      );
    }
  }

  const allowed = new Set<string>(page.allow);
  const seenIds = new Map<string, number>();

  for (const [index, block] of page.blocks.entries()) {
    // (b) Ismeretlen típus — a REGISZTER dönt, nem az engedélylista.
    if (!knownTypes.includes(block.type)) {
      throw new Error(
        `${LABEL} Ismeretlen blokktípus: "${block.type}" — ${pageLabel(page)}, ` +
          `${blockLabel(block, index)}. A regiszter ismert típusai: ${knownTypesOf(knownTypes)}. ` +
          `Vedd fel a típust a BlockPropsByType-ba ÉS a KNOWN_TYPES-ba, vagy javítsd a dokumentum "type" mezőjét.`,
      );
    }

    // (c) Létezik, de ezen a sablonon nem áll — a két tengely szétválasztása (D2).
    if (!allowed.has(block.type)) {
      throw new Error(
        `${LABEL} A blokktípus NINCS ENGEDÉLYEZVE ezen a sablonon: "${block.type}" — ` +
          `${pageLabel(page)}, ${blockLabel(block, index)}. ` +
          `A típus LÉTEZIK a regiszterben, de a sablon engedélylistája nem sorolja fel. ` +
          `Vagy vedd fel az "allow" listára, vagy vedd ki a blokkot a lapról.`,
      );
    }

    // (d) Üres vagy ütköző id — a D4 invariánsa.
    if (!block.id || block.id.trim() === '') {
      throw new Error(
        `${LABEL} ÜRES blokk-azonosító — ${pageLabel(page)}, ${blockLabel(block, index)}. ` +
          `Minden példánynak saját, stabil "id"-t kell viselnie (D4).`,
      );
    }
    const previous = seenIds.get(block.id);
    if (previous !== undefined) {
      throw new Error(
        `${LABEL} ÜTKÖZŐ blokk-azonosító: "${block.id}" — ${pageLabel(page)}, ` +
          `ütköző blokkok: ${previous + 1}. és ${index + 1}. ` +
          `(típusaik: "${page.blocks[previous].type}", "${block.type}"). ` +
          `A renderelés key={block.id}-t használ: két azonos id produkcióban NÉMÁN rossz ` +
          `DOM-újrahasznosítást ad. Az "id" a PÉLDÁNYÉ, nem a típusé (D4).`,
      );
    }
    seenIds.set(block.id, index);

    // (f) A kapcsolat-blokk űrlapja és kapcsolattartói (`first-tenant-fixes` D1, D6) — zárt lista:
    // ismeretlen mező-fajta vagy kulcs érvénytelen blokk, tehát a lap nem menthető és nem publikálható.
    // `studio-newsletter` D1: the signup on the same contact block, a closed object too
    const urlapHibak = [
      ...kapcsolatBlokkHibak(block.type, block.props),
      ...(hasNewsletter(block.type, block.props) ? newsletterErrors((block.props as { newsletter?: unknown }).newsletter) : []),
    ];
    if (urlapHibak.length > 0) {
      throw new Error(`${LABEL} Érvénytelen kapcsolat-blokk — ${pageLabel(page)}, ${blockLabel(block, index)}: ${urlapHibak.join(' ')}`);
    }
  }

  // (e) A menü-kivétel alakja (`publish-menu-placement` D2) — egy elgépelt indok vagy hiányzó
  // döntő a kivételt látszat-kivétellé tenné: a kapu átengedné, a napló nem mondaná meg, ki döntött.
  if (page.menuKivetel !== undefined) {
    const k = page.menuKivetel as Partial<MenuKivetel> | null;
    const hibas =
      k === null ||
      typeof k !== 'object' ||
      !MENU_KIVETEL_INDOKOK.includes(k.indok as MenuKivetelIndok) ||
      typeof k.ki !== 'string' ||
      k.ki.trim() === '' ||
      typeof k.mikor !== 'string' ||
      Number.isNaN(Date.parse(k.mikor));
    if (hibas) {
      throw new Error(
        `${LABEL} Érvénytelen "menuKivetel": ${JSON.stringify(page.menuKivetel)} — ${pageLabel(page)}. ` +
          `Várt alak: { indok: ${MENU_KIVETEL_INDOKOK.map((i) => `"${i}"`).join(' | ')}, ki: <szerkesztő-id>, mikor: <ISO-időpont> }.`,
      );
    }
  }

  return page;
}

/**
 * Publikált-e a lap az adott időpontban. A `publishAt` szemantikája egy helyen,
 * hogy ne minden fogyasztó vezesse le újra — a hiányzó mező PUBLIKÁLT (l. fent).
 */
export function isPublished(page: PageDocument, now: Date = new Date()): boolean {
  if (page.publishAt === undefined) return true;
  if (page.publishAt === null) return false;
  const at = Date.parse(page.publishAt);
  if (Number.isNaN(at)) {
    throw new Error(
      `${LABEL} Értelmezhetetlen "publishAt": ${JSON.stringify(page.publishAt)} — ` +
        `lap: "${page.path}". Várt alak: ISO-dátum, vagy null (draft), vagy a mező hiánya (publikált).`,
    );
  }
  return at <= now.getTime();
}

/**
 * A NYILVÁNOS `<head>` KÖTELEZŐ MEZŐI — `null`, ha a lap nem rendelhető metaadattal.
 *
 * ⚠ EGY PREDIKÁTUM, KÉT FOGYASZTÓ, és épp ez a lényege. A `store-page.ts` ezzel dönti el,
 * renderelhető-e a `<head>` (hiány → DOB, a hangos-hiba szabály szerint), a láthatóvá tétel
 * és a draft-közzététel pedig UGYANEZZEL utasítja vissza a műveletet. Amíg a kettő két
 * külön sor volt, a Studio ki tudott tenni olyan lapot, amit a nyilvános route nem tudott
 * renderelni — MÉRVE 2026-09-26: `megoldasok/becsles` (hu) 404, (en) **HTTP 500**, a klón
 * ugyanis `seo` NÉLKÜL születik (`lifecycle.ts` `planCreateFrom`, szándékosan), és semmi
 * nem mérte a kettő ellentmondását.
 *
 * A `typeof … === 'string'` alak SZÁNDÉKOSAN bájtra a korábbi `store-page.ts`-beli
 * feltétel: a renderelés viselkedése nem változhat ettől a kiemeléstől.
 */
export function seoRendereleshez(page: PageDocument): { title: string; description: string } | null {
  const title = page.seo?.title;
  const description = page.seo?.description;
  if (typeof title !== 'string' || typeof description !== 'string') return null;
  return { title, description };
}

/**
 * Mi hiányzik a lap LÁTHATÓVÁ tételéhez — `null`, ha semmi.
 *
 * ⚠ SZIGORÚBB, mint a renderelés feltétele, és ez szándékos: a renderelés egy üres
 * `<title>`-t még kitesz, a KÖZZÉTÉTEL viszont az a pont, ahol a szerkesztő még tud
 * javítani. Mérve 2026-09-26: a tár 50 dokumentumából 0 visel üres `seo`-szöveget, tehát
 * ez a szigorítás egyetlen meglévő lapot sem zár ki.
 */
export function seoHianyLathatohoz(page: PageDocument): 'nincs' | 'ures' | null {
  const seo = seoRendereleshez(page);
  if (seo === null) return 'nincs';
  if (seo.title.trim() === '' || seo.description.trim() === '') return 'ures';
  return null;
}

/**
 * A láthatóvá tételt elutasító üzenet — egy helyen, mert a felület és az ajtó ugyanazt
 * a mondatot kell kapja. Megmondja, HOL javítható: a Studio SEO füle, A HIÁNYZÓ NYELVEN.
 *
 * ⚠ A link a NYELVET is viszi (éjszakai E2E, 2026-09-27): egy klónozott lapon a magyar SEO
 * kitöltése után az Élesítés az ANGOL hiányon akadt el, a link viszont nyelv nélkül ugyanarra a
 * magyar SEO-fülre vitt vissza — a szerkesztő körbe járt. Nem-alapnyelvnél a Studio útja
 * `/<nyelv>/studio`.
 */
export function seoHianyUzenet(hiany: 'nincs' | 'ures', page: string, locale: string): string {
  const studio = locale === routing.defaultLocale ? '/studio' : `/${locale}/studio`;
  return (
    `A(z) /${page} lap (${locale}) SEO-mezői ${hiany === 'nincs' ? 'hiányoznak' : 'üresek'}: ` +
    'a cím és a leírás kötelező az élesítéshez. Enélkül a nyilvános lap HTTP 500-at adna, ' +
    `mert a \`<head>\` ezekből épül. Írd meg a Studio SEO fülén, a(z) ${locale} nyelven ` +
    `(\`${studio}?lap=${page}&tab=seo\`), majd próbáld újra.`
  );
}

/** A hibaüzenetek közös előtagja — a selftest ebből ismeri fel a saját ágait. */
export const ERROR_LABEL = LABEL;
export { KNOWN_TYPES };
