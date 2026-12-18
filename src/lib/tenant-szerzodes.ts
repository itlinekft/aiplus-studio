/**
 * A BÉRLŐ-RÉTEG SZERZŐDÉSE — `tenant-seams` 3.1 (D1).
 *
 * Minden, amit a mag egy cégről tud, ezen a két típuson át jön: a `src/tenant/index.ts`
 * `berlo` objektuma `satisfies BerloAdat`, a `src/tenant/app.tsx` `berloApp`-ja
 * `satisfies BerloApp`. Egy hiányzó vagy rossz típusú mező fordítási hiba — ugyanaz a minta,
 * amit a blokk-regiszter használ (`solutionBlocks.tsx`).
 *
 * ⚠ HÁROM BELÉPŐ, nem egy (eltérés a design D1 első változatától, mérve 2026-09-28): a
 * lap-táblát négy Node-script is tölti `--experimental-strip-types`-szal (`check:sitemap`,
 * `check:seo`, `lastmod`, `nav:generate`), ami nem tud `.tsx`-et, `next/font`-ot és `@/`-t.
 * Az `index.ts` ezért tiszta adat; ami csak a Next-buildben tölthető (React, `next/font`,
 * kiterjesztés nélküli importokkal élő adatmodulok), az az `app.tsx`-ben áll. A betűk a
 * `fonts.ts`-ben (`htmlClassName`), mert a `next/font` modul-szintű, literál hívást kíván, és
 * a betű-CSS darabolása az import HELYÉTŐL függ: csak a layout importálja, a CSS-importok előtt.
 * A márka-tokenek a `brand.css`-ben (a `globals.css` a mag @theme-je UTÁN importálja). A mag
 * csak a bérlő-belépőket érheti el (a mag-kapu M2-je; a lista az `ownership.json`-ban). ⚠ Kettősponttal
 * írt kapu-név itt NEM állhat: a Tailwind a `src/`-t osztály-jelöltekért olvassa, és egy ilyen szóból
 * CSS-szabályt gyárt (mérve 2026-09-28).
 *
 * A típus lépésenként bővül, ahogy a varratok elkészülnek.
 */
import type { MetadataRoute } from 'next';

import type { Locale } from '../i18n/routing.ts';
import type { FaqEntry, Localized } from './blocks/types.ts';
import type { HosztCsatolas } from './hoszt-csatolas.ts';
import type { SiteNode } from './site-map.ts';
import type { IranymutatasTabla } from './tartalmi-iranymutatas.ts';

/** A bejegyzett székhely. ⚠ Ma `null` — l. `src/tenant/org.ts`, miért. */
export type Seat = { postalCode: string; locality: string; street: string };

/**
 * A cég jogi és elérhetőségi adatai. A nevek a mai modul-exportok (`src/tenant/org.ts`),
 * hogy a mag re-exportja (`src/lib/ceg.ts`) változatlan névvel adja tovább.
 */
export type OrgAdat = {
  LEGAL_NAME: string;
  REGISTERED_DETAILS: {
    readonly name: string;
    readonly taxNumber: string;
    readonly email: string;
    readonly phone: string;
    readonly seat: Seat | null;
    readonly registrationNumber: string | null;
  };
  seatLine: () => string | null;
  /** `null`: nincs megadva (hosted-tenants D28) — a JSON-LD kihagyja. */
  FOUNDING_YEAR: number | null;
  SAME_AS: string[];
};

/** A működési terület, ahogy a lábléc, a kapcsolat-blokk, a JSON-LD és az MCP mondja. */
export type GeoAdat = {
  PRIMARY_CITIES: readonly string[];
  SERVICE_AREA_CITIES: readonly string[];
  geoSentence: Localized;
  geoFooterLine: Localized;
  geoBlock: { heading: Localized; body: Localized[]; areaLabel: Localized };
  geoFaq: FaqEntry;
  AREA_SERVED: readonly { '@type': 'City' | 'Country'; name: string }[];
};

/**
 * A bérlő azonossága. Az `id`-ből képződik minden futásidejű név (`src/lib/tenant-nevek.ts`):
 * ⚠ kódban rögzített, NEM környezeti változó — a nyilvános tool-nevek és a cache-kulcsok
 * különben telepítésenként, némán eltérhetnének (design D1).
 */
