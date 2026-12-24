'use server';

/**
 * A STUDIO SZERVER-AKCIÓI — `studio-ui` 4.1, 4.2.
 *
 * ⚠ EZ A HATÁR. Innentől a kérés a szerveren van, és az alany a SESSION-ből jön, nem a
 * kliens állításából. A felület és az ajtó UGYANEZEN a kapun megy át — az ajtó nem ad
 * új jogot, csak a kattintás kötelmét veszi el.
 *
 * ⚠ Az akciók SOSEM DOBNAK: nevesített választ adnak. Egy felszálló kivétel a
 * böngésző-automatizálásnak „eltört az oldal", a szerkesztőnek „valami elromlott" —
 * egyik sem használható válasz.
 */
import { sajatHostok } from '@/lib/link-audit/sajat-hostok';
import { aiSurfaceLanguage, resultLang } from '@/lib/studio/ai-surface-language';
import { revalidatePath } from 'next/cache';

import { frissitUt } from '@/lib/content-store/frissit-ut';
import { integrationChange, type IntegrationChangeResult } from '@/lib/integrations/change';
import { privacyNoticePublished, tenantDefaults } from '@/lib/integrations/server';
import type { PageDocument } from '@/lib/blocks/block-model';
import { belsoUtOf } from '@/lib/blocks/document-key';
import { cikkUrl, indexNowErtesit, lapUrlok } from '@/lib/indexnow-szerver';
import { SITE_URL } from '@/lib/seo';
import type {
  AjtoArchivaltLap,
  AjtoHiba,
  AjtoIdozites,
  AjtoKotegesValasz,
  AjtoLapLetrehozOpciok,
  AjtoLapLetrehozValasz,
  AjtoLapSzerkezetValasz,
  AjtoMenuValasz,
  AjtoNyelviValtozatValasz,
  AjtoSablonOpciok,
  AjtoSablonValasz,
  AjtoValasz,
  DestruktivFajta,
  DestruktivValasz,
} from '@/lib/studio/ajto';
import { goLiveState, listArchivedPages } from '@/lib/pages/lifecycle';
import type { DraftCheckAnswer } from '@/lib/studio/menu-go-live';
import { listArchivedArticleRows } from '@/lib/cms/article-lifecycle';
import { articleDraftKey, articleKey } from '@/lib/cms/article-read';
import { articleStamp } from '@/lib/studio/article-pane-follow';
import { cikkDraftElvet, cikkMuvelet, cikkValtozasai, type CikkValtozasValasz } from '@/lib/studio/cikk-eletciklus';
import { MissingCapabilityError, can, requireCapability } from '@/lib/studio/authz';
import { assetNevUrlbol } from '@/lib/content-store/asset-nev';
import { kepMeret } from '@/lib/studio/kep-meret';
import { ajtoTervbol, celBol, destruktivMuvelet, kotegesMuvelet } from '@/lib/studio/ajto-terv';
import { readAttachedStep } from '@/lib/studio/next-step/server';
import { feltoltesEredet } from '@/lib/studio/upload-ticket';
import { oldalJsonLd } from '@/lib/ai-keszultseg/szerver';
import type { KotegesFajta } from '@/lib/studio/lap-mentes';
import type { ContentVersion } from '@/lib/content-store/contract';
import { contentStore } from '@/lib/content-store/server';
import { currentSubject } from '@/lib/studio/server';
import { resolveAuditBackend } from '@/lib/studio/audit/resolve';
import { headers } from 'next/headers';
import { createEditorStore } from '@/lib/studio/editors/store';
import {
  inviteColleague,
  linkOrigin,
  reissueInvitation,
  revokeColleague,
  type InviteDeps,
  type InviteFailure,
  type InviteSuccess,
} from '@/lib/studio/editors/colleague-invite';
import { editorDisplayNames } from '@/lib/studio/editors/colleague-invite';
import { setAutoConnect, type SetAutoConnectResult } from '@/lib/studio/auto-connect';
import {
  historyReadRefusal,
  listPageVersions,
  pageVersionDiff,
  restorePageVersion,
  versionDetails,
  type PageVersionKind,
} from '@/lib/studio/page-history';
import type { PageHistoryAnswer, PageVersionDiffAnswer, RestoreAnswer as PageRestoreAnswer } from '@/lib/studio/page-history-view';
import {
  createSiteSnapshot,
  listSiteSnapshots,
  restoreSiteSnapshot,
  type RestoreAnswer as SiteRestoreAnswer,
} from '@/lib/studio/site-snapshot';
import { storeErrorSentence } from '@/lib/studio/store-error';
import type { ApiHibaKod } from '@/lib/studio/error-codes';
import { stepUpFor, stepUpThrottle, type StepUp } from '@/lib/studio/editors/invite-step-up';
import { parseThrottleConfig } from '@/lib/studio/login-throttle';
import {
  elvetDraftot,
  kozzeteszDraftot,
  overrideList,
  lapValtozasai,
  lathatovaTeszLapot,
  menuKivetelRogzit,
  mentLapot,
  olvasSzerkesztoiForrassal,
  visszavonLapot,
  type MentesFuggosegek,
  type MentesValasz,
  type ValtozasValasz,
} from '@/lib/studio/lap-mentes';
import { routing, type Locale } from '@/i18n/routing';
import { LOCALES as NAV_LOCALES, type NavDocs } from '@/lib/nav/menu-ops';
import { readNavDocument } from '@/lib/nav/nav-read';
import { mentNavot } from '@/lib/studio/nav-mentes';
import { elesit, type ElesitesValasz } from '@/lib/studio/elesites-mentes';
import { goLiveOptions } from '@/lib/studio/elesites-mcp';
import { cegBeallit, type CegEredmeny, type CegKeres } from '@/lib/studio/ceg-beallitas';
import { cegJavaslatElvet, type CegJavaslatElvetEredmeny } from '@/lib/studio/ceg-javaslat';
import { discardFrameDraft, keretKozzetesz, keretMezoMentes, type KeretValasz } from '@/lib/studio/keret-mentes';
import { menuSzerkeszt, type MenuMuvelet } from '@/lib/studio/menu-muvelet';
import { ajtoLapSzerkezet, lapSzerkezetOlvas } from '@/lib/studio/lap-olvasas';
import { ajtoOpciokbol, letrehozLapot, letrehozasKovetkezoLepes } from '@/lib/studio/lap-letrehozas';
import { nyelviValtozat, nyelviValtozatKovetkezoLepes } from '@/lib/studio/nyelvi-valtozat';
import { generaljSablont } from '@/lib/studio/sablon-muvelet';
import { createPageTemplateValasz } from '@/lib/studio/lap-mcp';
import { menuKovetkezoLepes } from '@/lib/studio/menu-mcp';
import { menuTervUrl } from '@/lib/studio/studio-tab';
import { resolveCopy, type CopyLang } from '@/lib/copy-resolver';
import {
  atirasKerSocialPoszt,
  elvetSocialPoszt,
  jovahagySocialPoszt,
  kikuldesRogzit,
  masolSocialPoszt,
  visszaPiszkozatbaSocialPoszt,
  kikuldesVisszavonSocialPoszt,
  type SocialJovahagyas,
} from '@/lib/studio/social-poszt-tar';
import type { SocialPosztNezet } from '@/lib/studio/social-poszt';
import { designElesitesKeres, designElvetesKeres, type ElesitesTerv, type ElvetesTerv } from '@/lib/design-munka/tar';
import { markaElesitesKeres, type MarkaElesitesTerv } from '@/lib/marka/tar';
import {
  keszletTerv,
  keszletVegrehajt,
  klonozAjton,
  type Jovahagyas,
  type KeszletTervValasz,
} from '@/lib/studio/lap-keszlet';
import { studioUiLang } from '@/lib/studio/ui-lang-server';

/**
 * Az azonosítatlan kérés nevesített válasza.
 *
 * `studio-i18n-en` D3: the sentence is `studio.actions.noSession`, resolved in the editor's UI language — the action
 * runs in the editor's browser session, so this is where the text is composed.
 */
const nincsAlany = (lang: Awaited<ReturnType<typeof studioUiLang>>): AjtoHiba => ({
  ok: false,
  hiba: 'nincs_jogosultsag',
  uzenet: resolveCopy('studio.actions.noSession', {}, lang),
});

