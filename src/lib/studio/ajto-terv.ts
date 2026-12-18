/**
 * A DESTRUKTÍV AJTÓ-MŰVELETEK KÉTFÁZISÚ BURKA — `studio-destructive-ops` 3.1–3.5, D1, D3.
 *
 * Négy művelet — archiválás, láthatóvá tétel, közzététel, visszavonás — ugyanazon az úton:
 * terv-azonosító NÉLKÜL TERVET ad és a tárat NEM írja; a tervben kapott azonosítóval pontosan
 * azt alkalmazza. A mechanizmus a `terv.ts` (`ketFazisu`), ez a modul a LAP-tudás fölötte.
 *
 * ## ⚠⚠ MIÉRT A SZERVER ADJA A FIGYELMEZTETŐ SZÖVEGET (D3)
 *
 * A `figyelmeztetes` mező NEM dísz és nem az agent dolga megfogalmazni. Az agent
 * parafrazeálhat, tompíthat, fordíthat — egy „biztos?", ami nem mondja meg, MI vész el, nem
 * megerősítés, hanem beleegyezés vaktában. Ezért a szöveg ITT készül, a TERV adataiból
 * (nyelvek, a lapra mutató menüpontok, az út sorsa, visszafordíthatóság), és ugyanezt kapja a
 * Studio megerősítő párbeszéde is. Egy forrás, két fogyasztó — ugyanaz az elv, mint a
 * `seoHianyLathatohoz`-nál.
 *
 * ## ⚠ AMIT EZ A RÉTEG NEM AD, és ki kell mondani
 *
 * A szerver nem tudja ELLENŐRIZNI, hogy a szerkesztő tényleg igent mondott. A kétfázisú út a
 * VÉLETLEN és a félrehívás ellen véd (elgépelt út, félreértett kérés, ismételt tool-hívás), a
 * SZÁNDÉK ellen nem. Aki ezt üzemelteti, ezzel a tudással üzemelteti — l. az `editor-identity`
 * MODIFIED követelményét.
 */
import type { ContentStore } from '../content-store/contract.ts';
import { resolveCopy, type CopyCode, type CopyLang } from '../copy-resolver.ts';
import {
  elerhetosegOvatos,
  elerhetosegReszek,
  elhelyezesSzoveg,
  elhelyezesTerv,
  type Elerhetoseg,
  type Elhelyezes,
} from './elerhetoseg.ts';
import type { AjtoTerv } from './ajto.ts';
import {
  PageOpError,
  existingLocales,
  planArchive,
  planPublish,
  planRestore,
  planWithdraw,
  type PagePlan,
} from '../pages/lifecycle.ts';
import { keszletVegrehajt } from './lap-keszlet.ts';
import type { ArticlePlan } from '../cms/article-lifecycle.ts';
import { cikkMuvelet, cikkTervEpito } from './cikk-eletciklus.ts';
import {
  kotegesAlkalmaz,
  kozzeteszDraftot,
  menuKivetelRogzit,
  menuKivetelVisszavon,
  kozzeteszEsElesit,
  lapIrasai,
  lathatovaTeszLapot,
  publishLiveTypeRefusal,
  visszavonLapot,
  type KotegesFajta,
  type MentesFuggosegek,
  type MentesValasz,
} from './lap-mentes.ts';
import { draftDocumentKey, documentKey } from '../blocks/document-key.ts';
import { freshLiveProbe } from './elo-tipusok.ts';
import { publicState, type PublicState } from './golive-message.ts';
import { nextStepOffersOn } from './skill-supplements.ts';
import { nextStepField, type NextStepOffer, type StepReader } from './mcp-register/step-hint.ts';
import { routing } from '../../i18n/routing.ts';
import { ketFazisu, type KetFazisuEredmeny, type Terv } from './terv.ts';
import { ScheduleTimeError, formatScheduleTimeNeutral, normaliseScheduleTime } from '../pages/schedule-time.ts';
// ⚠ A fajta-lista az AJTÓBAN lakik (`DESTRUKTIV_FAJTAK`), és onnan jön ide. Két lista esetén
// az első új művelet az egyiket bővítené, a másikat nem — és a `check:authz` 2/e kapu épp a
// tagszámból derívja, hány végrehajtónak kell a terv-azonosítót továbbadnia.
export { DESTRUKTIV_FAJTAK, type DestruktivFajta } from './ajto.ts';
import { DESTRUKTIV_FAJTAK, type DestruktivFajta } from './ajto.ts';

/**
 * A művelet CÉLPONTJA típusos — `article-lifecycle` D1. A `lap` a lap útja (`megoldasok/x`), a
 * `cikk` a cikk szlugja (`x`). A `ketFazisu`, a gép-kapu és a `check:authz` tagszám-derivációja
 * a típusról NEM tud — ez a szándék: egy gépezet, két célpont-fajta.
 */
export type DestruktivCel = { readonly tipus: 'lap' | 'cikk'; readonly ut: string };

export type DestruktivMuvelet = {
  readonly fajta: DestruktivFajta;
  readonly cel: DestruktivCel;
  /**
   * `scheduled-publish` D1, D3: the UTC time of a scheduled go-live, only on `lathatova`. It is part of the operation,
   * so it is part of the plan's id: a confirmation approves exactly this time, and a different time is a new plan.
   */
  readonly idopont?: string;
};