export type Azonossag = {
  /** Kisbetűs, kötőjeles azonosító (`pelda`) — a származtatott nevek alapja. */
  id: string;
  /** A szövegekben megjelenő név (`Példa`) — MCP-leírások, leírás-szövegek. */
  displayName: string;
  /**
   * A magyar névelő a név előtt (`az Alfa`, `a Példa`) — a mag szövegei ezzel illesztik
   * be a nevet, mert a névelő a név első hangjától függ, nem a mondattól.
   */
  nevelo: 'a' | 'az';
  /** A név „-ról/-ről" ragos alakja (`Alfáról`, `Példáról`) — a hangrend a névé. */
  nevRol: string;
  /** A név „-on/-en/-ön" ragos alakja (`Alfán`, `Példán`). */
  nevOn: string;
  /** A jogi / címben szereplő név (`Példa`) — a lap-cím utótagja is ezt nevezi meg. */
  legalName: string;
  /** A szöveg-szómárka két fele: az akcentus-színű és a tinta-színű rész. */
  wordmark: { accent: string; rest: string };
  /**
   * A bérlő SVG-logója (a `berlo.json` `logo.svg`-je, a `check:tenant` B1-jén átment: nincs
   * `<script>`, `on*`, külső `href`), vagy `null` — akkor a `Logo` a kétszínű szómárkát rendereli.
   * A `LineMark` szignatúra-mozdulat csak a szöveg-logón fut (studio-packaging D1).
   */
  logoSvg: string | null;
  /** A kanonikus hoszt, perjel nélkül (`https://a nyilvános hoszton`). */
  siteUrl: string;
  /** A nyelvek; az első az alapértelmezett (előtag nélkül szolgálva). */
  locales: readonly [string, ...string[]];
  defaultLocale: string;
  /** A lap-cím márka-utótagja (` | Példa`). */
  titleSuffix: string;
};

/** The consent bar's scope (`Integraciok.meresKore`). */
export type MeresKore = 'statisztika' | 'statisztika-hirdetes';

/** A bérlő külső szolgáltatói — CSAK szerveren olvasott adat (a kliens-JS-be nem kerülhet). */
export type Integraciok = {
  /**
   * GA4 mérési azonosító, ha a bérlő mér. Csak `siteEnv() === 'production'` alatt (`src/lib/site-env.ts`) és csak a látogató
   * „Elfogadom”-ja után töltődik be; `null`: nincs GA és nincs süti-sáv (`src/lib/suti-hozzajarulas.ts`).
   */
  gaMeasurementId: string | null;
  /**
   * Vercel Web Analytics (the `consent-analytics` spec): cookieless visit counts, rendered on the production
   * deploy WITHOUT the consent bar, so it counts every visitor (GA counts only those who accept). The
   * tenant's Vercel project must have Web Analytics enabled. Missing (an `integraciok.ts` written before
   * this field): `false`.
   */
  vercelWebAnalytics?: boolean;
  /**
   * What the consent bar asks for, and so which Consent Mode v2 signals an accept grants
   * (the `consent-analytics` spec): `statisztika` — visitor statistics only (`analytics_storage`);
   * `statisztika-hirdetes` — statistics and ad measurement (Google Ads: also `ad_storage`,
   * `ad_user_data`, `ad_personalization`). The bar's sentence is `consent.text` / `consent.textAds`
   * in `messages/mag`, overridable in `messages/tenant`. Missing: `statisztika`.
   */
  meresKore?: MeresKore;
  /** Keresőmotor-tulajdon igazolás, meta-tag módszer. A környezet ehhez hozzáadhat. */
  siteVerification: { google: readonly string[] };
  /**
   * A CSP bérlő-többlete, direktívánként — a mag `'self'`-je és alapjai UTÁN fűzve. Ami itt
   * áll, az a bérlő külső szolgáltatója (analitika, űrlap, beágyazott videó).
   *
   * `frame`: the video block's click-to-load YouTube player (`solution-video` with `youtube`,
   * `src/components/YouTubeLejatszo.tsx`) is an iframe from `https://www.youtube-nocookie.com` —
   * without that entry here the browser blocks it after the click. `tenant:init` writes it for every
   * new tenant; a tenant that never embeds a video may remove it. The poster fallback
   * (`i.ytimg.com`) is an image and is already covered by the core's `img-src https:`.
   */
  csp: { script: readonly string[]; connect: readonly string[]; frame: readonly string[]; formAction: readonly string[] };
};