/**
 * A közös függőség-feloldás.
 *
 * ⚠ Az audit-backend feloldása DOBHAT elgépelt `STUDIO_AUDIT_BACKEND`-re, és ez
 * szándékos (l. `audit/resolve.ts`): egy elgépelt érték nem eshet vissza memóriára, mert
 * a naplózás bekapcsoltnak LÁTSZANA, a bejegyzések pedig a következő hideg indításkor
 * eltűnnének. Itt ezért csak nevesített válasszá fordítjuk, nem nyeljük el.
 *
 * ⚠ A `lang` az editor UI-nyelve (`studio-i18n-en` D3): a magok (`lap-mentes.ts`, `terv.ts`) ezen
 * mondják a válasz mondatait; a lib kódja kulcsot ad vissza, az itt átadott nyelv az él.
 */
async function fuggosegek(): Promise<MentesFuggosegek | AjtoHiba> {
  const subject = await currentSubject();
  if (subject === null) return nincsAlany(await studioUiLang());
  const { store, assets } = contentStore();
  const { backend } = resolveAuditBackend(process.env);
  // `kereso-konzol` D9: the site-wide JSON-LD for the publish-time structured-data warning (read only after a publish)
  return { store, assets, subject, audit: { backend }, jsonLdKornyezet: oldalJsonLd, lang: await studioUiLang(), sajatHostok: sajatHostok() };
}

const alanyHiba = (f: MentesFuggosegek | AjtoHiba): f is AjtoHiba => 'ok' in f;

/**
 * A lap útjainak frissítése — `store-page-catch-all` D5. `tagsag`: a lap LÁTHATÓSÁGA változott
 * (közzététel, visszavonás), tehát a sitemap és az `llms.txt` tagsága is.
 *
 * ⚠ ÉS A MENÜ (mérve 2026-10-04, `ai-fejlesztes`): a fejléc a tár-lapra mutató menüpontot csak
 * publikált lapra rendereli (`Header.tsx`), és a fejléc MINDEN statikus lapon ott van. A lap
 * saját útja ezért kevés — élesítés után a lap egyetlen menüben sem látszott. A láthatóság-
 * változás ugyanúgy a teljes fát frissíti, mint a menü mentése (`mentNavAction`).
 */
function frissitLapot(page: string, nyelvek: readonly string[], tagsag = false, ping = true): void {
  for (const l of nyelvek) revalidatePath(belsoUtOf(page, l));
  // `kereshetoseg-mag` D5: the search engines hear of it after the response; never fails the action.
  if (ping) indexNowErtesit(lapUrlok(page, nyelvek));
  if (tagsag) {
    frissitUt('/sitemap.xml');
    frissitUt('/llms.txt');
    revalidatePath('/', 'layout');
  }
}

/**
 * A STUDIO saját útja — `page-draft-layer`. A mentés már nem frissít nyilvános utat, a Studio
 * viszont a draft-first állapotot, az új tár-fejet (CAS-horgony) és a draft-jelzőt a SZERVERRŐL
 * kapja: ezt a route-ot kell újraolvastatni. ⚠ A route-csoport a mintában VAN (`(studio)`).
 */
/**
 * A CIKK nyilvános útjai — `article-lifecycle` 3.2. A cikk a `[locale]` fán KÍVÜL él
 * (`/articles/<szlug>.html`), és minden életciklus-művelet a leltárakat is érintheti.
 */
function frissitCikket(slug: string, ping = true): void {
  frissitUt(`/articles/${slug}.html`);
  frissitUt('/sitemap.xml');
  frissitUt('/llms.txt');
  if (ping) indexNowErtesit([cikkUrl(slug)]);
}

function frissitStudiot(): void {
  revalidatePath('/[locale]/(studio)/studio', 'page');
}

export async function mentLapAction(
  lap: PageDocument,
  locale: Locale,
  expectedVersion: ContentVersion,
): Promise<MentesValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    // ⚠ NINCS nyilvános frissítés (`page-draft-layer` D8): a mentés a DRAFTBA ír, a látogató
    // lapja nem változott. A frissítés a Közzététel dolga.
    const v = await mentLapot(f, { lap, locale, expectedVersion });
    if (v.ok) frissitStudiot();
    return v;
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * `door-reload-after-conflict` D1: the open page and the store head, re-read for the editor after the page changed on
 * the server (an MCP write). Head FIRST: a write landing between the two reads leaves the anchor older than the
 * document, so the next save conflicts again — the safe direction. Read-only; a signed-in subject, like every action.
 */