/**
 * AZ ÚTBÓL a célpont: az `articles/<szlug>` (a nyilvános `.html` végződéssel vagy anélkül) cikk,
 * minden más lap. ⚠ Lap nem élhet az `articles/` alatt — a nyilvános cikk-route birtokolja.
 */
export function celBol(ut: string): DestruktivCel {
  const tiszta = ut.replace(/^\/+|\/+$/g, '');
  const m = /^articles\/([^/]+?)(?:\.html)?$/.exec(tiszta);
  return m ? { tipus: 'cikk', ut: m[1] } : { tipus: 'lap', ut: tiszta };
}

/** A célpont a szerkesztőnek, ahogy a látogató látja. */
export const celNeve = (cel: DestruktivCel): string =>
  cel.tipus === 'cikk' ? `/articles/${cel.ut}.html cikk` : `/${cel.ut} lap`;

/** A terv, ahogy az ajtó és a felület látja — a nyers `Terv` fölött a lap-szintű összefoglaló. */
export type DestruktivTerv = {
  readonly tervAzonosito: string;
  readonly muvelet: DestruktivMuvelet;
  /** ⚠ A SZERVER szövege. Az agent VÁLTOZATLANUL mutatja meg (D3). In the AI-surface language (`studio-i18n-en` D3). */
  readonly figyelmeztetes: string;
  /**
   * `studio-i18n-en` D3: the same warning as ordered coded parts, for the pane to resolve in the editor's UI language
   * (the archive and restore dialog). The agent-addressed placement postscript is in `figyelmeztetes` only.
   */
  readonly figyelmeztetesReszek: readonly CopyCode[];
  readonly nyelvek: readonly string[];
  readonly menupontok: readonly string[];
  readonly erintettUtak: readonly string[];
  readonly visszafordithato: boolean;
  /**
   * Honnan érhető el a cél — CSAK az élesítő műveleteknél (`lathatova`, `kozzetetel-elesites`),
   * máshol `null` (`reachability-notice` D6). Üres forrás-listánál a `figyelmeztetes` kimondja.
   */
  readonly elerhetoseg: Elerhetoseg | null;
  /**
   * `publish-menu-placement` D4: elhelyezetlen LAP élesítő tervén a kötelező elhelyezési lépés
   * (a választható szülők és a kampány-kivétel); elhelyezett lapnál, cikknél és nem élesítő
   * műveletnél `null`. Ha nem `null`, a terv alkalmazása `menu_hely_kell`-lel bukik.
   */
  readonly elhelyezes: Elhelyezes | null;
  /** `scheduled-publish`: the UTC time of a scheduled go-live, or `null` for a go-live now and every other kind. */
  readonly idopont: string | null;
};

/**
 * A szerver `DestruktivTerv`-jéből az AJTÓ `AjtoTerv`-je.
 *
 * ⚠ A LEKÉPEZÉS SZÁNDÉKOS, nem ceremónia: a szerver alakja `muvelet: { fajta, lap }`-ot visz, az
 * ajtó pedig LAPOS objektumot ad a hívónak — egy böngészőből olvasott, beágyazott mezőnél az
 * elgépelés némán `undefined`. A `figyelmeztetes` szövegét VÁLTOZATLANUL vezetjük át: ez a D3.
 * ⚠ Minden mező KÖTELEZŐ az `AjtoTerv`-en: egy elfelejtett mező itt `tsc`-hiba, nem néma hiány.
 */
export const ajtoTervbol = (t: DestruktivTerv): AjtoTerv => ({
  tervAzonosito: t.tervAzonosito,
  fajta: t.muvelet.fajta,
  // ⚠ A cikk is ÚT-ként megy ki (`articles/<szlug>`): ugyanezzel hívható vissza (`celBol`).
  lap: t.muvelet.cel.tipus === 'cikk' ? `articles/${t.muvelet.cel.ut}` : t.muvelet.cel.ut,
  figyelmeztetes: t.figyelmeztetes,
  figyelmeztetesReszek: t.figyelmeztetesReszek,
  nyelvek: t.nyelvek,
  menupontok: t.menupontok,
  erintettUtak: t.erintettUtak,
  visszafordithato: t.visszafordithato,
  elerhetoseg: t.elerhetoseg,
  elhelyezes: t.elhelyezes,
  idopont: t.idopont,
});

/** Az élesítő műveletek: ezek teszik a célt a látogató számára elérhetővé (D6). */
const ELESITO: ReadonlySet<DestruktivFajta> = new Set(['lathatova', 'kozzetetel-elesites']);
/** Ugyanez szövegként — a köteges fajta (`KotegesFajta`) is ezeket a neveket viseli. */
const ELESITO_FAJTAK: ReadonlySet<string> = ELESITO;

const LAP_TERV_EPITO: Partial<Record<DestruktivFajta, (store: ContentStore, lap: string) => Promise<PagePlan>>> = {
  archivalas: planArchive,
  visszaallitas: planRestore,
  lathatova: planPublish,
  visszavonas: planWithdraw,
};

