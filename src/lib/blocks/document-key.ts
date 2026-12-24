/**
 * A LAP-DOKUMENTUM KULCSAI — egy képző, HÁROM előtag (`page-draft-layer` D1,
 * `studio-destructive-ops` D2).
 *
 * A tár kulcsa a tartalom-gyökérhez RELATÍV (l. `read.ts` fejléce). Az út `/` jelei `__`-re
 * cserélődnek: a kulcs LAPOS, mert a tár `list()`-je nem rekurzív — egy alkönyvtárba írt draft
 * kiíródna, de a leltárban nem jelenne meg.
 *
 * ⚠ TISZTA MODUL (nincs tár-import): a `read.ts` (olvasás) és a `lap-mentes.ts` (írás) is
 * ebből képez — korábban két, „bájtra azonos" példány élt a kettőben.
 */
export const PAGES_PREFIX = 'pages/';
export const PAGES_DRAFT_PREFIX = 'pages-draft/';
/**
 * AZ ARCHÍVUM — `studio-destructive-ops` D2. Ide MOZOG a „törölt" lap, nem tűnik el.
 *
 * ⚠⚠ MIÉRT ELŐTAG, ÉS NEM `archivedAt` MEZŐ a dokumentumban. Mezővel MINDEN lap-olvasó
 * (`readPublishedPagePaths`, sitemap, `llms.txt`, a tár-route `generateStaticParams`-a)
 * emlékezni tartozna egy ÚJ kizárásra — és amelyik elfelejti, az NÉMÁN kiszolgálja az
 * archivált lapot a látogatónak. Az előtag ezzel szemben SZERKEZETILEG ejti ki: a
 * lap-olvasók a `PAGES_PREFIX`-et sorolják, tehát az archivált dokumentum magától kiesik,
 * és egy elfelejtett szűrő-ág nem tudja visszahozni.
 *
 * ⚠⚠ ÉS ITT EGY MÉRT KIVÉTEL, amit a fenti érv NEM fedett — MÉRVE 2026-09-27, a 2.7 selftesttel:
 * a `page-membership.ts` a KÓDBAN ÉLŐ lapot abból ismeri fel, hogy a `siteMap` csomópontjának
 * NINCS tár-dokumentuma. Archiválás után a `megoldasok/gyartoszoftver` pontosan ilyenné vált, és
 * a sitemap KÓDLAPKÉNT hirdette tovább — egy 404-re mutató URL-t. Nem szűrő-ág hozta vissza,
 * hanem a KÓDLAP-VISSZAESÉS, tehát az „előtag magától kiejt" érv az egyik olvasóra nem állt.
 * A javítás: a visszaesés az ARCHÍVUMOT is kérdezi (`readArchivedPagePaths`).
 *
 * ⚠ A repó `content/` TÜKRE ezt az előtagot NEM viszi (D5): a tükör a KISZOLGÁLT tartalomé.
 */
export const PAGES_ARCHIVE_PREFIX = 'pages-archive/';