export async function lapUjraolvasAction(
  path: string,
  locale: Locale,
): Promise<AjtoValasz<{ lap: PageDocument; verzio: ContentVersion; forras: 'draft' | 'published' }>> {
  try {
    const subject = await currentSubject();
    if (subject === null) return nincsAlany(await studioUiLang());
    // a fixed sentence that never echoes the request (principle 6)
    const nincs = {
      ok: false as const,
      hiba: 'ervenytelen_ut' as const,
      uzenet: resolveCopy('studio.actions.pageNotInLocale', {}, await studioUiLang()),
    };
    if (typeof path !== 'string' || !(routing.locales as readonly string[]).includes(locale)) return nincs;
    const { store } = contentStore();
    const verzio = await store.head();
    const d = await olvasSzerkesztoiForrassal(store, path, locale);
    if (d === null) return nincs;
    return { ok: true, lap: d.lap, verzio, forras: d.forras };
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/** The article's stamp, for the article view to follow a write made elsewhere (`article-pane-follow.ts`). Reads only. */
export async function articleStateAction(slug: string): Promise<AjtoValasz<{ stamp: string }>> {
  try {
    const subject = await currentSubject();
    if (subject === null) return nincsAlany(await studioUiLang());
    requireCapability(subject, 'content.read');
    const { store } = contentStore();
    const [live, draft] = await Promise.all([store.read(articleKey(slug)), store.read(articleDraftKey(slug))]);
    return { ok: true, stamp: await articleStamp(live?.bytes ?? null, draft?.bytes ?? null) };
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * The content head only (`pane-restore-refresh`): the pane's head watch asks this while it is visible, and re-reads the
 * page only when the head moved. A read, so no capability gate beyond a signed-in subject (principle 7).
 */
export async function tarFejAction(): Promise<AjtoValasz<{ verzio: ContentVersion }>> {
  try {
    const subject = await currentSubject();
    if (subject === null) return nincsAlany(await studioUiLang());
    const { store } = contentStore();
    return { ok: true, verzio: await store.head() };
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/** LÁTHATÓVÁ TÉTEL — a lap-állapot tengelye (`page-draft-layer` D5; korábban `kozzeteszAction`). */
export async function lathatovaAction(page: string, locale: Locale, idopont?: string): Promise<MentesValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    // `scheduled-publish`: the pane's „Időzítve…” sends the time; D7: a scheduled page is not pinged (still 404).
    const v = await lathatovaTeszLapot(f, { page, ...(typeof idopont === 'string' ? { idopont } : {}) });
    if (v.ok) frissitLapot(page, routing.locales, true, typeof idopont !== 'string');
    return v;
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * `golive-waits-for-draft`: the Menu panel's question before it saves a menu or records an exception that is followed
 * by a go-live. A read; the go-live itself refuses again on the server.
 */
export async function goLiveDraftAction(page: string): Promise<DraftCheckAnswer> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    requireCapability(f.subject, 'content.read');
    const { live, refusal } = await goLiveState(f.store, page, f.lang);
    if (refusal !== null) return { ok: false, hiba: 'nem_tamogatott', uzenet: refusal };
    return { ok: true, live, uzenet: '', verzio: (await f.store.head()).oid };
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * MENÜ-KIVÉTEL a teljes mód Menü paneljéről — `publish-menu-placement` D5. „Menü nélkül élesítem
 * (kampány-lap)": a megerősítést a FELÜLET kéri; a kivétel az emberi alany nevében íródik, naplózva.
 * Az élesítést NEM végzi — a panel utána a `lathatovaAction`-t hívja.
 */
export async function menuKivetelAction(page: string): Promise<MentesValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const v = await menuKivetelRogzit(f, { page, indok: 'kampany' });
    if (v.ok) frissitStudiot();
    return v;
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/** ⚠ A ROMBOLÓ MŰVELET. A megerősítést a FELÜLET kéri — itt már a döntés utáni ág van. */
export async function visszavonAction(page: string, locale: Locale): Promise<MentesValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const v = await visszavonLapot(f, { page });
    if (v.ok) frissitLapot(page, routing.locales, true);
    return v;
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/** A Közzététel dialógusának változáslistája (`page-draft-layer` D7). */
export async function valtozasokAction(page: string): Promise<ValtozasValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    return await lapValtozasai(f, { page });
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * KÖZZÉTÉTEL — a draft előléptetése. Siker után MINDEN írt nyelv útja frissül (D8), és a
 * tagság is: egy új lap első közzététele a sitemapbe kerül.
 */
export async function kozzeteszDraftAction(
  page: string,
  expectedVersion: ContentVersion,
  /** `publish-override`: the refusals the person overrides (closed list; anything else is dropped). */
  override?: unknown,
): Promise<MentesValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const v = await kozzeteszDraftot(f, { page, expectedVersion, override: overrideList(override) });
    if (v.ok) {
      frissitLapot(page, v.nyelvek ?? routing.locales, true);
      frissitStudiot();
    }
    return v;
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/** ⚠ ELVETÉS — munkát semmisít meg; a megerősítést a FELÜLET kéri. Nyilvános frissítés nincs. */
export async function elvetDraftAction(page: string, expectedVersion: ContentVersion): Promise<MentesValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const v = await elvetDraftot(f, { page, expectedVersion });
    if (v.ok) frissitStudiot();
    return v;
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/** The stored menu and its anchor, for the Menü tab to follow a save made elsewhere. Reads only. */
export async function menuStateAction(): Promise<AjtoValasz<{ verzio: ContentVersion; docs: NavDocs }>> {
  try {
    const subject = await currentSubject();
    if (subject === null) return nincsAlany(await studioUiLang());
    // the head first: a write between the two reads leaves an old anchor, which the next tick or the save's CAS catches
    const verzio = await contentStore().store.head();
    const docs = Object.fromEntries(await Promise.all(NAV_LOCALES.map(async (l) => [l, await readNavDocument(l)] as const))) as NavDocs;
    return { ok: true, verzio, docs };
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * A MENÜ MENTÉSE — `studio-menu-structure` D4. Egy commit mindkét nyelvre, CAS-sal.
 *
 * ⚠ A menü MINDEN lapon ott van (fejléc, lábléc), és a lapok statikusak — ezért siker után az
 * egész fát érvénytelenítjük, nem egy utat.
 */
export async function mentNavAction(docs: NavDocs, expectedVersion: ContentVersion, javaslatbol = false): Promise<MentesValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const v = await mentNavot(f, { docs, expectedVersion, javaslatbol });
    if (v.ok) revalidatePath('/', 'layout');
    return v;
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

// ══════════════════════════════════════════════════════════════════════════
// A LAP-KÉSZLET — `studio-page-create` 2.1, 2.2
// ══════════════════════════════════════════════════════════════════════════
//
// ⚠ A képesség (`content.publish`) a szolgáltatásban dől el, nem itt: a felület a gombot a
// szerepe szerint elrejti, de a döntés a szerveré. A terv SEMMIT nem ír; a végrehajtás a
// szerveren újratervez, és a szerkesztő horgonyával ír (l. `lap-keszlet.ts` fejléc).

type KeszletBemenet = Parameters<typeof keszletTerv>[1];

/** A lap-készlet változása után: a Studio listája, és ha a lap LÁTSZOTT, a nyilvános útja is. */
function frissitKeszletet(lap: string, publikusValtozas: boolean): void {
  frissitStudiot();
  if (publikusValtozas) frissitLapot(lap, routing.locales, true);
}

export async function keszletTervAction(bemenet: KeszletBemenet): Promise<KeszletTervValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    return await keszletTerv(f, bemenet, await studioUiLang());
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

export async function keszletVegrehajtAction(
  bemenet: KeszletBemenet,
  jovahagyas: Jovahagyas,
): Promise<MentesValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const v = await keszletVegrehajt(f, bemenet, jovahagyas, await studioUiLang());
    if (v.ok) {
      // A törlés egy LÁTHATÓ lapot vehet el (sitemap, llms.txt, a lap útja); a létrehozás és a
      // nyelvi változat nem publikált dokumentumot ír — a látogató felé nincs mit frissíteni.
      const lap = bemenet.muvelet === 'letrehozas' ? bemenet.ut : bemenet.lap;
      frissitKeszletet(lap.replace(/^\/+|\/+$/g, ''), bemenet.muvelet === 'torles');
    }
    return v;
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * AZ AJTÓ klónja (`window.itStudio.lapKlonoz`) — egy lépésben, NEM publikált lapot hoz létre.
 * Tulajdonosi döntés 2026-09-25.
 */
export async function klonozAjtonAction(forras: string, ut: string): Promise<MentesValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const v = await klonozAjton(f, { forras, ut });
    if (v.ok) frissitStudiot();
    return v;
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

// A `DestruktivTerv` → `AjtoTerv` leképezés az `ajto-terv.ts`-ben él (`ajtoTervbol`): egy
// `'use server'` fájlból nem exportálható, tehát itt nem is volna tesztelhető (`reachability-notice` 2.2).
const ajtoTerv = ajtoTervbol;

/**
 * AZ AJTÓ NÉGY DESTRUKTÍV MŰVELETE — `studio-destructive-ops` 5.1.
 *
 * ⚠ A FRISSÍTÉS CSAK az `alkalmazva` ágon fut. A `terv` fázis nem írt semmit; egy ott elsütött
 * `revalidatePath` azt a látszatot adná, hogy történt valami — és a következő gyanú az lenne,
 * hogy az első fázis mégis ír.
 */
/**
 * AZ ARCHÍVUM LEGÁRA — `studio-door-1-7` 2.1. Csak olvas: az ajtó `archivum()`-a és a Studio
 * Archívum-listája ebből tudja, mit lehet visszaállítani.
 */
export async function archivumAction(): Promise<AjtoValasz<{ lapok: AjtoArchivaltLap[] }>> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    requireCapability(f.subject, 'content.read');
    // ⚠ A CIKKEK IS (`article-lifecycle` 4.5) — `articles/<szlug>` úttal, ugyanazzal, amivel a
    // `lapVisszaallit` visszaállítja (`celBol`). Egynyelvűek: a nyelvük a dokumentumé, alapból a bérlő cikk-nyelve.
    const cikkek = await listArchivedArticleRows(f.store);
    return { ok: true, lapok: [...(await listArchivedPages(f.store)), ...cikkek] };
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * A CIKK ÉLETCIKLUSA a Studio cikk-nézetének gombjairól — `article-lifecycle` 4.3.
 *
 * ⚠ EMBERI út, ugyanúgy, mint a lap `lathatovaAction`-je: a megerősítést a FELÜLET kérte (a sáv
 * párbeszéde), és a gép-alany terv-azonosító nélkül a végrehajtón (`cikkMuvelet`) akad el. Az
 * archiválás és a visszaállítás NEM ezen megy: az a kétfázisú `destruktivAjtonAction` (a szerver
 * figyelmeztetésével).
 */
export async function cikkMuveletAction(
  fajta: 'kozzetetel' | 'lathatova' | 'visszavonas',
  slug: string,
  /** `scheduled-publish`: the go-live time from the pane; only `lathatova` takes it. */
  idopont?: string,
): Promise<MentesValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const ido = fajta === 'lathatova' && typeof idopont === 'string' ? idopont : undefined;
    const v = await cikkMuvelet(f, { fajta, slug, ...(ido === undefined ? {} : { idopont: ido }) });
    if (v.ok) {
      frissitCikket(slug, ido === undefined);
      frissitStudiot();
    }
    return v;
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/** A cikk draftjának elvetése (Elvetés…) — az élő cikk nem változik, nyilvános út nem frissül. */
export async function cikkElvetAction(slug: string): Promise<MentesValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const v = await cikkDraftElvet(f, { slug });
    if (v.ok) frissitStudiot();
    return v;
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/** A cikk Publikálás… párbeszédének változáslistája. */
export async function cikkValtozasokAction(slug: string): Promise<CikkValtozasValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    requireCapability(f.subject, 'content.read');
    return await cikkValtozasai(f, slug);
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * A MENÜ az ajtón — `site-structure-and-menu` 3.3. Ugyanaz a mag, mint az MCP `edit_menu`-jé
 * (`menuSzerkeszt`), tehát ugyanarra a listára ugyanaz a terv; a válasz a `kovetkezoLepes`-t is viszi.
 */
export async function menuSzerkesztAjtonAction(muveletek: unknown, tervAzonosito?: string): Promise<AjtoMenuValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const e = await menuSzerkeszt(f, { muveletek: muveletek as MenuMuvelet[], ...(tervAzonosito ? { tervAzonosito } : {}) });
    // ⚠ A menü a fejléc és a lábléc része MINDEN lapon, és a sitemap sorrendje is belőle jön — a teljes
    // layout frissül, mint a Menü panel mentésénél (`mentNavAction`).
    if (e.ok && e.fazis === 'alkalmazva' && e.verzio !== null) {
      revalidatePath('/', 'layout');
      frissitStudiot();
    }
    return { ...e, kovetkezoLepes: menuKovetkezoLepes(e, Array.isArray(muveletek) ? menuTervUrl('', muveletek) : undefined, 'hu', Array.isArray(muveletek) ? muveletek : undefined) };
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * The next step for the door's applied answer (`studio-computed-next-step` D5), with links to this Studio's host. The
 * pane's own buttons use these actions too, so `refresh` runs before the step is computed: a computation cut off by the
 * function's time limit must not leave an applied publish unrevalidated.
 */
async function stepReader(store: Parameters<typeof readAttachedStep>[0], refresh: () => void) {
  const origin = feltoltesEredet(Object.fromEntries((await headers()).entries()), SITE_URL);
  return () => {
    refresh();
    return readAttachedStep(store, origin);
  };
}

/** Runs `work` once, whoever asks first: the step reader after the write, or the action after the answer. */
function once(work: () => void): () => void {
  let done = false;
  return () => {
    if (done) return;
    work();
    // only after it succeeded: a throw inside the step reader is swallowed there, and the action tries again
    done = true;
  };
}

export async function destruktivAjtonAction(
  fajta: DestruktivFajta,
  lap: string,
  tervAzonosito?: string,
  /** 1.22.0 (`scheduled-publish`): the go-live time; `destruktivMuvelet` checks it and refuses it on other kinds. */
  opciok?: AjtoIdozites,
): Promise<DestruktivValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const cel = celBol(lap);
    const idopont = typeof opciok?.idopont === 'string' ? opciok.idopont : undefined;
    // ⚠ Az archiválás és a visszavonás egy LÁTHATÓ lapot vehet el, a láthatóvá tétel hozzáad —
    // mindhárom a leltárakat (sitemap, llms.txt) is érinti. A közzététel csak a szöveget cseréli,
    // de a lap útját akkor is újra kell olvastatni.
    // `scheduled-publish` D7: a scheduled item is still 404 now, so the search engines are not pinged; the paths are
    // still revalidated, and the sitemap names the item from its time on.
    const ping = idopont === undefined;
    const refresh = once(() => {
      if (cel.tipus === 'cikk') frissitCikket(cel.ut, ping);
      else frissitLapot(cel.ut, routing.locales, fajta !== 'kozzetetel', ping);
      frissitStudiot();
    });
    const v = await destruktivMuvelet(f, { fajta, cel, ...(idopont === undefined ? {} : { idopont }) }, tervAzonosito, resultLang(aiSurfaceLanguage()), await stepReader(f.store, refresh));
    if (v.fazis === 'terv') return { ok: true, fazis: 'terv', terv: ajtoTerv(v.terv) };
    if (v.fazis === 'elavult') {
      return { ok: true, fazis: 'elavult', terv: ajtoTerv(v.ujTerv), uzenet: v.uzenet };
    }
    if (v.fazis === 'hiba') {
      // ⚠ A nevesített szerver-hibát NEM alakítjuk „alkalmazva"-vá: a hívónak tudnia kell, hogy a
      // megerősítés megvolt, a művelet mégsem futott le (SEO-hiány, jogosultság, ütközés).
      return v.valasz as AjtoHiba;
    }
    refresh();
    return { ok: true, fazis: 'alkalmazva', uzenet: v.uzenet, verzio: v.verzio, nextStepOffer: v.nextStepOffer };
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

// ── `batch-lifecycle-mezomutat` 3.1 — a KÖTEGES életciklus az ajtón (1.13.0) ─────────────────────────
//
// ⚠ UGYANAZ a kétfázisú keret, mint az egylapos `destruktivAjtonAction`-é: terv ⇒ igen ⇒ EGY commit.
// A jog a magban van (`kotegesAlkalmaz`: content.publish + megerősített destruktív).

export async function kotegesAjtonAction(
  fajta: KotegesFajta,
  utak: readonly string[],
  tervAzonosito?: string,
): Promise<AjtoKotegesValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    // Minden érintett lap MINDEN nyelve újraolvasandó; a közzététel kivételével a leltárak is.
    const refresh = once(() => {
      const lapok = utak.map((l) => l.trim().replace(/^\/+|\/+$/g, ''));
      for (const l of lapok) frissitLapot(l, routing.locales, fajta !== 'kozzetetel', false);
      // one IndexNow request for the whole batch, not one per page
      indexNowErtesit(lapok.flatMap((l) => lapUrlok(l, routing.locales)));
      frissitStudiot();
    });
    const v = await kotegesMuvelet(f, { fajta, utak }, tervAzonosito, resultLang(aiSurfaceLanguage()), await stepReader(f.store, refresh));
    if (v.fazis === 'terv') return { ok: true, fazis: 'terv', terv: v.terv };
    if (v.fazis === 'elavult') return { ok: true, fazis: 'elavult', terv: v.ujTerv, uzenet: v.uzenet };
    if (v.fazis === 'hiba') return v.valasz as AjtoHiba;
    refresh();
    return { ok: true, fazis: 'alkalmazva', uzenet: v.uzenet, verzio: v.verzio, nextStepOffer: v.nextStepOffer };
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

// ── `studio-images` D8 — a kép MÉRÉSE az ajtó `kepBeallit`-jéhez (1.14.0) ─────────────────────────────
//
// ⚠ Csak MÉR, nem ír: a kliens a mért képet a szerkesztő tárába teszi, a mentés a szokott `ment()` (és a
// mentés kép-őre, D9). A méretet a BÁJTOK adják, nem a böngésző.

export async function kepMeresAjtonAction(assetUrl: string): Promise<AjtoValasz<{ szelesseg: number; magassag: number }>> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    requireCapability(f.subject, 'content.write');
    const nev = assetNevUrlbol(assetUrl);
    const bajtok = nev === null ? null : await contentStore().assets.read(nev);
    if (bajtok === null) {
      return { ok: false, hiba: 'rossz_argumentum', uzenet: resolveCopy('studio.actions.badImageUrl', {}, await studioUiLang()) };
    }
    const meret = kepMeret(bajtok);
    if (meret === null) return { ok: false, hiba: 'rossz_argumentum', uzenet: resolveCopy('studio.actions.unknownImageSize', {}, await studioUiLang()) };
    return { ok: true, ...meret };
  } catch (err) {
    if (err instanceof MissingCapabilityError) return { ok: false, hiba: 'nincs_jogosultsag', uzenet: err.message };
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

// ── `page-read-create` 5.2 — a lap-készlet közös magjai az ajtón (1.12.0) ─────────────────────────
//
// ⚠ UGYANAZOK a magok, mint a Studio MCP `get_page_layout` / `create_page` / `create_language_variant` /
// `create_page_template`-jéé (`lap-mcp.test.ts` méri). A jog a magban van (content.read / content.publish).

const hibaUzenet = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function lapSzerkezetAjtonAction(ut: string, nyelv?: string): Promise<AjtoLapSzerkezetValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    if (!can(f.subject, 'content.read')) return { ok: false, hiba: 'nincs_jogosultsag', uzenet: resolveCopy('studio.actions.contentReadNeeded', {}, f.lang) };
    const r = await lapSzerkezetOlvas(f.store, { ut, ...(nyelv === undefined ? {} : { nyelv }) });
    if (!r.ok) return { ok: false, hiba: r.error === 'ismeretlen_nyelv' ? 'rossz_argumentum' : 'ervenytelen_ut', uzenet: `${r.message} ${r.nextStep}` };
    return ajtoLapSzerkezet(r.lap);
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: hibaUzenet(err) };
  }
}

export async function lapLetrehozAjtonAction(forras: string, ujUt: string, opciok: AjtoLapLetrehozOpciok): Promise<AjtoLapLetrehozValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const e = await letrehozLapot(f, ajtoOpciokbol(forras, ujUt, opciok));
    if (!e.ok) return e;
    frissitStudiot();
    const menuLepes = e.menu?.ok && e.menu.fazis === 'terv' ? resolveCopy('studio.actions.menuPlanPrefix', { kovetkezoLepes: e.menu.kovetkezoLepes }, f.lang) : '';
    return { ...e, studioUrl: `?lap=${e.ut}`, kovetkezoLepes: letrehozasKovetkezoLepes(e) + menuLepes };
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: hibaUzenet(err) };
  }
}

export async function nyelviValtozatAjtonAction(
  utak: readonly string[],
  nyelvek: readonly string[],
  tervAzonosito?: string,
): Promise<AjtoNyelviValtozatValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const e = await nyelviValtozat(f, { utak, nyelvek, ...(tervAzonosito ? { tervAzonosito } : {}) });
    if (e.ok && e.fazis === 'alkalmazva') frissitStudiot();
    return { ...e, kovetkezoLepes: nyelviValtozatKovetkezoLepes(e) };
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: hibaUzenet(err) };
  }
}