/** A Node-ból is tölthető bérlő-adat. */
export type BerloAdat = {
  azonossag: Azonossag;
  integraciok: Integraciok;
  /** A lap-tábla — a route-tudás egyetlen forrása (nav, sitemap, JSON-LD, kapuk). */
  siteMap: SiteNode[];
  /** A fejléc-sáv plafonja: ennyi felső tétel fér el a legkeskenyebb asztali szélességen. */
  navSeatLimit: number;
  org: OrgAdat;
  geo: GeoAdat;
  /**
   * A bérlő szövegszabályai (`src/lib/copy-rules/engine.ts` értelmezi; az alakot ott a `Spec` írja le).
   * Hiányában nincs szövegkapu: a közzététel és a `check:copy` nem talál szabályt.
   */
  szovegSzabalyok?: unknown;
  /**
   * A blokk-mezők keretei (`hosted-tenants` 3.1, D6): a preset- és a bérlő-blokkok táblája. A
   * feloldó és a mérő a magé (`src/lib/tartalmi-iranymutatas.ts`). Hiányában nincs keret: a
   * feloldó minden mezőre `null`-t ad, és nincs figyelmeztetés.
   */
  tartalmiIranymutatas?: IranymutatasTabla;
  /**
   * A bérlő SAJÁT blokktípusai (`hosted-tenants` 5.4a, D22; `blockTypes`, `tenant-` előtaggal): a téma által hozott blokkok (pl.
   * galéria), a mag 34 típusa MELLÉ. A renderelő a bérlő `BLOCK_COMPONENTS`-táblája (a layout a
   * bérlőé), a mag csak a típus létezését, az engedő sablonokat és a Studio-címkét ismeri.
   * Hiányában a bérlőnek nincs saját típusa — a referencia-bérlő ma így fut.
   */
  blockTypes?: readonly TenantBlockType[];
  /**
   * The image slots of the tenant's OWN block types (`design-import-complete` 4.1, D6): block type → paths inside its
   * props where a content image stands (`kep`, or `items`, a star, `kep` for each array element). The Studio and the MCP list and
   * fill exactly these, as they do the core's declared slots. A row may only name a declared `tenant-` type, and it
   * claims that the type's TSX draws the image.
   */
  kepMintak?: Readonly<Record<string, readonly string[]>>;
  /**
   * A bérlő szerkesztési szabályai (`hosted-tenants` 3.2, D6): hangnem, megnevezhető és figyelt
   * nevek, puha tiltólista, márka-képstílus. Az MCP adja a szerkesztőnek; a mag nem értelmezi.
   */
  szabalyok?: BerloSzabalyok;
  /**
   * Demó-cég mód (`demo-tenant-mode`): a bérlő kitalált cég (bemutató, oktatás). Ha van, a mag
   * minden lap tetején sávot mutat ezzel a szöveggel, és minden lapot `noindex`-szel ad ki
   * (meta + `X-Robots-Tag`), hogy a kereső ne listázza valódi vállalkozásként. `null` vagy
   * hiány: rendes bérlő, nincs sáv.
   */
  demoCeg?: DemoCeg | null;
};

/** A demó-cég sáv adata (`demoCeg`). A szöveg a bérlőé: a mag nem ír bele márkát. */
export type DemoCeg = {
  /** A sáv mondata, a bérlő nyelvein. */
  szoveg: Localized;
  /** Egy link a sáv végén (pl. a bemutató gazdájához); `null`: nincs link. */
  link: { href: string; cimke: Localized } | null;
  /**
   * Maradhat-e a keresőben (2026-11-06). Alapból NEM: a demó-cég minden lapja `noindex`. `true`: a sáv és a
   * közösségi „bemutató" jelölés marad, de a lapok indexelhetők, a sitemap és az IndexNow él — egy bemutató-bérlőn,
   * amelyen a kereshetőséget (Search Console) is bemutatjuk. A sáv így is minden lapon jelzi, hogy a cég kitalált.
   */
  indexelheto?: boolean;
};

