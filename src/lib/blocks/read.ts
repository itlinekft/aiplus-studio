/**
 * DOKUMENTUM-OLVASÁS A TÁR-SZERZŐDÉSEN — `content-store-activation` 3.1.
 *
 * A `load.ts` párja: UGYANAZ a validáció, más forrás. Amíg a kettő együtt él, a
 * `load.ts` a lemezt olvassa (`node:fs`), ez a modul a tárat (`contentStore()`).
 *
 * ## ⚠ MIÉRT KÜLÖN MODUL, ÉS MIÉRT NEM A `load.ts`-BE ÍRVA
 *
 * Két oka van, és egyik sem stílus:
 *
 *   1. **A váltás VISSZAFORDÍTHATÓ marad.** A route-ok egy import-sor cseréjével
 *      mennek át, és ugyanúgy vissza. Egy helyben átírt `load.ts` mellett a
 *      visszaút egy revert lenne — a tár-hiba és a betöltő-hiba pedig
 *      megkülönböztethetetlen.
 *   2. **A `load.ts` SZINKRON, ez ASZINKRON.** A `ContentStore.read()` aszinkron
 *      (a `git`-ág hálózatot hív), a `loadDocument()` viszont `readFileSync`. A két
 *      alak egy modulban két nevet kívánna úgyis.
 *
 * ## ⚠⚠ AMI EBBŐL A KULCS-ALAKRA KÖVETKEZIK
 *
 * A tár kulcsa a tartalom-gyökérhez képest RELATÍV — `pages/<base>.<locale>.json` —,
 * mert a gyökeret a `STUDIO_CONTENT_DIR` adja (`content`), és a `git`-ágon UGYANEZ
 * az érték a tár-repóhoz képest értendő. Ezért ugyanaz a kulcs mindkét backenden
 * ugyanazt a dokumentumot jelenti. Ha ide `content/pages/…` kerülne, a `file`-ág
 * `content/content/pages/…`-t keresne.
 */
import { contentStore } from '../content-store/server.ts';

import type { PageDocument } from './block-model.ts';
import { isPublished, validatePage } from './block-model.ts';
import { allowForBerlo, osszesBlokkTipus } from './berlo-tipusok.ts';
import { parsePageDocument } from './parse-page.ts';
import { isTenantName } from './tenant-names.ts';

import { PAGES_ARCHIVE_PREFIX, PAGES_PREFIX, documentKey, draftDocumentKey } from './document-key.ts';

export { documentKey, draftDocumentKey } from './document-key.ts';

