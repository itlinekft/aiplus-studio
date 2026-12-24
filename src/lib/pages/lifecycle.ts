import { createHash } from 'node:crypto';

import type {
  ContentStore,
  ContentVersion,
  ContentWrite,
} from '../content-store/contract.ts';
import {
  isPublished,
  seoHianyLathatohoz,
  seoHianyUzenet,
  validatePage,
  type PageDocument,
} from '../blocks/block-model.ts';
import { allowForBerlo, osszesBlokkTipus } from '../blocks/berlo-tipusok.ts';
import { allowIgazitas } from '../blocks/read.ts';
import { keyOf } from '../nav/menu-ops.ts';
import { validateNavDocument, type NavDocument } from '../nav/nav-document.ts';
import { assertContentWriteScope } from '../studio/content-scope.ts';
import { newsletterPrivacyMissing } from '../newsletter/block.ts';
import { newsletterReadinessRefusal } from '../newsletter/gate.ts';
import { NEWSLETTER_PRIVACY_KEY } from '../studio/urlap-kapu.ts';
import { eloBlokkTipusok, freshLiveProbe, liveTypeRefusal, type LiveProbe } from '../studio/elo-tipusok.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { routing } from '../../i18n/routing.ts';
import {
  PAGES_ARCHIVE_PREFIX,
  archiveDocumentKey,
  archiveDraftKey,
  draftDocumentKey,
} from '../blocks/document-key.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';

// LAP-ÉLETCIKLUS — `menu-and-page-lifecycle` 3. csoport.
//
// ─────────────────────────────────────────────────────────────────────────────
// ⚠⚠ MINDEN DESTRUKTÍV MŰVELET KÉTFÁZISÚ, ÉS A KÉT FÁZIS UGYANAZ A MECHANIZMUS,
//    MINT A KONKURENCIA-VÉDELEM (D4)
// ─────────────────────────────────────────────────────────────────────────────
// A `plan*()` OLVAS és számol — semmit nem ír. A visszaadott terv hordozza a tár
// `expectedVersion` horgonyát, és a `confirm()` EZT adja vissza a tárnak.
//
// Ebből következik, hogy a kétfázisúság NEM egy külön biztosíték a CAS mellett:
// ugyanaz. Ha a tár feje a terv és a megerősítés között elmozdult ÉS védett útvonal
// változott, a commit konfliktussal bukik — a terv elavult, a szerkesztő újat kér.
// Két külön mechanizmus két külön hibamódot adna, és a kettő elcsúszhatna.
//
// ⚠ A TERV FELSOROLJA AZ ÉRINTETT MENÜPONTOKAT IS, de NEM nyúl hozzájuk. Egy lap
// törlése nem töröl menüpontot, ahogy egy menüpont törlése sem töröl lapot (D3) —
// a két gesztus szimmetrikusan külön áll. A terv azért sorolja fel őket, hogy a
// szerkesztő LÁSSA, mi marad mutató nélkül, és dönthessen róla külön.

/**
 * A nyelv a `routing.locales`-ből — `studio-page-create` 1.4. Korábban beégetett `'hu' | 'en'`
 * unió volt, és a műveletek is a két literált járták be: egy harmadik nyelv némán kimaradt volna.
 */
export type Locale = (typeof routing.locales)[number];

export type PageOpKind = 'publish' | 'withdraw' | 'archive' | 'restore' | 'createFrom' | 'addLocale';

/** A TERV — amit a `plan*()` ad, és amit a `confirm()` végrehajt. */
export type PagePlan = {
  readonly op: PageOpKind;
  /** A lap kanonikus útvonala, `/` nélkül: `megoldasok/gyartoszoftver`. */
  readonly page: string;
  readonly locales: readonly Locale[];
  /** Az érintett dokumentum-útvonalak a tárban. */
  readonly paths: readonly string[];
  /**
   * Menüpontok, amelyek erre a lapra mutatnak.
   *
   * ⚠ INFORMÁCIÓ, NEM MŰVELET. A terv felsorolja, a `confirm()` nem nyúl hozzájuk.
   */
  readonly menuEntries: readonly string[];
  /**
   * Every entry pointing to the page sits below the top level (MN-8): a hidden page's sub-entry shows nowhere, so the
   * plan's menu sentence says only that, not the top-level „tervezett” case.
   */
  readonly menuOnlySub: boolean;
  /** A horgony, amire a terv épült. A `confirm()` ezt adja vissza a tárnak. */
  readonly expectedVersion: ContentVersion;
  readonly writes: readonly ContentWrite[];
  /** A tervhez FELHASZNÁLT, de nem írt útvonalak (a nav-dokumentum). */
  readonly dependentPaths: readonly string[];
  /** Emberi összefoglaló — ez lesz a commit üzenete. */
  readonly message: string;
};