/**
 * A TÉMA adata a bérlő-belépőben (`hosted-tenants` 5.9, D23): amit a téma a bérlő-adatba hoz —
 * a saját blokktípusait és azok mező-kereteit. A téma `src/tenant/tema.ts`-e adja, a renderelt
 * `index.ts` kiteríti (`...tema`); a preset (az `alap` téma) üres objektumot ad.
 */
export type TemaAdat = Pick<BerloAdat, 'blockTypes' | 'tartalmiIranymutatas' | 'kepMintak'>;

/**
 * A tenant's OWN BLOCK TYPE (`hosted-tenants` 5.4a). The name carries the `tenant-` prefix, so it can never collide with a
 * later core type; `templates` are the template keys (`l1-landing` …) whose allow list the type joins. The shape of
 * the props is the tenant's TypeScript type — the core does not know it.
 */
export type TenantBlockType = {
  type: `tenant-${string}`;
  /** The Studio label of the block (e.g. „Galéria"). */
  label: string;
  templates: readonly string[];
  /** The renderer file relative to the repo root (`src/tenant/…`) — when given, `check:extensions` checks it exists. */
  renderer?: string;
  /**
   * The type's own starter sample (`live-block-types` D6): the props of ONE filled instance per language. The Studio
   * offers a type that declares a sample for the page's language even before any page holds an instance, and
   * inserts the sample as written (its labels and rows are the type's own text, so it is not emptied). `check:extensions`
   * fails, naming the type, when a sample is not a plain object or a one-block page with it fails `validatePage`.
   */
  samples?: Partial<Record<Locale, Record<string, unknown>>>;
};

/**
 * A tenant's OWN TEMPLATE (`tenant-extension-points`, task 3.3, D3): a page type of the tenant NEXT TO the
 * core's templates (`l1-landing` …). The key carries the `tenant-` prefix (it can never collide with a core
 * template); `allow` lists core and tenant block types. The renderer sits in the tenant's `TEMPLATE_RENDERERS`
 * (the layout is the tenant's); the core knows that the key exists (`allowFor`, `validatePage`), its allow
 * list and its Studio label.
 */
export type TenantTemplate = {
  key: `tenant-${string}`;
  /** The Studio label of the template (e.g. „Termékcsalád"). */
  label: string;
  /** The allow list: core types and the tenant's `tenant-` types. Not empty. */
  allow: readonly string[];
  /** The renderer file relative to the repo root (`src/tenant/…`) — when given, the gate checks it exists. */
  renderer?: string;
};

/**
 * A tenant's OWN PAGE (D3): a hand-written Next route in a tenant home. `file` is relative to the repo root:
 * `src/app/[locale]/(tenant)/<path>/page.tsx` (served with the locale prefix) or `src/app/(tenant)/<path>/page.tsx`
 * (locale-independent — its first segment must be listed in `hosztok.ts` `foHosztNyersElotagok`, otherwise the
 * proxy rewrites it under the default locale). `path` follows from the file (`/kamara/[slug]`); the gate checks both agree.
 */
export type TenantPage = { path: string; file: string; description: string };

/** A tenant's OWN ENDPOINT (D3): `src/app/api/tenant/<path>/route.ts`, served at `/api/tenant/<path>`. */
export type TenantEndpoint = { path: `/api/tenant/${string}`; file: string; description: string };

/**
 * A tenant's OWN GATE (D3): `scripts/tenant-gates/<name>.mjs`, run by `check:tenant` (part of `npm run check`).
 * Exit code 0 is green, anything else red. `<name>.test.mjs` is the gate's own test, run by `check:tenant` too.
 */
export type TenantGate = { name: string; file: string; description: string };

/** A tenant's OWN SKILL (D3): `plugin-tenant/skills/<name>/SKILL.md` — goes into the tenant's generated plugin. */
export type TenantSkill = { name: string; description: string };

/**
 * A SUPPORT file in an extension home that is not itself a page, endpoint or gate (a shared component, a gate
 * helper). `file` may be a glob (`src/app/[locale]/(tenant)/_kozos/**`); the gate checks it matches something.
 */
export type TenantHelper = { file: string; description: string };