// ── `studio-ui-gaps` D1 — the page history and the site snapshots in the pane ─────────────────────
//
// ⚠ The SAME functions the MCP tools call (`mcp-register/history.ts`), through the same gate: no second write path and
// no new capability. The reads check `content.read` here because `page-history.ts` has no check of its own (the tool
// runner does it); the writes keep the functions' own checks and audit. The answers carry the tools' refusal shape
// (`{ ok: false, error, message }`); a thrown error becomes a sentence, never a thrown action.

type HistoryFailure = { ok: false; error: ApiHibaKod; message: string };

const historyRefusal = (h: AjtoHiba): HistoryFailure => ({ ok: false, error: h.hiba, message: h.uzenet });

async function historyFailure(err: unknown): Promise<HistoryFailure> {
  const sentence = storeErrorSentence(err, await studioUiLang());
  return { ok: false, error: 'mentes_sikertelen', message: sentence ?? hibaUzenet(err) };
}

const isVersionKind = (v: unknown): v is PageVersionKind => v === 'draft' || v === 'published';

export async function pageHistoryAction(path: string, locale: string, page?: number): Promise<PageHistoryAnswer> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return historyRefusal(f);
    const refused = historyReadRefusal(f.subject, f.lang, 'history');
    if (refused !== null) return refused;
    const r = await listPageVersions(f.store, { path, locale, ...(page === undefined ? {} : { page }) }, f.lang);
    if (!r.ok) return r;
    const details = await versionDetails(f.store, { path: r.path, locale: r.locale }, r.versions);
    const authors = details.map((d) => d.author);
    const ids = authors.flatMap((a) => (a.kind === 'known' ? [a.editorId] : []));
    // The names only decorate the rows: an editor list that cannot be read leaves them "not recorded", never a failed list.
    const names = await editorDisplayNames(createEditorStore(f.store), ids).catch(() => new Map<string, string>());
    return {
      ok: true,
      path: r.path,
      locale: r.locale,
      page: r.page,
      limit: r.limit,
      more: r.more,
      today: r.today,
      // only `authorName` and the visibility leave the server per row: no editor id, no e-mail
      versions: r.versions.map((v, i) => {
        const a = authors[i];
        return { ...v, authorName: a?.kind === 'known' ? (names.get(a.editorId) ?? null) : null, visibility: details[i]?.visibility ?? null };
      }),
    };
  } catch (err) {
    return historyFailure(err);
  }
}

