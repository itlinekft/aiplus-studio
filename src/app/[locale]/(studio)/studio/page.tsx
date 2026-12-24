import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import StudioHatter from '@/components/studio/studio-hatter';
import { cookies } from 'next/headers';

import { currentSubject } from '@/lib/studio/server';
import { aiSurfaceLanguage } from '@/lib/studio/ai-surface-language';
import { capabilitiesOf } from '@/lib/studio/authz';
import { contentStore } from '@/lib/content-store/server';
import { contentTokenCardKey, sajatVonalon } from '@/lib/studio/sajat-vonal';
import { siteLanguageNotices } from '@/lib/site-language/readiness';
import { siteLanguageLine } from '@/lib/studio/site-language-line';
import { kartyaLista } from '@/lib/studio/sarokkartya-beallitas';
import { documentKey, readArchivedPagePaths, readDocument, resolveEditorPage } from '@/lib/blocks/read';
import { LANDING_PATH, publicPathOf } from '@/lib/blocks/document-key';
import { PAGES_DRAFT_PREFIX, draftKeyPath } from '@/lib/blocks/document-key';
import { lapAllapot } from '@/lib/studio/lap-allapot';
import type { PageDocument } from '@/lib/blocks/block-model';
import { MOD_KULCS, STUDIO_MOD_COOKIE, feloldMod, modEmlekbol, modotMegorzo } from '@/lib/studio/mod';
import { STUDIO_TEMA_COOKIE, feloldTema } from '@/lib/studio/tema';
import { gyujtMintaPropokat, withDeclaredSamples, type MintaPropok } from '@/lib/studio/minta-propok';
import { urlFor } from '@/lib/site-map';
import { routing, type Locale } from '@/i18n/routing';
import StudioKeret from '@/components/studio/studio-keret';
import LapSzerkeszto from '@/components/studio/lap-szerkeszto';
import UnreadableDraftCard from '@/components/studio/unreadable-draft-card';
import { readPageSource, readPickerRows } from '@/lib/studio/page-sources';
import { berloSablonIranymutatasai } from '@/lib/tartalmi-iranymutatas-berlo';
import LapKeszletPanel from '@/components/studio/lap-keszlet-panel';
import NewPageFormPanel from '@/components/studio/new-page-form';
import { menuParentOptions, variantLocalesOf } from '@/lib/studio/new-page-form';
import { defaultLocale as tenantDefaultLocale, locales as tenantLocales } from '@/tenant/nyelvek';
import StudioTabok, { type StudioFulPanel } from '@/components/studio/studio-tabok';
import TartalomJegyzek from '@/components/studio/tartalom-jegyzek';
import ArchivumLista from '@/components/studio/archivum-lista';
import { listArchivedPages } from '@/lib/pages/lifecycle';
import { scheduleSuggestion } from '@/lib/pages/schedule-suggestion';
import { listArchivedArticleRows } from '@/lib/cms/article-lifecycle';
import NavSzerkeszto from '@/components/studio/nav-szerkeszto';
import { ELHELYEZ_KULCS, LAP_TABOK, MENU_TERV_KULCS, TAB_KULCS, agentPaneCurrent, agentPaneEntries, agentPanelTab, aktivTab, menuTervOlvas } from '@/lib/studio/studio-tab';
import AgentPaneTabs from '@/components/studio/agent-pane-tabs';
import { menuElokeszites } from '@/lib/studio/menu-muvelet';
import { menuCelLap } from '@/lib/studio/menu-cel';
import {
  JEGYZEK_NEZETEK,
  NEZET_KULCS,
  jegyzekSorok,
  lapCim,
  nezetFeloldas,
  type CikkForras,
  type JegyzekNezet,
  type LapForras,
} from '@/lib/studio/jegyzek';
import {
  ARTICLES_DRAFT_PREFIX,
  articleArchiveKey,
  articleDraftKey,
  articleKey,
  readArticle,
  readArticleForEdit,
  readArticleSlugs,
} from '@/lib/cms/article-read';
import CikkNezet from '@/components/studio/cikk-nezet';
import { articleStamp } from '@/lib/studio/article-pane-follow';
import type { AjtoCikk } from '@/lib/studio/ajto';
import { ajtoSzoveg as mkAjtoSzoveg } from '@/lib/studio/ajto-szoveg';
import { isArticlePublished, isArticleScheduled } from '@/lib/cms/article-document';
import { readNavDocument } from '@/lib/nav/nav-read';
import { menuEloSzuro } from '@/lib/nav/elo';
import { PUBLIC_CODE_ROUTES } from '@/lib/nav/public-code-routes';
import { menuJavaslatOlvas } from '@/lib/nav/menu-javaslat';
import { LOCALES as NAV_NYELVEK, type NavDocs } from '@/lib/nav/menu-ops';
import { siteMap } from '@/lib/site-map';
import { berloBlokkTipusok, berloKepMintak, berloTipusCimkek } from '@/lib/blocks/berlo-tipusok';
import AgentAttekintesFej from '@/components/studio/agent-attekintes-fej';
import { contentTokenExpiry, expiryNotice } from '@/lib/content-store/token-expiry';
import { ContentTokenRejectedError } from '@/lib/content-store/token-state';
import IndulasPanel from '@/components/studio/indulas-panel';
import KinezetPanel from '@/components/studio/kinezet-panel';
import { designMunkak } from '@/lib/design-munka/tar';
import { jobFindings } from '@/lib/design-munka/findings-answer';
import { findingSummary } from '@/lib/design-munka/findings-person';
import PickerLink from '@/components/studio/picker-link';
import { BackIcon } from '@/components/studio/muvelet-ikonok';
import MarkaPanel from '@/components/studio/marka-panel';
import MeresPanel from '@/components/studio/meres-panel';
import SiteSnapshotsPanel from '@/components/studio/site-snapshots-panel';
import EditorsPanel from '@/components/studio/editors-panel';
import { getAutoConnect } from '@/lib/studio/auto-connect';
import { missingArticleNotice, missingPageNotice } from '@/lib/studio/missing-page';
import { listEditors } from '@/lib/studio/editors/colleague-invite';
import { createEditorStore } from '@/lib/studio/editors/store';
import { integrationRows } from '@/lib/integrations/rows';
import { siteIntegrations, tenantDefaults } from '@/lib/integrations/server';
import { markaPanelAdat } from '@/lib/marka/tar';
import { designForrasNev } from '@/lib/studio/design-feltoltes';
import CegPanel from '@/components/studio/ceg-panel';
import KereshetosegPanel from '@/components/studio/kereshetoseg-panel';
import KeresoKonzolPanel from '@/components/studio/kereso-konzol-panel';
import { Suspense, cache } from 'react';
import KeretPanel, { type KeretNyelv } from '@/components/studio/keret-panel';
import { frameRedirectsShadowed, keretOlvas } from '@/lib/studio/keret-mentes';
import { can } from '@/lib/studio/authz';
import { elesitesEllenorzes } from '@/lib/oldal/elesites';
import { resolveGoLive } from '@/lib/oldal/golive-copy';
import { resolveCopy } from '@/lib/copy-resolver';
import { studioUiLang } from '@/lib/studio/ui-lang-server';
import { readCeg, readOldal } from '@/lib/oldal/read';
import { cegVersion } from '@/lib/studio/ceg-beallitas';
import { cegJavaslatNezet, readCegJavaslat } from '@/lib/studio/ceg-javaslat';
import { goLiveInput } from '@/lib/studio/elesites-mcp';
import SocialPosztPanel from '@/components/studio/social-poszt-panel';
import { mindenSocialPoszt } from '@/lib/studio/social-poszt-tar';
import { azonossag } from '@/tenant/identity';
import { parsePageDocument } from '../../../../lib/blocks/parse-page.ts';