/**
 * A tenant's OWN REDIRECT (`tenant-extension-gaps` D1): a row the core's `next.config.ts` appends after its
 * own and the site map's, on the main host only. `source` takes Next's syntax (`:param`, `:path*`); `destination` is a
 * path or an `https://` address; `why` says why it exists (an unexplained redirect and a forgotten one look the same).
 * For a moved PAGE, prefer the site map's `redirectTo`: it also handles the `/en` form.
 */
export type TenantRedirect = { source: string; destination: string; permanent: boolean; why: string };

/**
 * A tenant's OWN REWRITE (`tenant-extension-gaps` D1): `source` is answered by `destination`, a path on
 * this site (never another host). `phase` is Next's: `beforeFiles` answers before a static file of `public/`,
 * `afterFiles` (the default) after the files and pages, `fallback` only where nothing else answered.
 */
export type TenantRewrite = {
  source: string;
  destination: string;
  phase?: 'beforeFiles' | 'afterFiles' | 'fallback';
  why: string;
};

/**
 * THE TENANT'S EXTENSION MANIFEST — `tenant-extension-points`, task 3.1, D3. Every place where the
 * tenant's own code connects to the core, declared in ONE place: `src/tenant/extensions.ts`. The gate
 * (`check:extensions`) checks that the declaration and the tree agree; `docs/extension-points.md` is generated from it.
 *
 * Every list may be left out (empty): an older tenant whose manifest arrived only with a core merge still
 * builds. `blockTypes` is read NEXT TO `berlo.blockTypes` (from the theme's `tema.ts`) — the two give one
 * list (`src/lib/tenant-extensions.ts`); a duplicate is an error.
 */
export type TenantExtensions = {
  blockTypes?: readonly TenantBlockType[];
  templates?: readonly TenantTemplate[];
  pages?: readonly TenantPage[];
  endpoints?: readonly TenantEndpoint[];
  gates?: readonly TenantGate[];
  skills?: readonly TenantSkill[];
  helpers?: readonly TenantHelper[];
  /** A reference to the existing seam: the tenant's outside services (`src/tenant/integraciok.ts`). */
  integrations: Integraciok;
  /** A reference to the existing seam: the hosts besides the main one (`src/tenant/hosztok.ts`). */
  hosts: readonly HosztCsatolas[];
  /** The tenant's own redirects (`tenant-extension-gaps` D1). Checked by `check:extensions` BV10 and at build. */
  redirects?: readonly TenantRedirect[];
  /** The tenant's own rewrites (`tenant-extension-gaps` D1). Checked by `check:extensions` BV10 and at build. */
  rewrites?: readonly TenantRewrite[];
};

/**
 * A bérlő szerkesztési szabályai (`src/tenant/szabalyok/`). Adat, nem kód: a szerkesztő ügynök
 * olvassa (MCP), és a bérlő bővíti. Minden lista „egy tétel, egy indok" alakú, hogy a döntés
 * a tétel mellett álljon, ne egy másik fájlban.
 */
export type BerloSzabalyok = {
  hangnem: {
    leiras: string;
    /** Számozott, bérlő-saját hangnem-szabályok. */
    szabalyok: readonly { id: string; cim: string; szoveg: string; forras: string }[];
    /** A mező-keretek `stilus` kulcsai → rövid utasítás a mező hangneméhez. */
    stilusok: Readonly<Record<string, string>>;
  };
  nevek: {
    leiras: string;
    /** Kiadásra jóváhagyott nevek, mindegyik a döntésével. */
    megnevezheto: readonly { nev: string; hatokor: string; dontes: string }[];
    /** Nevek, amiket a kapu a szövegben keres; ami itt van, de jóváhagyva nincs, az megállít. */
    figyelt: readonly string[];
  };
  /** Puha tiltólista: jelzés, nem elutasítás. Kategóriánként, indokkal. */
  tiltottFordulatok: {
    leiras: string;
    kategoriak: readonly { id: string; indok: string; kifejezesek: readonly string[] }[];
  };
  kepStilus: {
    leiras: string;
    /** A képgenerálás márka-mondata (a prompt végére fűzve). */
    prompt: string;
    /** Ami a képre SOHA nem kerül. */
    tilos: readonly string[];
    /** Ami még nincs eldöntve, ezért a promptban sem szerepel. */
    nyitott: readonly string[];
  };
};