export async function pageVersionDiffAction(path: string, locale: string, oid: string, kind: PageVersionKind): Promise<PageVersionDiffAnswer> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return historyRefusal(f);
    const refused = historyReadRefusal(f.subject, f.lang, 'history');
    if (refused !== null) return refused;
    if (!isVersionKind(kind) || typeof oid !== 'string') return { ok: false, error: 'bad_request', message: resolveCopy('mcp.pageHistory.badOid', {}, f.lang) };
    const r = await pageVersionDiff(f.store, { path, locale, oid, kind }, f.lang);
    return r.ok ? { ok: true, today: r.today, changes: r.changes } : r;
  } catch (err) {
    return historyFailure(err);
  }
}

export async function restorePageVersionAction(path: string, locale: string, oid: string, kind: PageVersionKind): Promise<PageRestoreAnswer> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return historyRefusal(f);
    if (!isVersionKind(kind) || typeof oid !== 'string') return { ok: false, error: 'bad_request', message: resolveCopy('mcp.pageHistory.badOid', {}, f.lang) };
    // the draft only, through the draft save: its own capability check, audit and validation (`restorePageVersion`).
    // The whole of `f`: without `assets` the save's image guard refuses every page that carries an image.
    const r = await restorePageVersion(f, { path, locale, oid, kind });
    if (r.ok) frissitStudiot();
    return r.ok ? { ok: true, message: r.message } : r;
  } catch (err) {
    return historyFailure(err);
  }
}

export async function listSiteSnapshotsAction(page?: number) {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return historyRefusal(f);
    const refused = historyReadRefusal(f.subject, f.lang, 'snapshot');
    if (refused !== null) return refused;
    return await listSiteSnapshots(f.store, { ...(page === undefined ? {} : { page }) }, f.lang);
  } catch (err) {
    return historyFailure(err);
  }
}

export async function createSiteSnapshotAction(name: string) {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return historyRefusal(f);
    return await createSiteSnapshot({ store: f.store, subject: f.subject, audit: f.audit, lang: f.lang }, { name: typeof name === 'string' ? name : '' });
  } catch (err) {
    return historyFailure(err);
  }
}

export async function restoreSiteSnapshotAction(id: string, planId?: string): Promise<SiteRestoreAnswer> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return historyRefusal(f);
    const r = await restoreSiteSnapshot(
      { store: f.store, subject: f.subject, audit: f.audit, lang: f.lang },
      { id: typeof id === 'string' ? id : '', ...(typeof planId === 'string' && planId !== '' ? { planId } : {}) },
    );
    if (r.ok && r.phase === 'applied') {
      frissitStudiot();
      // the menu, the frame and the pages can all change at once
      revalidatePath('/', 'layout');
    }
    return r;
  } catch (err) {
    return historyFailure(err);
  }
}

export async function sablonLetrehozAjtonAction(
  forras: string,
  ujUt: string,
  sablon: string,
  opciok: AjtoSablonOpciok,
): Promise<AjtoSablonValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const e = await generaljSablont(f, { forrasUt: forras, ujUt, sablon, ...opciok });
    if (e.ok) frissitStudiot();
    return { ...e, kovetkezoLepes: String(createPageTemplateValasz(e).nextStep) };
  } catch (err) {
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: hibaUzenet(err) };
  }
}

// ══════════════════════════════════════════════════════════════════════════
// ÉLESÍTÉS — `first-run-in-desktop` 4.3, design D3// ══════════════════════════════════════════════════════════════════════════
//
// The person's click on the „Indulás" tab. The checks run again on the server; the write reaches the public
// deployment through the content repo's push webhook (oldal.json → revalidate everything there). Here only the
// Studio's own tree is refreshed.