/**
 * A STUDIO BELÉPŐ LAPJA ÉS A LAP-SZERKESZTŐ — `studio-ui` 1.1, 1.2, 3.1–3.5.
 *
 * ⚠ Az azonosítatlan kérés NEM tartalmat lát, hanem a belépésre kerül. A flag- és a
 * titok-kapu ELŐBB futott le a proxyban (`gate.ts`): ide csak bekapcsolt, helyesen
 * konfigurált Studio esetén jut el kérés.
 *
 * ⚠ A `capabilitiesOf` az EGYETLEN út a jogosultsághoz — szerep-hasonlítás sehol
 * (`check:authz` méri).
 *
 * ⚠ A NÉZET-MÓD az URL-ből oldódik fel, és az ISMERETLEN érték átmegy a felületre,
 * hogy a keret kimondhassa. Némán NEM esünk vissza — l. `mod.ts`.
 */

/** `site-second-language-guided` D8: the state of each language that is off, read once per load. */
const readSiteLanguages = cache(() => {
  const { store } = contentStore();
  return siteLanguageNotices(async (key) => (await store.read(key))?.bytes ?? null, routing.locales, routing.defaultLocale);
});

const PAGES_PREFIX = 'pages/';

/**
 * Minta-propok minden blokktípushoz, a tárban álló lapokból.
 *
 * ⚠ Szerver-oldali, és szándékosan ITT áll, nem a `minta-propok.ts`-ben: az a modul
 * PURE marad, hogy a selftestje tár és környezet nélkül fusson. A gyűjtés szabálya ott
 * van, a beolvasás itt.
 */
async function olvasMintaPropokat(locale: Locale): Promise<{ samples: MintaPropok; declaredTypes: readonly string[] }> {
  const { store } = contentStore();
  const kulcsok = await store.list(PAGES_PREFIX);
  const vegzodes = `.${locale}.json`;

  // ⚠ PÁRHUZAMOSAN (mérve 2026-09-25: a soros ciklus a Studio-renderelés legnagyobb tétele volt —
  // git-backenden laponként egy GitHub-kör). A sorrend a `sort()`-é, nem a beérkezésé.
  const olvasott = await Promise.all(
    [...kulcsok]
      .sort()
      .filter((kulcs) => kulcs.endsWith(vegzodes))
      .map(async (kulcs) => {
        const doc = await store.read(kulcs);
        if (doc === null) return null;
        try {
          return parsePageDocument(doc.bytes);
        } catch {
          // ⚠ Egy értelmezhetetlen dokumentum nem dönti el a szerkesztőt: kimarad a
          // mintákból. A dokumentum ÉRVÉNYESSÉGÉT a `check:content` kapu méri, nem ez.
          return null;
        }
      }),
  );
  // block-type-sample D3: a declared lean-kit type with no instance on the site gets the core's kit sample.
  // live-block-types D6: a type's own declared sample for this language beats both, and is inserted unemptied.
  return withDeclaredSamples(gyujtMintaPropokat(olvasott.filter((d): d is PageDocument => d !== null)), berloBlokkTipusok(), locale);
}

/**
 * The document title names the open page or article, so a tab and a screen reader say where the person is; on every
 * other screen the layout's title stands. A request with no signed-in editor reads nothing.
 */
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  if ((await currentSubject()) === null) return {};
  const { locale } = await params;
  const sp = await searchParams;
  const one = (k: string): string | null => {
    const v = sp[k];
    return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
  };
  const lapUt = one('lap');
  const slug = lapUt === null ? one('cikk') : null;
  let name: string | null = null;
  if (lapUt !== null) {
    const doc = (await resolveEditorPage(lapUt, locale)).page?.doc ?? null;
    if (doc !== null) {
      name = lapUt === LANDING_PATH ? resolveCopy('studio.home.homePageName', {}, await studioUiLang()) : (lapCim(doc) ?? publicPathOf(lapUt));
    }
  } else if (slug !== null) {
    name = (await readArticleForEdit(slug))?.title ?? null;
  }
  return name === null ? {} : { title: `${name} — Studio — ${azonossag.displayName}` };
}