/**
 * A KÖZZÉTÉTEL érintett útjai — ⚠ ez az EGYETLEN művelet, ami NEM `PagePlan`-alapú.
 *
 * A `kozzeteszDraftot` saját írás-listát épít (draft → publikált, majd a draft törlése), tehát
 * nincs `PagePlan`, amiből a hatókört kiolvashatnánk. Itt ezért kézzel soroljuk: minden nyelv,
 * aminek VAN draftja, a draft- és a publikált kulcsával együtt.
 */
async function kozzetetelUtak(store: ContentStore, lap: string): Promise<{ utak: string[]; nyelvek: string[] }> {
  const utak: string[] = [];
  const nyelvek: string[] = [];
  for (const l of routing.locales) {
    const draft = draftDocumentKey(lap, l);
    if ((await store.read(draft)) === null) continue;
    nyelvek.push(l);
    utak.push(draft, documentKey(lap, l));
  }
  return { utak, nyelvek };
}

/**
 * A FIGYELMEZTETŐ SZÖVEG — a terv adataiból, nem sablon-mondatból.
 *
 * ⚠ A SZÖVEGEK A STUDIO MAI GOMBNEVEIT használják: **Publikálás… · Élesítés · Elrejtés… ·
 * Archiválás…** (tulajdonosi átnevezés, `507f490`). A belső nevek (`kozzetetel`, `lathatova`,
 * `visszavonas`) NEM változtak — a szöveg a szerkesztőnek szól, a név a kódnak.
 *
 * Egy elavult gombnév itt rosszabb a semminél: a szerkesztő olyan gombot keres, ami nincs, és épp
 * egy destruktív művelet előtt. A selftest ezért NÉV SZERINT tiltja a visszavont feliratokat,
 * mind a négy fajta szövegében.
 *
 * ⚠ Minden ág KIMONDJA a visszafordíthatóságot, mert épp ez az, amit a szerkesztő mérlegel.
 * Az „archiválás visszafordítható" állítás pedig NEM ígéret a semmibe: a `planRestore` létezik,
 * és a selftest méri, hogy a dokumentum bájtra megvan az archívumban.
 */
export function figyelmeztetes(
  muvelet: DestruktivMuvelet,
  terv: {
    locales: readonly string[];
    menuEntries: readonly string[];
    menuOnlySub?: boolean;
    elerhetoseg?: Elerhetoseg | null;
    elhelyezes?: Elhelyezes | null;
    /** Absent reads as `unknown`. */
    site?: PublicState;
  },
  /** The AI-surface language (`studio-i18n-en` D3; `both` is resolved as Hungarian by the caller). */
  lang: CopyLang = 'hu',
): string {
  return reszekSzovege(figyelmeztetesReszek(muvelet, terv), lang) + elhelyezesSzoveg(terv.elhelyezes ?? null, lang);
}

/** The parts resolved and joined the way the sentence was always composed: each part carries its own leading space. */
export function reszekSzovege(reszek: readonly CopyCode[], lang: CopyLang = 'hu'): string {
  return reszek.map((r) => resolveCopy(r.kod, r.vars, lang)).join('');
}

/**
 * THE WARNING'S CODED PARTS, in order — `studio-i18n-en` D3. The base sentence (per kind; page or article), the menu
 * clause, the reachability parts. ⚠ Without the agent-addressed placement postscript (`elhelyezesSzoveg`): the pane
 * resolves these in the UI language, and the agent's string adds the postscript.
 */
export function figyelmeztetesReszek(
  muvelet: DestruktivMuvelet,
  terv: { locales: readonly string[]; menuEntries: readonly string[]; menuOnlySub?: boolean; elerhetoseg?: Elerhetoseg | null; site?: PublicState },
): CopyCode[] {
  // Unless the site is known to be live, what the sentences below say of the visitor holds in the Studio only, and the
  // plan says that first.
  const site = terv.site ?? 'unknown';
  const first: CopyCode[] = site !== 'live' && SPEAKS_OF_VISITORS.has(muvelet.fajta) ? [{ kod: `studio.door.${site}First` }] : [];
  const elerh = terv.elerhetoseg ? elerhetosegReszek(muvelet.cel, terv.elerhetoseg, site) : [];
  return [...first, ...alapReszek(muvelet, terv), ...elerh];
}

/** The kinds whose sentence says what a visitor will see. */
const SPEAKS_OF_VISITORS: ReadonlySet<DestruktivFajta> = new Set(['lathatova', 'kozzetetel-elesites', 'kozzetetel', 'menu-kivetel']);

/** The key segment of each kind. */
const FAJTA_KULCS: Record<DestruktivFajta, string> = {
  archivalas: 'archive',
  lathatova: 'makeVisible',
  kozzetetel: 'publish',
  visszaallitas: 'restore',
  'kozzetetel-elesites': 'publishAndGoLive',
  visszavonas: 'withdraw',
  'menu-kivetel': 'menuException',
  'menu-kivetel-vissza': 'menuExceptionUndo',
};

/** The kinds whose page sentence takes the menu clause (the menu item stays, without a link). */
const MENU_MONDATOS: ReadonlySet<DestruktivFajta> = new Set(['archivalas', 'lathatova', 'kozzetetel', 'kozzetetel-elesites', 'visszavonas']);

