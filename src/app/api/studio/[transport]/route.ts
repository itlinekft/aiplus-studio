/**
 * A STUDIO MCP TRANSPORT — `studio-mcp-surface` 1.1–1.3.
 *
 * Hitelesített, ÍRÓ felület: ezen át vezérli egy agent a Studiót. A nyilvános, csak
 * olvasó végpont külön route lesz (6.1), és NEM ez.
 *
 * ## ⚠⚠ A KAPUT EZ A ROUTE HÍVJA, mert rajta kívül senki nem teszi
 *
 * Mérve (0.1): a `src/proxy.ts` matcherének első kizárása `(?!api|_next|…)`, tehát
 * `/api/studio/*` a proxyn **át sem megy**. Aki a proxyra bízná az írófelület védelmét,
 * az egész Studio MCP-t nyitva hagyná. A `check:authz` route-ága ezt méri.
 *
 * ## ⚠⚠ ITT NEM `withMcpAuth` DÖNT A JOGRÓL — és ez tudatos eltérés a referenciától
 *
 * A referencia a képesség-hiányt a `verifyToken`-ben intézi (`return undefined`), amiből a
 * könyvtár **401**-et csinál. Ott tehát egy AZONOSÍTOTT szerkesztő, akinek nincs joga,
 * ugyanazt kapja, mint egy ismeretlen hívó. Az 1.2 ezt kifejezetten tiltja:
 * *401 = nincs alany · 403 = alany képesség nélkül*.
 *
 * Ezért a `requireStudioGate` fut ELŐBB, a saját kezünkben, és az `api-valasz.ts` fordítja
 * a két hibát két külön válasszá. A `WWW-Authenticate` fejléc — amitől egy konnektor
 * OAuth-ba kezd — csak a 401-re kerül rá.
 *
 * ## ⚠⚠ A `transport` FEHÉRLISTÁS, és ez nem szépészet
 *
 * Két mérés kényszeríti, l. `mcp-transport.ts`. Röviden: (a) a csupasz `/api/studio/`
 * EGY szegmens, tehát a NYILVÁNOS route fogná el `transport="studio"` néven; (b) az
 * `mcp-handler@2`-ből **eltűnt a `basePath`** — a v1-en a könyvtár utasította el az idegen
 * szegmenst, a v2-n semmi nem teszi, ha mi nem.
 *
 * ## Node runtime, nem edge
 *
 * A belépők feloldása `node:crypto`-t kíván (jelszó-hash, aláírás-ellenőrzés), és a
 * szerkesztő-tár olvasása I/O. Az edge egyiket sem adja.
 */
import { createMcpHandler } from 'mcp-handler';
import { z } from 'zod';
import { mcpNext, mcpParam } from '@/lib/studio/mcp-copy';
import { listEditorsAnswer } from '@/lib/studio/editors/colleague-invite';
import { createEditorStore } from '@/lib/studio/editors/store';

import { requireStudioGate } from '@/lib/studio/api-auth';
import { studioApiKapu } from '@/lib/studio/api-kapu';
import { resolveAuditBackend } from '@/lib/studio/audit/resolve';
import { readStudioAuthConfig, studioAuthDeps } from '@/lib/studio/api-deps';
import { ismeretlenUtValasz, kapuHibaValasz, PROTECTED_RESOURCE_PATH } from '@/lib/studio/api-valasz';
import { kontextus, kontextusban } from '@/lib/studio/mcp-kontextus';
import { mcpTransport } from '@/lib/studio/mcp-transport';
import { studioEditorStore } from '@/lib/studio/server';
import { katalogusIndex, studioToolTitle, studioTools } from '@/lib/studio/tool-katalogus';
import { aiSurfaceLanguage, resultLang } from '@/lib/studio/ai-surface-language';
import { resolveCopy } from '@/lib/copy-resolver';
import { pluginVerzio, pluginVerzioValasz } from '@/lib/studio/plugin-verzio';
import { auditArticle } from '@/lib/studio/cikk-audit';
import { readVoiceListak } from '@/lib/studio/voice-lista';
import { readArticleForEdit } from '@/lib/cms/article-read';
import {
  irCikkBlokkot,
  setArticleTags,
  letrehozCikket,
  type CikkValasz,
  type IrasEredmeny,
} from '@/lib/studio/cikk-mentes';
import { iroKontextus } from '@/lib/studio/iro-kontextus';
import { contentStore } from '@/lib/content-store/server';
import { toolFutas } from '@/lib/studio/tool-naplo';
import { NEVEK, SZOVEG } from '@/lib/tenant-nevek';
import { getSiteStructure } from '@/lib/studio/site-structure';
import { SITE_STRUCTURE_PARTS, szukitsdSiteStructure } from '@/lib/studio/site-structure-parts';
import { menuSzerkeszt, type MenuMuvelet } from '@/lib/studio/menu-muvelet';
import { MenuMuveletSchema, menuKovetkezoLepes, studioMcpLeiras } from '@/lib/studio/menu-mcp';
import { menuTervUrl } from '@/lib/studio/studio-tab';
import { lapLista, lapSzerkezetOlvas } from '@/lib/studio/lap-olvasas';
import { letrehozLapot } from '@/lib/studio/lap-letrehozas';
import { nyelviValtozat } from '@/lib/studio/nyelvi-valtozat';
import { generaljSablont } from '@/lib/studio/sablon-muvelet';
import { createUploadTicket, feltoltesEredet } from '@/lib/studio/upload-ticket';
import { pageViewUrl } from '@/lib/studio/studio-url';
import { SetBlockImageSchema, createImageUploadValasz, setBlockImageValasz } from '@/lib/studio/kep-mcp';
import { kepElhelyez } from '@/lib/studio/kep-elhelyezes';
import { createDesignUploadValasz, designJegyKiad } from '@/lib/studio/design-feltoltes';
import { GetDesignSchema, designOlvas } from '@/lib/studio/design-olvasas';
import { AnalyzeDesignSchema, designElemez, elemzesBeallitas } from '@/lib/studio/design-elemzes';
import { GetDesignJobSchema, GetDesignPackSchema, StartDesignJobSchema, SubmitDesignPackSchema, hibaValaszKi, inditasValaszKi, munkaValaszKi } from '@/lib/design-munka/mcp';
import { designPackGet, designPackSubmit, packWaiting } from '@/lib/design-munka/pack';
import { designMunkaIndit, designMunkaOlvas } from '@/lib/design-munka/tar';
import { SetBrandKitSchema, createBrandUploadValasz, getBrandKitValasz, setBrandKitValasz } from '@/lib/marka/mcp';
import { markaAllas, markaJegyKiad, markaMentes } from '@/lib/marka/tar';
import { ListCornerCardsSchema, SetPageCornerCardSchema, setPageCornerCardValasz } from '@/lib/studio/sarokkartya-mcp';
import { kartyaLista, sarokkartyaBeallit } from '@/lib/studio/sarokkartya-beallitas';
import { listPageVersions, pageVersionDiff, restorePageVersion } from '@/lib/studio/page-history';
import { GetPageHistorySchema, RestorePageVersionSchema, getPageHistoryAnswer, oidWithKind, restorePageVersionAnswer } from '@/lib/studio/page-history-mcp';
import { createSiteSnapshot, isSnapshotId, listSiteSnapshots, restoreSiteSnapshot } from '@/lib/studio/site-snapshot';
import {
  CreateSiteSnapshotSchema,
  ListSiteSnapshotsSchema,
  RestoreSiteSnapshotSchema,
  createSiteSnapshotAnswer,
  listSiteSnapshotsAnswer,
  restoreSiteSnapshotAnswer,
} from '@/lib/studio/site-snapshot-mcp';
import { listSiteImages, setImageAlt } from '@/lib/studio/media-list';
import { ListImagesSchema, SetImageAltSchema, listImagesAnswer, setImageAltAnswer } from '@/lib/studio/media-list-mcp';
import { listSiteForms } from '@/lib/studio/form-list';
import { ListFormsSchema, listFormsAnswer } from '@/lib/studio/form-list-mcp';
import { setFormFields } from '@/lib/studio/form-fields';
import { SetFormFieldsSchema, setFormFieldsAnswer } from '@/lib/studio/form-fields-mcp';
import { cegBeallit } from '@/lib/studio/ceg-beallitas';
import { SetCompanyDetailsSchema, setCompanyDetailsValasz } from '@/lib/studio/ceg-mcp';
import { cegOlvas } from '@/lib/studio/ceg-olvas';
import { cegAdatok } from '@/lib/ceg-adatok';
import { ellenorzoKodBeallit, KERESO_KULCS } from '@/lib/kereso-konzol/beallitas';
import { integrationChange } from '@/lib/integrations/change';
import { INTEGRATIONS_KEY } from '@/lib/integrations/document';
import { getIntegrationsValasz, SetIntegrationSchema, setIntegrationValasz } from '@/lib/integrations/mcp';
import { integrationRows } from '@/lib/integrations/rows';
import { privacyNoticePublished, siteIntegrations, tenantDefaults } from '@/lib/integrations/server';
import {
  GetSearchPerformanceSchema,
  SetSearchConsoleVerificationSchema,
  searchConsoleStatusValasz,
  searchPerformanceValasz,
  setSearchConsoleVerificationValasz,
} from '@/lib/kereso-konzol/mcp';
import { searchConsoleAllapot, searchConsoleTeljesitmeny } from '@/lib/kereso-konzol/szerver';
import { GetVisitorNumbersSchema, visitorNumbersAnswer } from '@/lib/visitor-numbers/mcp';
import { siteVisitorNumbers } from '@/lib/visitor-numbers/server';
import { GetSiteFrameSchema, SetSiteFrameFieldSchema, getSiteFrame, setSiteFrameField } from '@/lib/studio/keret-mcp';
import { requestGoLive } from '@/lib/studio/elesites-mcp';
import {
  ApproveSocialPostSchema,
  CreateSocialPostSchema,
  DiscardSocialPostSchema,
  DuplicateSocialPostSchema,
  GetSocialPostSchema,
  ListSocialPostsSchema,
  RecordSocialPostSentSchema,
  RenderSocialPostImageSchema,
  SetSocialPostImageSchema,
  kepValasztas,
  UpdateSocialPostSchema,
  hibaKi,
  iroValaszKi,
  jovahagyasValaszKi,
  kikuldesKeres,
  kikuldesValaszKi,
  listaValaszKi,
  masolasValaszKi,
  olvasoValaszKi,
  rajzolasValaszKi,
} from '@/lib/studio/social-mcp';
import { tenantSocialKepRajzolo } from '@/lib/studio/social-kep-szerver';
import {
  elvetSocialPoszt,
  frissitSocialPoszt,
  jovahagySocialPoszt,
  kepBeallitSocialPoszt,
  kepRajzolSocialPoszt,
  kikuldesRogzit,
  letrehozSocialPoszt,
  listaSocialPoszt,
  masolSocialPoszt,
  olvasSocialPoszt,
} from '@/lib/studio/social-poszt-tar';
import { socialPosztStudioUrl } from '@/lib/studio/social-poszt';
import { elsoKapcsolatRogzit } from '@/lib/oldal/elso-kapcsolat';
import { routing, type Locale } from '@/i18n/routing';
import { SITE_URL } from '@/lib/seo';
import {
  CreateLanguageVariantSchema,
  CreatePageSchema,
  CreatePageTemplateSchema,
  GetPageLayoutSchema,
  createLanguageVariantValasz,
  createPageKeres,
  createPageTemplateKeres,
  createPageTemplateValasz,
  createPageValasz,
} from '@/lib/studio/lap-mcp';
import { berloGuidelineResz, berloOlvasoGuideline, kepSlotSzukites, valtozatMertLapjai } from '@/lib/studio/lap-iranymutatas';
import { SzabalyokSchema, berloSzabalyokValasz, hangBemenet } from '@/lib/studio/szabalyok-mcp';
import { SetSkillSupplementSchema, readSupplements, setSkillSupplement } from '@/lib/studio/skill-supplements';
import { AuditLinksSchema, auditLinksValasz } from '@/lib/link-audit/mcp';
import { ellenorizKulsoUrlokat } from '@/lib/link-audit/kulso';
import { aiReadinessValasz } from '@/lib/ai-keszultseg/mcp';
import { aiGyujtesOpciok } from '@/lib/ai-keszultseg/szerver';
import { CIKK_NYELV } from '@/lib/cms/cikk-nyelv';
import { sajatHostok } from '@/lib/link-audit/sajat-hostok';