export class PageOpError extends Error {}

/**
 * ⚠⚠ A TÁR KULCSA A TARTALOM-GYÖKÉRHEZ KÉPEST RELATÍV — `content/` prefix NÉLKÜL.
 *
 * Ez JAVÍTÁS: itt korábban `content/pages` és `content/nav.<locale>.json` állt. A tár
 * backendje maga alkalmazza a gyökeret (`backend-resolve.ts` `root: contentDir(...)`),
 * tehát a prefixet a kulcsba is beírni DUPLÁZ: a `file`-ág `content/content/pages/…`-t
 * keresne, a `git`-ág ugyanígy.
 *
 * ⚠ Miért nem bukott eddig: ennek a modulnak MA NINCS produkciós hívója, a selftestje
 * pedig egy attrapp-tárat használ, aminek a kulcsai UGYANEZT a hibás alakot vitték — a
 * teszt tehát a hibával EGYETÉRTETT. Az első valódi mentés némán a rossz helyre írt
 * volna, és minden olvasó üres lapot látott volna. Ugyanaz a hibaosztály, amit a
 * `createGitStore` gyökér-hiánya adott (`content-store-activation` 7c9af9b).
 *
 * A helyes alak forrása: `blocks/read.ts` (`pages/<base>.<locale>.json`) és
 * `nav/nav-read.ts` (`nav.<locale>.json`).
 */
const PAGES_DIR = 'pages';
const NAV_DOC = (locale: Locale) => `nav.${locale}.json`;

/** `megoldasok/gyartoszoftver` → `pages/megoldasok__gyartoszoftver.hu.json` */
export const documentPath = (page: string, locale: Locale): string =>
  `${PAGES_DIR}/${page.replace(/^\//, '').replace(/\//g, '__')}.${locale}.json`;

const dec = new TextDecoder();
const enc = new TextEncoder();

const serialise = (doc: PageDocument): Uint8Array =>
  enc.encode(`${JSON.stringify(doc, null, 2)}\n`);

/** Beolvas EGY lap-dokumentumot a tárból, és VALIDÁLJA. */
async function readPage(
  store: ContentStore,
  page: string,
  locale: Locale,
): Promise<PageDocument | null> {
  const doc = await store.read(documentPath(page, locale));
  if (doc === null) return null;
  const parsed = parsePageDocument(doc.bytes);
  // A kapu a FÁT méri, ez a FUTÁST — ugyanaz a kettősség, amit a `validatePage`
  // fejléce indokol. Törött tartalomra DOB, nem renderel félig.
  validatePage(parsed, osszesBlokkTipus());
  return parsed;
}

/** A lapra mutató menüpontok — mindkét nyelvből, egyesítve; `onlySub`: mind a felső szint alatt van (MN-8). */
async function menuEntriesFor(store: ContentStore, page: string): Promise<{ keys: string[]; onlySub: boolean }> {
  const href = `/${page.replace(/^\//, '')}`;
  const keys = new Set<string>();
  let top = false;
  for (const locale of routing.locales) {
    const raw = await store.read(NAV_DOC(locale));
    if (raw === null) continue;
    const nav: NavDocument = validateNavDocument(
      JSON.parse(dec.decode(raw.bytes)),
      `nav.${locale}.json`,
      { tolerant: true },
    );
    for (const e of nav.entries) {
      if (e.href !== href) continue;
      keys.add(keyOf(e));
      if (e.parent === undefined) top = true;
    }
  }
  return { keys: [...keys], onlySub: keys.size > 0 && !top };
}

/** Mely nyelveken LÉTEZIK ma a lap. */
export async function existingLocales(
  store: ContentStore,
  page: string,
): Promise<Locale[]> {
  const out: Locale[] = [];
  for (const locale of routing.locales) {
    if ((await store.read(documentPath(page, locale))) !== null) out.push(locale);
  }
  return out;
}

/** A terv KÖZÖS alapja: a horgony és az érintett menüpontok. */
async function anchorAndMenu(
  store: ContentStore,
  page: string,
): Promise<{ expectedVersion: ContentVersion; menuEntries: string[]; menuOnlySub: boolean }> {
  const menu = await menuEntriesFor(store, page);
  return {
    expectedVersion: await store.head(),
    menuEntries: menu.keys,
    menuOnlySub: menu.onlySub,
  };
}

// ── 3.4 Közzététel / visszavonás ────────────────────────────────────────────