/**
 * A nyilvános katalógus (MCP, `llms.txt`) gondozott adata. ⚠ A mag ebből MEZŐNKÉNT válogat
 * (`src/lib/mcp/publikus-forrasok.ts`) — a bérlő adatot ad, a kiadható mezők listája a magé.
 */
export type KatalogusAdat = {
  llmsIntro: Localized;
  llmsServices: readonly Localized[];
  llmsAssistantNotes: readonly Localized[];
  services: readonly { id: string; title: Localized; description: Localized }[];
  solutionBranchCards: readonly { path: string; name: Localized; summary: Localized }[];
  techEcosystem: readonly {
    label: Localized;
    items: readonly { name: string | Localized; description: Localized }[];
  }[];
};

type Link = { href: string; cimke: string };

/**
 * A cikk-keret márkás adata (`src/tenant/cikk-keret.ts`) — csak a cikk-héj importálja. A
 * markup és a CSS a magé; a szöveg és a hivatkozások a bérlőé.
 */
export type BerloCikkKeret = {
  /**
   * A cikkek nyelve (hosted-tenants 1.7, D16). Hiányában a bérlő ALAPNYELVE — a csak-magyar
   * ügyfél magyar cikket ír. A `lang`, a metaadat és az `llms.txt` cikk-szakasza ebből.
   */
  nyelv?: 'hu' | 'en';
  felsoLinkek: readonly Link[];
  fejlecMarka: { nev: string; url: string };
  /** An empty `linkek`: no related box (studio-self-host-setup D5); the article shell renders none. */
  kapcsolodo: { cim: string; linkek: readonly Link[] };
  kolofon: {
    szerzo: { nev: string; url: string };
    ceg: { nev: string; url: string };
    /** A cégnév UTÁN, „ — " elválasztóval fűzve. Empty: no line and no separator (studio-self-host-setup D5). */
    cegLeiras: string;
    /** E-mail-cím; `mailto:` hivatkozásként jelenik meg. */
    visszajelzes: string;
  };
};

/** Egy `llms.txt`-sor alapja: a lap útja, a címe (márka-utótaggal, ahogy a `<title>`) és a leírása. */
export type LlmsLap = { path: string; title: string; description: string };

/** Az `llms.txt`-szolgáltató (`src/tenant/llms-lapok.ts`) — csak az `llms.txt` route importálja. */
export type BerloLlms = {
  /** A lap-táblán kívüli lapok, a nyelv lapjai UTÁN sorolva. */
  tobbletLapok: (locale: Locale) => readonly LlmsLap[];
};

/**
 * A sitemap-összeállító (`src/tenant/sitemap.ts`) — csak a sitemap route importálja. A mag
 * a nyilvános lapok és a cikkek bejegyzéseit adja; a sorrend és a többlet a bérlőé.
 */
export type BerloSitemap = {
  osszeallit: (mag: { lapok: MetadataRoute.Sitemap; cikkek: MetadataRoute.Sitemap }) => MetadataRoute.Sitemap;
};

/** Csak a Next-buildben tölthető bérlő-rész. */
export type BerloApp = {
  katalogus: KatalogusAdat;
};

/**
 * A mag e2e-hámjainak és a `studio:dev`-nek a bérlő-adata (`studio-packaging` 3.4). CSAK teszt- és
 * fejlesztői kód olvassa (`src/tenant/proba.ts`), a futó alkalmazás soha — ezért nem része a
 * `BerloAdat`-nak, és nem kerül a kliens-JS-be.
 */
export type Proba = {
  /** A Studio-e2e alap-lapja: publikált, FAQ-blokkos solution-lap; az első szegmense az e2e-klónok gyűjtője. */
  studioLap: string;
  /**
   * Egy MEGLÉVŐ menüpont `href`-je (a tár `nav.*.json`-jában) — a menü-e2e ezt nevezi át, és a
   * lap-létrehozás e2e-je ez alá köt új menüpontot. Rendszerint a `studioLap` szülője; ahol a
   * `studioLap` a legfelső szinten áll (a seed), ott maga a `studioLap`.
   */
  menuSzulo: string;
  /** A store-pages e2e mintái: egy publikált tár-lap és egy cikk slugja. */
  tarLap: string;
  cikk: string;
};