function alapReszek(muvelet: DestruktivMuvelet, terv: { locales: readonly string[]; menuEntries: readonly string[]; menuOnlySub?: boolean }): CopyCode[] {
  const path = muvelet.cel.ut;
  // ⚠ A CIKK figyelmeztetése — `article-lifecycle` D1. Egynyelvű dokumentum, menüpont nem mutat rá; a `publishAt` a
  // cikknél DÁTUM: az Élesítés a pillanatnyi időpontot írja be, ezt kimondjuk, mert a cikk-lista e szerint rendez.
  // `scheduled-publish` D3: a scheduled go-live says its time in the sentence the person confirms.
  const idozitett = muvelet.fajta === 'lathatova' && muvelet.idopont !== undefined;
  const ido = idozitett ? formatScheduleTimeNeutral(muvelet.idopont!) : '';
  if (muvelet.cel.tipus === 'cikk') {
    if (idozitett) return [{ kod: 'studio.door.article.makeVisibleScheduled', vars: { path, ido } }];
    const kulcs = muvelet.fajta === 'menu-kivetel' || muvelet.fajta === 'menu-kivetel-vissza' ? 'menuNotApplicable' : FAJTA_KULCS[muvelet.fajta];
    return [{ kod: `studio.door.article.${kulcs}`, vars: { path } }];
  }
  // ⚠ Minden ág KIMONDJA a visszafordíthatóságot, mert épp ez az, amit a szerkesztő mérlegel.
  const reszek: CopyCode[] = [
    idozitett
      ? { kod: 'studio.door.page.makeVisibleScheduled', vars: { path, langs: terv.locales.join(', '), ido } }
      : { kod: `studio.door.page.${FAJTA_KULCS[muvelet.fajta]}`, vars: { path, langs: terv.locales.join(', ') } },
  ];
  if (terv.menuEntries.length > 0) {
    const entries = terv.menuEntries.join(', ');
    // MN-8: when every entry is a sub-entry, the top-level „tervezett” case does not apply; say only what does.
    const onlySub = terv.menuOnlySub === true;
    if (MENU_MONDATOS.has(muvelet.fajta)) {
      reszek.push({ kod: onlySub ? 'studio.door.page.menuClauseSub' : 'studio.door.page.menuClause', vars: { entries } });
    } else if (muvelet.fajta === 'visszaallitas') {
      reszek.push({ kod: onlySub ? 'studio.door.page.restoreMenuClauseSub' : 'studio.door.page.restoreMenuClause', vars: { entries } });
    }
  }
  return reszek;
}

const VISSZAFORDITHATO: Record<DestruktivFajta, boolean> = {
  archivalas: true,
  lathatova: true,
  visszavonas: true,
  // ⚠ A közzététel NEM visszafordítható a felületről: a draft megszűnik, és a korábbi
  // publikált szöveget csak a tár git-története őrzi. A figyelmeztetés ezt kimondja.
  kozzetetel: false,
  // ⚠ Újra archiválható — a visszaállítás maga nem rombol, a hely foglalt útra el sem indul.
  visszaallitas: true,
  // ⚠ A láthatóság visszavehető (Elrejtés), a szöveg-csere NEM — ugyanaz, mint a Publikálásnál.
  'kozzetetel-elesites': false,
  // A kivétel és a visszavonása egymás inverze.
  'menu-kivetel': true,
  'menu-kivetel-vissza': true,
};

/** A hatókör, amit a figyelmeztetés és az összefoglaló használ — művelettől függetlenül. */
type Hatokor = {
  site?: PublicState;
  locales: readonly string[];
  menuEntries: readonly string[];
  menuOnlySub?: boolean;
  elerhetoseg?: Elerhetoseg | null;
  elhelyezes?: Elhelyezes | null;
};

/**
 * Az elhelyezési lépés a TERVHEZ (D4) — csak lap élesítésénél. ⚠ Hibatűrő: ha a menü nem olvasható,
 * a terv lépés nélkül készül el, WARNING-gal; a KAPU a végrehajtóban ettől még zárva bukik
 * (`assertElhelyezve`), tehát a hiba nem nyit utat, csak a terv nem mondja meg előre.
 */
async function elhelyezesOvatos(
  store: ContentStore,
  fajta: string,
  cel: DestruktivCel,
  lang: CopyLang = 'hu',
): Promise<Elhelyezes | null> {
  if (cel.tipus !== 'lap' || !ELESITO_FAJTAK.has(fajta)) return null;
  try {
    return await elhelyezesTerv(store, cel.ut, lang);
  } catch (err) {
    console.warn(`[ajto-terv] WARNING: a(z) /${cel.ut} elhelyezése nem számolható: ${String(err)}`);
    return null;
  }
}