/**
 * A FŐOLDAL nem vonható vissza és nem törölhető (`landing-page-blocks` 3.5).
 *
 * ⚠ Nem udvariassági korlát: a `/` a `landing` dokumentumból renderel, és dokumentum nélkül a
 * build HANGOSAN bukik (`[home] nincs publikált főoldal-dokumentum`) — tehát egy visszavonás
 * a következő kiadást állítaná meg, nem egy lapot rejtene el. A referencia ugyanezt nevesíti
 * (`a referencia `src/lib/studio/lap-torles-terv.ts`, `"landing"` ok). A tartalma szerkeszthető,
 * a léte nem.
 */
function refuseLanding(page: string, op: string): void {
  // Only the home page: the connector page (`mcp`) is optional. Its route answers 404 without a published
  // document, and the membership (sitemap, `llms.txt`, search) leaves it out, so withdrawing or archiving it is safe.
  if (page === 'landing') {
    throw new PageOpError(
      `[page] a főoldal (landing) nem ${op}: egy kód-route ` +
        'ebből renderel, nélküle a kiadás bukik. A szövege és a blokk-sorrendje szerkeszthető.',
    );
  }
}

/** The fixed sentence of a go-live refused because a draft still waits (pages and articles). */
export const DRAFT_WAITS_KEY = 'studio.save.draftWaits';

/** The refusal sentence when the page has a draft in any of the languages (all of them by default), else `null`. */
export async function waitingDraftRefusal(
  store: ContentStore,
  page: string,
  locales?: readonly Locale[],
  lang?: CopyLang,
): Promise<string | null> {
  for (const l of locales ?? routing.locales) {
    if ((await store.read(draftDocumentKey(page, l))) !== null) return resolveCopy(DRAFT_WAITS_KEY, {}, lang);
  }
  return null;
}

/**
 * What a go-live from the Menu panel would meet. `live`: every language the page has is visible now, so adding it to
 * the menu changes nothing a visitor sees, and a waiting draft is no reason to refuse. `refusal`: the draft sentence,
 * only for a page the go-live would make visible.
 */
export async function goLiveState(
  store: ContentStore,
  page: string,
  lang?: CopyLang,
  now: Date = new Date(),
): Promise<{ readonly live: boolean; readonly refusal: string | null }> {
  const published = await existingLocales(store, page);
  let live = published.length > 0;
  for (const l of published) live = live && (await isLivePage(store, page, l, now));
  return { live, refusal: live ? null : await waitingDraftRefusal(store, page, undefined, lang) };
}

async function planPublishState(
  store: ContentStore,
  page: string,
  locales: readonly Locale[] | undefined,
  next: string | null | undefined,
  op: 'publish' | 'withdraw',
  lang?: CopyLang,
  liveProbe: LiveProbe = freshLiveProbe(),
): Promise<PagePlan> {
  if (op === 'withdraw') refuseLanding(page, 'vonható vissza');
  const targets = locales ?? (await existingLocales(store, page));
  if (targets.length === 0) throw new PageOpError(`[page] nincs ilyen lap: ${page}`);

  const { expectedVersion, menuEntries, menuOnlySub } = await anchorAndMenu(store, page);
  const writes: ContentWrite[] = [];
  const paths: string[] = [];
  // `golive-waits-for-draft`: a go-live shows the PUBLISHED document, so a waiting draft would be left behind unseen.
  // Every language is looked at, one that exists only as a draft included. The draft keys are dependent paths: a draft
  // written between the plan and its confirm makes the confirm conflict instead of slipping past this refusal.
  const draftKeys = op === 'publish' ? (locales ?? routing.locales).map((l) => draftDocumentKey(page, l)) : [];
  const waiting = op === 'publish' ? await waitingDraftRefusal(store, page, locales, lang) : null;
  if (waiting !== null) throw new PageOpError(`[page] ${waiting}`);
  // `selfhost-design-recipe` D6, `live-block-types` D2: a page with a tenant block type the live build cannot be shown
  // to have is not made live and not scheduled, as the draft publish already refuses it: the live build is asked, and
  // a pending design install (`design/elo.json`) must pass too. A withdrawal is never gated.
  const designLiveTypes = op === 'publish' ? await eloBlokkTipusok(store) : null;

  for (const locale of targets) {
    const doc = await readPage(store, page, locale);
    if (doc === null) throw new PageOpError(`[page] a(z) ${page} nincs meg ezen a nyelven: ${locale}.`);
    // `scheduled-publish`: a time on a LIVE page would hide it until then (a withdrawal in disguise): refused by name.
    if (op === 'publish' && typeof next === 'string' && isPublished(doc)) {
      throw new PageOpError(`[page] a(z) ${page} lap már élő (${locale}): az időzítés csak rejtett vagy időzített lapra szól.`);
    }
    const updated: PageDocument =
      next === undefined
        ? (({ publishAt: _drop, ...rest }) => rest as PageDocument)(doc)
        : { ...doc, publishAt: next };
    validatePage(updated, osszesBlokkTipus());
    // ⚠ A LÁTHATÓVÁ TÉTEL KAPUJA. A klón `seo` NÉLKÜL születik (`planCreateFrom`, szándékosan),
    // a nyilvános `<head>` viszont KÖVETELI — enélkül a látogató HTTP 500-at kap, nem 404-et,
    // és a hiba a legrosszabb helyen jön elő. MÉRVE 2026-09-26 élőn: `megoldasok/becsles`.
    // A visszavonás NEM kapuzott: egy hibás lapot mindig lehessen levenni.
    if (op === 'publish') {
      const liveRefusal = await liveTypeRefusal(updated, designLiveTypes, page, locale, lang, liveProbe);
      if (liveRefusal !== null) throw new PageOpError(`[page] ${liveRefusal}`);
      const hiany = seoHianyLathatohoz(updated);
      if (hiany !== null) throw new PageOpError(`[page] ${seoHianyUzenet(hiany, page, locale)}`);
      // `studio-newsletter` D6: a signup going live needs its privacy link and a ready newsletter; no override here
      if (updated.blocks.some((b) => newsletterPrivacyMissing(b.type, b.props))) {
        throw new PageOpError(`[page] ${resolveCopy(NEWSLETTER_PRIVACY_KEY)}`);
      }
      const newsletterError = await newsletterReadinessRefusal(store, updated, page, locale, process.env);
      if (newsletterError !== null) throw new PageOpError(`[page] ${newsletterError}`);
    }
    const path = documentPath(page, locale);
    writes.push({ op: 'put', path, bytes: serialise(updated) });
    paths.push(path);
  }

  return {
    op,
    page,
    locales: targets,
    paths,
    menuEntries,
    menuOnlySub,
    expectedVersion,
    writes,
    dependentPaths: draftKeys,
    message:
      op === 'publish'
        ? `studio: lap ${typeof next === 'string' ? `IDŐZÍTVE ${next}-re` : 'KÖZZÉTÉVE'} — ${page} (${targets.join(', ')})`
        : `studio: lap VISSZAVONVA — ${page} (${targets.join(', ')})`,
  };
}