export async function elesitAction(
  /** `golive-waits-for-draft`: the waiting drafts the person ticked the site goes live without. */
  withoutDrafts?: readonly string[],
): Promise<ElesitesValasz | AjtoHiba | { ok: false; hiba: 'nincs_jogosultsag' | 'mentes_sikertelen'; uzenet: string }> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const v = await elesit({ ...f, lang: await studioUiLang() }, { ...(await goLiveOptions()), ...(Array.isArray(withoutDrafts) ? { withoutDrafts: withoutDrafts.map(String) } : {}) });
    if (v.ok) revalidatePath('/', 'layout');
    return v;
  } catch (err) {
    if (err instanceof MissingCapabilityError) return { ok: false, hiba: 'nincs_jogosultsag', uzenet: err.message };
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

// ── CÉGADATOK — `first-run-in-desktop` 3.3: the person's own save, on a live site too (content.publish then). ──
// `ceg-javaslat` D4–D5: `javaslatId` is the proposal the form showed; the save removes it in the same commit. The core
// honours the save only for a human-origin subject, which this path's session cookie gives.

export async function cegMentesAction(
  keres: CegKeres,
  openedVersion: string,
  javaslatId?: string,
): Promise<CegEredmeny | AjtoHiba | { ok: false; hiba: 'nincs_jogosultsag' | 'mentes_sikertelen'; uzenet: string }> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    // the Studio link is not needed on this path (the person is already in the Studio)
    const v = await cegBeallit({ store: f.store, subject: f.subject, lang: f.lang }, keres, '', {
      szemelyMenti: true,
      // a caller that sends none (a tab opened before this release) reads as stale
      openedVersion: String(openedVersion),
      ...(typeof javaslatId === 'string' ? { javaslatId } : {}),
    });
    if (v.ok && v.irva) revalidatePath('/', 'layout');
    else if (v.ok && v.javaslatTorolve) revalidatePath('/studio');
    return v;
  } catch (err) {
    if (err instanceof MissingCapabilityError) return { ok: false, hiba: 'nincs_jogosultsag', uzenet: err.message };
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

/** `ceg-javaslat` D5: the person's „Javaslat elvetése". The proposal is the Studio's only, so only the Studio refreshes. */
export async function cegJavaslatElvetAction(
  id: string,
): Promise<CegJavaslatElvetEredmeny | AjtoHiba | { ok: false; hiba: 'nincs_jogosultsag' | 'mentes_sikertelen'; uzenet: string }> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return f;
    const v = await cegJavaslatElvet({ store: f.store, subject: f.subject, lang: f.lang }, String(id));
    if (v.ok && v.torolve) revalidatePath('/studio');
    return v;
  } catch (err) {
    if (err instanceof MissingCapabilityError) return { ok: false, hiba: 'nincs_jogosultsag', uzenet: err.message };
    return { ok: false, hiba: 'mentes_sikertelen', uzenet: err instanceof Error ? err.message : String(err) };
  }
}

// ── KERET — `design-import-complete` 2.3: the site frame's draft save and the person's publish. ──

type KeretActionValasz = KeretValasz | AjtoHiba;

export async function keretMentesAction(input: { locale: string; ut: string; ertek: unknown; expectedVersion: ContentVersion }): Promise<KeretActionValasz> {
  const f = await fuggosegek();
  if (alanyHiba(f)) return f;
  if (!(routing.locales as readonly string[]).includes(input.locale)) return { ok: false, hiba: 'rossz_argumentum', uzenet: resolveCopy('studio.actions.unknownLocale', {}, f.lang) };
  const v = await keretMezoMentes(f, input);
  // the draft is not public: only the Studio's own tree needs the new state
  if (v.ok && v.irva) revalidatePath('/studio');
  return v;
}

export async function keretKozzetetelAction(input: { expectedVersion: ContentVersion }): Promise<KeretActionValasz> {
  const f = await fuggosegek();
  if (alanyHiba(f)) return f;
  const v = await keretKozzetesz(f, { nyelvek: routing.locales, expectedVersion: input.expectedVersion });
  // the frame is on every page (bar, footer, contact section)
  if (v.ok) revalidatePath('/', 'layout');
  return v;
}

export async function keretElvetAction(input: { expectedVersion: ContentVersion }): Promise<KeretActionValasz> {
  const f = await fuggosegek();
  if (alanyHiba(f)) return f;
  const v = await discardFrameDraft(f, { locales: routing.locales, expectedVersion: input.expectedVersion });
  if (v.ok && v.irva) revalidatePath('/studio');
  return v;
}


// ── KÖZÖSSÉGI — `social-drafts` D4, D7: the person's plan, approval and discard of a social post draft. ──
//
// The approval's gate is the publish right (`content.publish`), checked in the core (`jovahagySocialPoszt`); since the
// owner's decision on machine-applied approvals the agent may apply an approval too, after the person's explicit yes in the chat. This path's subject comes from the
// session cookie (`currentSubject` ⇒ `human`). The plan id is re-checked against the stored post inside the core; a
// changed post answers `terv_elavult` with the fresh plan. Nothing here posts: the approved text is copied and the
// image downloaded by the person.
// ⚠⚠ `kozossegi-kezi-ut` D1, D2: „Vissza piszkozatba” and „Átírást kérek” exist ONLY here. The agent holds
// `content.publish` too, so what keeps them the person's is that the MCP route never imports them (a unit test pins it).

export type SocialActionValasz =
  | { ok: true; fazis: 'terv' | 'alkalmazva' | 'elvetve' | 'kikuldve' | 'piszkozat' | 'masolva' | 'jovahagyva'; nezet: SocialPosztNezet | null }
  | { ok: false; kod: string; uzenet: string; terv: SocialPosztNezet | null };

function socialFuggosegek(f: MentesFuggosegek, lang?: CopyLang) {
  return { store: f.store, subject: f.subject, audit: f.audit, ...(f.assets ? { assets: f.assets } : {}), siteUrl: SITE_URL, nyelvek: routing.locales, ...(lang ? { lang } : {}) };
}

function socialKi(v: SocialJovahagyas): SocialActionValasz {
  if (!v.ok) return { ok: false, kod: v.error, uzenet: v.message, terv: v.terv ?? null };
  const { ok: _ok, fazis, ...nezet } = v;
  return { ok: true, fazis, nezet: nezet as SocialPosztNezet };
}

async function socialFut(fn: (f: MentesFuggosegek) => Promise<SocialActionValasz>): Promise<SocialActionValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return { ok: false, kod: f.hiba, uzenet: f.uzenet, terv: null };
    return await fn(f);
  } catch (err) {
    console.error(`[social-poszt] studio action failed: ${err instanceof Error ? err.name : 'unknown'}`);
    return { ok: false, kod: 'mentes_sikertelen', uzenet: resolveCopy('studio.actions.socialFailedRetry', {}, await studioUiLang()), terv: null };
  }
}

/** Phase 1 in the Studio: the fresh plan (what goes out, what blocks it). Writes nothing. */
export async function socialTervAction(id: string): Promise<SocialActionValasz> {
  return socialFut(async (f) => socialKi(await jovahagySocialPoszt(socialFuggosegek(f, await studioUiLang()), { id }, '')));
}

/** Phase 2 in the Studio: the person's „Megerősítem" with the plan id they were shown. */
export async function jovahagySocialPosztAction(id: string, tervAzonosito: string): Promise<SocialActionValasz> {
  if (typeof tervAzonosito !== 'string' || tervAzonosito === '') {
    return { ok: false, kod: 'rossz_argumentum', uzenet: resolveCopy('studio.actions.approvePlanFirst', {}, await studioUiLang()), terv: null };
  }
  return socialFut(async (f) => {
    const v = socialKi(await jovahagySocialPoszt(socialFuggosegek(f, await studioUiLang()), { id, tervAzonosito }, ''));
    if (v.ok) revalidatePath('/studio');
    return v;
  });
}

/** The person's „Kitettem" — they put the approved post out by hand; the link is optional. */
export async function kitettemSocialPosztAction(id: string, permalink: string): Promise<SocialActionValasz> {
  if (typeof id !== 'string' || typeof permalink !== 'string') {
    return { ok: false, kod: 'rossz_argumentum', uzenet: resolveCopy('studio.actions.requestIncomplete', {}, await studioUiLang()), terv: null };
  }
  return socialFut(async (f) => {
    const platform = id.split('-')[0] ?? '';
    const v = await kikuldesRogzit(socialFuggosegek(f, await studioUiLang()), { id, platform, kezi: true, permalink: permalink === '' ? null : permalink });
    if (!v.ok) return { ok: false, kod: v.error, uzenet: `${v.message} ${v.nextStep}`, terv: null };
    revalidatePath('/studio');
    return { ok: true, fazis: 'kikuldve', nezet: null };
  });
}