function osszefoglalo(
  muvelet: DestruktivMuvelet,
  terv: Terv<DestruktivMuvelet>,
  hatokor: Hatokor,
  aiLang: CopyLang,
): DestruktivTerv {
  return {
    tervAzonosito: terv.id,
    muvelet,
    figyelmeztetes: figyelmeztetes(muvelet, hatokor, aiLang),
    figyelmeztetesReszek: figyelmeztetesReszek(muvelet, hatokor),
    nyelvek: hatokor.locales,
    menupontok: hatokor.menuEntries,
    erintettUtak: terv.erintett.map((e) => e.path),
    visszafordithato: VISSZAFORDITHATO[muvelet.fajta],
    elerhetoseg: hatokor.elerhetoseg ?? null,
    elhelyezes: hatokor.elhelyezes ?? null,
    idopont: muvelet.idopont ?? null,
  };
}

export type DestruktivEredmeny =
  | { readonly fazis: 'terv'; readonly terv: DestruktivTerv }
  | { readonly fazis: 'elavult'; readonly ujTerv: DestruktivTerv; readonly uzenet: string }
  | { readonly fazis: 'alkalmazva'; readonly uzenet: string; readonly verzio: string | undefined; readonly nextStepOffer?: NextStepOffer }
  | { readonly fazis: 'hiba'; readonly valasz: MentesValasz };

/**
 * `next-step-server-hint` D5: an agent publishes through the door, not through an MCP tool, so the applied result
 * carries the offer itself while the site's offers are on. No `buttonHandoff`: the agent did the publishing.
 * `studio-computed-next-step` D1, D5: the caller passes the step reader (this module cannot load the real sources);
 * without it the field names the tool to call.
 *
 * ⚠ It runs after the write: a failure here must never turn an applied operation into a failed one (principle 2).
 */
async function offerField(store: ContentStore, aiLang: CopyLang, readStep?: StepReader): Promise<{ nextStepOffer?: NextStepOffer }> {
  try {
    if (!(await nextStepOffersOn(store))) return {};
    const offer = await nextStepField(resolveCopy('mcp.next.step.offerAfterChange', null, aiLang), readStep);
    return offer === null ? {} : { nextStepOffer: offer };
  } catch {
    return {};
  }
}

/**
 * A KÉTFÁZISÚ VÉGREHAJTÁS.
 *
 * ⚠⚠ AZ ALKALMAZÁS A RENDES, AUDITÁLT VÉGREHAJTÓKON MEGY — nem a `confirm()`-on közvetlenül.
 * Egy korábbi változatom a tervet maga alkalmazta, és ezzel MEGKERÜLTE a `requireCapability`-t,
 * a `withAudit`-ot és a `requireConfirmedDestructive`-ot: a kétfázisú út lett volna az egyetlen,
 * amin egy jogosulatlan alany is átjut. A burok tehát a MEGERŐSÍTÉST adja hozzá, nem helyettesíti
 * a meglévő kapukat.
 *
 * ⚠ A hatókör MINDKÉT fázisban FRISSEN épül: az alkalmazáskor épp az a kérdés, hogy a MAI
 * állapot ugyanaz-e, mint amit a hívó megerősített.
 */