const fileBase = (path: string): string => path.replace(/^\/+|\/+$/g, '').replace(/\//g, '__');

/** A PUBLIKÁLT dokumentum kulcsa: `pages/<base>.<locale>.json`. */
export const documentKey = (path: string, locale: string): string =>
  `${PAGES_PREFIX}${fileBase(path)}.${locale}.json`;

/** A DRAFT kulcsa: `pages-draft/<base>.<locale>.json` — ugyanaz a fájlnév, más előtag. */
export const draftDocumentKey = (path: string, locale: string): string =>
  `${PAGES_DRAFT_PREFIX}${fileBase(path)}.${locale}.json`;

/** Az ARCHIVÁLT dokumentum kulcsa: `pages-archive/<base>.<locale>.json`. */
export const archiveDocumentKey = (path: string, locale: string): string =>
  `${PAGES_ARCHIVE_PREFIX}${fileBase(path)}.${locale}.json`;

/**
 * The key of an archived draft, the one a restore brings back: `pages-archive/<base>.<locale>.saved-draft.json`.
 *
 * ⚠ Its own ending: the archive used to keep the draft as `pages-archive/<base>.<locale>.draft.json` and a restore
 * left it there, so such a file can be far older than the page. Nothing writes over it and no restore reads it.
 * ⚠ No ending but `.<locale>.json` is a page to `archivedLocales()`. Every name stays flat: a site snapshot covers
 * one level of `pages-archive/`.
 */
export const archiveDraftKey = (path: string, locale: string): string =>
  `${PAGES_ARCHIVE_PREFIX}${fileBase(path)}.${locale}.saved-draft.json`;

/** Egy `pages-draft/` kulcsból az út (`megoldasok/gyartoszoftver`); nem draft-kulcsra `null`. */
export function draftKeyPath(key: string): { path: string; locale: string } | null {
  const m = /^pages-draft\/(.+)\.([a-z]{2})\.json$/.exec(key);
  return m ? { path: m[1].replaceAll('__', '/'), locale: m[2] } : null;
}

/**
 * A FŐOLDAL tár-útja — `landing-page-blocks` 3.1.
 *
 * A gyökér-útnak (`/`) nincs fájlneve (`fileBase('')` → `pages/.hu.json`), ezért a főoldal
 * dokumentuma NEVES úton áll: `pages/landing.<nyelv>.json`. A név a referenciáé
 * (a referencia-tár `content/lapok/hu/landing.hu.json` fájlja, `ut: "landing"`), és ott is
 * ugyanez a kivétel: a tár-kulcs `landing`, a renderelt útvonal `/`.
 *
 * ⚠ EZ AZ EGYETLEN HELY, ahol a két út egymásra képződik. Aki tár-útból URL-t épít
 * (catch-all, lap-tagság, Studio-link), a `publicPathOf`-on át teszi — különben a főoldal
 * `/landing` alatt MÁSODSZOR is kimenne, és a sitemap egy duplikátumot sorolna.
 */
export const LANDING_PATH = 'landing';

/**
 * A KÓD-ROUTE ÁLTAL RENDERELT DOKUMENTUMOK — `content-pages-wave3` 3.1.
 *
 * Ezeket nem a tár-catch-all rendereli, hanem egy saját `page.tsx`, ami a dokumentumot olvassa:
 *   `landing` → `/`     — a gyökérnek nincs fájlneve (l. fent)
 *   `mcp`     → `/mcp`  — a csatlakozó-lap route-fájlját a `studio-mcp-surface` 6.5 KÖVETELI
 *                         (`check:mcp-leltar` 7.); a lap prózája a tárban, a végpont a kódban
 *
 * ⚠ A két `.mjs` kapu (`check-pages`, `check-seo`) ezt a táblát SZÖVEGKÉNT olvassa ki ebből a
 * fájlból — a sor alakja (`  kulcs: '/út',`) tehát szerződés.
 */
export const ROUTE_HOSTED: Readonly<Record<string, string>> = {
  landing: '/',
  mcp: '/mcp',
};

/** Kód-route rendereli-e ezt a tár-utat (a catch-all NEM). */
export const isRouteHosted = (path: string): boolean => Object.hasOwn(ROUTE_HOSTED, path);

/** A tár-útból a nyilvános út, vezető `/`-rel: `landing` → `/`, `oktatas` → `/oktatas`. */
export const publicPathOf = (path: string): string => ROUTE_HOSTED[path] ?? `/${path}`;

/** The inverse: a public path's store path (`/` → `landing`, `/oktatas` → `oktatas`). `design-import-complete` 3.1. */
export const storePathOf = (pub: string): string => Object.keys(ROUTE_HOSTED).find((k) => ROUTE_HOSTED[k] === pub) ?? pub.replace(/^\/+/, '');

/**
 * A `revalidatePath` BELSŐ útja: nyelv-előtag + nyilvános út — `landing` → `/hu`, NEM `/hu/landing`.
 *
 * ⚠ Mérve 2026-10-01: a Studio közzététele és a tár-webhook is `/${nyelv}/${tár-út}`-at
 * frissített, így a főoldal (`landing`) egy nem létező utat kapott, és a Studióban publikált
 * főoldal-változás a következő buildig NEM jelent meg (a lap 20 perces cache-HIT maradt).
 */
export const belsoUtOf = (path: string, locale: string): string => {
  const pub = publicPathOf(path);
  return pub === '/' ? `/${locale}` : `/${locale}${pub}`;
};