const fileBase = (path: string): string => path.replace(/\//g, '__');

/**
 * Az `allow` lista egyezzen a sablonéval — a MAG-típusokra szigorúan; a bérlő-típusokra (`tenant-*`) a jelenlegi
 * téma listája az irányadó.
 *
 * Miért kettéosztva (`design-import-complete` 7.2, mérve 2026-10-30): a publikált réteg EGY, de két layout olvassa — az
 * előnézet (`dev`, az új téma) és az élő oldal (`main`, a régi), az élesítésig. Egy téma, amely bérlő-típust hoz vagy
 * elvesz, a sablon engedélylistáját is változtatja, így a szigorú egyezés MINDEN design-telepítésnél eltörte az egyik
 * buildet (a publikált minta-lap régi listája az új témán: „Hiányzó: tenant-…"). A bérlő-típusok rése ezért a téma
 * listáját kapja; a blokkok ellenőrzése nem lazul: egy blokk, amelynek típusát a téma nem ismeri, a `validatePage`-ben
 * továbbra is dob, és élesítés előtt a publikálási őr (`content/design/elo.json`) nem enged ilyet publikálni.
 * A mag-típusok eltérése (egy lap-modell migráció) változatlanul dob, névvel.
 *
 * Since `live-block-types` D5 the PUBLIC read removes such a tenant block before `validatePage` and logs it
 * (`withoutUnknownTenantBlocks`); the Studio read and the draft write still throw on it.
 */
export function allowIgazitas(doc: PageDocument, path: string, locale: string, expected: readonly string[]): PageDocument {
  const mag = (l: readonly string[]) => l.filter((t) => !isTenantName(t));
  const extra = mag(doc.allow).filter((t) => !expected.includes(t));
  const missing = mag(expected).filter((t) => !doc.allow.includes(t));
  if (extra.length > 0 || missing.length > 0) {
    throw new Error(
      `[blocks.read] a dokumentum "allow" listája ELTÉR a sablonétól — ${path} (${locale}), ` +
        `sablon: ${doc.template}. ` +
        (extra.length > 0 ? `Fölös: ${extra.join(', ')}. ` : '') +
        (missing.length > 0 ? `Hiányzó: ${missing.join(', ')}. ` : '') +
        'Futtasd újra: node scripts/migrate-solution-pages.mjs',
    );
  }
  const azonos = doc.allow.length === expected.length && expected.every((t) => doc.allow.includes(t));
  return azonos ? doc : { ...doc, allow: [...expected] };
}

/**
 * Egy lap-dokumentum a tárból. `null` = NINCS ILYEN; minden más hiba DOB.
 *
 * ⚠ A `null` KIZÁRÓLAG a nem-létezés. A törött JSON, az `allow`-eltérés és az
 * érvénytelen blokk MIND dobás — egy `null` ott 404-et adna egy LÉTEZŐ lapra, és a
 * hibát a legrosszabb helyen, az ügyfél előtt rejtené el.
 */
export async function readDocument(path: string, locale: string): Promise<PageDocument | null> {
  return readKey(documentKey(path, locale), path, locale);
}

/**
 * A lap DRAFTJA (`pages-draft/…`), ugyanazzal a validációval. `null` = nincs draft.
 *
 * ⚠ CSAK a szerkesztői út hívja (Studio, ajtó, mentés). A nyilvános olvasók
 * (`readPublishedDocument` és ami rá épül) soha — l. `page-draft-layer` D3.
 */
export async function readDraftDocument(path: string, locale: string): Promise<PageDocument | null> {
  return readKey(draftDocumentKey(path, locale), path, locale);
}

export type ResolvedPage = { source: 'draft' | 'published'; doc: PageDocument };

/**
 * A SZERKESZTŐI FELOLDÓ — `page-draft-layer` D3: a draft, ha van, különben a publikált FÁJL.
 *
 * ⚠ A `{ draft }` KÖTELEZŐ, alapérték nélkül. Egy alapérték a hiba irányát a paraméter
 * kihagyásával választaná, és a rosszabbik irány (a látogató draftot lát) néma. A `draft: false`
 * a draft-kulcsra NEM olvas.
 */
export async function resolvePage(
  path: string,
  locale: string,
  opts: { draft: boolean },
): Promise<ResolvedPage | null> {
  if (opts.draft) {
    const draft = await readDraftDocument(path, locale);
    if (draft !== null) return { source: 'draft', doc: draft };
  }
  const doc = await readDocument(path, locale);
  return doc === null ? null : { source: 'published', doc };
}

/**
 * What the Studio shows of one page. `draftUnreadable`: a draft is stored and does not validate on today's site. The
 * usual cause is a draft a discarded design left behind (block types the registry no longer has); a draft that is not
 * JSON, or one whose core allow list drifted, reads the same, so the person's sentence does not claim one cause.
 */
export type EditorPage = { page: ResolvedPage | null; draftUnreadable: boolean };

/**
 * The Studio's draft-first read for its lists and views: `resolvePage(…, { draft: true })` with a named state where
 * that one throws on the draft. Measured 2026-12-08: one such draft answered a server error on the whole Menü tab and
 * on that page's editor, so nobody could reach the button that drops it.
 *
 * The draft is never dropped or read around silently: the caller gets `draftUnreadable` and must say so, and an
 * editor must not open the published version for writing while it is set (the next save would overwrite the draft).
 * A store failure and an invalid PUBLISHED document still throw, and the save path keeps the strict readers.
 */
export async function resolveEditorPage(path: string, locale: string): Promise<EditorPage> {
  const key = draftDocumentKey(path, locale);
  const stored = await contentStore().store.read(key);
  let draftUnreadable = false;
  if (stored !== null) {
    try {
      return { page: { source: 'draft', doc: validateStoredDocument(parseStored(key, stored.bytes), path, locale) }, draftUnreadable };
    } catch (err) {
      // the cause stays in the server log: for the person it is one state, whatever made the draft invalid
      console.warn(`[blocks.read] WARNING: the draft ${key} cannot be shown: ${err instanceof Error ? err.message : String(err)}`);
      draftUnreadable = true;
    }
  }
  const doc = await readDocument(path, locale);
  return { page: doc === null ? null : { source: 'published', doc }, draftUnreadable };
}

function parseStored(key: string, bytes: Uint8Array): PageDocument {
  try {
    return parsePageDocument(bytes);
  } catch (err) {
    throw new Error(
      `[blocks.read] a dokumentum nem értelmezhető JSON — ${key}: ${(err as Error).message}`,
    );
  }
}

async function readKey(
  key: string,
  path: string,
  locale: string,
  publicAt?: Date,
): Promise<PageDocument | null> {
  const { store } = contentStore();

  const found = await store.read(key);
  if (found === null) return null;

  const doc = parseStored(key, found.bytes);

  // A public reader decides on publication before validation: a hidden page may use block types only the unreleased
  // design knows (the design installer's hidden copies on a site being built), and the public build never shows it
  // (measured on a demo tenant, v0.10.11 — the main build stopped on „Ismeretlen blokktípus: tenant-gallery").
  if (publicAt && !isPublished(doc, publicAt)) return null;
  // Only the public read is tolerant, and only of tenant blocks; the Studio read and the draft write stay strict.
  return validateStoredDocument(publicAt ? withoutUnknownTenantBlocks(doc, path, locale) : doc, path, locale);
}

/** The log code of a tenant block the public read left out (`live-block-types` D5). */
export const UNKNOWN_TENANT_BLOCK_SKIPPED = 'unknown-tenant-block-skipped';

/** The shape of a tenant type name, as the presence route takes it: a name outside it is not written to the log. */
const LOGGED_TYPE_NAME = /^tenant-[a-z0-9-]{1,60}$/;
const MAX_LOGGED_TYPE_NAMES = 20;

/**
 * Pure: the document without the blocks whose type is a `tenant-*` name that the build does not register
 * (`registered`) or the page's template does not allow (`allowed`) — `live-block-types` D5. `dropped` holds the type of
 * each removed block, in document order. The same object comes back when nothing is removed.
 *
 * Only a tenant name is ever removed: an unknown core type (a typo) stays in, so `validatePage` still throws on it. A
 * block that is not an object, or has no string `type`, stays in too, for the same reason.
 */
export function dropUnknownTenantBlocks(
  doc: PageDocument,
  registered: readonly string[],
  allowed: readonly string[],
): { doc: PageDocument; dropped: string[] } {
  const dropped: string[] = [];
  const blocks = doc.blocks.filter((b) => {
    const type: unknown = (b as { type?: unknown } | null)?.type;
    if (typeof type !== 'string' || !isTenantName(type)) return true;
    if (registered.includes(type) && allowed.includes(type)) return true;
    dropped.push(type);
    return false;
  });
  return dropped.length === 0 ? { doc, dropped } : { doc: { ...doc, blocks }, dropped };
}

/**
 * The public read's tolerant step (`live-block-types` D5, measured MN-10 on 2026-12-18): the Studio build may know a
 * tenant block type the live build does not have yet, and one such block made the whole published page answer 500.
 * The page is returned without that block, and one log line records it: a code, the page, a count and type names,
 * never content. Every other fault is left for `validateStoredDocument` to throw on.
 */
function withoutUnknownTenantBlocks(doc: PageDocument, path: string, locale: string): PageDocument {
  // A document without a block list, or without a tenant block, is passed on untouched: validation names its faults.
  if (!Array.isArray(doc.blocks)) return doc;
  if (!doc.blocks.some((b) => typeof b?.type === 'string' && isTenantName(b.type))) return doc;

  // `allowForBerlo` throws on an unknown template, exactly as it does inside `validateStoredDocument`.
  const { doc: kept, dropped } = dropUnknownTenantBlocks(doc, osszesBlokkTipus(), allowForBerlo(doc.template));
  if (dropped.length === 0) return doc;

  const names = [...new Set(dropped.map((t) => (LOGGED_TYPE_NAME.test(t) ? t : 'tenant-(malformed)')))];
  const listed = names.slice(0, MAX_LOGGED_TYPE_NAMES).join(',') + (names.length > MAX_LOGGED_TYPE_NAMES ? ',…' : '');
  console.warn(
    `[blocks.read] WARNING: ${UNKNOWN_TENANT_BLOCK_SKIPPED} path=${path} locale=${locale} count=${dropped.length} types=${listed}`,
  );
  return kept;
}

/**
 * A tárolt dokumentum validációja — az OLVASÁS és a draft ÍRÁSA ugyanezt futtatja
 * (`page-draft-layer` „A draft ugyanazon a validáción megy át"): `allow` = a sablonéé, és a
 * `validatePage` (regiszter, engedélylista, blokk-azonosítók). Dob, név szerint.
 */
export function validateStoredDocument(doc: PageDocument, path: string, locale: string): PageDocument {
  return validatePage(allowIgazitas(doc, path, locale, allowForBerlo(doc.template)), osszesBlokkTipus());
}

/**
 * Egy szülő alatti lap-slugok, rendezve — a `generateStaticParams` forrása.
 *
 * ⚠ A `list()` a tár szerződése szerint NEM rekurzív és a könyvtárakat kiszűri, a
 * kulcsok pedig laposak (`pages/megoldasok__x.hu.json`), tehát a prefix-szűrés itt
 * elég.
 */
export async function readDocumentSlugs(parent: string): Promise<string[]> {
  const { store } = contentStore();
  const prefix = `${PAGES_PREFIX}${fileBase(parent)}__`;
  const names = await store.list(PAGES_PREFIX);

  const slugs = new Set<string>();
  for (const name of names) {
    if (!name.startsWith(prefix) || !name.endsWith('.json')) continue;
    const rest = name.slice(prefix.length).replace(/\.[a-z]{2}\.json$/, '');
    if (rest.length > 0) slugs.add(rest);
  }
  return [...slugs].sort();
}

/**
 * A NYILVÁNOS olvasás: a lap dokumentuma, ha PUBLIKÁLT; `null`, ha nincs VAGY nem publikált.
 *
 * ⚠ A `readDocument` a Studio-é is, ezért a draftot is visszaadja. Minden látogatói felület
 * (route, metaadat, sitemap, `llms.txt`) EZT hívja: a `publishAt: null` (draft, visszavont)
 * és a jövőbeli dátum (ütemezett) a látogatónak 404. A referencia-implementáció ugyanígy 404-el
 * (`lap-eletciklus`). Előtte a visszavonás gomb azt állította, hogy a lap lekerül — és nem került le.
 */
export async function readPublishedDocument(
  path: string,
  locale: string,
  now: Date = new Date(),
): Promise<PageDocument | null> {
  return readKey(documentKey(path, locale), path, locale, now);
}

/**
 * Van-e a tárban dokumentum ehhez az úthoz, ami NEM publikált. A kódból felsorolt
 * felületek (sitemap, `llms.txt`) ezzel hagyják ki a visszavont lapot; a dokumentum
 * nélküli (kódban élő) lap `false`, tehát marad.
 */
export async function isUnpublishedDocument(
  path: string,
  locale: string,
  now: Date = new Date(),
): Promise<boolean> {
  const { store } = contentStore();
  const key = documentKey(path, locale);
  const found = await store.read(key);
  if (found === null) return false;
  // decided on the raw document, like the public reader: a hidden page is not validated here (see `readKey`)
  const raw = parseStored(key, found.bytes);
  if (!isPublished(raw, now)) return true;
  // Strict on purpose, unlike the public read (`live-block-types` D5): a caller asks this only after the public read
  // returned null, and a published page with an unknown tenant block is returned there, so it never gets here.
  validateStoredDocument(raw, path, locale);
  return false;
}

/** Egy szülő alatti, az adott nyelven PUBLIKÁLT lapok slugjai — a nyilvános route-ok forrása. */
export async function readPublishedDocumentSlugs(
  parent: string,
  locale: string,
  now: Date = new Date(),
): Promise<string[]> {
  const slugs = await readDocumentSlugs(parent);
  const published = await Promise.all(
    slugs.map(async (slug) => ((await readPublishedDocument(`${parent}/${slug}`, locale, now)) ? slug : null)),
  );
  return published.filter((s): s is string => s !== null);
}

/**
 * A NYELV MINDEN PUBLIKÁLT LAPJÁNAK ÚTJA, az egész fáról — `store-page-catch-all` 2.2.
 *
 * A tár-route `generateStaticParams`-a, a sitemap és az `llms.txt` EZT kérdezi: a tár a tagság
 * forrása, nem a kódbeli csomópont-tábla. A draft (`publishAt: null`) és az ütemezett lap kimarad
 * — a látogató csak azt kapja, amit a `readPublishedDocument` is odaadna.
 */
export async function readPublishedPagePaths(locale: string, now: Date = new Date()): Promise<string[]> {
  const { store } = contentStore();
  const vegzodes = `.${locale}.json`;
  const utak = (await store.list(PAGES_PREFIX))
    .filter((k) => k.startsWith(PAGES_PREFIX) && k.endsWith(vegzodes))
    .map((k) => k.slice(PAGES_PREFIX.length, -vegzodes.length).replaceAll('__', '/'))
    .sort();
  const publikalt = await Promise.all(utak.map(async (p) => ((await readPublishedDocument(p, locale, now)) ? p : null)));
  return publikalt.filter((p): p is string => p !== null);
}

/**
 * AZ ARCHIVÁLT LAPOK ÚTJA — `studio-destructive-ops` 2.7.
 *
 * ⚠⚠ MIÉRT KELL EGYÁLTALÁN OLVASNI AZ ARCHÍVUMOT, ha a D2 szerint az előtag „magától kiejt".
 * MÉRVE 2026-09-27: a `page-membership.ts` a KÓDBAN ÉLŐ lapot abból ismeri fel, hogy a `siteMap`
 * csomópontjának nincs tár-dokumentuma — archiválás után tehát a lap KÓDLAPKÉNT jött vissza a
 * sitemapbe, 404-re mutató URL-lel. Az „előtag magától kiejt" érv a SOROLÓ olvasókra igaz; a
 * VISSZAESÉSRE épülő olvasóra nem, mert annak épp a HIÁNY a jelzése.
 */
export async function readArchivedPagePaths(): Promise<string[]> {
  const { store } = contentStore();
  const utak = new Set<string>();
  for (const k of await store.list(PAGES_ARCHIVE_PREFIX)) {
    const m = /^pages-archive\/(.+)\.[a-z]{2}\.json$/.exec(k);
    // ⚠ A draft-változat (`.<locale>.draft.json`) nem illeszkedik — szándékosan: az archivált
    // draft nem lap-út, és a halmazba kerülve kétszer sorolná ugyanazt.
    if (m) utak.add(m[1].replaceAll('__', '/'));
  }
  return [...utak].sort();
}

/** A tár MINDEN lap-útja, nyelvtől és publikáltságtól függetlenül — a tagság-szétválasztás (D6) kulcsa. */
export async function readStorePagePaths(): Promise<string[]> {
  const { store } = contentStore();
  const utak = new Set<string>();
  for (const k of await store.list(PAGES_PREFIX)) {
    const m = /^pages\/(.+)\.[a-z]{2}\.json$/.exec(k);
    if (m) utak.add(m[1].replaceAll('__', '/'));
  }
  return [...utak].sort();
}