export async function destruktivMuvelet(
  f: MentesFuggosegek,
  muvelet: DestruktivMuvelet,
  tervAzonosito: string | undefined,
  /**
   * `studio-i18n-en` D3: the language of the plan's `figyelmeztetes` and of the data the agent reads (the AI-surface
   * result language). The other messages follow the UI language, `f.lang`.
   */
  aiLang: CopyLang = 'hu',
  readStep?: StepReader,
): Promise<DestruktivEredmeny> {
  // `live-block-types` D3: one probe seat for this call, shared by the plan phase and the executors it calls, so the
  // live build is asked once per distinct type set. The confirm is its own call and asks again.
  const liveProbe = f.liveProbe ?? freshLiveProbe();
  f = { ...f, liveProbe };
  const { store } = f;
  const lap = muvelet.cel.ut;
  /** The live-type refusal of a single-page draft publish, at the plan phase: before the person's yes. */
  const liveRefusal = async (fajta: 'kozzetetel' | 'kozzetetel-elesites'): Promise<DestruktivEredmeny | null> => {
    const uzenet = await publishLiveTypeRefusal(store, lap, fajta, aiLang, liveProbe);
    return uzenet === null ? null : { fazis: 'hiba', valasz: { ok: false, hiba: 'nem_tamogatott', uzenet } };
  };

  // `scheduled-publish` D2: a time is checked before any plan is built, and only `lathatova` takes one. The normalised
  // value replaces the caller's, so two spellings of the same minute give the same plan id.
  if (muvelet.idopont !== undefined) {
    if (muvelet.fajta !== 'lathatova') {
      return { fazis: 'hiba', valasz: { ok: false, hiba: 'rossz_argumentum', uzenet: resolveCopy('studio.schedule.notForKind', null, f.lang) } };
    }
    try {
      muvelet = { ...muvelet, idopont: normaliseScheduleTime(muvelet.idopont) };
    } catch (err) {
      if (err instanceof ScheduleTimeError) {
        return { fazis: 'hiba', valasz: { ok: false, hiba: err.code, uzenet: resolveCopy(`studio.schedule.${err.code}`, null, f.lang) } };
      }
      throw err;
    }
  }
  const at = muvelet.idopont;

  let erintettUtak: readonly string[];
  let hatokor: Hatokor;
  let alkalmaz: (tervId: string) => Promise<MentesValasz>;

  if (muvelet.cel.tipus === 'cikk') {
    // ⚠ A CIKK: a terv-építő az `article-lifecycle.ts`-é, a végrehajtó a `cikkMuvelet` — ugyanazok a
    // falak (képesség, gép-kapu, audit), mint a lapé. A hatókör a terv írásainak útjai.
    let cikkTerv: ArticlePlan;
    try {
      cikkTerv = await cikkTervEpito(aiLang)[muvelet.fajta](store, lap, at);
    } catch (err) {
      if (err instanceof PageOpError) {
        return { fazis: 'hiba', valasz: { ok: false, hiba: 'ervenytelen_ut', uzenet: err.message.replace(/^\[page\] /, '') } };
      }
      throw err;
    }
    erintettUtak = cikkTerv.paths;
    hatokor = { locales: cikkTerv.nyelvek, menuEntries: [] };
    alkalmaz = async (tervId) => cikkMuvelet(f, { fajta: muvelet.fajta, slug: lap, tervAzonosito: tervId, idopont: at });
  } else if (muvelet.fajta === 'kozzetetel-elesites') {
    const refused = await liveRefusal('kozzetetel-elesites');
    if (refused !== null) return refused;
    // A hatókör: a Publikálás útjai (draft + publikált kulcs) ÉS minden más, már publikált nyelv
    // dokumentuma — az Élesítés mindegyiket láthatóvá teszi (D2).
    const { utak, nyelvek: drafted } = await kozzetetelUtak(store, lap);
    const published = await existingLocales(store, lap);
    // a language that exists only as a draft is published and shown too, so the plan names it
    const nyelvek = [...new Set([...published, ...drafted])];
    erintettUtak = [...new Set([...utak, ...published.map((l) => documentKey(lap, l))])];
    hatokor = { locales: nyelvek, menuEntries: [] };
    alkalmaz = async (tervId) =>
      kozzeteszEsElesit(f, { page: lap, expectedVersion: await store.head(), tervAzonosito: tervId });
  } else if (muvelet.fajta === 'menu-kivetel' || muvelet.fajta === 'menu-kivetel-vissza') {
    // `publish-menu-placement` D4: a lap MINDEN meglévő dokumentuma (publikált és draft, minden nyelv) —
    // pontosan azok, amiket a végrehajtó ír (`menuKivetelIrasok`).
    const utak: string[] = [];
    const nyelvek: string[] = [];
    for (const l of routing.locales) {
      for (const k of [documentKey(lap, l), draftDocumentKey(lap, l)]) {
        if ((await store.read(k)) === null) continue;
        utak.push(k);
        if (!nyelvek.includes(l)) nyelvek.push(l);
      }
    }
    if (utak.length === 0) {
      return { fazis: 'hiba', valasz: { ok: false, hiba: 'ervenytelen_ut', uzenet: `Nincs ilyen lap: /${lap}.` } };
    }
    erintettUtak = utak;
    hatokor = { locales: nyelvek, menuEntries: [] };
    alkalmaz =
      muvelet.fajta === 'menu-kivetel'
        ? async (tervId) => menuKivetelRogzit(f, { page: lap, indok: 'kampany', tervAzonosito: tervId })
        : async (tervId) => menuKivetelVisszavon(f, { page: lap, tervAzonosito: tervId });
  } else if (muvelet.fajta === 'kozzetetel') {
    const refused = await liveRefusal('kozzetetel');
    if (refused !== null) return refused;
    const { utak, nyelvek } = await kozzetetelUtak(store, lap);
    erintettUtak = utak;
    hatokor = { locales: nyelvek, menuEntries: [] };
    alkalmaz = async (tervId) =>
      kozzeteszDraftot(f, { page: lap, expectedVersion: await store.head(), tervAzonosito: tervId });
  } else {
    const epito = LAP_TERV_EPITO[muvelet.fajta];
    if (epito === undefined) throw new Error(`[ajto-terv] unknown operation: ${muvelet.fajta}`);
    let lapTerv: PagePlan;
    try {
      lapTerv =
        muvelet.fajta === 'lathatova'
          ? await planPublish(store, lap, undefined, at, aiLang, liveProbe)
          : muvelet.fajta === 'visszaallitas'
            ? await planRestore(store, lap, undefined, f.lang ?? aiLang)
            : await epito(store, lap);
    } catch (err) {
      // ⚠ A terv-építő NEVESÍTETT okkal áll meg (nincs ilyen archivált lap, foglalt az út, nem
      // létező lap) — ez a hívónak `ervenytelen_ut`, nem „a mentés sikertelen". A többi hiba megy tovább.
      if (err instanceof PageOpError) {
        return {
          fazis: 'hiba',
          valasz: { ok: false, hiba: 'ervenytelen_ut', uzenet: err.message.replace(/^\[page\] /, '') },
        };
      }
      throw err;
    }
    erintettUtak = [...lapTerv.paths, ...lapTerv.dependentPaths];
    hatokor = { locales: lapTerv.locales, menuEntries: lapTerv.menuEntries, menuOnlySub: lapTerv.menuOnlySub };
    alkalmaz =
      muvelet.fajta === 'visszaallitas'
        ? async (tervId) =>
            keszletVegrehajt(
              f,
              { muvelet: 'visszaallitas', lap },
              { horgony: lapTerv.expectedVersion.oid, dokumentumok: [...lapTerv.paths], tervAzonosito: tervId },
            )
        : muvelet.fajta === 'archivalas'
        ? async (tervId) =>
            keszletVegrehajt(
              f,
              { muvelet: 'torles', lap },
              // ⚠ A `keszletVegrehajt` SAJÁT jóváhagyást kér (horgony + látott dokumentumok);
              // a terv-azonosító ezen FELÜL a gép-kapu bizonyítéka. A kettő nem helyettesíti
              // egymást: az egyik a tár elmozdulása ellen véd, a másik a megerősítetlen hívás ellen.
              { horgony: lapTerv.expectedVersion.oid, dokumentumok: [...lapTerv.paths], tervAzonosito: tervId },
            )
        : muvelet.fajta === 'lathatova'
          ? async (tervId) => lathatovaTeszLapot(f, { page: lap, tervAzonosito: tervId, idopont: at })
          : async (tervId) => visszavonLapot(f, { page: lap, tervAzonosito: tervId });
  }

  const eredmeny: KetFazisuEredmeny<DestruktivMuvelet, MentesValasz> = await ketFazisu(
    store,
    { muvelet, erintettUtak, tervAzonosito },
    async (terv) => alkalmaz(terv.id),
  );

  // ⚠ Az elérhetőség CSAK a terv-fázisban (és az elavult tervnél) számolódik: az alkalmazás
  // nem kérdezi, és egy teljes lap-bejárás ott csak lassítana. Tájékoztatás, nem kapu (D6).
  if (eredmeny.fazis !== 'alkalmazva') {
    hatokor = {
      ...hatokor,
      site: await publicState(store),
      ...(ELESITO.has(muvelet.fajta)
        ? {
            elerhetoseg: await elerhetosegOvatos(store, muvelet.cel, new Date(), aiLang),
            elhelyezes: await elhelyezesOvatos(store, muvelet.fajta, muvelet.cel, aiLang),
          }
        : {}),
    };
  }
  if (eredmeny.fazis === 'terv') {
    return { fazis: 'terv', terv: osszefoglalo(muvelet, eredmeny.terv, hatokor, aiLang) };
  }
  if (eredmeny.fazis === 'elavult') {
    return {
      fazis: 'elavult',
      ujTerv: osszefoglalo(muvelet, eredmeny.ujTerv, hatokor, aiLang),
      uzenet: resolveCopy('studio.door.stalePlan', null, f.lang),
    };
  }
  // ⚠ A végrehajtó NEVESÍTETT hibát is adhat (jogosultság, ütközés). Azt NEM nyeljük el
  // „alkalmazva" válasszá: a hívónak tudnia kell, hogy a megerősítés megvolt, de a művelet nem.
  const v = eredmeny.eredmeny;
  if (!v.ok) return { fazis: 'hiba', valasz: v };
  return {
    fazis: 'alkalmazva',
    uzenet: v.uzenet ?? resolveCopy('studio.door.done', null, f.lang),
    verzio: v.verzio,
    ...(await offerField(store, aiLang, readStep)),
  };
}