/**
 * Közzététel: a `publishAt` mező KIKERÜL (a hiányzó mező = publikált).
 *
 * `scheduled-publish` D1: with `at` (a UTC ISO time already checked by `normaliseScheduleTime`) the field is set to
 * that time instead, and the page is live from then on. The gates are the same: a scheduled page must be fit to show.
 */
export const planPublish = (
  store: ContentStore,
  page: string,
  locales?: readonly Locale[],
  at?: string,
  lang?: CopyLang,
  /** `live-block-types` D3: the plan's probe seat; absent, a fresh one asking through the global `fetch`. */
  liveProbe?: LiveProbe,
) => planPublishState(store, page, locales, at, 'publish', lang, liveProbe);

/** Visszavonás: `publishAt: null` — draft, nem jelenik meg a nyilvános oldalon. */
export const planWithdraw = (store: ContentStore, page: string, locales?: readonly Locale[]) =>
  planPublishState(store, page, locales, null, 'withdraw');

// ── 3.4 Törlés ──────────────────────────────────────────────────────────────

/**
 * Törlés — a lap MINDEN nyelvi változata.
 *
 * ⚠ A MENÜPONTOKAT NEM BÁNTJA (D3). A terv felsorolja őket, hogy a szerkesztő lássa,
 * mi marad mutató nélkül — de a menü átrendezése külön gesztus. A kettő összevonása
 * után a visszavonhatóság a szigorúbbhoz igazodna.
 */
/** A short content fingerprint, for the name of a copy that is kept aside in the archive. */
const fingerprint = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex').slice(0, 12);

/**
 * ARCHIVÁLÁS — a „törlés" `studio-destructive-ops` D2 óta MOZGATÁS, nem megsemmisítés.
 *
 * A lap MINDEN nyelvi dokumentuma `pages/` → `pages-archive/` kerül, EGY commitban. Az út
 * azonnal 404-et ad és a leltárakból kiesik, mert a lap-olvasók a `PAGES_PREFIX`-et sorolják —
 * de a tartalom megvan, és a `planRestore` visszahozza.
 *
 * ⚠ MIÉRT NEM `delete`. A felület „archiválást" ígért a szerkesztőnek, a régi `planDelete`
 * viszont valóban törölt, és a visszaút csak a tár-repó git-történetén át vezetett —
 * ami a Studióból NEM elérhető. Egy ígéret, amit a rendszer nem tud betartani, rosszabb a
 * hiányzó funkciónál.
 *
 * ⚠ A DRAFT IS MEGY, és nem törlésre: `archiveDraftKey`. Két oka van.
 * (1) Egy bent maradt árva draft a Studióban „élőnek" mutatná a lapot, és egy azonos útra
 * később létrehozott klón ÖRÖKÖLNÉ (ezt a `planCreateFrom` külön elutasítja). (2) A draft a
 * szerkesztő MENTETT munkája — egy „archiválás", ami ezt csendben eldobja, adatvesztés.
 */