/**
 * The site's AI-surface language (`studio-i18n-en` D6): the tool descriptions and the instructions follow it. Only this
 * route reads the setting; the catalogue takes it as an explicit parameter.
 */
const AI_NYELV = aiSurfaceLanguage();

const STUDIO_MCP_LEIRAS = studioMcpLeiras(SZOVEG.AzNev, AI_NYELV, SZOVEG.nev, SITE_URL);

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * ⚠ A transport ÍRÓ felület, ezért a kapu `content.write`-ot kér — akkor is, ha a ma
 * regisztrált egyetlen tool olvasó. A jog a FELÜLETHEZ tartozik, nem az aktuális
 * tool-listához: különben az első író tool felvételekor a kapu szűkítését kellene
 * észrevenni, és az pont az a lépés, amit el lehet felejteni.
 */
const CAPABILITY = 'content.write' as const;

/**
 * ⚠ Ha egy név nincs a katalógusban, ez DOB — nem ad `undefined` annotációt.
 *
 * Egy hiányzó annotáció-blokk némán menne ki a kliensnek, és a `check:mcp-leltar` csak a
 * következő futásnál venné észre. A modul-szintű dobás a REGISZTRÁCIÓ pillanatában áll meg,
 * tehát a hiba a fejlesztő képernyőjén jelenik meg, nem a kliensén.
 */
const KATALOGUS = katalogusIndex(studioTools(AI_NYELV));

function leirat(name: string) {
  const sor = KATALOGUS.get(name);
  if (sor === undefined) {
    throw new Error(
      `[studio/mcp] the tool ${JSON.stringify(name)} is not in the tool catalogue. ` +
        'Every registration needs a catalogue row — the ONE source of the classification is ' +
        '`tool-katalogus.ts`, and `check:mcp-leltar` measures it.',
    );
  }
  return sor;
}

/** A tool's title on the tool list and the permission card, in the AI-surface language (`studio-i18n-en` 6.2). */
function cim(name: string): string {
  leirat(name);
  return studioToolTitle(name, AI_NYELV);
}

/**
 * A CIKK-ÍRÓ FÜGGŐSÉGEK — tár + alany + napló, EGY helyen.
 *
 * ⚠ A tár a KÉRÉSENKÉNT feloldott példány (`contentStore()`), az alany és a napló pedig a
 * kérés-kontextusból. Külön-külön összeszedve minden kezelőben egy elfelejtett mező
 * csendben más naplót vagy más tárat adna.
 */
function cikkFuggosegek() {
  const { store, assets } = contentStore();
  const ctx = kontextus();
  return { store, assets, subject: ctx.subject, audit: ctx.audit };
}

/** `social-drafts`: the social post store's dependencies — the article writers' set plus the site URL and locales. */
function socialFuggosegek() {
  return { ...cikkFuggosegek(), siteUrl: SITE_URL, nyelvek: routing.locales };
}

/** A read-only tool's answer: plain JSON (the writers go through `iroValasz`, which adds the structural context). */
function olvasoJson(v: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(v, null, 2) }] };
}

/** The Studio host the agent reached — the links in the answer point there (`upload-ticket.ts` `feltoltesEredet`). */
function keresEredet(extra: { http?: { req?: { headers?: Headers } } }): string {
  const fej = extra.http?.req?.headers;
  return feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
}

/**
 * AZ ÍRÓ TOOLOK VÁLASZA — EGYETLEN helyen sorosítva.
 *
 * ⚠⚠ EZ A 5b.1 FOJTÓPONTJA. A belépő szerkezeti kontextusa itt csatolódik a válaszhoz,
 * tehát nem kezelőnként kell emlékezni rá. Egy második sorosítási hely azt adná, hogy az
 * ÚJ író tool válaszáról a kontextus lemarad — némán, mert a hívás sikeres marad.
 *
 * ⚠ A HIBA-ÁGON IS: az elutasítás is válasz, és az a hívó, aki elakadt, épp annyira
 * rászorul a szerkezeti képre, mint aki sikerrel írt.
 */
/** The Studio's origin of this MCP request (the Studio host, not the site's): `feltoltesEredet` on its headers. */
function studioEredet(extra: { http?: { req?: { headers?: Headers } } } | undefined): string {
  const fej = extra?.http?.req?.headers;
  return feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
}

async function iroValasz(
  // ⚠ `site-structure-and-menu` 3.1: a MENÜ-író (`edit_menu`) is itt sorosít — a 5b.1 indoka (a
  // protokoll nem hordoz munkamenetet, a szerkezeti kép a VÁLASZON jár) a menü-írásra ugyanúgy áll.
  // A menü-eredménynek nincs cikk-dokumentuma: a kontextus a darabszámokat és a teljes kép toolját adja.
  // ⚠ `page-read-create` 5.1: a LAP-írók (`create_page`, `create_language_variant`, `create_page_template`)
  // ugyanitt — a `lap` a menüéhez hasonlóan dokumentum nélküli eredmény.
  // ⚠ `studio-images`: a KÉP-út írói (`create_image_upload`, `set_block_image`) ugyanitt, `kep` kulccsal.
  // ⚠ `sarokkartya` 4.3: a `set_page_corner_card` ugyanitt, `kartya` kulccsal.
  // ⚠ `design-upload` D2: a `create_design_upload` ugyanitt, `design` kulccsal.
  // ⚠ `first-run-in-desktop` 3.2: the `set_company_details` here too, under `ceg`.
  // ⚠ `design-import-complete` 2.4: the `set_site_frame_field` here too, under `keret`.
  valasz:
    | CikkValasz<IrasEredmeny>
    | { readonly menu: Record<string, unknown> }
    | { readonly lap: Record<string, unknown> }
    | { readonly kep: Record<string, unknown> }
    | { readonly kartya: Record<string, unknown> }
    | { readonly design: Record<string, unknown> }
    | { readonly ceg: Record<string, unknown> }
    | { readonly keret: Record<string, unknown> }
    // ⚠ `social-drafts` D6: the social post writers here too, under `social`.
    | { readonly social: Record<string, unknown> }
    // ⚠ `kereso-konzol` D5: the `set_search_console_verification` here too, under `kereso`.
    | { readonly kereso: Record<string, unknown> }
    // ⚠ `marka-keszlet` D3, D4: the brand kit writers here too, under `marka`.
    | { readonly marka: Record<string, unknown> }
    // ⚠ `port-integrations` D6: `set_integration` here too, under `integraciok`.
    | { readonly integraciok: Record<string, unknown> }
    // ⚠ `article-tags` D2: `studio_set_article_tags` here too, under `articleTags` (no block list: the body is untouched).
    | { readonly articleTags: Record<string, unknown> }
    // ⚠ `r2-site-snapshot` 4.1: the snapshot writers here too, under `siteSnapshot`.
    | { readonly siteSnapshot: Record<string, unknown> }
    // ⚠ `skill-supplements` D3: `studio_set_skill_supplement` here too, under `skillSupplement`.
    | { readonly skillSupplement: Record<string, unknown> },
  // the Studio's origin, so an article answer carries its view's whole address.
  studioOrigin?: string,
) {
  const { store } = contentStore();
  if ('menu' in valasz || 'lap' in valasz || 'kep' in valasz || 'kartya' in valasz || 'design' in valasz || 'ceg' in valasz || 'keret' in valasz || 'social' in valasz || 'kereso' in valasz || 'marka' in valasz || 'integraciok' in valasz || 'articleTags' in valasz || 'siteSnapshot' in valasz || 'skillSupplement' in valasz) {
    const torzs =
      'skillSupplement' in valasz
        ? valasz.skillSupplement
        : 'siteSnapshot' in valasz
        ? valasz.siteSnapshot
        : 'articleTags' in valasz
        ? valasz.articleTags
        : 'menu' in valasz
        ? valasz.menu
        : 'lap' in valasz
          ? valasz.lap
          : 'kep' in valasz
            ? valasz.kep
            : 'kartya' in valasz
              ? valasz.kartya
              : 'ceg' in valasz
                ? valasz.ceg
                : 'keret' in valasz
                  ? valasz.keret
                  : 'social' in valasz
                    ? valasz.social
                    : 'kereso' in valasz
                      ? valasz.kereso
                      : 'marka' in valasz
                        ? valasz.marka
                        : 'integraciok' in valasz
                          ? valasz.integraciok
                          : valasz.design;
    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify(
            { ...torzs, kontextus: await iroKontextus(store, { hangnemOlvaso: readVoiceListak, lang: resultLang(AI_NYELV) }) },
            null,
            2,
          ),
        },
      ],
    };
  }

  /*
   * ⚠ A `doc` NEM MEGY KI. A szerkezeti kontextus előállításához kell (audit, állapot,
   * blokkszám), és pont ezért utazik idáig — de a törzs 12–34 ezer bájt, amit a hívó épp
   * az imént küldött el. Egy visszaküldött törzs kétszer fizettetné meg ugyanazt a
   * szöveget, és a KÖVETKEZŐ írását rontaná el vele.
   */
  const doc = valasz.ok ? valasz.doc : undefined;
  // ⚠ A `draft` és az `uzenet` KIMEGY (`article-lifecycle` D3): enélkül az agent azt hinné, hogy
  // az élő cikket írta, és a látogató már az új szöveget látja.
  const kifele = valasz.ok
    ? {
        ok: true as const,
        blocks: valasz.blocks,
        verzio: valasz.verzio,
        ...(valasz.draft ? { draft: true as const, uzenet: valasz.uzenet } : {}),
      }
    : valasz;

  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(
          {
            ...kifele,
            // ⚠ A szólista-olvasó FÜGGVÉNYKÉNT megy át, nem kész listaként: itt a lánc
            // VÉGÉN járunk, a tár-írás már megtörtént. L. `iro-kontextus.ts`.
            kontextus: await iroKontextus(store, { doc, hangnemOlvaso: readVoiceListak, lang: resultLang(AI_NYELV), ...(studioOrigin === undefined ? {} : { studioOrigin }) }),
          },
          null,
          2,
        ),
      },
    ],
  };
}