export async function elvetSocialPosztAction(id: string): Promise<SocialActionValasz> {
  return socialFut(async (f) => {
    const v = await elvetSocialPoszt(socialFuggosegek(f, await studioUiLang()), id);
    if (!v.ok) return { ok: false, kod: v.error, uzenet: v.message, terv: null };
    revalidatePath('/studio');
    return { ok: true, fazis: 'elvetve', nezet: null };
  });
}

/** `kozossegi-kezi-ut` D1: the person's „Vissza piszkozatba” on an approved post. */
export async function visszaPiszkozatbaSocialPosztAction(id: string): Promise<SocialActionValasz> {
  if (typeof id !== 'string') return { ok: false, kod: 'rossz_argumentum', uzenet: resolveCopy('studio.actions.requestIncomplete', {}, await studioUiLang()), terv: null };
  return socialFut(async (f) => {
    const v = await visszaPiszkozatbaSocialPoszt(socialFuggosegek(f, await studioUiLang()), id);
    if (!v.ok) return { ok: false, kod: v.error, uzenet: v.message, terv: null };
    revalidatePath('/studio');
    return { ok: true, fazis: 'piszkozat', nezet: null };
  });
}

/** `meta-kapu` 4.4: an admin's „Kiküldés visszavonása” on a post recorded as sent (the store checks admin and human). */
export async function kikuldesVisszavonSocialPosztAction(id: string): Promise<SocialActionValasz> {
  if (typeof id !== 'string') return { ok: false, kod: 'rossz_argumentum', uzenet: resolveCopy('studio.actions.requestIncomplete', {}, await studioUiLang()), terv: null };
  return socialFut(async (f) => {
    const v = await kikuldesVisszavonSocialPoszt(socialFuggosegek(f, await studioUiLang()), id);
    if (!v.ok) return { ok: false, kod: v.error, uzenet: v.message, terv: null };
    revalidatePath('/studio');
    return { ok: true, fazis: 'jovahagyva', nezet: null };
  });
}

/** `kozossegi-kezi-ut` D2: the person's „Átírást kérek” with a short note for the agent. */
export async function atirasKerSocialPosztAction(id: string, szoveg: string): Promise<SocialActionValasz> {
  if (typeof id !== 'string' || typeof szoveg !== 'string') {
    return { ok: false, kod: 'rossz_argumentum', uzenet: resolveCopy('studio.actions.requestIncomplete', {}, await studioUiLang()), terv: null };
  }
  return socialFut(async (f) => {
    const v = await atirasKerSocialPoszt(socialFuggosegek(f, await studioUiLang()), id, szoveg);
    if (!v.ok) return { ok: false, kod: v.error, uzenet: v.message, terv: null };
    revalidatePath('/studio');
    return { ok: true, fazis: 'piszkozat', nezet: null };
  });
}

/** `kozossegi-kezi-ut` D4: the person's „Másolat új piszkozatként”. */
export async function masolSocialPosztAction(id: string): Promise<SocialActionValasz> {
  if (typeof id !== 'string') return { ok: false, kod: 'rossz_argumentum', uzenet: resolveCopy('studio.actions.requestIncomplete', {}, await studioUiLang()), terv: null };
  return socialFut(async (f) => {
    const v = await masolSocialPoszt(socialFuggosegek(f, await studioUiLang()), id);
    if (!v.ok) return { ok: false, kod: v.error, uzenet: v.message, terv: null };
    revalidatePath('/studio');
    const { ok: _ok, forras: _forras, kimaradt: _kimaradt, ...nezet } = v;
    return { ok: true, fazis: 'masolva', nezet: nezet as SocialPosztNezet };
  });
}

// ── KINÉZET — `design-onallo` D7, D9: the person's go-live request of a design job's preview. ──
//
// ⚠⚠ The gate is the request's ORIGIN, decided in the core (`designElesitesKeres`): this path's subject comes from the
// session cookie (human); the MCP route's from a bearer (machine), which never gets past the plan. Nothing here goes
// live by itself: the request marks the job, and the provisioner's worker runs the go-live.

export type KinezetActionValasz =
  | { ok: true; fazis: 'terv'; terv: ElesitesTerv }
  | { ok: true; fazis: 'kerve' }
  | { ok: false; kod: string; uzenet: string; terv: ElesitesTerv | null };

async function kinezetFut(fn: (f: MentesFuggosegek) => Promise<KinezetActionValasz>): Promise<KinezetActionValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return { ok: false, kod: f.hiba, uzenet: f.uzenet, terv: null };
    return await fn(f);
  } catch (err) {
    console.error(`[design-munka] studio action failed: ${err instanceof Error ? err.name : 'unknown'}`);
    return { ok: false, kod: 'mentes_sikertelen', uzenet: resolveCopy('studio.actions.nothingChangedRetry', {}, await studioUiLang()), terv: null };
  }
}

/** Phase 1 in the Studio: the fresh plan of the job's go-live. Writes nothing. */
export async function kinezetTervAction(id: string): Promise<KinezetActionValasz> {
  return kinezetFut(async (f) => {
    const v = await designElesitesKeres({ store: f.store, subject: f.subject, audit: f.audit }, { id }, '');
    if (!v.ok) return { ok: false, kod: v.error, uzenet: v.message, terv: v.terv ?? null };
    return v.fazis === 'terv' ? { ok: true, fazis: 'terv', terv: v.terv } : { ok: true, fazis: 'kerve' };
  });
}

/** Phase 2 in the Studio: the person's „Megerősítem" with the plan id they were shown. */
export async function kinezetElesitesAction(id: string, tervAzonosito: string): Promise<KinezetActionValasz> {
  if (typeof tervAzonosito !== 'string' || tervAzonosito === '') {
    return { ok: false, kod: 'rossz_argumentum', uzenet: resolveCopy('studio.actions.confirmPlanFirst', {}, await studioUiLang()), terv: null };
  }
  return kinezetFut(async (f) => {
    const v = await designElesitesKeres({ store: f.store, subject: f.subject, audit: f.audit }, { id, tervAzonosito }, '');
    if (!v.ok) return { ok: false, kod: v.error, uzenet: v.message, terv: v.terv ?? null };
    revalidatePath('/studio');
    return v.fazis === 'kerve' ? { ok: true, fazis: 'kerve' } : { ok: true, fazis: 'terv', terv: v.terv };
  });
}

// ── KINÉZET, the discard — `design-preview-discard` D2, D6: the person drops the design waiting on the preview. The same
// origin gate in the core (`designElvetesKeres`); the request only marks the job, and the worker resets `dev`.

export type AppearanceDiscardAnswer =
  | { ok: true; fazis: 'terv'; terv: ElvetesTerv }
  | { ok: true; fazis: 'kerve' }
  | { ok: false; kod: string; uzenet: string; terv: ElvetesTerv | null };

async function runAppearanceDiscard(fn: (f: MentesFuggosegek) => Promise<AppearanceDiscardAnswer>): Promise<AppearanceDiscardAnswer> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return { ok: false, kod: f.hiba, uzenet: f.uzenet, terv: null };
    return await fn(f);
  } catch (err) {
    console.error(`[design-munka] studio discard action failed: ${err instanceof Error ? err.name : 'unknown'}`);
    return { ok: false, kod: 'mentes_sikertelen', uzenet: resolveCopy('studio.actions.nothingChangedRetry', {}, await studioUiLang()), terv: null };
  }
}

/** Phase 1 in the Studio: the fresh plan of the job's discard. Writes nothing. */
export async function kinezetElvetesTervAction(id: string): Promise<AppearanceDiscardAnswer> {
  return runAppearanceDiscard(async (f) => {
    const v = await designElvetesKeres({ store: f.store, subject: f.subject, audit: f.audit }, { id }, '');
    if (!v.ok) return { ok: false, kod: v.error, uzenet: v.message, terv: v.elvetesTerv ?? null };
    return v.fazis === 'terv' ? { ok: true, fazis: 'terv', terv: v.terv } : { ok: true, fazis: 'kerve' };
  });
}