export async function planArchive(
  store: ContentStore,
  page: string,
  locales?: readonly Locale[],
): Promise<PagePlan> {
  refuseLanding(page, 'archiválható');
  const targets = locales ?? (await existingLocales(store, page));
  if (targets.length === 0) throw new PageOpError(`[page] nincs ilyen lap: ${page}`);

  const { expectedVersion, menuEntries, menuOnlySub } = await anchorAndMenu(store, page);
  const paths: string[] = [];
  const writes: ContentWrite[] = [];

  for (const locale of targets) {
    const forras = documentPath(page, locale);
    const doc = await store.read(forras);
    // ⚠ A `null` itt NEM csendes kihagyás: az `existingLocales` épp azt mondta, hogy van.
    if (doc === null) throw new PageOpError(`[page] a(z) ${page} dokumentuma eltűnt a terv alatt: ${locale}.`);
    // An earlier page archived from this path is moved aside under its content's fingerprint, never written over. The
    // key stays the last archived page, which a restore brings back.
    const target = archiveDocumentKey(page, locale);
    const previous = await store.read(target);
    if (previous !== null) {
      writes.push({ op: 'put', path: target.replace(/\.json$/, `.earlier-${fingerprint(previous.bytes)}.json`), bytes: previous.bytes });
    }
    paths.push(forras);
    writes.push({ op: 'put', path: target, bytes: doc.bytes });
    writes.push({ op: 'delete', path: forras });

    // A draft already at this key (one today's design could not read at restore, or an earlier page on this path) is
    // moved aside under its content's fingerprint, never written over.
    const archived = archiveDraftKey(page, locale);
    const earlier = await store.read(archived);
    const draft = draftDocumentKey(page, locale);
    const draftDoc = await store.read(draft);
    if (earlier !== null) {
      writes.push({ op: 'put', path: archived.replace(/\.saved-draft\.json$/, `.earlier-${fingerprint(earlier.bytes)}.draft.json`), bytes: earlier.bytes });
      if (draftDoc === null) writes.push({ op: 'delete', path: archived });
    }
    if (draftDoc !== null) {
      paths.push(draft);
      writes.push({ op: 'put', path: archived, bytes: draftDoc.bytes });
      writes.push({ op: 'delete', path: draft });
    }
  }

  return {
    op: 'archive',
    page,
    locales: targets,
    paths,
    menuEntries,
    menuOnlySub,
    expectedVersion,
    writes,
    dependentPaths: [],
    message: `studio: lap ARCHIVÁLVA — ${page} (${targets.join(', ')})`,
  };
}

/**
 * ⚠ A RÉGI NÉV, hogy a hívói ne törjenek — de a SZEMANTIKA az archiválásé.
 *
 * Szándékosan nem `@deprecated`: nincs két viselkedés, amit szét kellene tartani. Aki
 * `planDelete`-et hív, archivál — és ezt a `message` és a terv `op`-ja is kimondja.
 */
export const planDelete = planArchive;

/** Egy lap archivált nyelvei — a `pages-archive/` LAPOS kulcsaiból. */
export async function archivedLocales(store: ContentStore, page: string): Promise<Locale[]> {
  const alap = archiveDocumentKey(page, 'xx').slice(PAGES_ARCHIVE_PREFIX.length, -'.xx.json'.length);
  const ki: Locale[] = [];
  for (const kulcs of await store.list(PAGES_ARCHIVE_PREFIX)) {
    const m = new RegExp(`^${alap.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.([a-z]{2})\\.json$`).exec(
      kulcs.slice(PAGES_ARCHIVE_PREFIX.length),
    );
    if (m && (routing.locales as readonly string[]).includes(m[1])) ki.push(m[1] as Locale);
  }
  return ki.sort();
}

/** Egy archivált lap: az útja és az archivált nyelvei. */
export type ArchivaltLap = { readonly lap: string; readonly nyelvek: readonly Locale[] };