// ══════════════════════════════════════════════════════════════════════════
// A KÖTEGES BUROK — `batch-lifecycle-mezomutat` D1, D4
// ══════════════════════════════════════════════════════════════════════════

/** A köteg felső határa (D5) — egy nagyobb halmaz terve már nem olvasható végig egy igen előtt. */
export const KOTEG_PLAFON = 50;

export type KotegesTerv = {
  readonly tervAzonosito: string;
  readonly fajta: KotegesFajta;
  readonly lapok: readonly {
    ut: string;
    nyelvek: readonly string[];
    menupontok: readonly string[];
    /** `publish-menu-placement` D4 — elhelyezetlen lap élesítésekor a kötelező lépés, különben `null`. */
    elhelyezes: Elhelyezes | null;
  }[];
  /** ⚠ A SZERVER szövege — egy fejléc-sor és az egylapos (tesztelt) szövegek, lapnként. VÁLTOZATLANUL mutatandó. */
  readonly figyelmeztetes: string;
  readonly erintettUtak: readonly string[];
  readonly visszafordithato: boolean;
};

export type KotegesEredmeny =
  | { readonly fazis: 'terv'; readonly terv: KotegesTerv }
  | { readonly fazis: 'elavult'; readonly ujTerv: KotegesTerv; readonly uzenet: string }
  | { readonly fazis: 'alkalmazva'; readonly uzenet: string; readonly verzio: string | undefined; readonly nextStepOffer?: NextStepOffer }
  | { readonly fazis: 'hiba'; readonly valasz: MentesValasz };

/**
 * Az ajtó argumentum-őre tisztán (D5): explicit, nem üres, legfeljebb `KOTEG_PLAFON` út, glob nélkül,
 * ismétlés nélkül. `null`, ha rendben — különben a hiba mondata.
 */