const mcp = createMcpHandler(
  (server) => {
    /**
     * ⚠ A nevet, a leírást és MIND A NÉGY annotációt a KATALÓGUS adja — l. `leirat()`.
     */
    server.registerTool(
      'studio_allapot',
      {
        title: cim('studio_allapot'),
        // ⚠⚠ A LEÍRÁS IS A KATALÓGUSBÓL JÖN (5.1), nem itt kézzel írva. A négy elem —
        // mit ad vissza · mikor válaszd · mit nem tud · mit hívj utána — ott TÍPUS, tehát
        // nem maradhat el, és a sorrendet az építő adja, nem a szerző. Egy itt kézzel írt
        // szöveg ugyanaz a sodródás volna, mint amit az annotációknál már megmértünk.
        description: leirat('studio_allapot').description,
        inputSchema: z.object({}),
        // ⚠⚠ Az annotációk a KATALÓGUSBÓL jönnek (2.2), nem itt kézzel írt objektumból.
        // A referencián épp az volt a mért sodródás, hogy a besorolás négy helyen állt, és
        // egyik sem ellenőrizte a másikat. A `check:mcp-leltar` méri, hogy minden
        // regisztrációnak van katalógus-sora, és fordítva.
        annotations: leirat('studio_allapot').annotations,
      },
      /**
       * ⚠⚠ MINDEN kezelő a `toolFutas`-on át fut, MÉG AZ OLVASÓ IS (3.7).
       *
       * Ma ez a hívás nem ír naplósort — és épp ez a bizonyíték: az osztályozást a
       * KATALÓGUS adja (`readOnlyNames`), nem egy külön lista, amit az első író tool
       * felvételekor valaki elfelejtene bővíteni. Az út tehát ÉL, nem ígéret: aki író
       * sort vesz fel a katalógusba, annak a naplózása magától bekapcsol.
       */
      async () =>
        toolFutas(
          'studio_allapot',
          kontextus().subject,
          { resource: 'transport/studio' },
          kontextus().audit,
          async () => ({
            content: [
              {
                type: 'text' as const,
                text: JSON.stringify({ transport: 'studio', allapot: 'el', ir: true }, null, 2),
              },
            ],
          }),
        ),
    );

    /**
     * A CIKK-AUDIT — `studio-native-articles` 3.1.
     *
     * ⚠⚠ EZ AZ AUDIT EGYETLEN FOGYASZTÓJA, és ezért van itt. A modul enélkül árva volna
     * (`check:orphans`), és az árvaság nem formai kifogás: egy audit, amit SEMMI nem hív,
     * nem mond semmit a cikkekről — csak arról, hogy megírtuk.
     *
     * ⚠ CSAK OLVAS: a tárból kiveszi a cikket, megméri, és visszaadja a mérést. A
     * pontszám TÁJÉKOZTAT (4.5) — sem itt, sem máshol nem blokkol.
     */
    server.registerTool(
      'cikk_audit',
      {
        title: cim('cikk_audit'),
        description: leirat('cikk_audit').description,
        inputSchema: z.object({
          szlug: z.string().min(1).describe(mcpParam('cikk_audit', 'szlug')),
        }),
        annotations: leirat('cikk_audit').annotations,
      },
      async ({ szlug }) =>
        toolFutas(
          'cikk_audit',
          kontextus().subject,
          { resource: `article/${szlug as string}` },
          kontextus().audit,
          async () => {
            const doc = await readArticleForEdit(szlug as string);
            if (doc === null) {
              /*
               * ⚠ D6-alak: `error` + `message` + `nextStep`. Egy puszta „nincs ilyen"
               * mellett a hívó TALÁLGAT — és a találgató agent ugyanazt a bukó hívást
               * ismétli, más szluggal.
               */
              return {
                content: [
                  {
                    type: 'text' as const,
                    text: JSON.stringify(
                      {
                        error: 'unknown_article',
                        message: resolveCopy('mcp.route.unknownArticle', { szlug: JSON.stringify(szlug) }, resultLang(AI_NYELV)),
                        nextStep: mcpNext('route.unknownArticle', null, AI_NYELV),
                      },
                      null,
                      2,
                    ),
                  },
                ],
              };
            }
            const eredmeny = auditArticle({
              body: doc.body,
              title: doc.title,
              summary: doc.summary,
              lang: resultLang(AI_NYELV),
              /*
               * ⚠ A SZÓLISTÁK A MUNKAMAPPÁBÓL jönnek, FUTÁSIDŐBEN (4.2). Nem import, nem
               * beégetés: egy `voice/<kategória>.txt` sor hozzáadása nem kód-változás.
               *
               * ⚠⚠ ÉS EZÉRT ÁLL A `voice/` A `next.config.ts` `outputFileTracingIncludes`-ában.
               * A fordító ezt az olvasást NEM LÁTJA, tehát a könyvtár magától nem kerülne a
               * függvény-csomagba — a tool lokálisan menne, élesben dobna. A `voice.test.ts`
               * méri, hogy a config-sor megmaradjon.
               *
               * ⚠ A `readVoiceListak()` DOB, ha nincs lista. Ez itt SZÁNDÉKOS: egy csendben
               * kihagyott hangnem-mérés zöldnek mutatná azt, ami meg sem történt.
               */
              hangnem: readVoiceListak(),
            });
            return {
              content: [{ type: 'text' as const, text: JSON.stringify(eredmeny, null, 2) }],
            };
          },
        ),
    );

    /**
     * A KÉT ÍRÓ TOOL — `studio-native-articles` 5.1, 5.2.
     *
     * ⚠⚠ EZEK AZ ELSŐ ÍRÓK A FELÜLETEN. Amit ez bekapcsol, az nem csak két kezelő:
     *   · a napló ÍR (a `toolFutas` a katalógus `readOnlyNames`-éből osztályoz — az út
     *     eddig is élt, csak nem volt mit naplóznia),
     *   · a `check:authz` tartalom-író ága rájuk is vonatkozik (`assertContentWriteScope`),
     *   · és a válaszaikon utazik a belépő kontextus (5b.1).
     *
     * ⚠ A DRAFT-FEGYELEM NEM ITT ÁLL, hanem a `cikk-mentes.ts`-ben: a `publishAt` nem
     * paraméter, és a publikált cikk írása nevesítve elutasított. Ez a réteg csak a
     * protokoll-alakot adja hozzá.
     */
    server.registerTool(
      'cikk_letrehoz',
      {
        title: cim('cikk_letrehoz'),
        description: leirat('cikk_letrehoz').description,
        inputSchema: z.object({
          szlug: z.string().min(1).describe(mcpParam('cikk_letrehoz', 'szlug')),
          cim: z.string().min(1).describe(mcpParam('cikk_letrehoz', 'cim')),
          osszefoglalo: z.string().min(1).describe(mcpParam('cikk_letrehoz', 'osszefoglalo')),
          torzs: z.string().min(1).describe(mcpParam('cikk_letrehoz', 'torzs')),
          tags: z.array(z.string()).optional().describe(mcpParam('cikk_letrehoz', 'tags')),
        }),
        annotations: leirat('cikk_letrehoz').annotations,
      },
      async ({ szlug, cim, osszefoglalo, torzs, tags }, extra) =>
        toolFutas(
          'cikk_letrehoz',
          kontextus().subject,
          { resource: `article/${szlug as string}` },
          kontextus().audit,
          async () =>
            iroValasz(
              await letrehozCikket({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV) }, {
                slug: szlug as string,
                title: cim as string,
                summary: osszefoglalo as string,
                body: torzs as string,
                ...(tags !== undefined ? { tags: tags as string[] } : {}),
              }),
              studioEredet(extra),
            ),
        ),
    );

    server.registerTool(
      'cikk_blokk_ir',
      {
        title: cim('cikk_blokk_ir'),
        description: leirat('cikk_blokk_ir').description,
        inputSchema: z.object({
          szlug: z.string().min(1).describe(mcpParam('cikk_blokk_ir', 'szlug')),
          blokk: z
            .string()
            .min(1)
            .describe(mcpParam('cikk_blokk_ir', 'blokk')),
          szoveg: z
            .string()
            .min(1)
            .describe(mcpParam('cikk_blokk_ir', 'szoveg')),
        }),
        annotations: leirat('cikk_blokk_ir').annotations,
      },
      async ({ szlug, blokk, szoveg }, extra) =>
        toolFutas(
          'cikk_blokk_ir',
          kontextus().subject,
          { resource: `article/${szlug as string}#${blokk as string}` },
          kontextus().audit,
          async () =>
            iroValasz(
              await irCikkBlokkot({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV) }, {
                slug: szlug as string,
                blokkId: blokk as string,
                szoveg: szoveg as string,
              }),
              studioEredet(extra),
            ),
        ),
    );

    // ── `article-tags` D2 — an article's whole tag list into its DRAFT (the live article stays unchanged). ──
    server.registerTool(
      'studio_set_article_tags',
      {
        title: cim('studio_set_article_tags'),
        description: leirat('studio_set_article_tags').description,
        inputSchema: z.object({
          slug: z.string().min(1).describe(mcpParam('studio_set_article_tags', 'slug')),
          tags: z.array(z.string()).describe(mcpParam('studio_set_article_tags', 'tags')),
        }),
        annotations: leirat('studio_set_article_tags').annotations,
      },
      async ({ slug, tags }) =>
        toolFutas('studio_set_article_tags', kontextus().subject, { resource: `article/${slug as string}` }, kontextus().audit, async () =>
          iroValasz({ articleTags: await setArticleTags({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV) }, { slug: slug as string, tags: tags as string[] }) }),
        ),
    );

    // ── `tenant-plugin-marketplace` 3.2 ──────────────────────────────────────────────────────────────
    server.registerTool(
      'plugin_verzio',
      {
        title: cim('plugin_verzio'),
        description: leirat('plugin_verzio').description,
        inputSchema: z.object({}),
        annotations: leirat('plugin_verzio').annotations,
      },
      async () =>
        toolFutas('plugin_verzio', kontextus().subject, { resource: 'plugin' }, kontextus().audit, async () => ({
          content: [{ type: 'text' as const, text: JSON.stringify(pluginVerzioValasz(await pluginVerzio(contentStore().store)), null, 2) }],
        })),
    );

    // ── `site-structure-and-menu` 3.1 — a referencia-Studio tooljai, ugyanazzal a névvel ─────────────
    server.registerTool(
      'get_site_structure',
      {
        title: cim('get_site_structure'),
        description: leirat('get_site_structure').description,
        inputSchema: z.object({
          parts: z
            .array(z.string())
            .optional()
            .describe(mcpParam('get_site_structure', 'parts', AI_NYELV, { parts: SITE_STRUCTURE_PARTS.join(' | ') })),
        }),
        annotations: leirat('get_site_structure').annotations,
      },
      async ({ parts }) =>
        toolFutas('get_site_structure', kontextus().subject, { resource: 'site' }, kontextus().audit, async () => {
          const s = await getSiteStructure(contentStore().store);
          // ⚠ Az ismeretlen rész HANGOS hiba az érvényes listával — csendes üres vagy teljes válasz nem jöhet.
          const sz = szukitsdSiteStructure(s, parts as string[] | undefined);
          const valasz = sz.ok
            ? { ok: true, ...sz.value }
            : {
                ok: false,
                error: 'unknown_part',
                message: sz.message,
                nextStep: mcpNext('route.unknownPart', null, AI_NYELV),
                validParts: SITE_STRUCTURE_PARTS,
              };
          return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
        }),
    );

    server.registerTool(
      'edit_menu',
      {
        title: cim('edit_menu'),
        description: leirat('edit_menu').description,
        inputSchema: z.object({
          muveletek: z.array(MenuMuveletSchema).min(1).describe(mcpParam('edit_menu', 'muveletek')),
          tervAzonosito: z
            .string()
            .min(1)
            .optional()
            .describe(mcpParam('edit_menu', 'tervAzonosito')),
        }),
        annotations: leirat('edit_menu').annotations,
      },
      async ({ muveletek, tervAzonosito }, extra) =>
        toolFutas('edit_menu', kontextus().subject, { resource: 'nav' }, kontextus().audit, async () => {
          // `publish-via-studio-link`:MCP-n a hívó gép-alany, és a menünek nincs draftja — az
          // alkalmazó fázis az élő menüt írná. A terv megy; a mentés a szerkesztő gombja a Studióban.
          // The agent applies the plan after the editor's explicit yes in the chat (owner decision).
          const fej = extra.http?.req?.headers;
          const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
          const e = await menuSzerkeszt(cikkFuggosegek(), {
            muveletek: muveletek as MenuMuvelet[],
            ...(tervAzonosito ? { tervAzonosito: tervAzonosito as string } : {}),
          });
          return iroValasz({ menu: { ...e, kovetkezoLepes: menuKovetkezoLepes(e, menuTervUrl(eredet, muveletek as unknown[]), resultLang(AI_NYELV)) } });
        }),
    );

    // ── `page-read-create` 5.1 — a referencia-Studio lap-tooljai, ugyanazzal a névvel ─────────────────
    server.registerTool(
      'get_page_layout',
      {
        title: cim('get_page_layout'),
        description: leirat('get_page_layout').description,
        inputSchema: z.object(GetPageLayoutSchema),
        annotations: leirat('get_page_layout').annotations,
      },
      async ({ path, locale, include }) =>
        toolFutas('get_page_layout', kontextus().subject, { resource: path ?? 'pages' }, kontextus().audit, async () => {
          const { store } = contentStore();
          const valasz =
            path === undefined
              ? { ok: true, pages: await lapLista(store) }
              : await (async () => {
                  const r = await lapSzerkezetOlvas(store, { ut: path, ...(locale ? { nyelv: locale } : {}), elemek: include === 'elements' });
                  return r.ok
                    ? {
                        ok: true,
                        ...r.lap,
                        // ⚠ `hosted-tenants` 3.3 (D6): a lap blokkjainak mező-keretei — olvasón figyelmeztetés nélkül.
                        ...berloOlvasoGuideline(r.lap.sablon, r.lap.blocks),
                        saved: false,
                        next: resolveCopy('mcp.route.elementFieldsHint', {}, resultLang(AI_NYELV)),
                        ...(r.lap.omittedElementFields > 0 ? { elementFieldsHint: resolveCopy('mcp.route.elementFieldsInclude', {}, resultLang(AI_NYELV)) } : {}),
                      }
                    : r;
                })();
          return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
        }),
    );

    // ── `page-version-history` 2.2 / 3.2 — a lap korábbi változatai (csak olvas) és a visszaállítás a PISZKOZATBA ──
    server.registerTool(
      'studio_get_page_history',
      {
        title: cim('studio_get_page_history'),
        description: leirat('studio_get_page_history').description,
        inputSchema: z.object(GetPageHistorySchema),
        annotations: leirat('studio_get_page_history').annotations,
      },
      async ({ path, locale, limit, page, oid, kind }) =>
        toolFutas('studio_get_page_history', kontextus().subject, { resource: path }, kontextus().audit, async () => {
          const { store } = contentStore();
          const lang = resultLang(AI_NYELV);
          const r = !oidWithKind({ oid, kind })
            ? ({ ok: false, error: 'bad_request', message: resolveCopy('mcp.pageHistory.badOid', {}, lang) } as const)
            : oid !== undefined && kind !== undefined
              ? await pageVersionDiff(store, { path, ...(locale ? { locale } : {}), oid, kind }, lang)
              : await listPageVersions(store, { path, ...(locale ? { locale } : {}), ...(limit ? { limit } : {}), ...(page ? { page } : {}) }, lang);
          return { content: [{ type: 'text' as const, text: JSON.stringify(getPageHistoryAnswer(r), null, 2) }] };
        }),
    );

    server.registerTool(
      'studio_restore_page_version',
      {
        title: cim('studio_restore_page_version'),
        description: leirat('studio_restore_page_version').description,
        inputSchema: z.object(RestorePageVersionSchema),
        annotations: leirat('studio_restore_page_version').annotations,
      },
      async ({ path, locale, oid, kind }) =>
        toolFutas('studio_restore_page_version', kontextus().subject, { resource: path }, kontextus().audit, async () => {
          const r = await restorePageVersion({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV) }, { path, ...(locale ? { locale } : {}), oid, kind });
          return iroValasz({ lap: restorePageVersionAnswer(r) });
        }),
    );

    // ── `r2-site-snapshot` 4.1 — a named snapshot of the whole site (list, create) and its two-phase restore ──
    server.registerTool(
      'studio_list_site_snapshots',
      {
        title: cim('studio_list_site_snapshots'),
        description: leirat('studio_list_site_snapshots').description,
        inputSchema: z.object(ListSiteSnapshotsSchema),
        annotations: leirat('studio_list_site_snapshots').annotations,
      },
      async ({ limit, page }) =>
        toolFutas('studio_list_site_snapshots', kontextus().subject, { resource: 'site-snapshots' }, kontextus().audit, async () => {
          const { store } = contentStore();
          const r = await listSiteSnapshots(store, { ...(limit ? { limit } : {}), ...(page ? { page } : {}) }, resultLang(AI_NYELV));
          return { content: [{ type: 'text' as const, text: JSON.stringify(listSiteSnapshotsAnswer(r), null, 2) }] };
        }),
    );

    server.registerTool(
      'studio_create_site_snapshot',
      {
        title: cim('studio_create_site_snapshot'),
        description: leirat('studio_create_site_snapshot').description,
        inputSchema: z.object(CreateSiteSnapshotSchema),
        annotations: leirat('studio_create_site_snapshot').annotations,
      },
      async ({ name }) =>
        toolFutas('studio_create_site_snapshot', kontextus().subject, { resource: 'site-snapshots' }, kontextus().audit, async () => {
          const r = await createSiteSnapshot({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV) }, { name });
          return iroValasz({ siteSnapshot: createSiteSnapshotAnswer(r) });
        }),
    );

    server.registerTool(
      'studio_restore_site_snapshot',
      {
        title: cim('studio_restore_site_snapshot'),
        description: leirat('studio_restore_site_snapshot').description,
        inputSchema: z.object(RestoreSiteSnapshotSchema),
        annotations: leirat('studio_restore_site_snapshot').annotations,
      },
      async ({ id, planId }) =>
        toolFutas('studio_restore_site_snapshot', kontextus().subject, { resource: isSnapshotId(id) ? `site-snapshots/${id}` : 'site-snapshots' }, kontextus().audit, async () => {
          // Two-phase (`r2-site-snapshot` D4/D5): without `planId` the plan, with it the apply, after the editor's yes.
          const r = await restoreSiteSnapshot({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV) }, { id, ...(planId ? { planId } : {}) });
          return iroValasz({ siteSnapshot: restoreSiteSnapshotAnswer(r) });
        }),
    );

    // ── `media-list` 2.2 / 3.1 — az oldal képei (csak olvas) és a kép saját alt szövege ──
    server.registerTool(
      'studio_list_images',
      {
        title: cim('studio_list_images'),
        description: leirat('studio_list_images').description,
        inputSchema: z.object(ListImagesSchema),
        annotations: leirat('studio_list_images').annotations,
      },
      async ({ path, locale }) =>
        toolFutas('studio_list_images', kontextus().subject, { resource: path ?? 'media' }, kontextus().audit, async () => {
          const { store } = contentStore();
          const r = await listSiteImages(store, { ...(path ? { path } : {}), ...(locale ? { locale } : {}) }, resultLang(AI_NYELV));
          return { content: [{ type: 'text' as const, text: JSON.stringify(listImagesAnswer(r), null, 2) }] };
        }),
    );

    server.registerTool(
      'studio_set_image_alt',
      {
        title: cim('studio_set_image_alt'),
        description: leirat('studio_set_image_alt').description,
        inputSchema: z.object(SetImageAltSchema),
        annotations: leirat('studio_set_image_alt').annotations,
      },
      async ({ image, alt }) =>
        toolFutas('studio_set_image_alt', kontextus().subject, { resource: 'media' }, kontextus().audit, async () => {
          const r = await setImageAlt({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV) }, { image, alt });
          return iroValasz({ kep: setImageAltAnswer(r) });
        }),
    );

    // ── `form-enquiries` 2.3 — az oldal űrlapjai és az érdeklődések útja (csak olvas, tartalmat nem olvas) ──
    server.registerTool(
      'studio_list_forms',
      {
        title: cim('studio_list_forms'),
        description: leirat('studio_list_forms').description,
        inputSchema: z.object(ListFormsSchema),
        annotations: leirat('studio_list_forms').annotations,
      },
      async ({ path, locale }) =>
        toolFutas('studio_list_forms', kontextus().subject, { resource: path ?? 'forms' }, kontextus().audit, async () => {
          const { store } = contentStore();
          const r = await listSiteForms(store, { siteName: SZOVEG.nev, ...(path ? { path } : {}), ...(locale ? { locale } : {}) }, resultLang(AI_NYELV));
          return { content: [{ type: 'text' as const, text: JSON.stringify(listFormsAnswer(r), null, 2) }] };
        }),
    );

    // ── `invite-colleague` D5 — who can edit the site. Never a hash, a key or a link: the invitation is the pane's. ──
    server.registerTool(
      'studio_list_editors',
      {
        title: cim('studio_list_editors'),
        description: leirat('studio_list_editors').description,
        inputSchema: z.object({}),
        annotations: leirat('studio_list_editors').annotations,
      },
      async () =>
        toolFutas('studio_list_editors', kontextus().subject, { resource: 'editors' }, kontextus().audit, async () => {
          // Admins only, like the pane (checker 1: WordPress lists users to administrators only).
          const answer = await listEditorsAnswer(kontextus().subject, createEditorStore(contentStore().store), mcpNext('editors.list', null, AI_NYELV));
          return { content: [{ type: 'text' as const, text: JSON.stringify(answer, null, 2) }] };
        }),
    );

    // ── `form-field-types` D2 — a contact block's whole field list into the DRAFT, one language per call. ──
    server.registerTool(
      'studio_set_form_fields',
      {
        title: cim('studio_set_form_fields'),
        description: leirat('studio_set_form_fields').description,
        inputSchema: z.object(SetFormFieldsSchema),
        annotations: leirat('studio_set_form_fields').annotations,
      },
      async (bemenet, extra) =>
        toolFutas('studio_set_form_fields', kontextus().subject, { resource: `${bemenet.path}#${bemenet.blockId}` }, kontextus().audit, async () => {
          const f = cikkFuggosegek();
          const r = await setFormFields({ ...f, lang: resultLang(AI_NYELV), sajatHostok: sajatHostok() }, bemenet);
          // the page's Studio view, whole address, for the link Claude hands over.
          return iroValasz({ lap: { ...setFormFieldsAnswer(r), studioUrl: pageViewUrl(studioEredet(extra), bemenet.path) } });
        }),
    );

    // ── `port-audits` 3.2 — a két olvasó audit. ⚠ Semmit nem írnak: a válasz a mérés és a javítás VÁZLATA. ──
    server.registerTool(
      'audit_links',
      {
        title: cim('audit_links'),
        description: leirat('audit_links').description,
        inputSchema: z.object(AuditLinksSchema),
        annotations: leirat('audit_links').annotations,
      },
      async (bemenet) =>
        toolFutas(
          'audit_links',
          kontextus().subject,
          { resource: bemenet.path ?? (bemenet.slug !== undefined ? `article/${bemenet.slug}` : bemenet.frame ? 'nav' : 'site') },
          kontextus().audit,
          async () => {
            const { store, assets } = contentStore();
            const valasz = await auditLinksValasz(
              { store, assets },
              bemenet,
              { nyelvek: routing.locales, alapNyelv: routing.defaultLocale, sajatHostok: sajatHostok(), cikkNyelv: CIKK_NYELV },
              (urlok) => ellenorizKulsoUrlokat(urlok),
            );
            return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
          },
        ),
    );

    server.registerTool(
      'audit_ai_readiness',
      {
        title: cim('audit_ai_readiness'),
        description: leirat('audit_ai_readiness').description,
        inputSchema: z.object({}),
        annotations: leirat('audit_ai_readiness').annotations,
      },
      async () =>
        toolFutas('audit_ai_readiness', kontextus().subject, { resource: 'site' }, kontextus().audit, async () => {
          // `kereshetoseg-mag` D6: the same inputs the Studio's „Kereshetőség" panel scores
          const valasz = await aiReadinessValasz(contentStore().store, await aiGyujtesOpciok());
          return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
        }),
    );

    // ── `kereso-konzol` D7 — Google Search Console through the central reader: status, numbers, the verification tag ──
    server.registerTool(
      'get_search_console_status',
      {
        title: cim('get_search_console_status'),
        description: leirat('get_search_console_status').description,
        inputSchema: z.object({}),
        annotations: leirat('get_search_console_status').annotations,
      },
      async () =>
        toolFutas('get_search_console_status', kontextus().subject, { resource: 'kereso-konzol' }, kontextus().audit, async () => {
          const valasz = searchConsoleStatusValasz(await searchConsoleAllapot());
          return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
        }),
    );

    server.registerTool(
      'get_search_performance',
      {
        title: cim('get_search_performance'),
        description: leirat('get_search_performance').description,
        inputSchema: z.object(GetSearchPerformanceSchema),
        annotations: leirat('get_search_performance').annotations,
      },
      async ({ napok }) =>
        toolFutas('get_search_performance', kontextus().subject, { resource: `kereso-konzol/${napok ?? 28}` }, kontextus().audit, async () => {
          const valasz = searchPerformanceValasz(await searchConsoleTeljesitmeny(napok ?? 28));
          return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
        }),
    );

    // ── `visitor-numbers` D6 — the site's own Web Analytics numbers through the central box (read-only) ──
    server.registerTool(
      'studio_get_visitor_numbers',
      {
        title: cim('studio_get_visitor_numbers'),
        description: leirat('studio_get_visitor_numbers').description,
        inputSchema: z.object(GetVisitorNumbersSchema),
        annotations: leirat('studio_get_visitor_numbers').annotations,
      },
      async ({ days }) =>
        toolFutas('studio_get_visitor_numbers', kontextus().subject, { resource: `visitor-numbers/${days ?? 28}` }, kontextus().audit, async () => {
          const answer = visitorNumbersAnswer(await siteVisitorNumbers(days ?? 28));
          return { content: [{ type: 'text' as const, text: JSON.stringify(answer, null, 2) }] };
        }),
    );

    server.registerTool(
      'set_search_console_verification',
      {
        title: cim('set_search_console_verification'),
        description: leirat('set_search_console_verification').description,
        inputSchema: z.object(SetSearchConsoleVerificationSchema),
        annotations: leirat('set_search_console_verification').annotations,
      },
      async ({ kod }) =>
        toolFutas('set_search_console_verification', kontextus().subject, { resource: KERESO_KULCS }, kontextus().audit, async () => {
          const { store, subject } = cikkFuggosegek();
          return iroValasz({ kereso: setSearchConsoleVerificationValasz(await ellenorzoKodBeallit({ store, subject }, kod)) });
        }),
    );

    // ── `port-integrations` D6, D8 — the site's measurement (GA4) as content: read, then plan and apply ──
    server.registerTool(
      'get_integrations',
      {
        title: cim('get_integrations'),
        description: leirat('get_integrations').description,
        inputSchema: z.object({}),
        annotations: leirat('get_integrations').annotations,
      },
      async () =>
        toolFutas('get_integrations', kontextus().subject, { resource: INTEGRATIONS_KEY }, kontextus().audit, async () => {
          const valasz = getIntegrationsValasz(integrationRows(await siteIntegrations(), tenantDefaults));
          return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
        }),
    );

    server.registerTool(
      'set_integration',
      {
        title: cim('set_integration'),
        description: leirat('set_integration').description,
        inputSchema: z.object(SetIntegrationSchema),
        annotations: leirat('set_integration').annotations,
      },
      async ({ module, on, settings, tervAzonosito }) =>
        toolFutas('set_integration', kontextus().subject, { resource: INTEGRATIONS_KEY }, kontextus().audit, async () => {
          const { store, subject } = cikkFuggosegek();
          const e = await integrationChange(
            { store, subject, audit: kontextus().audit, privacyNoticePublished, tenant: tenantDefaults },
            { module, ...(on !== undefined ? { on } : {}), ...(settings !== undefined ? { settings } : {}), ...(tervAzonosito ? { tervAzonosito } : {}) },
          );
          return iroValasz({ integraciok: setIntegrationValasz(e) });
        }),
    );

    // ── `studio-images` D4 — a feltöltő-jegy. A bájt HTTP-n megy, a kontextusba csak a cím jut. ──
    server.registerTool(
      'create_image_upload',
      {
        title: cim('create_image_upload'),
        description: leirat('create_image_upload').description,
        inputSchema: z.object({}),
        annotations: leirat('create_image_upload').annotations,
      },
      async (_bemenet, extra) =>
        toolFutas('create_image_upload', kontextus().subject, { resource: 'assets' }, kontextus().audit, async () => {
          // Az SDK v2 az eredeti kérést az `extra.http.req`-en adja — az `uploadUrl` a hoszt, AMIN az agent elért.
          const fej = extra.http?.req?.headers;
          const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
          const jegy = await createUploadTicket(process.env.STUDIO_OAUTH_SIGNING_SECRET?.trim(), eredet);
          return iroValasz({ kep: createImageUploadValasz(jegy, resultLang(AI_NYELV)) });
        }),
    );

    // ── `studio-images` D7 — a kép elhelyezése a DRAFTBA, felismert slotba, mért mérettel. ──
    server.registerTool(
      'set_block_image',
      {
        title: cim('set_block_image'),
        description: leirat('set_block_image').description,
        inputSchema: z.object(SetBlockImageSchema),
        annotations: leirat('set_block_image').annotations,
      },
      async (bemenet) =>
        toolFutas('set_block_image', kontextus().subject, { resource: `${bemenet.path}#${bemenet.field}` }, kontextus().audit, async () => {
          const f = cikkFuggosegek();
          const e = await kepElhelyez({ ...f, assets: f.assets, lang: resultLang(AI_NYELV) }, bemenet);
          const keret = e.ok
            ? await berloGuidelineResz(f.store, [[e.path, e.locale]], { figyelmeztet: true, szukites: kepSlotSzukites(e.field) })
            : {};
          return iroValasz({ kep: { ...setBlockImageValasz(e), ...keret } });
        }),
    );

    // ── `sarokkartya` 4.3 — a lap sarokkártyája (a DRAFTBA) és a választható kártyák. ──
    server.registerTool(
      'set_page_corner_card',
      {
        title: cim('set_page_corner_card'),
        description: leirat('set_page_corner_card').description,
        inputSchema: z.object(SetPageCornerCardSchema),
        annotations: leirat('set_page_corner_card').annotations,
      },
      async ({ path, card, locale }) =>
        toolFutas('set_page_corner_card', kontextus().subject, { resource: `${path}#sarokkartya` }, kontextus().audit, async () => {
          const e = await sarokkartyaBeallit({ ...cikkFuggosegek(), lang: resultLang(AI_NYELV) }, { path, kartya: card, ...(locale ? { locale } : {}) });
          return iroValasz({ kartya: setPageCornerCardValasz(e) });
        }),
    );

    // ── `get_company_details` (rehearsal on a Windows test machine, 2026-11-06): the published company details, read only, so a skill can
    //    compare them with the contact page before it drafts a Business Profile. ──
    server.registerTool(
      'get_company_details',
      {
        title: cim('get_company_details'),
        description: leirat('get_company_details').description,
        inputSchema: z.object({}),
        annotations: leirat('get_company_details').annotations,
      },
      async (_args, extra) =>
        toolFutas('get_company_details', kontextus().subject, { resource: 'ceg' }, kontextus().audit, async () => {
          const fej = extra.http?.req?.headers;
          const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
          const v = cegOlvas(await cegAdatok(), eredet);
          return { content: [{ type: 'text' as const, text: JSON.stringify(v, null, 2) }] };
        }),
    );

    // ── `first-run-in-desktop` 3.2 — the company details: written while the site is being built, a plan after go-live. ──
    server.registerTool(
      'set_company_details',
      {
        title: cim('set_company_details'),
        description: leirat('set_company_details').description,
        inputSchema: z.object(SetCompanyDetailsSchema),
        annotations: leirat('set_company_details').annotations,
      },
      async (mezok, extra) =>
        toolFutas('set_company_details', kontextus().subject, { resource: 'ceg' }, kontextus().audit, async () => {
          const fej = extra.http?.req?.headers;
          const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
          const { store, subject } = cikkFuggosegek();
          return iroValasz({ ceg: setCompanyDetailsValasz(await cegBeallit({ store, subject, lang: resultLang(AI_NYELV) }, mezok, eredet)) });
        }),
    );

    // ── `design-import-complete` 2.4 — the site frame: the agent writes the draft; no publish tool, the person publishes. ──
    server.registerTool(
      'get_site_frame',
      {
        title: cim('get_site_frame'),
        description: leirat('get_site_frame').description,
        inputSchema: z.object(GetSiteFrameSchema),
        annotations: leirat('get_site_frame').annotations,
      },
      async (args, extra) =>
        toolFutas('get_site_frame', kontextus().subject, { resource: 'oldal-keret' }, kontextus().audit, async () => {
          const fej = extra.http?.req?.headers;
          const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
          const v = await getSiteFrame(contentStore().store, args, routing.locales, eredet);
          return { content: [{ type: 'text' as const, text: JSON.stringify(v, null, 2) }] };
        }),
    );

    server.registerTool(
      'set_site_frame_field',
      {
        title: cim('set_site_frame_field'),
        description: leirat('set_site_frame_field').description,
        inputSchema: z.object(SetSiteFrameFieldSchema),
        annotations: leirat('set_site_frame_field').annotations,
      },
      async (args, extra) =>
        toolFutas('set_site_frame_field', kontextus().subject, { resource: `oldal-keret#${args.field}` }, kontextus().audit, async () => {
          const fej = extra.http?.req?.headers;
          const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
          const { store, subject, audit } = cikkFuggosegek();
          // the default locale first: a call without `locale` writes it
          const nyelvek = [routing.defaultLocale, ...routing.locales.filter((l) => l !== routing.defaultLocale)];
          return iroValasz({ keret: await setSiteFrameField({ store, subject, audit }, args, nyelvek, eredet) });
        }),
    );

    // ── `first-run-in-desktop` 4.2 — the go-live checks; read-only, the click is the person's. ──
    server.registerTool(
      'request_go_live',
      {
        title: cim('request_go_live'),
        description: leirat('request_go_live').description,
        inputSchema: z.object({}),
        annotations: leirat('request_go_live').annotations,
      },
      async (_args, extra) =>
        toolFutas('request_go_live', kontextus().subject, { resource: 'oldal' }, kontextus().audit, async () => {
          const fej = extra.http?.req?.headers;
          const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
          return { content: [{ type: 'text' as const, text: JSON.stringify(await requestGoLive(contentStore().store, eredet, AI_NYELV), null, 2) }] };
        }),
    );

    server.registerTool(
      'list_corner_cards',
      {
        title: cim('list_corner_cards'),
        description: leirat('list_corner_cards').description,
        inputSchema: z.object(ListCornerCardsSchema),
        annotations: leirat('list_corner_cards').annotations,
      },
      async ({ locale }) =>
        toolFutas('list_corner_cards', kontextus().subject, { resource: 'sarokkartyak' }, kontextus().audit, async () => {
          const nyelv = (locale ?? routing.defaultLocale) as Locale;
          const valasz = routing.locales.includes(nyelv)
            ? { ok: true, locale: nyelv, ...(await kartyaLista({ store: contentStore().store }, nyelv)), reserved: ['none', 'default'] }
            : { ok: false, error: 'bad_request', message: `Ismeretlen nyelv: ${locale}. Ismert: ${routing.locales.join(', ')}.` };
          return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
        }),
    );

    // ── `design-upload` D2 — a kezdő design feltöltő-jegye. A jegy a kiadó szerkesztőt viszi, az a manifestbe kerül. ──
    server.registerTool(
      'create_design_upload',
      {
        title: cim('create_design_upload'),
        description: leirat('create_design_upload').description,
        inputSchema: z.object({}),
        annotations: leirat('create_design_upload').annotations,
      },
      async (_bemenet, extra) =>
        toolFutas('create_design_upload', kontextus().subject, { resource: 'design' }, kontextus().audit, async () => {
          const fej = extra.http?.req?.headers;
          const eredet = feltoltesEredet(fej ? Object.fromEntries(fej.entries()) : undefined, SITE_URL);
          const jegy = await designJegyKiad(process.env.STUDIO_OAUTH_SIGNING_SECRET?.trim(), eredet, kontextus().subject.editor.id);
          return iroValasz({ design: createDesignUploadValasz(jegy) });
        }),
    );

    // ── `design-upload` D3 — a tárolt design vissza, csak szöveg, kerettel. Olvasó, nincs kapuzva (7. elv). ──
    server.registerTool(
      'get_design',
      {
        title: cim('get_design'),
        description: leirat('get_design').description,
        inputSchema: z.object(GetDesignSchema),
        annotations: leirat('get_design').annotations,
      },
      async ({ version, files }) =>
        toolFutas('get_design', kontextus().subject, { resource: version === undefined ? 'design' : `design/v${version}` }, kontextus().audit, async () => {
          const valasz = await designOlvas(contentStore().store, { ...(version !== undefined ? { version } : {}), ...(files ? { files } : {}) }, resultLang(AI_NYELV));
          return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
        }),
    );

    // ── `design-upload` D4 — a tárolt design elemzése a doboz `design-service`-ében, aláírt kéréssel. Olvasó. ──
    server.registerTool(
      'analyze_design',
      {
        title: cim('analyze_design'),
        description: leirat('analyze_design').description,
        inputSchema: z.object(AnalyzeDesignSchema),
        annotations: leirat('analyze_design').annotations,
      },
      async ({ version }) =>
        toolFutas('analyze_design', kontextus().subject, { resource: version === undefined ? 'design' : `design/v${version}` }, kontextus().audit, async () => {
          const valasz = await designElemez(contentStore().store, elemzesBeallitas(process.env), version !== undefined ? { version } : {}, fetch, Date.now, resultLang(AI_NYELV));
          return { content: [{ type: 'text' as const, text: JSON.stringify(valasz, null, 2) }] };
        }),
    );

    // ── `design-onallo` D5 — a design-ből kinézet: a munka sorba áll, a szolgáltató gépe futtatja, az előnézetre kerül. ──
    // ⚠ Élesítő tool NINCS: a `get_design_job` a tervet és a Studio linkjét adja, az élesítést a szerkesztő kéri (D7).
    server.registerTool(
      'start_design_job',
      {
        title: cim('start_design_job'),
        description: leirat('start_design_job').description,
        inputSchema: z.object(StartDesignJobSchema),
        annotations: leirat('start_design_job').annotations,
      },
      async ({ version }, extra) =>
        toolFutas('start_design_job', kontextus().subject, { resource: version === undefined ? 'design/munkak' : `design/v${version}` }, kontextus().audit, async () => {
          const { store } = contentStore();
          const ctx = kontextus();
          const v = await designMunkaIndit(
            { store, subject: ctx.subject, audit: ctx.audit, elemez: (verzio) => designElemez(store, elemzesBeallitas(process.env), { version: verzio }, fetch, Date.now, resultLang(AI_NYELV)) },
            version !== undefined ? { version } : {},
          );
          return iroValasz({ design: v.ok ? inditasValaszKi(v.munka, keresEredet(extra)) : hibaValaszKi(v) });
        }),
    );

    server.registerTool(
      'get_design_job',
      {
        title: cim('get_design_job'),
        description: leirat('get_design_job').description,
        inputSchema: z.object(GetDesignJobSchema),
        annotations: leirat('get_design_job').annotations,
      },
      async ({ id }, extra) =>
        toolFutas('get_design_job', kontextus().subject, { resource: id === undefined ? 'design/munkak' : `design/munkak/${id}` }, kontextus().audit, async () => {
          const { store } = contentStore();
          const v = await designMunkaOlvas({ store }, id !== undefined ? { id } : {});
          return olvasoJson(v.ok ? munkaValaszKi(v.munka, keresEredet(extra), new Date(), await packWaiting(store, v.munka)) : hibaValaszKi(v));
        }),
    );

    // ── the design job's model step on the client: the waiting pack read in batches, the answer in one call. ──
    // The worker's gates judge the answer; nothing here changes the live site or the preview.
    server.registerTool(
      'get_design_pack',
      {
        title: cim('get_design_pack'),
        description: leirat('get_design_pack').description,
        inputSchema: z.object(GetDesignPackSchema),
        annotations: leirat('get_design_pack').annotations,
      },
      async ({ id, batch, file, part }) =>
        toolFutas('get_design_pack', kontextus().subject, { resource: id === undefined ? 'design/munkak' : `design/munkak/${id}` }, kontextus().audit, async () =>
          olvasoJson(
            await designPackGet(
              { store: contentStore().store },
              { ...(id !== undefined ? { id } : {}), ...(batch !== undefined ? { batch } : {}), ...(file !== undefined ? { file } : {}), ...(part !== undefined ? { part } : {}) },
            ),
          ),
        ),
    );

    server.registerTool(
      'submit_design_pack',
      {
        title: cim('submit_design_pack'),
        description: leirat('submit_design_pack').description,
        inputSchema: z.object(SubmitDesignPackSchema),
        annotations: leirat('submit_design_pack').annotations,
      },
      async ({ id, pack, files, file, content, done }) =>
        toolFutas('submit_design_pack', kontextus().subject, { resource: id === undefined ? 'design/munkak' : `design/munkak/${id}` }, kontextus().audit, async () => {
          const ctx = kontextus();
          const v = await designPackSubmit(
            { store: contentStore().store, subject: ctx.subject, audit: ctx.audit },
            { pack, ...(id !== undefined ? { id } : {}), ...(files !== undefined ? { files } : {}), ...(file !== undefined ? { file } : {}), ...(content !== undefined ? { content } : {}), ...(done !== undefined ? { done } : {}) },
          );
          return iroValasz({ design: v });
        }),
    );

    // ── `marka-keszlet` D3, D4 — the brand kit: an SVG logo through a ticket, the kit as a checked draft, its state. ──
    // ⚠ No go-live tool: `get_brand_kit` gives the plan and the Studio link; the person requests it there (D8).
    server.registerTool(
      'create_brand_upload',
      {
        title: cim('create_brand_upload'),
        description: leirat('create_brand_upload').description,
        inputSchema: z.object({}),
        annotations: leirat('create_brand_upload').annotations,
      },
      async (_bemenet, extra) =>
        toolFutas('create_brand_upload', kontextus().subject, { resource: 'marka/logok' }, kontextus().audit, async () => {
          const jegy = await markaJegyKiad(process.env.STUDIO_OAUTH_SIGNING_SECRET?.trim(), keresEredet(extra), kontextus().subject.editor.id);
          return iroValasz({ marka: createBrandUploadValasz(jegy) });
        }),
    );

    server.registerTool(
      'set_brand_kit',
      {
        title: cim('set_brand_kit'),
        description: leirat('set_brand_kit').description,
        inputSchema: z.object(SetBrandKitSchema),
        annotations: leirat('set_brand_kit').annotations,
      },
      async ({ tokens, ellenorzes, ...bemenet }, extra) =>
        toolFutas('set_brand_kit', kontextus().subject, { resource: 'marka/marka-draft.json' }, kontextus().audit, async () => {
          const ctx = kontextus();
          const v = await markaMentes(
            { store: contentStore().store, subject: ctx.subject, audit: ctx.audit },
            { bemenet, ...(tokens !== undefined ? { tokens } : {}), ...(ellenorzes ? { ellenorzes } : {}) },
          );
          return iroValasz({ marka: setBrandKitValasz(v, keresEredet(extra)) });
        }),
    );

    server.registerTool(
      'get_brand_kit',
      {
        title: cim('get_brand_kit'),
        description: leirat('get_brand_kit').description,
        inputSchema: z.object({}),
        annotations: leirat('get_brand_kit').annotations,
      },
      async (_bemenet, extra) =>
        toolFutas('get_brand_kit', kontextus().subject, { resource: 'marka' }, kontextus().audit, async () =>
          olvasoJson(getBrandKitValasz(await markaAllas(contentStore().store), keresEredet(extra))),
        ),
    );

    // ── `hosted-tenants` 3.3 (D6) — a bérlő szerkesztési szabályai és a mező-keret tábla, csak olvas ──
    server.registerTool(
      'szabalyok',
      {
        title: cim('szabalyok'),
        description: leirat('szabalyok').description,
        inputSchema: z.object(SzabalyokSchema),
        annotations: leirat('szabalyok').annotations,
      },
      async ({ template, skill }) =>
        toolFutas('szabalyok', kontextus().subject, { resource: 'szabalyok' }, kontextus().audit, async () => {
          const { store } = contentStore();
          // `marka-keszlet` D9: one voice source — the brand kit and the tenant's direction from the store.
          // `skill-supplements` D2: the tenant's skill supplements from the same store, in the result (no description grows).
          const v = berloSzabalyokValasz(template, await hangBemenet(store), await readSupplements(store, skill));
          return { content: [{ type: 'text' as const, text: JSON.stringify(v, null, 2) }] };
        }),
    );

    // ── `skill-supplements` D3 — a tenant's skill supplement, two-phase; the yes is the agent's duty (rule 1) ──
    server.registerTool(
      'studio_set_skill_supplement',
      {
        title: cim('studio_set_skill_supplement'),
        description: leirat('studio_set_skill_supplement').description,
        inputSchema: z.object(SetSkillSupplementSchema),
        annotations: leirat('studio_set_skill_supplement').annotations,
      },
      async ({ skill, text, tervAzonosito }) =>
        toolFutas('studio_set_skill_supplement', kontextus().subject, { resource: 'skill-supplement' }, kontextus().audit, async () =>
          iroValasz({ skillSupplement: await setSkillSupplement(cikkFuggosegek(), { skill, text, ...(tervAzonosito ? { tervAzonosito } : {}) }) }),
        ),
    );

    server.registerTool(
      'create_page',
      {
        title: cim('create_page'),
        description: leirat('create_page').description,
        inputSchema: z.object(CreatePageSchema),
        annotations: leirat('create_page').annotations,
      },
      async (bemenet) =>
        toolFutas('create_page', kontextus().subject, { resource: bemenet.path }, kontextus().audit, async () => {
          const f = { ...cikkFuggosegek(), lang: resultLang(AI_NYELV) };
          const e = await letrehozLapot(f, createPageKeres(bemenet));
          // ⚠ `hosted-tenants` 3.3: a keretet a MEGÍRT lapon mérjük (előtöltés és megtartott szöveg is), nyelvenként.
          const keret = e.ok ? await berloGuidelineResz(f.store, e.nyelvek.map((l) => [e.ut, l] as const), { figyelmeztet: true }) : {};
          return iroValasz({ lap: { ...createPageValasz(e), ...keret } });
        }),
    );

    server.registerTool(
      'create_language_variant',
      {
        title: cim('create_language_variant'),
        description: leirat('create_language_variant').description,
        inputSchema: z.object(CreateLanguageVariantSchema),
        annotations: leirat('create_language_variant').annotations,
      },
      async ({ utak, nyelvek, tervAzonosito }) =>
        toolFutas('create_language_variant', kontextus().subject, { resource: utak.join(',') }, kontextus().audit, async () => {
          const f = cikkFuggosegek();
          const e = await nyelviValtozat(f, { utak, nyelvek, ...(tervAzonosito ? { tervAzonosito } : {}) });
          // ⚠ `hosted-tenants` 3.3: a TERVEN az átmásolandó szöveget mérjük, alkalmazás után a változatot.
          const keret = e.ok ? await berloGuidelineResz(f.store, valtozatMertLapjai(e.fazis, e.terv.sorok), { figyelmeztet: true }) : {};
          return iroValasz({ lap: { ...createLanguageVariantValasz(e), ...keret } });
        }),
    );

    server.registerTool(
      'create_page_template',
      {
        title: cim('create_page_template'),
        description: leirat('create_page_template').description,
        inputSchema: z.object(CreatePageTemplateSchema),
        annotations: leirat('create_page_template').annotations,
      },
      async (bemenet) =>
        toolFutas('create_page_template', kontextus().subject, { resource: bemenet.ujUt }, kontextus().audit, async () => {
          const f = cikkFuggosegek();
          const e = await generaljSablont({ ...f, lang: resultLang(AI_NYELV) }, createPageTemplateKeres(bemenet));
          const keret = e.ok ? await berloGuidelineResz(f.store, e.nyelvek.map((l) => [e.ut, l] as const), { figyelmeztet: true }) : {};
          return iroValasz({ lap: { ...createPageTemplateValasz(e), ...keret } });
        }),
    );

    // ── `social-drafts` D6 — social post drafts. The agent writes them; the Studio posts nothing. ──
    // `approve_social_post` applies here with the plan id after the editor's explicit yes in the chat: the core
    // (`jovahagySocialPoszt`) gates on `content.publish`, not on the origin, and re-checks the plan id. The yes itself is
    // the agent's duty, not a mechanism (meta-kapu review, finding 1).
    server.registerTool(
      'create_social_post',
      {
        title: cim('create_social_post'),
        description: leirat('create_social_post').description,
        inputSchema: z.object(CreateSocialPostSchema),
        annotations: leirat('create_social_post').annotations,
      },
      async (b, extra) =>
        toolFutas('create_social_post', kontextus().subject, { resource: `social-posztok/${b.platform}` }, kontextus().audit, async () => {
          const v = await letrehozSocialPoszt(socialFuggosegek(), { ...b, nyelv: b.nyelv ?? routing.defaultLocale });
          return iroValasz({ social: iroValaszKi(v, keresEredet(extra)) });
        }),
    );

    server.registerTool(
      'update_social_post',
      {
        title: cim('update_social_post'),
        description: leirat('update_social_post').description,
        inputSchema: z.object(UpdateSocialPostSchema),
        annotations: leirat('update_social_post').annotations,
      },
      async ({ id, ...v }, extra) =>
        toolFutas('update_social_post', kontextus().subject, { resource: `social-posztok/${id}` }, kontextus().audit, async () =>
          iroValasz({ social: iroValaszKi(await frissitSocialPoszt(socialFuggosegek(), id, v), keresEredet(extra)) }),
        ),
    );

    server.registerTool(
      'get_social_post',
      {
        title: cim('get_social_post'),
        description: leirat('get_social_post').description,
        inputSchema: z.object(GetSocialPostSchema),
        annotations: leirat('get_social_post').annotations,
      },
      async ({ id }, extra) =>
        toolFutas('get_social_post', kontextus().subject, { resource: `social-posztok/${id}` }, kontextus().audit, async () =>
          olvasoJson(olvasoValaszKi(await olvasSocialPoszt(socialFuggosegek(), id), keresEredet(extra))),
        ),
    );

    server.registerTool(
      'list_social_posts',
      {
        title: cim('list_social_posts'),
        description: leirat('list_social_posts').description,
        inputSchema: z.object(ListSocialPostsSchema),
        annotations: leirat('list_social_posts').annotations,
      },
      async (szuro, extra) =>
        toolFutas('list_social_posts', kontextus().subject, { resource: 'social-posztok' }, kontextus().audit, async () =>
          olvasoJson(listaValaszKi(await listaSocialPoszt(socialFuggosegek(), szuro), keresEredet(extra))),
        ),
    );

    server.registerTool(
      'discard_social_post',
      {
        title: cim('discard_social_post'),
        description: leirat('discard_social_post').description,
        inputSchema: z.object(DiscardSocialPostSchema),
        annotations: leirat('discard_social_post').annotations,
      },
      async ({ id }, extra) =>
        toolFutas('discard_social_post', kontextus().subject, { resource: `social-posztok/${id}` }, kontextus().audit, async () => {
          const v = await elvetSocialPoszt(socialFuggosegek(), id);
          return iroValasz({ social: v.ok ? { ok: true, poszt: v.poszt, studioUrl: socialPosztStudioUrl(keresEredet(extra), id) } : hibaKi(v, keresEredet(extra)) });
        }),
    );

    // `kozossegi-kezi-ut` D4: a copy as a new draft. (Back to draft and the rework note are deliberately NOT here: they
    // are the person's, from the Studio's server actions only.)
    server.registerTool(
      'duplicate_social_post',
      {
        title: cim('duplicate_social_post'),
        description: leirat('duplicate_social_post').description,
        inputSchema: z.object(DuplicateSocialPostSchema),
        annotations: leirat('duplicate_social_post').annotations,
      },
      async ({ id }, extra) =>
        toolFutas('duplicate_social_post', kontextus().subject, { resource: `social-posztok/${id}` }, kontextus().audit, async () =>
          iroValasz({ social: masolasValaszKi(await masolSocialPoszt(socialFuggosegek(), id), keresEredet(extra), resultLang(AI_NYELV)) }),
        ),
    );

    server.registerTool(
      'set_social_post_image',
      {
        title: cim('set_social_post_image'),
        description: leirat('set_social_post_image').description,
        inputSchema: z.object(SetSocialPostImageSchema),
        annotations: leirat('set_social_post_image').annotations,
      },
      async ({ id, kep, kepek, altok }, extra) =>
        toolFutas('set_social_post_image', kontextus().subject, { resource: `social-posztok/${id}` }, kontextus().audit, async () => {
          // `kozossegi-anyagok` D1: one image, an uploaded carousel, or `null`, never both
          const valasztas = kepValasztas({ ...(kep !== undefined ? { kep } : {}), ...(kepek ? { kepek } : {}) }, resultLang(AI_NYELV));
          if ('ok' in valasztas) return iroValasz({ social: hibaKi(valasztas, keresEredet(extra)) });
          return iroValasz({ social: iroValaszKi(await kepBeallitSocialPoszt(socialFuggosegek(), id, valasztas.kep, altok), keresEredet(extra)) });
        }),
    );

    // `kozossegi-kep` D7: the Studio draws the post's image(s) from the post's own text and the site's tokens. It stores
    // them on the DRAFT like `set_social_post_image`; approval stays the person's, posting stays the person's.
    server.registerTool(
      'render_social_post_image',
      {
        title: cim('render_social_post_image'),
        description: leirat('render_social_post_image').description,
        inputSchema: z.object(RenderSocialPostImageSchema),
        annotations: leirat('render_social_post_image').annotations,
      },
      async ({ id, formatum, diak, hatterKep }, extra) =>
        toolFutas('render_social_post_image', kontextus().subject, { resource: `social-posztok/${id}` }, kontextus().audit, async () => {
          const f = socialFuggosegek();
          const v = await kepRajzolSocialPoszt({ ...f, kepTar: f.assets, rajzolo: tenantSocialKepRajzolo() }, id, {
            ...(formatum ? { formatum } : {}),
            ...(diak ? { diak } : {}),
            ...(hatterKep ? { hatterKep } : {}),
          });
          return iroValasz({ social: rajzolasValaszKi(v, keresEredet(extra)) });
        }),
    );

    server.registerTool(
      'approve_social_post',
      {
        title: cim('approve_social_post'),
        description: leirat('approve_social_post').description,
        inputSchema: z.object(ApproveSocialPostSchema),
        annotations: leirat('approve_social_post').annotations,
      },
      async ({ id, tervAzonosito }, extra) =>
        toolFutas('approve_social_post', kontextus().subject, { resource: `social-posztok/${id}` }, kontextus().audit, async () => {
          const eredet = keresEredet(extra);
          return iroValasz({ social: jovahagyasValaszKi(await jovahagySocialPoszt(socialFuggosegek(), { id, ...(tervAzonosito ? { tervAzonosito } : {}) }, eredet), eredet) });
        }),
    );

    // `meta-kapu` D5: a machine subject may record a send; it reports what the client's own gateway did, it posts nothing.
    server.registerTool(
      'record_social_post_sent',
      {
        title: cim('record_social_post_sent'),
        description: leirat('record_social_post_sent').description,
        inputSchema: z.object(RecordSocialPostSentSchema),
        annotations: leirat('record_social_post_sent').annotations,
      },
      async (b, extra) =>
        toolFutas('record_social_post_sent', kontextus().subject, { resource: `social-posztok/${b.id}` }, kontextus().audit, async () => {
          const eredet = keresEredet(extra);
          return iroValasz({ social: kikuldesValaszKi(await kikuldesRogzit(socialFuggosegek(), kikuldesKeres(b)), eredet) });
        }),
    );
  },
  {
    // ⚠ Mérve a referencián (2026-09-08): enélkül a könyvtár ALAPÉRTELMEZETT neve megy ki
    // a konnektor felületére. A `serverInfo` az `initialize` válaszában utazik.
    serverInfo: { name: NEVEK.studioMcpNev, version: '0.1.0' },
    // ⚠ JAVÍTVA 2026-09-28 (`site-structure-and-menu` D8): a korábbi szöveg azt állította, hogy gép-alany
    // semmilyen úton nem publikálhat — az ajtó 1.6.0 óta tervvel és a szerkesztő igenével élesít. Ami
    // IGAZ, és ezt mondjuk: MCP-n nincs publikáló tool (a `publikalas-hianya.test.ts` méri).
    instructions: STUDIO_MCP_LEIRAS,
  },
);