/**
 * AZ ARCHÍVUM LEGÁRA — `studio-door-1-7` 1.1. Az ajtó `archivum()`-a és a Studio Archívum-listája
 * ebből dolgozik: MIT lehet visszaállítani, és milyen nyelveken.
 *
 * ⚠ EGY `list()` hívás, nem laponként `archivedLocales` — az utóbbi minden lapra újra listázná az
 * egész archívumot. A mintázat ugyanaz: csak a `.<nyelv>.json` végű kulcs lap-nyelv; az archivált
 * draft (`.<nyelv>.draft.json`) NEM illeszkedik, különben egy nem létező nyelvet ajánlanánk fel.
 */
export async function listArchivedPages(store: ContentStore): Promise<ArchivaltLap[]> {
  const lapok = new Map<string, Locale[]>();
  for (const kulcs of await store.list(PAGES_ARCHIVE_PREFIX)) {
    const m = /^pages-archive\/(.+)\.([a-z]{2})\.json$/.exec(kulcs);
    if (!m || !(routing.locales as readonly string[]).includes(m[2])) continue;
    const lap = m[1].replaceAll('__', '/');
    lapok.set(lap, [...(lapok.get(lap) ?? []), m[2] as Locale]);
  }
  return [...lapok.entries()]
    .map(([lap, nyelvek]) => ({ lap, nyelvek: [...nyelvek].sort() }))
    .sort((a, b) => a.lap.localeCompare(b.lap));
}

/**
 * VISSZAÁLLÍTÁS — `pages-archive/` → `pages/`, MINDEN nyelven `publishAt: null`-lal (D4).
 *
 * ⚠ A NEM-AZONNALI LÁTHATÓSÁG SZÁNDÉKOS. Az archiválás oka éppen a rossz tartalom lehetett;
 * egy visszaállítás, ami egyben publikálás is, a hibát azonnal visszateszi a látogató elé, és
 * a szerkesztőnek nem marad pillanata megnézni, mit hozott vissza.
 *
 * The saved draft comes back too, as a draft, so the person can open it: it is their saved work, and a visitor never
 * reads a draft. A draft that today's design cannot read stays in the archive (the page still comes back).
 */