/** Phase 2 in the Studio: the person's „Igen, elvetem" with the plan id they were shown. */
export async function kinezetElvetesAction(id: string, tervAzonosito: string): Promise<AppearanceDiscardAnswer> {
  if (typeof tervAzonosito !== 'string' || tervAzonosito === '') {
    return { ok: false, kod: 'rossz_argumentum', uzenet: resolveCopy('studio.actions.confirmPlanFirst', {}, await studioUiLang()), terv: null };
  }
  return runAppearanceDiscard(async (f) => {
    const v = await designElvetesKeres({ store: f.store, subject: f.subject, audit: f.audit }, { id, tervAzonosito }, '');
    if (!v.ok) return { ok: false, kod: v.error, uzenet: v.message, terv: v.elvetesTerv ?? null };
    revalidatePath('/studio');
    return v.fazis === 'kerve' ? { ok: true, fazis: 'kerve' } : { ok: true, fazis: 'terv', terv: v.terv };
  });
}

// ── MÁRKA — `marka-keszlet` D8: the person's go-live request of the brand kit's preview. ──
//
// ⚠⚠ The gate is the request's ORIGIN, decided in the core (`markaElesitesKeres`): this path's subject comes from the
// session cookie (human); the MCP route's from a bearer (machine). The request only marks the record; the provisioner's
// worker runs the go-live.

export type MarkaActionValasz =
  | { ok: true; fazis: 'terv'; terv: MarkaElesitesTerv }
  | { ok: true; fazis: 'kerve' }
  | { ok: false; kod: string; uzenet: string; terv: MarkaElesitesTerv | null };

async function markaFut(fn: (f: MentesFuggosegek) => Promise<MarkaActionValasz>): Promise<MarkaActionValasz> {
  try {
    const f = await fuggosegek();
    if (alanyHiba(f)) return { ok: false, kod: f.hiba, uzenet: f.uzenet, terv: null };
    return await fn(f);
  } catch (err) {
    console.error(`[marka] studio action failed: ${err instanceof Error ? err.name : 'unknown'}`);
    return { ok: false, kod: 'mentes_sikertelen', uzenet: resolveCopy('studio.actions.nothingChangedRetry', {}, await studioUiLang()), terv: null };
  }
}

/** Phase 1 in the Studio: the fresh plan of the brand's go-live. Writes nothing. */
export async function markaTervAction(): Promise<MarkaActionValasz> {
  return markaFut(async (f) => {
    const v = await markaElesitesKeres({ store: f.store, subject: f.subject, audit: f.audit }, {}, '');
    if (!v.ok) return { ok: false, kod: v.error, uzenet: `${v.message} ${v.nextStep}`, terv: v.terv ?? null };
    return v.fazis === 'terv' ? { ok: true, fazis: 'terv', terv: v.terv } : { ok: true, fazis: 'kerve' };
  });
}

/** Phase 2 in the Studio: the person's „Megerősítem" with the plan id they were shown. */
export async function markaElesitesAction(tervAzonosito: string): Promise<MarkaActionValasz> {
  if (typeof tervAzonosito !== 'string' || tervAzonosito === '') {
    return { ok: false, kod: 'rossz_argumentum', uzenet: resolveCopy('studio.actions.confirmPlanFirst', {}, await studioUiLang()), terv: null };
  }
  return markaFut(async (f) => {
    const v = await markaElesitesKeres({ store: f.store, subject: f.subject, audit: f.audit }, { tervAzonosito }, '');
    if (!v.ok) return { ok: false, kod: v.error, uzenet: `${v.message} ${v.nextStep}`, terv: v.terv ?? null };
    revalidatePath('/studio');
    return v.fazis === 'kerve' ? { ok: true, fazis: 'kerve' } : { ok: true, fazis: 'terv', terv: v.terv };
  });
}

// ── MÉRÉS — `port-integrations` D6, D8: the person's plan and apply of the site's measurement (GA4). ──
//
// The same core as the MCP's `set_integration` (`integrationChange`): the plan writes nothing, the apply needs the plan's
// id and `content.publish`, a stale plan answers with a new one. The setting is live on apply; GA sits in the root
// layout, so the whole tree is revalidated (the store's push webhook does the same on a hosted store).

export async function integrationPlanAction(input: { module: string; on?: boolean; settings?: Record<string, string | null> }): Promise<IntegrationChangeResult | AjtoHiba> {
  const f = await fuggosegek();
  if (alanyHiba(f)) return f;
  return integrationChange({ store: f.store, subject: f.subject, audit: f.audit, privacyNoticePublished, tenant: tenantDefaults, env: process.env }, { module: input.module, on: input.on, settings: input.settings });
}

export async function integrationApplyAction(
  input: { module: string; on?: boolean; settings?: Record<string, string | null> },
  tervAzonosito: string,
): Promise<IntegrationChangeResult | AjtoHiba> {
  const f = await fuggosegek();
  if (alanyHiba(f)) return f;
  const v = await integrationChange(
    { store: f.store, subject: f.subject, audit: f.audit, privacyNoticePublished, tenant: tenantDefaults, env: process.env },
    { module: input.module, on: input.on, settings: input.settings, tervAzonosito },
  );
  if (v.ok && v.fazis === 'alkalmazva' && v.irva) revalidatePath('/', 'layout');
  return v;
}

// ── EDITORS — `invite-colleague` D2–D4: a signed-in human admin invites, re-issues and revokes. The core
// (`colleague-invite.ts`) checks the human origin and `editors.manage`; the link is returned once, to this pane only.

async function inviteDeps(): Promise<InviteDeps | AjtoHiba> {
  const f = await fuggosegek();
  if (alanyHiba(f)) return f;
  const h = await headers();
  const origin = linkOrigin({
    configured: process.env.STUDIO_PUBLIC_ORIGIN,
    requestHost: h.get('x-forwarded-host') ?? h.get('host'),
    ownHosts: sajatHostok(),
    siteUrl: SITE_URL,
    allowLoopback: process.env.NODE_ENV !== 'production',
  });
  // `invitation-step-up` D2: the signed-in admin's own password, throttled with the login throttle's limits. Built only
  // when a link is asked for, so a throttle-config typo cannot stop a revoke (security review).
  const editor = f.subject.editor;
  const stepUp: StepUp = (password) =>
    stepUpFor({ editorId: editor.id, passwordHash: editor.passwordHash, throttle: stepUpThrottle(parseThrottleConfig(process.env.STUDIO_LOGIN_THROTTLE)) })(password);
  return { editors: createEditorStore(f.store), subject: f.subject, audit: f.audit, origin, stepUp };
}

export async function inviteColleagueAction(input: { displayName: string; email: string; role: string; password: string }): Promise<InviteSuccess | InviteFailure | AjtoHiba> {
  const d = await inviteDeps();
  if ('ok' in d) return d;
  const r = await inviteColleague(d, input);
  if (r.ok) frissitStudiot();
  return r;
}

export async function reissueInvitationAction(editorId: string, password: string): Promise<InviteSuccess | InviteFailure | AjtoHiba> {
  const d = await inviteDeps();
  if ('ok' in d) return d;
  const r = await reissueInvitation(d, { editorId, password });
  if (r.ok) frissitStudiot();
  return r;
}

export async function revokeColleagueAction(editorId: string): Promise<Awaited<ReturnType<typeof revokeColleague>> | AjtoHiba> {
  const d = await inviteDeps();
  if ('ok' in d) return d;
  const r = await revokeColleague(d, { editorId });
  if (r.ok) frissitStudiot();
  return r;
}

/**
 * `studio-auto-connect` D4: the admin's row in the editors section turns auto-connect on or off and sets the trusted
 * Claude issuers. The pane is a signed-in HUMAN admin's (the page shows it to no one else), and the core checks
 * `editors.manage` again. The refusal's `error` code is mapped to the catalogue by the panel, never echoed text.
 */
export async function setAutoConnectAction(input: { enabled?: boolean; issuers?: string[] }): Promise<SetAutoConnectResult | AjtoHiba> {
  const f = await fuggosegek();
  if (alanyHiba(f)) return f;
  if (f.subject.origin !== 'human') return { ok: false, error: 'not_allowed', message: '' };
  const r = await setAutoConnect({ store: f.store, subject: f.subject }, { ...(input.enabled === undefined ? {} : { enabled: input.enabled }), ...(input.issuers === undefined ? {} : { issuers: input.issuers }) });
  if (r.ok) frissitStudiot();
  return r;
}