export function kotegUtakHibaja(utak: unknown, lang: CopyLang = 'hu'): string | null {
  const m = (kod: string, vars?: Record<string, number>) => resolveCopy(`studio.door.batch.${kod}`, vars ?? null, lang);
  if (!Array.isArray(utak) || utak.length === 0) return m('pathsEmpty');
  if (utak.length > KOTEG_PLAFON) return m('tooMany', { max: KOTEG_PLAFON, count: utak.length });
  const normal = utak.map((u) => (typeof u === 'string' ? u.trim().replace(/^\/+|\/+$/g, '') : ''));
  if (normal.some((u) => u === '')) return m('emptyPath');
  if (normal.some((u) => u.includes('*'))) return m('glob');
  if (normal.some((u) => u.startsWith('articles/'))) return m('article');
  if (new Set(normal).size !== normal.length) return m('duplicate');
  return null;
}

export async function kotegesMuvelet(
  f: MentesFuggosegek,
  keres: { fajta: KotegesFajta; utak: readonly string[] },
  tervAzonosito: string | undefined,
  /** `studio-i18n-en` D3: the language of the plan's `figyelmeztetes` (the AI-surface result language). */
  aiLang: CopyLang = 'hu',
  readStep?: StepReader,
): Promise<KotegesEredmeny> {
  const argHiba = kotegUtakHibaja(keres.utak, f.lang);
  if (argHiba !== null) return { fazis: 'hiba', valasz: { ok: false, hiba: 'rossz_argumentum', uzenet: argHiba } };
  const utak = keres.utak.map((u) => u.trim().replace(/^\/+|\/+$/g, ''));
  // `live-block-types` D3: one probe seat for the whole batch (the plan and the executor of this call), so the live
  // build is asked once per distinct type set, not once per page.
  const liveProbe = f.liveProbe ?? freshLiveProbe();
  f = { ...f, liveProbe };

  // A hatókör LAPONKÉNT, a végrehajtóval AZONOS építőkből — az érintett utak pontosan azok, amiket a
  // commit írna. Egy lap nemet mond → a terv sem készül el: a szerkesztő az igen ELŐTT tudja meg.
  const lapok: { ut: string; nyelvek: string[]; menupontok: string[]; menuOnlySub: boolean; elhelyezes: Elhelyezes | null }[] = [];
  const erintett = new Set<string>();
  for (const ut of utak) {
    const r = await lapIrasai(f.store, keres.fajta, ut, aiLang, liveProbe);
    if (!r.ok) return { fazis: 'hiba', valasz: { ok: false, hiba: r.hiba, uzenet: `/${ut}: ${r.uzenet}` } };
    lapok.push({
      ut,
      nyelvek: [...r.nyelvek],
      menupontok: [...r.menupontok],
      menuOnlySub: r.menuOnlySub === true,
      elhelyezes: await elhelyezesOvatos(f.store, keres.fajta, { tipus: 'lap', ut }, aiLang),
    });
    for (const i of r.irasok) erintett.add(i.path);
    for (const d of r.dependentPaths) erintett.add(d);
  }

  const osszeallit = async (id: string): Promise<KotegesTerv> => {
    const reszek: string[] = [];
    const site = await publicState(f.store);
    for (const l of lapok) {
      const cel: DestruktivCel = { tipus: 'lap', ut: l.ut };
      const elerhetoseg = ELESITO.has(keres.fajta) ? await elerhetosegOvatos(f.store, cel, new Date(), aiLang) : null;
      reszek.push(
        `• ${figyelmeztetes({ fajta: keres.fajta, cel }, { locales: l.nyelvek, menuEntries: l.menupontok, menuOnlySub: l.menuOnlySub, elerhetoseg, elhelyezes: l.elhelyezes, site }, aiLang)}`,
      );
    }
    return {
      tervAzonosito: id,
      fajta: keres.fajta,
      lapok,
      // A batch is a header plus the single-page sentences as bullets.
      figyelmeztetes: `${resolveCopy('studio.door.batch.header', { count: lapok.length }, aiLang)}\n${reszek.join('\n')}`,
      erintettUtak: [...erintett].sort(),
      visszafordithato: VISSZAFORDITHATO[keres.fajta],
    };
  };

  const eredmeny = await ketFazisu(
    f.store,
    { muvelet: { fajta: `koteges-${keres.fajta}`, utak: [...utak].sort() }, erintettUtak: [...erintett], tervAzonosito },
    async (terv) => {
      const tervId = terv.id;
      return kotegesAlkalmaz(f, { fajta: keres.fajta, lapok: utak, horgony: terv.horgony.oid, tervAzonosito: tervId });
    },
  );

  if (eredmeny.fazis === 'terv') return { fazis: 'terv', terv: await osszeallit(eredmeny.terv.id) };
  if (eredmeny.fazis === 'elavult') {
    return {
      fazis: 'elavult',
      ujTerv: await osszeallit(eredmeny.ujTerv.id),
      uzenet: resolveCopy('studio.door.stalePlan', null, f.lang),
    };
  }
  const v = eredmeny.eredmeny;
  if (!v.ok) return { fazis: 'hiba', valasz: v };
  return {
    fazis: 'alkalmazva',
    uzenet: v.uzenet ?? resolveCopy('studio.door.batch.done', null, f.lang),
    verzio: v.verzio,
    ...(await offerField(f.store, aiLang, readStep)),
  };
}