/** Set once this instance has seen the stamp written or already present: later calls skip the read. */
let elsoKapcsolatKesz = false;

async function elsoKapcsolat(): Promise<void> {
  if (elsoKapcsolatKesz) return;
  try {
    const e = await elsoKapcsolatRogzit(contentStore().store);
    if (e !== 'kihagyva') elsoKapcsolatKesz = true;
  } catch (err) {
    console.warn(`[oldal] WARNING az első kapcsolat rögzítése bukott (${(err as Error).name}) — a hívás megy tovább`);
  }
}

async function kezel(
  request: Request,
  ctx: { params: Promise<{ transport: string }> },
): Promise<Response> {
  // ⚠⚠ A LÉTEZÉS KAPUJA ELSŐNEK, MÉG A TRANSPORT-FEHÉRLISTA ELŐTT — mérve élőn
  // 2026-09-24: ez a route kikapcsolt Studión **500**-at adott, mert a
  // `readStudioAuthConfig()` a `try`-on belül dobott, a `kapuHibaValasz` pedig a nem-auth
  // kivételt SZÁNDÉKOSAN továbbdobja (egy tár-hiba nem látszhat jogosultságinak). Az 500
  // tehát egy HELYES szabály őszinte következménye volt — csak a kimenet volt rossz.
  //
  // ⚠ A sorrend nem cserélhető fel: fordítva a kikapcsolt Studio `/api/studio/akarmi/`
  // útja az „ismeretlen transport" ágra esne, és a törzs MEGNEVEZNÉ a helyes Studio-utat.
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;

  const { transport } = await ctx.params;
  // ⚠ A Studio-utat megnevező tippet KIMONDOTTAN adjuk át. Az `ismeretlenUtValasz`
  // alapértelmezett törzse szándékosan nem nevezi meg a Studiót (l. ott) — itt viszont a
  // hívó már TÚL van a kapun, tehát a Studio bizonyosan be van kapcsolva.
  if (mcpTransport(transport) === null) {
    return ismeretlenUtValasz(
      resolveCopy('mcp.route.mcpAddress', {}, resultLang(AI_NYELV)),
      resultLang(AI_NYELV),
    );
  }

  let subject;
  try {
    subject = await requireStudioGate(
      request,
      studioAuthDeps(readStudioAuthConfig(), studioEditorStore()),
      CAPABILITY,
    );
  } catch (err) {
    // ⚠ A felfedezési URL a KÉRÉS eredetéből épül, nem konstansból: a dev és a produkciós
    // hoszt különbözik, és egy rossz hosztra mutató `resource_metadata` a konnektort
    // odaküldené, ahol nincs semmi.
    return kapuHibaValasz(err, CAPABILITY, new URL(PROTECTED_RESOURCE_PATH, request.url).toString(), resultLang(AI_NYELV));
  }

  // ⚠ A napló-háttér feloldása DOBHAT elgépelt `STUDIO_AUDIT_BACKEND`-re, szándékosan
  // (l. `audit/resolve.ts`): egy elgépelt érték nem eshet vissza memóriára, mert a
  // naplózás bekapcsoltnak LÁTSZANA, a bejegyzések pedig a hideg indítással eltűnnének.
  const { backend } = resolveAuditBackend(process.env);

  // `first-run-in-desktop` D6: the first authenticated call stamps `elsoKapcsolat` once. Never fails the call.
  await elsoKapcsolat();

  // ⚠⚠ A kezelők EZEN BELÜL futnak — innen veszik a megbízó szerkesztőt és a naplót.
  // A kontextus kérés-szintű, a regisztráció modul-szintű marad (l. `mcp-kontextus.ts`).
  return kontextusban({ subject, audit: { backend } }, () => mcp(request));
}

export { kezel as GET, kezel as POST, kezel as DELETE };