export async function planRestore(
  store: ContentStore,
  page: string,
  locales?: readonly Locale[],
  /** The language of the refusal sentence the person reads. */
  lang: CopyLang = 'hu',
): Promise<PagePlan> {
  const targets = locales ?? (await archivedLocales(store, page));
  if (targets.length === 0) throw new PageOpError(`[page] nincs archivált lap ezen az úton: ${page}`);

  const { expectedVersion, menuEntries, menuOnlySub } = await anchorAndMenu(store, page);
  const paths: string[] = [];
  const writes: ContentWrite[] = [];

  for (const locale of targets) {
    const cel = documentPath(page, locale);
    // ⚠ A FOGLALT ÚT NEVESÍTETT HIBA, nem felülírás: időközben ÚJ lap jöhetett erre az útra,
    // és azt egy visszaállítás csendben elvinné.
    if ((await store.read(cel)) !== null) {
      throw new PageOpError(
        `[page] a(z) ${page} útján már áll lap (${locale}) — a visszaállítás nem ír felül. ` +
          'Előbb nevezd át vagy archiváld azt.',
      );
    }
    const arch = archiveDocumentKey(page, locale);
    const doc = await store.read(arch);
    if (doc === null) throw new PageOpError(`[page] a(z) ${page} archivált dokumentuma hiányzik: ${locale}.`);

    // The page may have been archived under a design that is gone since. Its ALLOW list then follows today's design,
    // as every read does (`allowIgazitas`): the list is the template's property, so nothing of the person's is lost.
    // A BLOCK of a type today's design does not have cannot come back without losing that block, so the restore is
    // refused with a fixed sentence and the archive stays as it is (measured 2026-12-08: the person was shown the
    // developer's `[blocks.model]` text here).
    let vissza: PageDocument;
    try {
      const archived: PageDocument = { ...parsePageDocument(doc.bytes), publishAt: null };
      vissza = validatePage(allowIgazitas(archived, page, locale, allowForBerlo(archived.template)), osszesBlokkTipus());
    } catch (err) {
      console.warn(`[page] WARNING: the archived ${arch} cannot be restored: ${err instanceof Error ? err.message : String(err)}`);
      throw new PageOpError(`[page] ${resolveCopy('studio.archive.restoreBlocked', { lap: page, nyelv: locale }, lang)}`);
    }
    paths.push(arch);
    writes.push({ op: 'put', path: cel, bytes: serialise(vissza) });
    writes.push({ op: 'delete', path: arch });

    const archDraft = archiveDraftKey(page, locale);
    const draft = await store.read(archDraft);
    if (draft === null) continue;
    const draftKey = draftDocumentKey(page, locale);
    if ((await store.read(draftKey)) !== null) {
      throw new PageOpError(
        `[page] a(z) ${page} útján már áll piszkozat (${locale}) — a visszaállítás nem ír felül. ` +
          'Előbb vesd el vagy közöld azt.',
      );
    }
    let bytes: Uint8Array;
    try {
      const parsed = parsePageDocument(draft.bytes);
      const aligned = validatePage(allowIgazitas(parsed, page, locale, allowForBerlo(parsed.template)), osszesBlokkTipus());
      bytes = JSON.stringify(aligned.allow) === JSON.stringify(parsed.allow) ? draft.bytes : serialise(aligned);
    } catch (err) {
      console.warn(`[page] WARNING: the archived draft ${archDraft} stays in the archive: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    writes.push({ op: 'put', path: draftKey, bytes });
    writes.push({ op: 'delete', path: archDraft });
  }

  return {
    op: 'restore',
    page,
    locales: targets,
    paths,
    menuEntries,
    menuOnlySub,
    expectedVersion,
    writes,
    dependentPaths: [],
    message: `studio: lap VISSZAÁLLÍTVA — ${page} (${targets.join(', ')}), nem láthatóan`,
  };
}

// ── 3.3 Létrehozás meglévőből ───────────────────────────────────────────────

/**
 * Klónozás: a forrás `template`-je, `allow`-ja és BLOKK-FÁJA átjön, `publishAt: null`.
 *
 * ⚠ A KLÓN NEM PUBLIKÁLT, és ez nem óvatosság. A „csinálj egy ilyet" gesztus
 * különben azonnal kitenne egy félig kitöltött lapot — a szerkesztő szándéka a
 * SZERKEZET átvétele volt, nem a közzététel.
 *
 * ⚠ A `seo` NEM jön át: a cím és a leírás a laphoz tartozik, nem a sablonhoz. Egy
 * klónozott SEO-cím két lapot tenne azonos cíművé, ami mérhető SEO-kár.
 */
export async function planCreateFrom(
  store: ContentStore,
  spec: {
    from: string;
    to: string;
    locales?: readonly Locale[];
    /** A klón utolsó simítása írás előtt (pl. szereplő-nyom) — a validálás ELŐTT fut. */
    alakit?: (clone: PageDocument, locale: Locale) => PageDocument;
  },
): Promise<PagePlan> {
  const targets = spec.locales ?? (await existingLocales(store, spec.from));
  if (targets.length === 0) throw new PageOpError(`[page] nincs ilyen forrás-lap: ${spec.from}`);

  for (const locale of targets) {
    if ((await store.read(documentPath(spec.to, locale))) !== null) {
      throw new PageOpError(`[page] A(z) /${spec.to} már létezik (${locale}) — nem írom felül.`);
    }
    // Egy korábbi, törölt lap árva draftja az új klónt felülírná a Studióban (draft-first olvasás).
    if ((await store.read(draftDocumentKey(spec.to, locale))) !== null) {
      throw new PageOpError(`[page] a(z) ${spec.to} útján draft áll (${locale}) — előbb azt kell elvetni.`);
    }
  }

  const { expectedVersion, menuEntries, menuOnlySub } = await anchorAndMenu(store, spec.to);
  const writes: ContentWrite[] = [];
  const paths: string[] = [];

  for (const locale of targets) {
    const src = await readPage(store, spec.from, locale);
    if (src === null) throw new PageOpError(`[page] a(z) ${spec.from} nincs meg ezen a nyelven: ${locale}.`);

    let clone: PageDocument = {
      ...src,
      path: spec.to.replace(/^\//, ''),
      publishAt: null,
      // A blokk-fa MÉLY másolat: a forrás és a klón nem oszthat propokat.
      blocks: JSON.parse(JSON.stringify(src.blocks)) as PageDocument['blocks'],
    };
    delete (clone as { seo?: unknown }).seo;
    if (spec.alakit) clone = spec.alakit(clone, locale);
    validatePage(clone, osszesBlokkTipus());

    const path = documentPath(spec.to, locale);
    writes.push({ op: 'put', path, bytes: serialise(clone) });
    paths.push(path);
  }

  return {
    op: 'createFrom',
    page: spec.to,
    locales: targets,
    paths,
    menuEntries,
    menuOnlySub,
    expectedVersion,
    writes,
    dependentPaths: [],
    message: `studio: új lap ${spec.to} (${spec.from} klónja, ${targets.join(', ')})`,
  };
}

// ── 3.5 Nyelvi változat mint EXPLICIT művelet ───────────────────────────────

/**
 * Nyelvi változat létrehozása.
 *
 * ⚠ AMÍG EZ MEG NEM TÖRTÉNIK, A LAP AZON A NYELVEN NEM LÉTEZIK — és a sitemap nem
 * hirdeti. Ma a `[locale]` szegmens minden lapot mindkét nyelven kiszolgál, és a
 * félig lefordított lap úgy néz ki, mint egy hibás lap (D5). A dokumentum
 * LÉTEZÉSE a nyelvi változat feltétele, nem egy `huOnly` kapcsoló.
 */
export async function planAddLocale(
  store: ContentStore,
  spec: { page: string; locale: Locale; from: Locale },
): Promise<PagePlan> {
  if (spec.locale === spec.from) {
    throw new PageOpError('[page] a forrás- és a cél-nyelv nem lehet ugyanaz.');
  }
  if ((await store.read(documentPath(spec.page, spec.locale))) !== null) {
    throw new PageOpError(
      `[page] a(z) ${spec.page} már létezik ezen a nyelven: ${spec.locale} — a nyelvi változat egyszeri művelet.`,
    );
  }
  const src = await readPage(store, spec.page, spec.from);
  if (src === null) {
    throw new PageOpError(`[page] a forrás nyelvi változat hiányzik: ${spec.page} (${spec.from}).`);
  }

  const { expectedVersion, menuEntries, menuOnlySub } = await anchorAndMenu(store, spec.page);

  // A nyelvi változat is DRAFT-ként születik: a fordítás még nem történt meg.
  const draft: PageDocument = {
    ...src,
    publishAt: null,
    blocks: JSON.parse(JSON.stringify(src.blocks)) as PageDocument['blocks'],
  };
  validatePage(draft, osszesBlokkTipus());
  const path = documentPath(spec.page, spec.locale);

  return {
    op: 'addLocale',
    page: spec.page,
    locales: [spec.locale],
    paths: [path],
    menuEntries,
    menuOnlySub,
    expectedVersion,
    writes: [{ op: 'put', path, bytes: serialise(draft) }],
    dependentPaths: [],
    message: `studio: nyelvi változat ${spec.page} (${spec.from} → ${spec.locale})`,
  };
}

// ── 3.1 / 3.2 A megerősítés ─────────────────────────────────────────────────

/**
 * A terv VÉGREHAJTÁSA — és csak ez ír.
 *
 * ⚠ A `expectedVersion` a TERVBŐL jön, nem egy friss `head()`-ből. Ha frissen
 * kérnénk le, a kétfázisúság semmit nem érne: pont azt az elmozdulást hagynánk
 * figyelmen kívül, ami miatt a megerősítés létezik. Elavult tervre a tár
 * `ContentStoreConflictError`-t dob (D4), és a szerkesztő ÚJ tervet kér.
 */
/**
 * Amit a `confirm()` a tervből ténylegesen használ — `article-lifecycle` D2: a cikk-terv ugyanezt
 * adja, és ugyanezen az EGY úton ír (hatókör-zárás, CAS-horgony). Egy második commit-út a cikkekre
 * pontosan az a párhuzamos gépezet volna, amit a D1 elvet.
 */
export type ConfirmablePlan = Pick<PagePlan, 'writes' | 'message' | 'expectedVersion' | 'dependentPaths'>;

export async function confirm(store: ContentStore, plan: ConfirmablePlan): Promise<ContentVersion> {
  if (plan.writes.length === 0) {
    throw new PageOpError('[page] a terv nem ír semmit — nincs mit megerősíteni.');
  }

  // ⚠⚠ A HATÓKÖR-ZÁRÁS (`studio-editor-identity` 1.5 / D2). A szerkesztő-tár
  // (`editors.json`) ugyanabban a tartalom-tárban ül, ahol a lapok — tulajdonosi döntés,
  // 2026-09-24 —, és a `content.write` képesség NEM érhet el odáig. Enélkül egy hívó, aki
  // tetszőleges `PagePlan`-t állít össze, a saját szerepét `admin`-ra írhatná egy
  // „lap-mentés" művelettel.
  //
  // ⚠ A `dependentPaths` is átmegy rajta: egy tartalom-írás nem HIVATKOZHAT horgonyként a
  // szerkesztő-tárra — az oldalcsatorna volna a szerkesztő-tár felől.
  assertContentWriteScope([...plan.writes.map((w) => w.path), ...plan.dependentPaths]);

  return store.commit(plan.writes, {
    message: plan.message,
    expectedVersion: plan.expectedVersion,
    ...(plan.dependentPaths.length > 0 ? { dependentPaths: plan.dependentPaths } : {}),
  });
}

/** Publikált-e a lap az adott nyelven, MOST. A hiányzó dokumentum = nincs ilyen nyelv. */
export async function isLivePage(
  store: ContentStore,
  page: string,
  locale: Locale,
  now: Date = new Date(),
): Promise<boolean> {
  const doc = await readPage(store, page, locale);
  return doc === null ? false : isPublished(doc, now);
}