export default async function StudioHome({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const subject = await currentSubject();
  const { locale } = await params;
  const sp = await searchParams;
  if (subject === null) {
    /*
     * ⚠ A CÉL MEGŐRZÉSE (`studio-cowork-view` D3). A belépő lap a `vissza`-t a fehérlistán
     * engedi át, és mindkét belépési ág (jelszó, link) oda visz vissza. Enélkül a panelről
     * `?lap=…&mod=agent`-tel nyitott Studio belépés után a csupasz gyökéren landolt.
     */
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (typeof v === 'string') q.set(k, v);
      else if (Array.isArray(v) && v[0] !== undefined) q.set(k, v[0]);
    }
    const elotag = locale === routing.defaultLocale ? '' : `/${locale}`;
    const cel = `${elotag}/studio/${q.size > 0 ? `?${q.toString()}` : ''}`;
    redirect(`/studio/belepes?vissza=${encodeURIComponent(cel)}`);
  }

  const egyErtek = (k: string): string | null => {
    const v = sp[k];
    if (Array.isArray(v)) return v[0] ?? null;
    return v ?? null;
  };

  /*
   * ⚠ A MÓD-EMLÉK (`studio-cowork-view` D4): mód nélküli kérés + `agent` süti → ugyanide,
   * `mod=agent`-tel. Redirect, nem csendes átírás: az URL marad az igazság, a linkek és az
   * agent is azt látják, ami renderelődik.
   */
  const emlek = modEmlekbol(egyErtek('mod'), (await cookies()).get(STUDIO_MOD_COOKIE)?.value);
  if (emlek !== null) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === 'string') q.set(k, v);
    q.set(MOD_KULCS, emlek);
    redirect(`${locale === routing.defaultLocale ? '' : `/${locale}`}/studio/?${q.toString()}`);
  }

  const { mod, ismeretlen } = feloldMod(egyErtek('mod'));
  // `studio-agent-view-light` D2: the agent view's theme, from the per-browser cookie; the full view carries none.
  const agentTema = mod === 'agent' ? feloldTema((await cookies()).get(STUDIO_TEMA_COOKIE)?.value) : null;
  // `studio-i18n-en` D1: the editor's UI language, for the text this page resolves on the server.
  const uiLang = await studioUiLang();
  const lapUt = egyErtek('lap');
  // ⚠ A CIKK-NÉZET (`article-lifecycle` 4.3): `?cikk=<szlug>`. A `?lap=` elsőbbséget kap — a kettő
  // együtt hibás link, és a lap a régebbi, jobban bejáratott út.
  const cikkSzlug = lapUt === null ? egyErtek('cikk') : null;

  const capabilities = [...capabilitiesOf(subject)].sort();
  /*
   * ⚠ DRAFT-FIRST (`page-draft-layer` D3): a mező-fa a mentett, nem közzétett változatot mutatja,
   * ha van — különben a második mentés némán eldobná az elsőt. A lap-állapot tengelye viszont a
   * PUBLIKÁLT fájlé, külön olvasva.
   */
  const editorRead = lapUt === null ? null : await resolveEditorPage(lapUt, locale);
  // A draft today's design cannot show (a discarded design left it): the editor does NOT open the published version
  // over it, because the next save would overwrite the kept draft. The page area names the state and carries the
  // person's discard instead; the tab, the list and every other page stay up.
  const draftUnreadable = editorRead?.draftUnreadable === true;
  const feloldott = draftUnreadable ? null : (editorRead?.page ?? null);
  const lap = feloldott?.doc ?? null;
  const publikalt = lapUt === null ? null : await readDocument(lapUt, locale);
  const { samples: mintaPropok, declaredTypes } =
    lap === null ? { samples: {} as MintaPropok, declaredTypes: [] as readonly string[] } : await olvasMintaPropokat(locale);
  // Csak ha a bérlő deklarál saját típust: egy üres térkép is a lap RSC-adatába kerülne
  // (mérve: `check:azonossag` A1 három Studio-lapon), a referencia-bérlőé pedig üres.
  const cimkek = berloTipusCimkek();
  const vanBerloTipus = Object.keys(cimkek).length > 0 ? { berloTipusCimkek: cimkek } : {};
  // design-import-complete 4.1: the tenant types' image slots reach the editor as data (the editor store runs in the browser)
  const kepMintak = berloKepMintak();
  const vanKepMinta = Object.keys(kepMintak).length > 0 ? { kepMintak } : {};
  // `sarokkartya` 4.2 — a lap nyelvén ismert kártyák: a szerkesztő-tár ebből old fel szinkron.
  const sarokkartyak = lap === null ? undefined : await kartyaLista({ store: contentStore().store }, locale);
  /*
   * ⚠ A CAS-HORGONY a RENDER pillanatának tár-feje. Ezt adjuk a szerkesztőnek, és ezt
   * küldi vissza a mentés. Ha a mentés maga olvasná ki frissen, vakon felülírná a közben
   * történt idegen módosítást — a compare-and-set pont attól véd.
   */
  const tarFej = await contentStore().store.head();

  /*
   * ⚠ AZ ARCHÍVUM CSAK AKKOR KÉRDÉS, ha a lap nincs meg. Egy feltétlen olvasás minden
   * lap-megnyitásnál egy fölös `list`-et jelentene, és a leggyakoribb úton lassítana.
   */
  const archivalt = lapUt !== null && lap === null && !draftUnreadable ? (await readArchivedPagePaths()).includes(lapUt) : false;

  // A szerkeszthető lapok — a tár tényleges tartalmából, nem kézzel írt listából. ⚠ MINDKÉT nyelv
  // kulcsai: a jegyzék a nem-alapnyelven azt is kimondja, melyik lapnak NINCS ott változata.
  const { store } = contentStore();
  // ⚠ A draft-leltár EGY nem rekurzív `list` (D1) — a jegyzék és a sáv is ebből tudja, hol van
  // publikálatlan változás.
  const draftok = (await store.list(PAGES_DRAFT_PREFIX)).map(draftKeyPath).filter((d) => d !== null);
  // ⚠ Az archívum legára (`studio-door-1-7` 2.2) — EGY `list`; a lapválasztó és a Tartalmak fül is ebből mutat.
  // ⚠ A cikkek is (`article-lifecycle` 4.5) — `articles/<szlug>` úttal, ugyanúgy, ahogy az ajtó `archivum()`-a adja.
  const archivaltLapok = [
    ...(await listArchivedPages(store)),
    ...(await listArchivedArticleRows(store)),
  ];
  const draftVan = (ut: string, nyelv?: string) => draftok.some((d) => d.path === ut && (nyelv === undefined || d.locale === nyelv));
  const tarKulcsok = await store.list(PAGES_PREFIX);
  const lapKulcsok = [
    ...new Set([
      ...tarKulcsok
        .map((k) => /^pages\/(.+)\.(?:hu|en)\.json$/.exec(k)?.[1])
        .filter((k): k is string => k !== undefined)
        .map((k) => k.replaceAll('__', '/')),
      // A csak draftként létező lap is szerkeszthető — különben a mentése eltűnne a jegyzékből.
      ...draftok.map((d) => d.path),
    ]),
  ];

  /*
   * A LAP-KÉSZLET panelje (`studio-page-create` 3.4) — csak `content.publish`-szal, és agent-nézetben
   * nem (az agent az ajtó `lapKlonoz`-ával dolgozik). ⚠ Kényelem: a szerver a táblából dönt.
   */
  const keszletJog = capabilities.includes('content.publish') && mod !== 'agent';
  const elotagUrl = locale === routing.defaultLocale ? '' : `/${locale}`;
  const lapNyelvei = (ut: string) =>
    routing.locales.filter(
      (l) => tarKulcsok.includes(documentKey(ut, l)) || draftVan(ut, l),
    );
  const keszletPanel = (aktualis: string | null) =>
    keszletJog ? (
      <LapKeszletPanel
        aktualisLap={aktualis}
        lapok={[...lapKulcsok].sort()}
        hianyzoNyelvek={aktualis === null ? [] : variantLocalesOf(tenantLocales, tenantDefaultLocale).filter((l) => !lapNyelvei(aktualis).includes(l))}
        alapNyelv={routing.defaultLocale}
        elotag={elotagUrl}
      />
    ) : null;

  const fejlec = (
    <div className="mb-6">
      <h1 className="studio-heading text-neutral-100">Studio</h1>

      {/* ⚠ A szerkesztő LÁTJA, kiként dolgozik — a spec kimondott követelménye. */}
      <p className="mt-4 text-sm text-neutral-400">
        {resolveCopy('studio.home.signedInAs', {}, uiLang)}<strong className="text-neutral-100">{subject.editor.displayName}</strong>{' '}
        <span className="text-neutral-500">({subject.editor.email})</span> {resolveCopy('studio.home.role', {}, uiLang)}
        <strong className="text-neutral-100">{resolveCopy(`studio.editors.role.${subject.editor.role}`, {}, uiLang)}</strong>
        {/* `studio-agent-view-light` D6: no capability identifiers here — the role says it in the person's words. */}
      </p>
    </div>
  );

  /*
   * A LAP-VÁLASZTÓ — ⚠ MÉRVE 2026-09-26 (Cowork átvételi teszt, B1).
   *
   * Itt korábban EGY MONDAT állt: „Válassz lapot a Tartalmak fülön." Agent-nézetben ez
   * ZSÁKUTCA: ott akkor nem volt fül-sor (2026-12-17 óta van: `studio-agent-pane-layout`), tehát a mondat
   * olyan felületre küldött, ami abban a nézetben nem létezik. A szerkesztő megnyitotta a
   * Studiót — „nyisd meg a weboldal szerkesztőt", `?lap=` nélkül — és nem tudott továbbmenni.
   *
   * ⚠ A kiút nem lehet egy MÁSIK mondat: a listának magának kell a kiútnak lennie. A lapok
   * a tárból jönnek (`lapKulcsok`), a link pedig MEGŐRZI a módot — különben a panelből
   * indított választás a teljes nézetbe esne át.
   */
  const archivumLista = (
    <ArchivumLista
      lapok={archivaltLapok}
      visszaallithat={capabilities.includes('content.publish')}
      elotag={elotagUrl}
      mod={mod}
    />
  );

  // An open page's editor reads no drafts for the picker. The pane never shows the Tartalmak list, so the
  // picker carries that list's mark for a draft today's design cannot show.
  const pickerRows = lap === null || cikkSzlug !== null ? await readPickerRows(lapKulcsok, locale, (k) => draftVan(k, locale)) : [];
  const lapValaszto = (
    <div data-studio-lapvalaszto="1">
      <p className="text-sm text-neutral-400">
        {mod === 'agent' ? resolveCopy('studio.home.pickPageAgent', {}, uiLang) : resolveCopy('studio.home.pickPage', {}, uiLang)}
      </p>
      {lapKulcsok.length === 0 ? (
        <p className="studio-empty mt-2">{resolveCopy('studio.home.noPages', {}, uiLang)}</p>
      ) : (
        <ul className="mt-3 flex flex-col">
          {pickerRows.map(({ key: ut, title, draftUnreadable: unreadable }) => {
            const name = ut === LANDING_PATH ? resolveCopy('studio.home.homePageName', {}, uiLang) : title;
            const address = publicPathOf(ut);
            return (
              <li key={ut} className="studio-row">
                <span className="inline-flex min-w-0 flex-col items-start align-middle">
                  <PickerLink
                    className={`${name === null ? 'font-mono ' : ''}text-sm text-neutral-300 underline underline-offset-2 hover:text-neutral-100`}
                    href={modotMegorzo(`${elotagUrl}/studio/?lap=${ut}`, mod)}
                    path={ut}
                  >
                    <span data-studio-content>{name ?? address}</span>
                  </PickerLink>
                  {name === null ? null : <span className="break-all font-mono text-xs text-neutral-500">{address}</span>}
                </span>
                {unreadable ? (
                  <span className="studio-jelveny ml-2" data-jelveny="figyelem" data-studio-lapvalaszto-unreadable={ut}>
                    {resolveCopy('studio.contents.draftUnreadable', {}, uiLang)}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {archivumLista}
    </div>
  );

  /*
   * A CIKK-NÉZET adatai — DRAFT-FIRST a cím és az összefoglaló, a láthatóság viszont az ÉLŐ
   * dokumentumé (a draft `publishAt`-je nem számít: a Publikálás megtartja az élőét).
   */
  // The follow's baseline (`article-pane-follow.ts`), read BEFORE what the view shows, as `tarFej` is: a write landing
  // in between then differs from the baseline and refreshes once more, instead of going unseen.
  const cikkStamp =
    cikkSzlug === null
      ? ''
      : await articleStamp((await store.read(articleKey(cikkSzlug)))?.bytes ?? null, (await store.read(articleDraftKey(cikkSzlug)))?.bytes ?? null);
  const cikkElo = cikkSzlug === null ? null : await readArticle(cikkSzlug);
  const cikkSzerk = cikkSzlug === null ? null : await readArticleForEdit(cikkSzlug);
  const ajtoCikk: AjtoCikk | null =
    cikkSzlug === null || cikkElo === null || cikkSzerk === null
      ? null
      : {
          szlug: cikkSzlug,
          cim: cikkSzerk.title,
          osszefoglalo: cikkSzerk.summary,
          allapot: isArticlePublished(cikkElo) ? 'elo' : isArticleScheduled(cikkElo) ? 'utemezett' : 'rejtett',
          draftVan: (await store.read(articleDraftKey(cikkSzlug))) !== null,
          url: `/articles/${cikkSzlug}.html`,
        };
  const cikkArchivalt =
    cikkSzlug !== null && ajtoCikk === null ? (await store.read(articleArchiveKey(cikkSzlug))) !== null : false;

  const szoveg = mkAjtoSzoveg(aiSurfaceLanguage());

  const cikkTerulet =
    cikkSzlug === null ? null : ajtoCikk !== null ? (
      <CikkNezet
        cikk={ajtoCikk}
        stamp={cikkStamp}
        anchor={tarFej.oid}
        elonezetUrl={`${elotagUrl}/studio/elonezet-cikk/${cikkSzlug}/`}
        panel={mod === 'agent'}
        studioHref={modotMegorzo(`${elotagUrl}/studio/`, mod)}
        ajtoSzoveg={szoveg}
        publikalhat={can(subject, 'content.publish')}
        utemezettIdo={cikkElo && isArticleScheduled(cikkElo) && typeof cikkElo.publishAt === 'string' ? cikkElo.publishAt : null}
        idopontAjanlat={scheduleSuggestion(egyErtek('idopont'))}
      />
    ) : (
      <div data-studio-nincs-cikk={cikkArchivalt ? 'archivalt' : 'ismeretlen'}>
        {cikkArchivalt ? (
          <div className="studio-box text-sm text-neutral-200" role="status">
            <p className="font-semibold text-neutral-100">{resolveCopy('studio.home.articleArchived', { szlug: cikkSzlug }, uiLang)}</p>
            <p className="mt-1 text-neutral-400">
              {resolveCopy('studio.home.articleContentInArchive', {}, uiLang)}
              {' '}{resolveCopy('studio.home.restoreFromArchive', {}, uiLang)}
            </p>
          </div>
        ) : (
          /* Names the article by its address, never by its store key or the word „szlug” (box 26). */
          <p className="rounded-md border border-amber-500/60 bg-amber-500/10 px-3 py-2 text-sm text-amber-200" role="status">
            {(() => {
              const notice = missingArticleNotice(cikkSzlug);
              return resolveCopy(notice.key, notice.vars, uiLang);
            })()}
          </p>
        )}
        <div className="mt-3">
          <a
            className="studio-button"
            data-variant="quiet"
            href={`${elotagUrl}/studio/?${TAB_KULCS}=cikkek&${MOD_KULCS}=${mod}`}
            data-studio-kiut="cikkek"
          >
            {resolveCopy('studio.home.toContentsTab', {}, uiLang)}
          </a>
        </div>
        <div className="mt-4">{lapValaszto}</div>
      </div>
    );

  const lapTerulet =
    cikkTerulet !== null ? (
      cikkTerulet
    ) : lapUt === null ? (
      lapValaszto
    ) : draftUnreadable ? (
      // the named state with its two ways out: drop the draft here, or leave it and go on from the list below
      <div data-studio-draft-unreadable-area="1">
        <UnreadableDraftCard
          page={lapUt}
          draftLocales={draftok.filter((d) => d.path === lapUt).map((d) => d.locale)}
          // the discard drops every language's draft, so the page goes only when no language is published
          hasPublished={routing.locales.some((l) => tarKulcsok.includes(documentKey(lapUt, l)))}
          canPublish={can(subject, 'content.publish')}
          expectedVersion={tarFej}
        />
        <div className="mt-3">
          <a
            className="studio-button"
            href={modotMegorzo(`${elotagUrl}/studio/`, mod)}
            data-studio-kiut="fooldal"
          >
            <BackIcon />
            {resolveCopy('studio.home.backToStudioHome', {}, uiLang)}
          </a>
        </div>
        <div className="mt-4">{lapValaszto}</div>
      </div>
    ) : lap === null ? (
      /*
       * ══════════════════════════════════════════════════════════════════════
       * ⚠⚠ A HIÁNYZÓ LAP NEM ZSÁKUTCA — MÉRVE 2026-09-27
       * ══════════════════════════════════════════════════════════════════════
       * Eddig itt EGYETLEN borostyán mondat állt („Nincs dokumentum ezen a kulcson: …"), és
       * semmi más: se link, se gomb, se lista. A szerkesztő az archiválás után pontosan ebben
       * ragadt benne — a művelet SIKERÜLT, a felület mégis hibát mutatott, kiút nélkül.
       *
       * Két dolgot választunk szét, mert a szerkesztőnek MÁST jelentenek:
       *   · a lap ARCHIVÁLVA van → ez NEM hiba, hanem a művelet eredménye. A hangja is ilyen;
       *   · nincs ilyen kulcs → ez hiba (elgépelt út, régi könyvjelző), és borostyán marad.
       *
       * ⚠ A KIÚT NEM EGY MÁSIK MONDAT. Ugyanaz az elv, mint a `lapValaszto` fejlécében: a
       * listának magának kell a kiútnak lennie — ezért áll alatta a MEGLÉVŐ lapválasztó, és
       * mellette egy kifejezett gomb a Studio főlapjára. Egy „menj vissza" mondat link nélkül
       * pontosan annyit ér, mint a mai üzenet.
       */
      <div data-studio-nincs-lap={archivalt ? 'archivalt' : 'ismeretlen'}>
        {archivalt ? (
          <div className="studio-box text-sm text-neutral-200" role="status">
            <p className="font-semibold text-neutral-100">
              {resolveCopy('studio.home.pageArchived', { lap: lapUt }, uiLang)}
            </p>
            {/* The heading names the page; the raw archive key is not shown (SM-8). */}
            <p className="mt-1 text-neutral-400">
              {resolveCopy('studio.home.contentInArchive', {}, uiLang)}
              {/* ⚠ Amit NEM tudunk itt megtenni, azt kimondjuk, nem hallgatjuk el. */}
              {' '}{resolveCopy('studio.home.restoreFromArchive', {}, uiLang)}
            </p>
          </div>
        ) : (
          /* Names the page by its address, never by its store key (SL-1). */
          <p className="rounded-md border border-amber-500/60 bg-amber-500/10 px-3 py-2 text-sm text-amber-200" role="status">
            {(() => {
              const notice = missingPageNotice(lapUt, locale, routing.locales.length > 1);
              return resolveCopy(notice.key, notice.vars, uiLang);
            })()}
          </p>
        )}
        <div className="mt-3">
          <a
            className="studio-button"
            href={modotMegorzo(`${elotagUrl}/studio/`, mod)}
            data-studio-kiut="fooldal"
          >
            <BackIcon />
            {resolveCopy('studio.home.backToStudioHome', {}, uiLang)}
          </a>
        </div>
        <div className="mt-4">{lapValaszto}</div>
      </div>
    ) : (
      <>
      {keszletPanel(lap.path)}
      <LapSzerkeszto
        lap={lap}
        pageName={lap.path === LANDING_PATH ? resolveCopy('studio.home.homePageName', {}, uiLang) : lapCim(lap)}
        pageAddress={publicPathOf(lap.path)}
        forras={feloldott?.source ?? 'published'}
        locale={locale}
        expectedVersion={tarFej}
        mintaPropok={mintaPropok}
        {...(declaredTypes.length > 0 ? { deklaraltTipusok: declaredTypes } : {})}
        {...vanBerloTipus}
        {...vanKepMinta}
        sarokkartyak={sarokkartyak}
        elonezetUrl={`${locale === routing.defaultLocale ? '' : `/${locale}`}/studio/elonezet/${lap.path}/`}
        nyilvanosUrl={urlFor(publicPathOf(lap.path), locale)}
        lapAllapot={lapAllapot(publikalt)}
        utemezettIdo={publikalt && lapAllapot(publikalt) === 'utemezett' && typeof publikalt.publishAt === 'string' ? publikalt.publishAt : null}
        idopontAjanlat={scheduleSuggestion(egyErtek('idopont'))}
        draftNyelvek={draftok.filter((d) => d.path === lap.path).map((d) => d.locale)}
        panel={mod === 'agent'}
        mezoKeretek={berloSablonIranymutatasai(lap.template)}
        kezdoNezet={(() => {
          const t = aktivTab(egyErtek(TAB_KULCS), true);
          return LAP_TABOK.includes(t) ? t : 'elonezet';
        })()}
        ajtoSzoveg={szoveg}
        publikalhat={can(subject, 'content.publish')}
      />
      </>
    );

  // ⚠ AGENT-NÉZETBEN NINCS FÜL-SOR (`studio-preview-editing`): csak az előnézet, a jegyzék és
  // a menü a böngészőben nyitott Studióé. A lap-szerkesztő ugyanaz a komponens.
  // `first-run-in-desktop` 4.3 / 5.2: the „Indulás" overview — the site's state, the first connection, the go-live checks,
  // and (`design-onallo` D9 + `design-utod` D7) the newest design job with the shape its design version came in.
  const belepett = subject; // narrowed above; a nested function does not keep the narrowing
  async function indulasAdat() {
    const oldal = await readOldal(store);
    const indulas = {
      allapot: oldal.allapot,
      elesitve: oldal.elesitve ?? null,
      elsoKapcsolat: oldal.elsoKapcsolat ?? null,
      ellenorzes: resolveGoLive(
        elesitesEllenorzes(
          await goLiveInput(store),
        ),
        uiLang,
      ),
      publikalhat: can(belepett, 'content.publish'),
      // studio-i18n-en D6 (principle 16): the site's AI-surface language, shown as one row.
      aiSurfaceLanguage: aiSurfaceLanguage(),
      // the own line's content token near its expiry (null on the operator line, or on any failure: fail open)
      tokenLejarat: expiryNotice(await contentTokenExpiry(), new Date()),
    };
    const kinezetMunka = (await designMunkak(store))[0]?.munka ?? null;
    const kinezetForras = kinezetMunka === null ? null : await designForrasNev(store, kinezetMunka.verzio);
    // a job that ended red on the gates shows what the gates found (the same list `get_design_job` returns)
    // the card gets the person's rows only: no gate code, measured line or file reaches the browser
    const leletek = kinezetMunka === null ? null : await jobFindings(store, kinezetMunka);
    const kinezetLeletek = findingSummary(leletek?.findings ?? []);
    const unlistedFindings = leletek === null ? 0 : leletek.total - leletek.findings.length;
    return { oldal, indulas, kinezetMunka, kinezetForras, kinezetLeletek, unlistedFindings };
  }

  // `agent-view-person-steps`: in the agent view a person-step tab (menu, social, company) renders its panel; the full
  // data is built below, so only the overview and the open page / article return here.
  const agentFul = mod === 'agent' && cikkTerulet === null && lapUt === null ? agentPanelTab(egyErtek(TAB_KULCS)) : null;
  // `invite-colleague` D6: the editors section, for a signed-in human admin only; a store without editors.json shows none.
  const editorsPanel =
    subject.origin === 'human' && can(subject, 'editors.manage')
      ? await listEditors(createEditorStore(store))
          .then(async (list) => {
            // `studio-auto-connect` D4: the admin's auto-connect row; a failed read hides only the row (principle 2).
            const autoConnect = await getAutoConnect({ store, subject })
              .then((a) => a.autoConnect)
              .catch((e: unknown) => {
                console.warn(`[studio] WARNING the auto-connect row is not shown: ${e instanceof Error ? e.name : 'unknown'}`);
                return null;
              });
            return <EditorsPanel editors={list} selfId={subject.editor.id} autoConnect={autoConnect} />;
          })
          .catch((e: unknown) => {
            console.warn(`[studio] WARNING the editors section is not shown: ${e instanceof Error ? e.name : 'unknown'}`);
            return null;
          })
      : null;
  // `studio-ui-gaps` D5: the site's snapshots. Hidden where the store keeps no history (nothing to list or restore); the
  // buttons follow the person's rights and the server checks again.
  const showSnapshots = store.history !== undefined && can(subject, 'content.read');
  const snapshotsPanel = (card: boolean) => (
    <SiteSnapshotsPanel
      canCreate={can(subject, 'content.write')}
      canRestore={can(subject, 'content.publish')}
      card={card}
      multiLocale={routing.locales.length > 1}
    />
  );
  // `studio-agent-pane-layout` D1: the agent view's tab row, on every agent screen, with its current entry.
  const agentTabs =
    mod === 'agent' ? (
      <AgentPaneTabs
        entries={agentPaneEntries(elotagUrl).map((e) => ({ id: e.id, href: e.href, label: resolveCopy(e.labelKey, {}, uiLang) }))}
        current={agentPaneCurrent(agentFul, lapUt, cikkSzlug)}
        label={resolveCopy('studio.tabs.listLabel', {}, uiLang)}
      />
    ) : undefined;
  if (mod === 'agent' && agentFul === null) {
    // With no page or article chosen, the agent view lands on the overview (the site's state, the design job, the brand)
    // with the page list under it — not on the bare page list (measured 2026-11-07: Claude's built-in browser opened
    // `?tab=indulas` in agent view and showed only „Válassz lapot").
    const attekintes =
      cikkTerulet === null && lapUt === null
        ? await (async () => {
            // A lapsed content token: readOldal refuses instead of reading „épül”; say which token and the fix.
            const adat = await indulasAdat().catch((e: unknown) => {
              if (e instanceof ContentTokenRejectedError) return null;
              throw e;
            });
            if (adat === null) {
              return (
                <section className="studio-kartya" role="alert" data-studio-tartalom-token-lejart="">
                  <p className="text-sm text-neutral-50">
                    {/* selfhost-github-app-setup D7: an own-line App site runs the `app` step again, a PAT site renews */}
                    {resolveCopy(contentTokenCardKey(), {}, uiLang)}
                  </p>
                </section>
              );
            }
            const { indulas, kinezetMunka, kinezetForras, kinezetLeletek, unlistedFindings } = adat;
            return (
              <div data-studio-attekintes="1">
                {/* `studio-agent-view-light` D4: the site card first, then each section as a card */}
                <AgentAttekintesFej nev={azonossag.displayName} allapot={indulas.allapot} languages={(await readSiteLanguages()).map((state) => siteLanguageLine(state, sajatVonalon(), uiLang))} szoveg={{ jelveny: resolveCopy(indulas.allapot === 'elo' ? 'studio.home.siteLive' : 'studio.home.siteBuilding', {}, uiLang), magyarazat: resolveCopy(indulas.allapot === 'elo' ? 'studio.home.siteLiveExplain' : 'studio.home.siteBuildingExplain', {}, uiLang), aria: resolveCopy('studio.home.siteCardAria', {}, uiLang) }} />
                <div className="studio-kartya mt-3"><IndulasPanel adat={indulas} /></div>
                <div className="studio-kartya"><KinezetPanel munka={kinezetMunka} designForras={kinezetForras} findings={kinezetLeletek} unlistedFindings={unlistedFindings} publikalhat={indulas.publikalhat} /></div>
                <div className="studio-kartya"><MarkaPanel adat={await markaPanelAdat(store)} publikalhat={indulas.publikalhat} /></div>
                {/* `studio-ui-gaps` D5: the site's snapshots — taking one and going back to one are the person's steps */}
                {showSnapshots ? <div className="studio-kartya">{snapshotsPanel(true)}</div> : null}
                {/* `kereso-konzol` D8: the Search Console state is the person's to read and act on, so the
                    pane's overview has it too; streamed, it waits on the central reader */}
                <div className="studio-kartya">
                  <Suspense fallback={<p className="mt-4 text-xs text-neutral-500">{resolveCopy('studio.home.searchConsoleReading', {}, uiLang)}</p>}>
                    <KeresoKonzolPanel />
                  </Suspense>
                </div>
                {/* `port-integrations` D8: the measurement's „Mentés” is the person's step, so the pane's overview has it too */}
                <div className="studio-kartya"><MeresPanel data={integrationRows(await siteIntegrations(), tenantDefaults, process.env)} canPublish={indulas.publikalhat} /></div>
                {/* `invite-colleague` D6: inviting a colleague is the person's act, so the pane's overview has it (admin only) */}
                {editorsPanel ? <div className="studio-kartya">{editorsPanel}</div> : null}
                <div className="studio-kartya">{lapValaszto}</div>
              </div>
            );
          })()
        : null;
    return (
      <StudioHatter tema={agentTema} look={mod === 'agent' ? null : 'full'}><main>
        <StudioKeret mod={mod} ismeretlen={ismeretlen} fejlec={fejlec} mezoFa={attekintes ?? lapTerulet} agentTabs={agentTabs} />
      </main></StudioHatter>
    );
  }

  /* ── Tartalmak ─────────────────────────────────────────────────────────── */
  const most = new Date();
  const lapForrasok: LapForras[] = await Promise.all(
    // one page's unreadable draft is that row's named state, never the list's failure (`page-sources.ts`)
    lapKulcsok.map(async (kulcs) => ({
      ...(await readPageSource(kulcs, locale, most, draftVan(kulcs, locale))),
      url: urlFor(publicPathOf(kulcs), locale),
    })),
  );
  // ⚠ A piszkozat is — a jegyzék a Studióé, nem a látogatóé.
  const cikkDokok = (await Promise.all((await readArticleSlugs()).map((slug) => readArticle(slug)))).filter(
    (c): c is NonNullable<typeof c> => c !== null,
  );
  const cikkDraftok = new Set(
    (await store.list(ARTICLES_DRAFT_PREFIX)).map((k) => /^articles-draft\/([^/]+)\.json$/.exec(k)?.[1]),
  );
  const cikkForrasok: CikkForras[] = cikkDokok.map((c) => ({
    slug: c.slug,
    cim: c.title,
    frissitve: c.updatedAt,
    allapot: isArticlePublished(c, most) ? 'kozzeteve' : isArticleScheduled(c, most) ? 'utemezve' : 'piszkozat',
    url: `/articles/${c.slug}.html`,
    draftVan: cikkDraftok.has(c.slug),
  }));
  const sorok = jegyzekSorok(lapForrasok, cikkForrasok);
  const nezet = nezetFeloldas(egyErtek(NEZET_KULCS));
  const elotag = locale === routing.defaultLocale ? '' : `/${locale}`;
  const hrefIde = (csere: Record<string, string>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === 'string') q.set(k, v);
    for (const [k, v] of Object.entries(csere)) q.set(k, v);
    return `${elotag}/studio/?${q.toString()}`;
  };
  const nezetHref = Object.fromEntries(
    JEGYZEK_NEZETEK.map((n) => [n, hrefIde({ [TAB_KULCS]: 'cikkek', [NEZET_KULCS]: n })]),
  ) as Record<JegyzekNezet, string>;
  const szerkesztesHref = (kulcs: string) => `${elotag}/studio/?lap=${encodeURIComponent(kulcs)}&${TAB_KULCS}=lapok`;
  const cikkHref = (slug: string) => `${elotag}/studio/?cikk=${encodeURIComponent(slug)}&${TAB_KULCS}=lapok`;

  /* ── Menü ──────────────────────────────────────────────────────────────── */
  // F29: a bérlő nyelvei, nem beégetett hu + en — egy csak magyar bérlőnek nincs nav.en.json-ja.
  const navDocs: NavDocs = Object.fromEntries(await Promise.all(NAV_NYELVEK.map(async (l) => [l, await readNavDocument(l)] as const)));
  const cimek = new Map<string, string>(sorok.flatMap((r) => (r.tipus === 'lap' ? [[`/${r.kulcs}`, r.cim] as [string, string]] : [])));
  const csomopontLapok = siteMap.filter((n) => n.path !== '/' && !n.dynamic).map((n) => n.path);
  // ⚠ A TÁR-LAPOK IS (`studio-page-create` 4.3): a Studióban létrehozott lapnak nincs `siteMap`-
  // csomópontja, és enélkül a menübe sem lehetne felvenni.
  // ⚠ A FŐOLDAL NEM menü-cél: a `siteMap` is kihagyja a `/`-t (a logó a főoldal-link), és a
  // `landing` tár-kulcs `/landing`-ként egy 404-re mutató menüpontot adna (`landing-page-blocks`).
  const menuLapok = [
    // `site-search` 6.3: the public code routes (the search page) are menu targets in the pane too, as in the plan.
    ...new Set([...csomopontLapok, ...PUBLIC_CODE_ROUTES, ...lapKulcsok.filter((k) => k !== LANDING_PATH).map((k) => `/${k}`)]),
  ].map((href) => ({
    href,
    cim: cimek.get(href) ?? (href === '/kereses' ? resolveCopy('search.title', {}, uiLang) : href),
  }));
  // design-import-complete 3.1: a page's SECTIONS are menu targets too (`/#kalkulator`), the home page's included —
  // a one-page site's menu is all sections. The draft's blocks count: the save accepts a block of either layer.
  const szakaszCelok = (
    await Promise.all(
      [...new Set(lapKulcsok)].sort().map(async (k) => {
        // a draft the design cannot show contributes no sections: the published blocks stand in, and the tab stays up
        const r = (await resolveEditorPage(k, routing.defaultLocale)).page;
        const lapCim = k === LANDING_PATH ? resolveCopy('studio.home.homePageName', {}, uiLang) : (cimek.get(`/${k}`) ?? `/${k}`);
        return (r?.doc.blocks ?? []).map((b) => ({ href: `${publicPathOf(k)}#${b.id}`.replace(/^\/\/#/, '/#'), cim: `${lapCim} › ${b.id}` }));
      }),
    )
  ).flat();
  // the section entries that point nowhere on the live site: their page is not published, or the block is gone
  const navKanon = navDocs[routing.defaultLocale as keyof NavDocs] ?? { entries: [] };
  const menuElo = await menuEloSzuro(routing.defaultLocale, navKanon, new Set());
  const sehova = navKanon.entries.flatMap((e) => (e.href?.includes('#') && !menuElo(e.href) ? [e.href] : []));
  // design-import-complete 3.3: the design's menu proposal, shown beside the live menu; only every locale's together
  const javaslatok = await Promise.all(NAV_NYELVEK.map(async (l) => [l, await menuJavaslatOlvas(store, l)] as const));
  const menuJavaslat = javaslatok.every(([, j]) => j !== null)
    ? {
        docs: Object.fromEntries(javaslatok.map(([l, j]) => [l, { entries: j!.entries }])) as NavDocs,
        alkalmazva: javaslatok[0]?.[1]?.alkalmazva ?? null,
      }
    : null;

  // `agent-view-person-steps`: Claude's menu plan from the link, planned here; nothing is written until the person saves.
  const menuTervNyers = egyErtek(MENU_TERV_KULCS);
  const elokeszitettMenu =
    menuTervNyers === null
      ? null
      : await (async () => {
          const m = menuTervOlvas(menuTervNyers);
          const r = m === null ? null : await menuElokeszites(store, m, new Date(), uiLang);
          if (r === null) return { hiba: resolveCopy('studio.home.menuPlanBroken', {}, uiLang) };
          return r.ok ? { docs: r.ujDocs, figyelmeztetes: r.figyelmeztetes } : { hiba: r.hiba };
        })();

  // `ceg-javaslat` D6: the live company details and Claude's proposal over them (the view is built here, on the server).
  const cegMost = await readCeg(store);
  const cegJavaslat = cegJavaslatNezet(await readCegJavaslat(store), cegMost);

  const { oldal, indulas, kinezetMunka, kinezetForras, kinezetLeletek, unlistedFindings } = await indulasAdat();

  // `publish-menu-placement` D5: az Élesítés `menu_hely_kell` válasza ide visz, a lapra célozva.
  const elhelyezParam = egyErtek(ELHELYEZ_KULCS);
  const celLap = elhelyezParam === null ? null : await menuCelLap(store, elhelyezParam);

  const panelek: StudioFulPanel[] = [
              {
                id: 'indulas',
                tartalom: (
                  <>
                    <IndulasPanel adat={indulas} />
                    {/* `design-onallo` D9: the newest design job — its state, preview, carry-over and the person's go-live */}
                    <KinezetPanel munka={kinezetMunka} designForras={kinezetForras} findings={kinezetLeletek} unlistedFindings={unlistedFindings} publikalhat={indulas.publikalhat} />
                    {/* `marka-keszlet` D8: the brand kit — logo, colours, fonts, voice, draft vs live, and the person's go-live */}
                    <MarkaPanel adat={await markaPanelAdat(store)} publikalhat={indulas.publikalhat} />
                    {/* `kereshetoseg-mag` D6: the AI-readiness score, streamed so the full store read holds nothing up */}
                    <Suspense fallback={<p className="mt-4 text-xs text-neutral-500">{resolveCopy('studio.home.searchabilityMeasuring', {}, uiLang)}</p>}>
                      <KereshetosegPanel store={store} />
                    </Suspense>
                    {/* `kereso-konzol` D8: the Search Console state and numbers, streamed (it waits on the central reader) */}
                    <Suspense fallback={<p className="mt-4 text-xs text-neutral-500">{resolveCopy('studio.home.searchConsoleReading', {}, uiLang)}</p>}>
                      <KeresoKonzolPanel />
                    </Suspense>
                    {/* `port-integrations` D8: the site's measurement (GA4) — the same rows as get_integrations */}
                    <MeresPanel data={integrationRows(await siteIntegrations(), tenantDefaults, process.env)} canPublish={indulas.publikalhat} />
                    {editorsPanel}
                    {/* `studio-ui-gaps` D5: the site's snapshots */}
                    {showSnapshots ? snapshotsPanel(false) : null}
                  </>
                ),
              },
              {
                // `ceg-javaslat` D6: Claude's proposal, if one waits, pre-fills the form (fresh) or is offered with a warning (stale).
                id: 'ceg',
                tartalom: <CegPanel kezdeti={cegMost} version={cegVersion(cegMost)} elo={oldal.allapot === 'elo'} javaslat={cegJavaslat} publikalhat={can(subject, 'content.publish')} />,
              },
              {
                // `social-drafts` D7: the social post drafts; the approval is the person's click here, never the agent's.
                id: 'kozossegi',
                tartalom: (
                  <SocialPosztPanel
                    posztok={await mindenSocialPoszt({ store })}
                    cegNev={azonossag.displayName}
                    logoUrl="/icon.svg"
                    jovahagyhat={can(subject, 'content.publish')}
                    rajzolhat={can(subject, 'content.write')}
                    visszavonhat={subject.origin === 'human' && can(subject, 'editors.manage')}
                  />
                ),
              },
              {
                id: 'keret',
                tartalom: (
                  <KeretPanel
                    nyelvek={routing.locales}
                    adat={Object.fromEntries(
                      await Promise.all(
                        routing.locales.map(async (l): Promise<[string, KeretNyelv]> => {
                          const draft = await keretOlvas(store, l, 'draft');
                          const publikalt = await keretOlvas(store, l, 'publikalt');
                          const shadowed = (await frameRedirectsShadowed(store, l, draft ?? publikalt)).map((r) => r.from);
                          return [
                            l,
                            {
                              szerkesztoi: draft ?? publikalt,
                              publikalt,
                              vanDraft: draft !== null,
                              vanPublikalt: publikalt !== null,
                              redirectsShadowed: shadowed,
                            },
                          ];
                        }),
                      ),
                    )}
                    kezdetiVerzio={tarFej}
                    publikalhat={can(subject, 'content.publish')}
                  />
                ),
              },
              {
                id: 'menu',
                tartalom: (
                  <NavSzerkeszto
                    kezdeti={navDocs}
                    kezdetiVerzio={tarFej}
                    lapok={[...menuLapok, ...szakaszCelok]}
                    celLap={celLap}
                    sehova={sehova}
                    javaslat={menuJavaslat}
                    elokeszitett={elokeszitettMenu}
                    planParam={menuTervNyers}
                  />
                ),
              },
              {
                id: 'cikkek',
                tartalom: (
                  <>
                  {/* `first-run-in-desktop` D6: before the first connection, the home points to Claude Desktop */}
                  {indulas.allapot === 'epul' && indulas.elsoKapcsolat === null ? (
                    <p className="mb-4 border-l-2 border-sky-500 pl-2 text-sm text-neutral-100" data-desktop-mutato>
                      {resolveCopy('studio.home.desktopStart', {}, uiLang)}
                    </p>
                  ) : null}
                  {keszletPanel(null)}
                  {/* `studio-ui-gaps` D9/D10: the agent view's „+ Új lap”; the full view keeps `LapKeszletPanel` above */}
                  {mod === 'agent' && can(subject, 'content.publish') ? (
                    <NewPageFormPanel
                      pages={[...lapKulcsok].sort()}
                      pageLocales={[...lapKulcsok].sort().map((ut) => ({ path: ut, missing: routing.locales.filter((l) => !lapNyelvei(ut).includes(l)) }))}
                      variantLocales={variantLocalesOf(tenantLocales, tenantDefaultLocale)}
                      baseLocale={routing.defaultLocale}
                      menuParents={menuParentOptions(navKanon.entries)}
                      localePrefix={elotagUrl}
                    />
                  ) : null}
                  <TartalomJegyzek
                    sorok={sorok}
                    nezet={nezet}
                    nemAlapnyelv={locale === routing.defaultLocale ? null : locale}
                    szerkesztesHref={szerkesztesHref}
                    cikkHref={cikkHref}
                    nezetHref={nezetHref}
                  />
                  {archivumLista}
                  </>
                ),
              },
            ];

  // `agent-view-person-steps`: the agent view shows the one requested panel under the agent tab row, whose Áttekintés
  // entry is the way back (`studio-agent-pane-layout` D2).
  const agentPanel = agentFul === null ? null : panelek.find((p) => p.id === agentFul);
  if (agentPanel) {
    return (
      <StudioHatter tema={agentTema} look={mod === 'agent' ? null : 'full'}><main>
        <StudioKeret
          mod={mod}
          ismeretlen={ismeretlen}
          fejlec={fejlec}
          agentTabs={agentTabs}
          mezoFa={<div data-agent-panel={agentFul}>{agentPanel.tartalom}</div>}
        />
      </main></StudioHatter>
    );
  }

  return (
    <StudioHatter tema={agentTema} look={mod === 'agent' ? null : 'full'}><main>
      <StudioKeret
        mod={mod}
        ismeretlen={ismeretlen}
        fejlec={fejlec}
        // an open page only: the home has nowhere to go back from, an article and the error states carry their own exit
        pageOpen={lap !== null}
        mezoFa={
          <StudioTabok
            // Any requested article opens on the page tabs: a missing or archived one shows its notice there.
            kezdeti={aktivTab(egyErtek(TAB_KULCS), lap !== null || cikkSzlug !== null)}
            lapTerulet={lapTerulet}
            panelek={panelek}
          />
        }
      />
    </main></StudioHatter>
  );
}
