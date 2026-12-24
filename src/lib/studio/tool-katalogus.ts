/**
 * A TOOL-KATALÓGUS — EGYETLEN forrás a read/write besorolásra és az annotációkra.
 * `studio-mcp-surface` 2.1–2.4.
 *
 * ## Miért van ez a modul — a referencián MÉRT sodródás
 *
 * A referencián ugyanazt a tényt NÉGY hely mondta meg, és egyik sem ellenőrizte a másikat:
 * egy `READ_ONLY_TOOLS` halmaz a route-on, két egymásnak ellentmondó darabszám-komment,
 * a csatlakozó-lap kézzel írt listája, és két tudástár-lap. A sodródás elő is állt: a
 * halmazból KETTŐ kimaradt, pedig csak olvasnak — a napló tehát ÍRÓKÉNT rögzítette őket.
 *
 * Innentől egy hely dönt, és három dolog SZÁRMAZIK belőle:
 *   (a) mi naplózódik (`readOnlyNames`),
 *   (b) az MCP `annotations` blokk minden regisztráción,
 *   (c) az ember-olvasható leltár a csatlakozó-lapon.
 *
 * ## ⚠⚠ AMIBEN ELTÉRÜNK A REFERENCIÁTÓL: itt a két mező NEM sodródhat szét
 *
 * A referencián a `readOnly` és az `annotations.readOnlyHint` KÜLÖN mező, egymás mellé írva
 * — tehát elvileg ellentmondhatnak. Épp az a hiba-család, ami ezt a modult kiváltotta.
 *
 * Nálunk a `sor()` az EGYETLEN építő, és a `readOnly` az annotációból SZÁRMAZIK. Nincs mit
 * szinkronban tartani: a kettő ugyanaz a bit. Ez a 2.4 szerkezeti megfelelője — „ami
 * audit-sort ír, az NEM `readOnlyHint: true`" — nem fegyelem, hanem típus.
 *
 * ## ⚠ AMIT EZ NEM BIZONYÍT
 *
 * A katalógus FORMÁT kényszerít, nem igazságot: attól, hogy egy sor olvasónak vallja magát,
 * a handler még írhat. A `check:mcp-leltar` a REGISZTRÁCIÓKAT veti össze a katalógussal, név
 * szerint — a „valóban csak olvas-e" kérdésre az sem felel. Arra a kód-átnézés és a
 * napló-mérés való.
 *
 * ⚠ ÉS AZ ANNOTÁCIÓ HINT, NEM HATÁR. Az MCP-spec kimondja, hogy nem garantáltan hű a tool
 * viselkedéséhez, és a kliensnek megbízhatatlanként kell kezelnie. A valódi garancia
 * szerver-oldali: a `requireStudioGate`, a képesség-tábla, és hogy publikáló tool NEM
 * LÉTEZIK (4.1).
 */

import { resolveCopy, type CopyLang, type CopyVars } from '../copy-resolver.ts';
import { descriptionLangs, type AiSurfaceLanguage } from './ai-surface-language.ts';
import { szerzodesSzoveg } from './cikk-szerzodes.ts';

/** Az MCP négy viselkedési annotációja. ⚠ Mind a négy KÖTELEZŐ minden soron (2.3). */
export type ToolAnnotations = {
  readonly readOnlyHint: boolean;
  readonly destructiveHint: boolean;
  readonly idempotentHint: boolean;
  readonly openWorldHint: boolean;
};

/**
 * A TOOL-LEÍRÁS NÉGY ELEME, KÖTÖTT SORRENDBEN — 5.1.
 *
 * ⚠⚠ Miért TÍPUS, és nem stílus-útmutató. A követelmény indoka az, hogy a kliens a hosszú
 * leírást CSONKOLHATJA, és a csonkolás utáni maradék az, amit a hívó ténylegesen elolvas.
 * Egy útmutató, ami azt kéri, hogy „a döntő mondat álljon elöl", pontosan olyan jól működik,
 * mint bármelyik írásbeli megállapodás: az első sietős leírásig. Négy KÖTELEZŐ mező mellett
 * az elem nem maradhat el, a sorrendet pedig az ÉPÍTŐ adja, nem a szerző.
 *
 * ⚠ Amit ez NEM bizonyít: hogy a `visszaad` tényleg a döntő mondat. A szerkezet a
 * JELENLÉTET és a SORRENDET kényszeríti, a tartalom minőségét nem — arra a kód-átnézés való.
 */
export type ToolLeiras = {
  /** ⚠ A DÖNTŐ mondat, elöl: mit ad vissza a tool. */
  readonly visszaad: string;
  /** Mikor válasszuk — a szomszédos toolhoz képest. */
  readonly mikor: string;
  /** Mit NEM tud. ⚠ Enélkül a hívó ezt egy bukott hívással deríti ki. */
  readonly nemTud: string;
  /** Mit hívjunk utána. */
  readonly utana: string;
};

export type ToolLeirat = {
  /** A regisztráció neve — ez a kulcs, ezen áll vagy bukik az összevetés. */
  readonly name: string;
  /**
   * ⚠ SZÁRMAZTATOTT, nem beállított: `annotations.readOnlyHint`. Külön mezőként
   * ellentmondhatna az annotációnak, és pont az a sodródás hívta életre ezt a modult.
   */
  readonly readOnly: boolean;
  /**
   * Egy mondat az EMBERI leltárba. Mindkét nyelven, mert a leltár lap indexelhető.
   *
   * ⚠ Ez NEM ugyanaz, mint a `description`, és a kettő MÁS OLVASÓNAK szól: a `summary` a
   * csatlakozó-lapot olvasó EMBERÉ (rövid, kétnyelvű), a `description` a protokollon át
   * érkező AGENSÉ (négy elem, kötött sorrendben). Egy közös szöveg vagy az emberi lapot
   * tenné olvashatatlanná, vagy az agens döntéséből venné el a fele információt.
   */
  readonly summary: { readonly hu: string; readonly en: string };
  /** A négy elem, ahogy a szerző megadta. A protokollra menő szöveg ebből SZÁRMAZIK. */
  readonly leiras: ToolLeiras;
  /**
   * A protokollra menő leírás — ⚠ SZÁRMAZTATOTT, a `leiras` négy eleméből, kötött
   * sorrendben. A regisztráció EZT adja tovább, nem egy kézzel írt szöveget.
   */
  readonly description: string;
  /**
   * Az ÁTFEDŐ toolok nevei — 5.2.
   *
   * ⚠ A követelmény azt kéri, hogy MINDKÉT leírás nevezze meg a másikat. Ezért nem a
   * szövegbe írjuk, hanem ide: az átfedés-mondatot az ÉPÍTŐ fűzi a leíráshoz, a
   * szimmetriát pedig selftest méri. Egy féloldalas átfedés-említés épp azt a hívót
   * vezetné félre, aki a MÁSIK tool felől érkezik.
   */
  readonly atfedes: readonly string[];
  readonly annotations: ToolAnnotations;
};

/** Olvasó tool: nem mutál, ismételhető, nem lép ki a saját adatunkból. */
export function olvaso(): ToolAnnotations {
  return {
    readOnlyHint: true,
    // ⚠ A `destructiveHint` olvasó toolon a spec szerint nem értelmezett; a `false` itt
    // KIMONDOTT, hogy mind a négy mező jelen legyen minden soron (2.3).
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
}

/**
 * Író tool.
 *
 * ⚠ `idempotent`: ugyanaz a hívás ugyanazzal az argumentummal ugyanoda vezet-e? Mező-írás
 * igen; létrehozás nem. ⚠ `openWorld`: kilép-e a saját adatunkból (külső hálózat, modell)?
 * ⚠ `destructive`: visszafordíthatatlanul elvesz-e valamit?
 *
 * ## ⚠⚠ KÉTFÁZISÚ TOOLNÁL az `idempotent` HAMIS — és az INDOK A MIÉNK (3.5)
 *
 * Aki `ketFazisu(...)`-ra épülő toolt vesz fel ide, `idempotent: false`-t ír. A referencia
 * ugyanezt az értéket azzal indokolja, hogy „a terv-azonosító a tár verzióját is hordozza".
 * **Nálunk nem hordozza** (`terv.ts`, D3 — a tár-verzió livelockot okozna). Az indok más: az
 * ELSŐ alkalmazás elmozdítja az érintett dokumentumok ujjlenyomatát, tehát a második,
 * azonos hívás elutasításba fut.
 *
 * ⚠ Az érték ugyanaz, az indoklás nem. Egy átvett indoklás itt HAMIS lenne, és a következő
 * olvasó rossz modellt építene rá — azt hinné, a tár-verzió számít, és a tervek élettartamát
 * a tár forgalmához mérné.
 */
export function iro(opts: {
  destructive?: boolean;
  idempotent?: boolean;
  openWorld?: boolean;
}): ToolAnnotations {
  return {
    readOnlyHint: false,
    destructiveHint: opts.destructive ?? false,
    idempotentHint: opts.idempotent ?? false,
    openWorldHint: opts.openWorld ?? false,
  };
}

/**
 * A négy elem ÖSSZEFŰZÉSE, kötött sorrendben — a döntő mondat elöl (5.1).
 *
 * ⚠ EXPORTÁLT, és ennek MÉRT oka van: a mai katalógusban minden `atfedes` üres, tehát az
 * 5.2-es ág a valódi adatokon VÁKUUMBAN igaz. Mutációval mérve (az átfedés-mondat
 * kivéve): egyetlen állítás sem bukott. Egy állítás, amit nem lehet PIROSRA vinni, nem
 * állítás — ezért az építőt közvetlenül is meg kell tudni hívni.
 */
export function leirasSzoveg(
  l: ToolLeiras,
  atfedes: readonly string[],
  /**
   * Viszi-e a leírás a CIKK-SZERKEZETI SZERZŐDÉST — 4.4.
   *
   * ⚠ A szerződés SZÖVEGE nem itt áll, hanem a `cikk-szerzodes.ts`-ben, egyetlen
   * példányban. Itt csak az dől el, hogy melyik tool leírásába kerül bele. A követelmény
   * indoka az, hogy a leírás a MŰVELET ELŐTT olvasódik: egy külön dokumentumot a hívó a
   * cikk megírása UTÁN keresne elő, ha egyáltalán.
   */
  szerzodes = false,
  /**
   * The language of the builder's own sentences (the overlap marker `mcp.overlap`, the article contract);
   * `studio-i18n-en` D6. The public catalogue never passes it, so it stays Hungarian.
   */
  lang: AiSurfaceLanguage = 'hu',
): string {
  const reszek = [l.visszaad, l.mikor, l.nemTud, l.utana];
  if (szerzodes) reszek.push(szerzodesSzoveg(lang));
  if (atfedes.length > 0) {
    // ⚠ 5.2: az átfedés-mondat SZÁRMAZTATOTT, nem a szerzőn múlik. Így nem fordulhat elő,
    // hogy a reláció egyik oldala említi a másikat, a másik meg nem.
    reszek.push(
      descriptionLangs(lang)
        .map((x) => resolveCopy('mcp.overlap', { tools: atfedes.join(', ') }, x))
        .join('\n'),
    );
  }
  return reszek.join('\n\n');
}

/**
 * Az EGYETLEN építő. ⚠ Nincs mód a `readOnly` külön megadására, és nincs mód kézzel írt
 * `description`-re sem — mindkettő SZÁRMAZTATOTT. L. a fejlécet.
 *
 * ⚠ EXPORTÁLT, mert a NYILVÁNOS katalógus (`lib/mcp/`) is ezen épül: a leírás-alak (5.1)
 * MINDKÉT felület szerződése, és két külön építő két külön alakot engedne elcsúszni.
 * ⚠⚠ A KATALÓGUSOK viszont szigorúan külön állnak — l. `lib/mcp/publikus-katalogus.ts`.
 */
export function sor(
  name: string,
  hu: string,
  en: string,
  leiras: ToolLeiras,
  annotations: ToolAnnotations,
  atfedes: readonly string[] = [],
  szerzodes = false,
  lang: AiSurfaceLanguage = 'hu',
): ToolLeirat {
  return {
    name,
    readOnly: annotations.readOnlyHint,
    summary: { hu, en },
    leiras,
    description: leirasSzoveg(leiras, atfedes, szerzodes, lang),
    atfedes,
    annotations,
  };
}

/**
 * The Studio buttons and tabs a tool description names (`studio-i18n-en` D6, „UI labels in AI text”): the AI surface
 * cannot know the editor's per-browser UI language, so the description names each one from the same `studio.*` key the
 * pane shows, in the description's own language.
 */
export const UI_LABEL_KEYS = {
  publishButton: 'studio.actionBar.publishEllipsis',
  goLiveButton: 'studio.actionBar.goLive',
  appearanceGoLiveButton: 'studio.appearance.goLive',
  brandGoLiveButton: 'studio.brand.goLive',
  approveButton: 'studio.socialPost.approve',
  menuTab: 'studio.tabs.menu',
  liftAndRemoveButton: 'studio.navEditor.liftAndRemove',
  launchTab: 'studio.tabs.indulas',
  companyTab: 'studio.tabs.ceg',
  frameTab: 'studio.tabs.keret',
  socialTab: 'studio.tabs.kozossegi',
  requestRewriteButton: 'studio.socialPost.requestRewrite',
  markPostedButton: 'studio.socialPost.markPosted',
  // `studio-ai-guide` D2: the buttons and sections the guide's steps name.
  saveButton: 'studio.actionBar.save',
  scheduleButton: 'studio.actionBar.schedule',
  hideButton: 'studio.actionBar.hideEllipsis',
  archiveButton: 'studio.actionBar.archiveEllipsis',
  discardButton: 'studio.actionBar.discardEllipsis',
  restoreButton: 'studio.archive.restore',
  saveMenuButton: 'studio.navEditor.saveMenu',
  launchGoLiveButton: 'studio.launch.goLive',
  appearanceTitle: 'studio.appearance.title',
  brandTitle: 'studio.brand.title',
  editorsTitle: 'studio.editors.title',
  inviteTitle: 'studio.editors.inviteTitle',
  // `studio-ai-guide` 7.1: the page's SEO tab (full view only) and the agent top bar's link to the full Studio.
  seoTab: 'studio.tabs.seo',
  studioInBrowserLink: 'studio.editor.studioInBrowser',
  // `studio-ai-guide` 8.4: the agent top bar's visible link, which opens the public page, not the full Studio.
  fullViewLink: 'studio.editor.fullView',
  // `studio-ai-guide` 9.1: the agent top bar's switch between the preview and the page's SEO fields.
  previewTab: 'studio.tabs.elonezet',
} as const;

/** The UI labels as message arguments, in `lang`. */
export function uiLabelVars(lang: CopyLang): CopyVars {
  let v = uiLabelCache.get(lang);
  if (v === undefined) {
    v = Object.fromEntries(Object.entries(UI_LABEL_KEYS).map(([k, kod]) => [k, resolveCopy(kod, null, lang)]));
    uiLabelCache.set(lang, v);
  }
  return v;
}
const uiLabelCache = new Map<CopyLang, CopyVars>();

/** The four description parts of a key, `mcp.tools.<name>.{returns,when,cannot,next}`. */
export const TOOL_PART_KEYS = { visszaad: 'returns', mikor: 'when', nemTud: 'cannot', utana: 'next' } as const;

/**
 * THE STUDIO BUILDER — `studio-i18n-en` D6. Resolves a Studio tool's four parts from the catalogue and hands them to
 * `sor()` as a `ToolLeiras`, so the four-part type and its order stay what the protocol text is built from.
 * `both`: each part carries the Hungarian text first, then the English.
 */
export function studioToolLeiras(name: string, lang: AiSurfaceLanguage): ToolLeiras {
  const resz = (k: keyof ToolLeiras) =>
    descriptionLangs(lang)
      .map((x) => resolveCopy(`mcp.tools.${name}.${TOOL_PART_KEYS[k]}`, uiLabelVars(x), x))
      .join('\n');
  return { visszaad: resz('visszaad'), mikor: resz('mikor'), nemTud: resz('nemTud'), utana: resz('utana') };
}

/** A Studio row: everything but the description's text, which lives in `messages/mag/{hu,en}.json` `mcp.tools`. */
type StudioToolSor = {
  readonly name: string;
  readonly hu: string;
  readonly en: string;
  readonly annotations: ToolAnnotations;
  readonly atfedes: readonly string[];
  readonly szerzodes: boolean;
};

function spec(
  name: string,
  hu: string,
  en: string,
  annotations: ToolAnnotations,
  atfedes: readonly string[] = [],
  szerzodes = false,
): StudioToolSor {
  return { name, hu, en, annotations, atfedes, szerzodes };
}

/**
 * A HITELESÍTETT Studio-transport katalógusa.
 *
 * ⚠ Ma egyetlen sor. Ez NEM a végállapot: a tartalmi toolok a 3–5. csoportban jönnek.
 * A `check:mcp-leltar` már most méri, hogy a regisztrációk és ez a lista NÉV SZERINT
 * egyezzenek — tehát az első új tool, ami kimarad innen, a kapun bukik el.
 */
const STUDIO_TOOL_SOROK: readonly StudioToolSor[] = [
  spec(
    'studio_allapot',
    // `shared-studio-plugin` 3.1: the answer also names the site (`site: {id, host, name}`).
    'Megmondja, hogy a Studio MCP transport él-e, a belépő érvényes-e, és melyik oldalé.',
    'Reports whether the Studio MCP transport is alive, the credential is valid, and which site it is.',
    olvaso(),
  ),
  spec(
    'cikk_audit',
    'Megméri egy cikk szerkezetét, és megnevezi, mi javítandó — determinisztikusan.',
    'Measures an article’s structure and names what to fix — deterministically.',
    olvaso(),
    [],
    // ⚠ 4.4 — EZ a sor viszi a szerkezeti szerződést. A `cikk_` toolok MINDEGYIKÉRE
    // kötelező, és nem a fegyelem tartja: a `cikk-szerzodes.test.ts` méri, hogy egyik
    // cikk-tool leírása se maradjon szerződés nélkül.
    true,
  ),
  spec(
    'cikk_letrehoz',
    'Új cikket hoz létre — MINDIG draftként, publikálatlanul.',
    'Creates a new article — ALWAYS as a draft, unpublished.',
    // ⚠ LÉTREHOZÁS: nem idempotens (a második hívás `article_exists`-be fut), és nem
    // destruktív (nem vesz el semmit — épp ezért utasítja el a létező szlugot).
    iro({ destructive: false, idempotent: false, openWorld: false }),
    ['cikk_blokk_ir'],
    true,
  ),
  spec(
    'cikk_blokk_ir',
    'Egy bekezdést ír át egy cikk DRAFTJÁBAN, azonosítóval címezve.',
    'Rewrites one paragraph in an article DRAFT, addressed by block id.',
    // ⚠ NEM IDEMPOTENS, és az indok a MIÉNK: az első írás elmozdíthatja a címzett blokk
    // AZONOSÍTÓJÁT (a címsor-id a szövegéből származik), tehát a második, azonos hívás
    // `unknown_block`-ba fut. Nem a tár-verzió miatt — l. a `iro()` fejlécét.
    iro({ destructive: false, idempotent: false, openWorld: false }),
    ['cikk_letrehoz'],
    true,
  ),
  // ── `tenant-plugin-marketplace` 3.2 — a plugin verziója és a frissítés útja ─────────────────────
  spec(
    'plugin_verzio',
    'A szerkesztő-plugin legújabb verziója a bérlő privát repójában, és a frissítés útja kliensenként.',
    "The newest editor-plugin version in the tenant's private repo, and how to update, per client.",
    olvaso(),
  ),
  // ── `site-structure-and-menu` 3.1 — a referencia-Studio tooljai, ugyanazzal a névvel ─────────────
  spec(
    'get_site_structure',
    'Az oldal szerkezete: menü, lapok állapottal, layout-családok, cikkek, eltérések — csak olvas.',
    "The site's structure: menu, pages with status, layout families, articles, drift — read-only.",
    olvaso(),
    ['edit_menu', 'get_page_layout'],
  ),
  spec(
    'edit_menu',
    'A menü írása műveletlistával (beszur · atnevez · mozgat · torol) — KÉT FÁZISBAN.',
    'Writes the menu with a list of operations (insert · rename · move · remove) — in TWO PHASES.',
    // ⚠ DESTRUKTÍV: menüpontot törölhet, és az eredmény azonnal élő. Nem idempotens: a második
    // alkalmazás ugyanazzal az azonosítóval már `elavult-terv` (a menü elmozdult).
    iro({ destructive: true, idempotent: false, openWorld: false }),
    ['get_site_structure'],
  ),
  // ── `page-read-create` 5.1 — a referencia-Studio lap-tooljai, ugyanazzal a névvel ─────────────────
  spec(
    'get_page_layout',
    'Egy lap szerkezete és szerkeszthető mezői — navigálás nélkül, csak olvas.',
    "One page's structure and editable fields — without navigating, read-only.",
    olvaso(),
    ['get_site_structure'],
  ),
  // ── `page-text-fields-tool` — an existing page's text fields into its draft ──────────────────
  spec(
    'studio_set_page_fields',
    'Egy meglévő lap szövegmezői (blokkok, fejléc, SEO-cím és -leírás) a piszkozatba, egy nyelven: mind vagy egyik sem.',
    "An existing page's text fields (blocks, header, SEO title and description) into the draft, in one language: all or none.",
    // Not destructive: the draft only, the published page is untouched and the page history restores the draft (D6).
    // Idempotent: the same call again finds every value unchanged and writes nothing (D4).
    // No overlap row: `create_page` prefills a NEW page; this writes an existing one (the self-install image slot precedent).
    iro({ destructive: false, idempotent: true, openWorld: false }),
  ),
  // ── `page-version-history` 2.2 / 3.2 — a lap korábbi változatai és a visszaállítás a piszkozatba ──────
  spec(
    'studio_get_page_history',
    'Egy lap korábbi változatai nyelvenként, és egy változat eltérései a mai laptól — csak olvas.',
    "One page's earlier versions per language, and one version's differences from today's page — read-only.",
    olvaso(),
  ),
  spec(
    'studio_restore_page_version',
    'Egy korábbi változat visszaállítása a lap piszkozatába; az élő oldal nem változik.',
    "Restores an earlier version into the page's draft; the live site does not change.",
    // Writes the draft only, and the replaced draft is itself a listed version: not destructive (design D4).
    // Idempotent: the same version restored twice gives the same draft.
    iro({ destructive: false, idempotent: true, openWorld: false }),
  ),
  // ── `r2-site-snapshot` 4.1 — a named snapshot of the whole site and its two-phase restore ───────────────────────
  spec(
    'studio_list_site_snapshots',
    'Az egész oldalról készült, névvel ellátott mentések, a legújabb elöl — csak olvas.',
    'The named snapshots of the whole site, newest first — read-only.',
    olvaso(),
  ),
  spec(
    'studio_create_site_snapshot',
    'Névvel ellátott mentés az egész oldal mostani állapotáról; az oldal nem változik.',
    "A named snapshot of the whole site as it is now; the site does not change.",
    // Writes one record and no site content: not destructive. Not idempotent: two calls take two snapshots (design D1).
    iro({ destructive: false, idempotent: false, openWorld: false }),
  ),
  spec(
    'studio_restore_site_snapshot',
    'Az egész oldal visszaállítása egy mentésre — KÉT LÉPÉSBEN: előbb terv, a szerkesztő igene után a visszaállítás.',
    'Restores the whole site to a snapshot — in TWO PHASES: first the plan, then, after the editor\'s yes, the restore.',
    // ⚠ DESTRUCTIVE: the live site changes at once and documents may be deleted. Not idempotent: the second apply with
    // the same plan id is already `elavult-terv` (design D4/D5).
    iro({ destructive: true, idempotent: false, openWorld: false }),
  ),
  // ── `media-list` 2.2 / 3.1 — az oldal képei és a kép saját alt szövege ──────────────────────────────
  spec(
    'studio_list_images',
    'Az oldal lapjain elhelyezett képek: méret, alt szövegek és hol szerepelnek — csak olvas.',
    "The images placed on the site's pages: size, alt texts and where they are used — read-only.",
    olvaso(),
  ),
  spec(
    'studio_set_image_alt',
    'Egy kép saját alt szövege, amit a későbbi elhelyezések alapból kapnak; a lapok nem változnak.',
    "An image's own alt text, which later placements take by default; no page changes.",
    // Writes the image's own record only, the same alt again writes nothing: idempotent, not destructive (design D3).
    iro({ destructive: false, idempotent: true, openWorld: false }),
    ['set_block_image'],
  ),
  // ── `form-enquiries` 2.3 — az oldal űrlapjai és az érdeklődések útja (a postafiók) ──────────────────────
  spec(
    'studio_list_forms',
    'Az oldal űrlapjai, és hogy az érdeklődések hova érkeznek, milyen kereséssel találhatók — csak olvas.',
    "The site's forms, and where their enquiries arrive and how to find them — read-only.",
    olvaso(),
  ),
  // `form-field-types` D2: one contact block's whole field list into the draft, one language per call.
  spec(
    'studio_set_form_fields',
    'Egy kapcsolati blokk űrlapjának mezői (fajta, címke, kötelező, opciók, helyőrző, gomb) a lap DRAFTJÁBA, nyelvenként.',
    "One contact block's form fields (kind, label, required, options, placeholder, button) into the page's DRAFT, per language.",
    iro({ destructive: false, idempotent: true, openWorld: false }),
  ),
  // `studio-newsletter` D8: the newsletter's state, the signup into a draft, and removing an address at the provider.
  spec(
    'studio_get_newsletter_status',
    'A hírlevél állapota: be van-e kapcsolva, a beállítások, megvan-e a kulcs (csak a neve), a szolgáltató listája és a feliratkozók száma, a feliratkozást tartalmazó lapok, és a szolgáltatóba teendő szövegek. Csak olvas.',
    "The newsletter's state: whether it is on, the settings, whether the key exists (its name only), the provider's list and subscriber count, the pages with a signup, and the texts to put into the provider. Read-only.",
    // it reads the provider's list status over the network
    { ...olvaso(), openWorldHint: true },
  ),
  spec(
    'studio_set_newsletter_signup',
    'Egy kapcsolati blokk hírlevél-feliratkozása a lap DRAFTJÁBA, nyelvenként (vagy le a blokkról). Nem publikál.',
    "One contact block's newsletter signup into the page's DRAFT, per language (or off the block). It does not publish.",
    iro({ destructive: false, idempotent: true, openWorld: false }),
  ),
  spec(
    'studio_remove_newsletter_subscriber',
    'Egy címre a szolgáltató egész fiókjában letiltja a marketinglevelet, törlés nélkül: előbb tervet ad, csak a terv azonosítójával hat.',
    'Blocks marketing mail to an address across the whole provider account, without deleting it: plans first, acts only with the plan id.',
    // acts outside the site, at the provider; a repeat is harmless (the blocklist write is idempotent)
    iro({ destructive: true, idempotent: true, openWorld: true }),
  ),
  // `invite-colleague` D5: who can edit the site — read-only; the invitation itself is the pane's button (a credential).
  spec(
    'studio_list_editors',
    'Az oldal szerkesztői: név, e-mail, szerep, állapot és egy nyitott meghívó lejárata — csak olvas, titkot nem ad.',
    "The site's editors: name, e-mail, role, status and an open invitation's expiry — read-only, no secret.",
    olvaso(),
  ),
  // `studio-auto-connect` D4: the trusted-issuer setting. Everyone reads it; only an admin writes it, as a whole.
  spec(
    'studio_get_auto_connect',
    'Az automatikus csatlakozás beállítása: be van-e kapcsolva, és melyik Claude-szervezeteknek bízik a Studio — csak olvas.',
    'The auto-connect setting: whether it is on and which Claude organisations the Studio trusts — read-only.',
    olvaso(),
  ),
  spec(
    'studio_set_auto_connect',
    'Az automatikus csatlakozás kikapcsolása, és megbízott Claude-szervezet kivétele a listából — csak admin; bekapcsolni és szervezetet felvenni a Studio panelben lehet.',
    'Switch auto-connect off and take a trusted Claude organisation out of the list — admin only; switching on and adding an organisation is done in the Studio pane.',
    iro({ destructive: true, idempotent: true, openWorld: false }),
  ),
  // `studio-ai-guide` D2: the Studio's step-by-step guide by function, from this site's own release — read-only.
  spec(
    'studio_get_guide',
    'A Studio útmutatója funkciónként: mit kérhet a szerkesztő, a lépések a gombokkal, mi piszkozat és mi élő — csak olvas.',
    "The Studio's guide by function: what the editor can ask, the steps with the buttons, what is draft and what is live — read-only.",
    olvaso(),
  ),
  // `studio-computed-next-step` D4: what waits for a button and the next step, computed from the site's state.
  spec(
    'studio_get_next_step',
    'Mi vár a Studio gombjára, mi rejtett, és mi a következő lépés az oldal állapota szerint — a „kész” és a „mi jön most?” olvasása, csak olvas.',
    'What waits for a Studio button, what is hidden and the next step from the site\'s state — the read after a pressed button and when the editor asks what comes next, read-only.',
    // Read-only, but on a live site it can ask Google about Search Console, like `get_search_console_status`.
    { ...olvaso(), openWorldHint: true },
  ),
  // `article-tags` D2: an article's whole tag list into its draft; the same list again writes nothing.
  spec(
    'studio_set_article_tags',
    'Egy cikk teljes címkelistája a cikk DRAFTJÁBA; az üres lista törli a címkéket.',
    "An article's whole tag list into the article's DRAFT; an empty list clears the tags.",
    iro({ destructive: false, idempotent: true, openWorld: false }),
  ),
  // `article-text-fields-tool`: an article's title and summary into its draft.
  spec(
    'studio_set_article_fields',
    'Egy cikk címe és összefoglalója a cikk DRAFTJÁBA; az élő cikk nem változik.',
    "An article's title and summary into the article's DRAFT; the live article does not change.",
    iro({ destructive: false, idempotent: true, openWorld: false }),
  ),
  // self-install image slot: one own image into an article's draft — the article's side of `set_block_image`.
  spec(
    'add_article_image',
    'Egy saját kép egy cikk DRAFTJÁBA, önálló blokkként — mért mérettel, alt szöveggel; a cikk elejére, egy blokk mögé vagy egy cikk-kép helyére.',
    "One own image into an article's DRAFT as a block of its own — measured size, alt text; at the start, after a block or in place of an article image.",
    // Not destructive (the draft only, the live article is untouched); not idempotent (a repeat adds a second image).
    // No overlap row: a page slot and an article are different targets, and `set_block_image`'s pinned text stays as it is.
    iro({ destructive: false, idempotent: false, openWorld: false }),
  ),
  // ── `port-audits` 3.1 — a referencia-Studio két auditja, ugyanazzal a névvel ──────────────────────
  spec(
    'audit_links',
    'Törött belső linkek nyelvenként, ahogy renderelődnek (menü, lap-blokkok, cikkek), okkóddal és javítási vázlattal; kérésre a külső URL-ek is — csak olvas.',
    'Broken internal links per language as they render (menu, page blocks, articles), with a reason code and a fix draft; external URLs on request — read-only.',
    // ⚠ `openWorld: true`: `kulso: true`-val a szerver kimenő HEAD/GET kérést tesz. Attól még OLVASÓ — a
    // miénkből semmi nem íródik, tehát naplósort sem ír (`toolFutas`, `readOnlyNames`).
    { ...olvaso(), openWorldHint: true },
  ),
  spec(
    'audit_ai_readiness',
    'Az oldal gépi felületeinek 0–100 pontszáma (sitemap, llms.txt, metaadat, JSON-LD, robots.txt), ellenőrzésenként indokolva, javítási vázlattal — determinisztikusan, csak olvas.',
    "A 0–100 score of the site's machine-readable surfaces (sitemap, llms.txt, metadata, JSON-LD, robots.txt), explained per check, with fix drafts — deterministic, read-only.",
    olvaso(),
  ),
  // ── `kereso-konzol` — Google Search Console: a kapcsolat állapota, a számok, és az ellenőrző kód ──
  spec(
    'get_search_console_status',
    'A Google Search Console kapcsolat állapota: be van-e kapcsolva, kint van-e az ellenőrző kód, látja-e a Studio az adatokat, és mi a következő lépés. Csak olvas.',
    'The Google Search Console connection state: switched on, verification tag present, data readable, and the next step. Read-only.',
    // Read-only, but it reaches outside our own data (Google, through the central reader): open world.
    { ...olvaso(), openWorldHint: true },
  ),
  spec(
    'get_search_performance',
    'Az oldal Google-keresési számai az elmúlt 7, 28 vagy 90 napból: kattintás, megjelenés, átkattintási arány, átlagos helyezés, a fő keresőkifejezések és lapok. Csak olvas.',
    "The site's Google Search numbers for the last 7, 28 or 90 days: clicks, impressions, CTR, average position, the top queries and pages. Read-only.",
    { ...olvaso(), openWorldHint: true },
  ),
  // `visitor-numbers` D6: the site's own Web Analytics numbers through the central box — read-only, leaves our data.
  spec(
    'studio_get_visitor_numbers',
    'Az oldal látogatószámai az elmúlt 7, 28 vagy 90 napból: látogatók, oldalmegtekintések, a legnézettebb lapok, honnan jöttek, napi bontás. Csak olvas.',
    "The site's visitor numbers for the last 7, 28 or 90 days: visitors, page views, the most viewed pages, where they came from, per day. Read-only.",
    { ...olvaso(), openWorldHint: true },
  ),
  spec(
    'set_search_console_verification',
    'A Google Search Console ellenőrző kódja az oldal fejlécébe, újratelepítés nélkül; null törli.',
    "The Google Search Console verification token into the site's head, without a redeploy; null removes it.",
    // Not destructive (one token replaced on purpose, `null` removes it); idempotent: the same token writes nothing.
    iro({ destructive: false, idempotent: true, openWorld: false }),
  ),
  // ── `port-integrations` D6, D8 — the site's measurement as content ──
  spec(
    'get_integrations',
    'Az oldal mérése: a Google Analytics 4 be van-e kapcsolva, milyen azonosítóval, és honnan jön a beállítás. Csak olvas.',
    "The site's measurement: whether Google Analytics 4 is on, with which id, and where the setting comes from. Read-only.",
    olvaso(),
  ),
  spec(
    'set_integration',
    'A Google Analytics 4 mérés be- vagy kikapcsolása és az azonosítója, újratelepítés nélkül. Előbb tervet ad; az alkalmazás élesre hat.',
    'Turns Google Analytics 4 on or off and sets its id, without a redeploy. Plans first; the apply goes live.',
    // Live on apply, and it changes where visitor data goes (security review): destructive, so the client shows a card;
    // not idempotent (a second apply is a stale plan).
    iro({ destructive: true, idempotent: false, openWorld: false }),
  ),
  // ── `hosted-tenants` 3.3 (D6) — a bérlő szerkesztési szabályai egy hívásban ──
  spec(
    'szabalyok',
    'A bérlő szerkesztési szabályai: hangnem, nevek, tiltott fordulatok, képstílus és a mező-keretek — csak olvas.',
    "The tenant's editing rules: tone, names, discouraged phrases, image style and the field frames — read-only.",
    olvaso(),
  ),
  // ── `skill-supplements` D3 — a tenant's per-skill writing guidance, two-phase ──
  spec(
    'studio_set_skill_supplement',
    'Egy skill kiegészítése (írási útmutató) a tárban — KÉT FÁZISBAN: terv, a szerkesztő igene, aztán alkalmazás.',
    "A skill's supplement (writing guidance) in the store — in TWO PHASES: the plan, the editor's yes, then the apply.",
    // Two-phase: not idempotent (a second apply is a stale plan or unchanged). Destructive: the old text
    // stays in the store's history, but the writer trusts the `content.publish` capability, not the chat, for the yes; the
    // hint lets a client that prompts only on destructive tools ask the person. The guide already marks it person-step.
    // The one exception to `content.publish` (`guided-next-step` D6): a change of the `site-guide` supplement that only
    // adds or removes the line `next-step-offers: off` needs `content.write`, so every connected editor may switch the
    // next-step offers. The description's `cannot` and `next` parts and `noPermissionNext` say the same.
    iro({ destructive: true, idempotent: false, openWorld: false }),
  ),
  // ── `shared-studio-plugin` D9 — one entry on a rules list, two-phase ──
  spec(
    'studio_add_rule_entry',
    'Egy bejegyzés a szabálylistára (megnevezhető ügyfél, jóváhagyott hivatkozás, tiltott fordulat) — KÉT FÁZISBAN: terv, a szerkesztő igene, aztán alkalmazás.',
    'One entry on a rules list (a client that may be named, an approved reference, a discouraged phrase) — in TWO PHASES: the plan, the editor\'s yes, then the apply.',
    // Two-phase: not idempotent (a second apply is a stale plan or a duplicate). Destructive: it only
    // appends, but an entry changes what the article gate lets through from then on, and the writer trusts the
    // `content.publish` capability, not the chat, for the yes (D9); the hint lets a client that prompts only on
    // destructive tools ask the person. The guide already marks it person-step.
    iro({ destructive: true, idempotent: false, openWorld: false }),
  ),
  spec(
    'create_page',
    'Új lap egy forrás-lap szerkezetéből — rejtetten, minden nyelven, alapból üres szöveggel.',
    "A new page from a source page's structure — hidden, in every language, empty text by default.",
    // LÉTREHOZÁS: nem idempotens (a második hívás foglalt útba fut), nem destruktív (rejtett, új út).
    iro({ destructive: false, idempotent: false, openWorld: false }),
    ['create_page_template', 'create_legal_page'],
  ),
  spec(
    'create_language_variant',
    'Nyelvi változat meglévő lapokhoz — KÉT FÁZISBAN, rejtetten, az alapnyelv szövegével.',
    'A language variant for existing pages — in TWO PHASES, hidden, with the base-language text.',
    iro({ destructive: false, idempotent: false, openWorld: false }),
  ),
  spec(
    'studio_prepare_site_language',
    'Új nyelv tartalma a tárba — KÉT FÁZISBAN, élőbe semmi; az adatkezelési lap rejtve, a publikáló módig.',
    "A new language's content into the store — in TWO PHASES, nothing live; the privacy notice hidden until its publish mode.",
    iro({ destructive: false, idempotent: false, openWorld: false }),
  ),
  spec(
    'create_page_template',
    'Kompozíció-változat egy LÉTEZŐ sablonon: blokkok elhagyása, sorrend, felvétel mintából — rejtetten.',
    'A composition variant on an EXISTING template: drop, reorder, add blocks from a sample — hidden.',
    iro({ destructive: false, idempotent: false, openWorld: false }),
    ['create_page'],
  ),
  // ── `legal-pages-and-registration-number` D4 — the legal pages from the company details ─────────
  spec(
    'create_legal_page',
    'Impresszum vagy adatkezelési tájékoztató a cégadatokból — rejtetten.',
    'A legal notice or privacy notice from the company details — hidden.',
    iro({ destructive: false, idempotent: false, openWorld: false }),
    ['create_page', 'set_company_details'],
  ),
  // ── `studio-images` D4 — a referencia-Studio kép-toolja, ugyanazzal a névvel ─────────────────────
  spec(
    'create_image_upload',
    'Rövid életű feltöltő-jegy egy képhez — a bájt HTTP-n megy, nem a kontextuson át.',
    'A short-lived upload ticket for one image — the bytes travel over HTTP, not through the context.',
    // Nem idempotens: minden hívás új jegyet ad. Nem destruktív: semmit nem ír a tartalomba.
    iro({ destructive: false, idempotent: false, openWorld: false }),
    ['set_block_image'],
  ),
  spec(
    'set_block_image',
    'Kép egy lap kép-slotjába — mért mérettel, kötelező alt-tal, a DRAFTBA.',
    "An image into a page's image slot — measured size, required alt, into the DRAFT.",
    // Nem destruktív (a draftba ír, a publikált lap érintetlen); nem idempotens (a második hívás `replaced: true`).
    iro({ destructive: false, idempotent: false, openWorld: false }),
    ['create_image_upload', 'studio_set_image_alt'],
  ),
  // ── `design-upload` D2–D3 — a kezdő design (Claude Design Project archive) be, és vissza ──
  spec(
    'create_design_upload',
    'Rövid életű feltöltő-jegy a Claude Design zipjéhez — a bájt HTTP-n megy, nem a kontextuson át.',
    'A short-lived upload ticket for the Claude Design zip — the bytes travel over HTTP, not through the context.',
    // Nem idempotens: minden hívás új jegyet ad, és minden feltöltés új verzió. Nem destruktív: a régi verzió marad.
    iro({ destructive: false, idempotent: false, openWorld: false }),
    ['get_design'],
  ),
  spec(
    'get_design',
    'A tárolt kezdő design visszakérése: a verziók listája, vagy egy verzió szövege — csak olvas.',
    'Fetch the stored starting design back: the list of versions, or one version as text — read-only.',
    olvaso(),
    ['create_design_upload'],
  ),
  spec(
    'analyze_design',
    'Egy tárolt design kötési elemzése a dobozban: szerepek, blokkok, új blokkok, tokenek — modell nélkül, csak olvas.',
    'A binding analysis of a stored design in the box: roles, blocks, new blocks, tokens — no model, read-only.',
    olvaso(),
  ),
  // ── `design-onallo` D5 — a design-ből kinézet: a munka indítása és az állapota. Az élesítés a szerkesztő gombja (D7). ──
  spec(
    'start_design_job',
    'Elindítja a tárolt designból a kinézet elkészítését az előnézetre. Az élő oldalt nem változtatja.',
    'Starts building the look from a stored design, onto the preview. It does not change the live site.',
    // Nem idempotens: minden hívás új munka. Nem destruktív: az élő oldal és a publikált tartalom marad.
    iro({ destructive: false, idempotent: false, openWorld: false }),
    ['get_design_job'],
  ),
  spec(
    'get_design_job',
    'Egy design-munka állapota: hol tart, az előnézet linkje, mi nem került át a mostani oldalról — csak olvas.',
    'The state of a design job: where it is, the preview link, what did not carry over from the current site — read-only.',
    olvaso(),
    ['start_design_job', 'get_design_pack', 'submit_design_pack'],
  ),
  // ── the design job's model step on the client's own Claude: read the waiting pack, answer it file by file. ──
  spec(
    'get_design_pack',
    'A design-munka rád váró lépése: az utasítás, a bemeneti fájlok és a kért kimenetek — csak olvas.',
    'The design job step waiting for you: the instruction, the input files and the outputs it asks for — read-only.',
    olvaso(),
    ['get_design_job', 'submit_design_pack'],
  ),
  spec(
    'submit_design_pack',
    'A rád váró design-lépés kimeneti fájljait küldi be egy hívásban, és lezárja a lépést. Az élő oldal nem változik.',
    'Submits the output files of the design step waiting for you in one call and closes the step. The live site does not change.',
    // Idempotent per file (the same content again leaves the same answer). Not destructive: the live site stays.
    iro({ destructive: false, idempotent: true, openWorld: false }),
    ['get_design_pack', 'get_design_job'],
  ),
  // ── `marka-keszlet` D3, D4, D8 — the brand kit: an SVG logo in, the kit as a draft, its state out. No go-live tool. ──
  spec(
    'create_brand_upload',
    'Feltöltő-jegy egy SVG logóhoz a márkakészlethez. Csak tárol, az oldalon semmi nem változik.',
    'An upload ticket for one SVG logo for the brand kit. It only stores; nothing on the site changes.',
    // Not idempotent: every call is a new ticket. Not destructive: it stores an unreferenced file.
    iro({ destructive: false, idempotent: false, openWorld: false }),
    ['set_brand_kit'],
  ),
  spec(
    'set_brand_kit',
    'A márkakészlet (logó, színek, betűk, hangnem) piszkozatként, ellenőrizve. Az élő oldal nem változik.',
    'The brand kit (logo, colours, fonts, voice) as a checked draft. The live site does not change.',
    // Idempotent: the same kit saved again is the same draft. Not destructive: the live kit stays.
    iro({ destructive: false, idempotent: true, openWorld: false }),
    ['create_brand_upload', 'get_brand_kit'],
  ),
  spec(
    'get_brand_kit',
    'A márkakészlet: az élő és a piszkozat, az előnézet állapota és az élesítés terve — csak olvas.',
    'The brand kit: the live one and the draft, the preview state and the go-live plan — read-only.',
    olvaso(),
    ['set_brand_kit'],
  ),
  // ── `sarokkartya` 4.3 ──
  spec(
    'list_corner_cards',
    'A választható sarokkártyák egy nyelven — csak olvas.',
    'The corner cards available in one language — read-only.',
    olvaso(),
    ['set_page_corner_card'],
  ),
  spec(
    'set_page_corner_card',
    'Egy lap sarokkártyája — kártya, alapértelmezés vagy semmi — a DRAFTBA.',
    "A page's corner card — a card, the site default or none — into the DRAFT.",
    // Nem destruktív (a draftba ír); idempotens (ugyanaz a választás ugyanazt a draftot adja).
    iro({ destructive: false, idempotent: true, openWorld: false }),
    ['list_corner_cards'],
  ),
  // ── `first-run-in-desktop` 3.2 ──
  spec(
    'get_company_details',
    'A cég közzétett adatai: név, telefon, e-mail, adószám, székhely, terület, profilok és nyitvatartás.',
    "The company's published details: name, phone, e-mail, tax number, seat, area, profiles and opening hours.",
    olvaso(),
  ),
  spec(
    'set_company_details',
    'A cég telefonszáma, e-mail címe, adószáma, székhelye, területe, leírása, saját profiljai és nyitvatartása a tartalom-tárba.',
    "The company's details (phone, e-mail, tax number, seat, area, description, own profiles, opening hours) into the content store.",
    // Not destructive (fields are replaced, `null` removes one on purpose); idempotent: the same call writes nothing.
    iro({ destructive: false, idempotent: true, openWorld: false }),
    ['create_legal_page'],
  ),
  // ── `first-run-in-desktop` 4.2 ──
  spec(
    'request_go_live',
    'Az élesítés feltételei, és a link, ahol a szerkesztő élesít. Csak olvas.',
    "The go-live checks and the link where the editor switches the site live — read-only.",
    olvaso(),
  ),
  // ── `design-import-complete` 2.4 — the site frame: the agent writes the draft, the person publishes. ──
  spec(
    'get_site_frame',
    'Az oldal kerete nyelvenként: a felső sáv, a lábléc szövege és linkjei, a kapcsolat-bevezető. Piszkozat és élő változat. Csak olvas.',
    "The site frame per locale (the announcement bar, the footer's text and links, the contact paragraph), draft and live. Read-only.",
    olvaso(),
  ),
  spec(
    'set_site_frame_field',
    'A keret egyetlen mezője egy nyelv piszkozatába: a felső sáv, a lábléc szövege vagy linkjei, vagy a kapcsolat-bevezető. Nem publikál.',
    'ONE field of the site frame into one locale\'s draft (announcement bar, footer text or links, contact paragraph). Does not publish.',
    // Not destructive (one field replaced; `null` removes it on purpose); idempotent: the same call writes nothing.
    iro({ destructive: false, idempotent: true, openWorld: false }),
  ),
  // ── `social-drafts` D6 — social post drafts: the agent writes, a person approves in the Studio, nothing posts. ──
  spec(
    'create_social_post',
    'Új közösségi poszt piszkozata egy platformra (Facebook, Instagram, LinkedIn, YouTube). Nem tesz ki és nem tölt fel semmit.',
    'A new social post draft for one platform (Facebook, Instagram, LinkedIn, YouTube). Posts and uploads nothing.',
    iro({ destructive: false, idempotent: false, openWorld: false }),
  ),
  spec(
    'update_social_post',
    'Egy közösségi poszt piszkozatának szövege, hashtagjei, célja, kampánya, tervezett ideje, a képek alt szövege, YouTube-on a videó adatai is. A módosítás piszkozatba teszi vissza.',
    "A social post draft's text, hashtags, target, campaign, planned time, the images' alt texts, and on YouTube the video's fields. Any change puts it back to draft.",
    iro({ destructive: false, idempotent: false, openWorld: false }),
  ),
  spec(
    'get_social_post',
    'Egy közösségi poszt piszkozata az előnézettel és a jóváhagyást akadályozó pontokkal. Csak olvas.',
    'One social post draft with its preview and what blocks its approval. Read-only.',
    olvaso(),
  ),
  spec(
    'list_social_posts',
    'A közösségi poszt piszkozatok listája állapot, platform vagy nyelv szerint. Csak olvas.',
    'The social post drafts, by state, platform or language. Read-only.',
    olvaso(),
  ),
  spec(
    'discard_social_post',
    'Egy közösségi poszt elvetése. Az elvetett poszt megmarad, de nem módosítható és nem hagyható jóvá.',
    'Discards a social post. It is kept, but can no longer be edited or approved.',
    iro({ destructive: true, idempotent: true, openWorld: false }),
  ),
  spec(
    'duplicate_social_post',
    'Egy közösségi poszt másolata új piszkozatként: ugyanaz a szöveg, a hashtagek, a cél, a kampány, a képek és az alt szövegek, tervezett idő és jóváhagyás nélkül.',
    'Copies a social post as a new draft: the same text, hashtags, target, campaign, images and alt texts, without the planned time or the approval.',
    iro({ destructive: false, idempotent: false, openWorld: false }),
  ),
  spec(
    'set_social_post_image',
    'Feltöltött Studio-kép a közösségi poszthoz, vagy több feltöltött kép körhintaként, sorrendben. A módosítás piszkozatba teszi vissza.',
    'Attaches an uploaded Studio image to a social post, or several uploaded images as a carousel in order. The change puts it back to draft.',
    iro({ destructive: false, idempotent: false, openWorld: false }),
  ),
  spec(
    'render_social_post_image',
    'A Studio megrajzolja a közösségi poszt képét a weboldal színeivel és betűivel: egy borítót vagy körhintát (Facebookra legfeljebb 10, Instagramra és LinkedInre legfeljebb 20 diát), 4:5 vagy 1:1 arányban, YouTube-ra egy 16:9 bélyegképet vagy 9:16 Shorts-borítót. Egy dia mögé feltöltött fotó is kerülhet.',
    "The Studio draws the social post's image in the site's colours and fonts: one cover or a carousel (up to 10 slides for Facebook, 20 for Instagram and LinkedIn), 4:5 or 1:1; for YouTube one 16:9 thumbnail or 9:16 Shorts cover. A slide may carry an uploaded photo behind its text.",
    iro({ destructive: false, idempotent: false, openWorld: false }),
  ),
  spec(
    'approve_social_post',
    'A közösségi poszt jóváhagyása — KÉT FÁZISBAN: terv, a szerkesztő kifejezett igene a chatben, aztán alkalmazás.',
    "A social post's approval — in TWO PHASES: the plan, the editor's explicit yes in the chat, then the apply.",
    iro({ destructive: false, idempotent: true, openWorld: false }),
  ),
  // `meta-kapu` D5: the Studio records a send the client's own gateway made. The Studio itself posts nothing.
  spec(
    'record_social_post_sent',
    'Rögzíti a Studióban, hogy a jóváhagyott poszt kint van: a szerkesztő meta-kapuja küldte ki, vagy ő maga tette ki. A Studio nem küld ki semmit.',
    "Records in the Studio that the approved post is out: the editor's meta-kapu sent it, or the editor put it out by hand. The Studio sends nothing.",
    iro({ destructive: false, idempotent: true, openWorld: false }),
  ),
];

const studioToolsCache = new Map<AiSurfaceLanguage, readonly ToolLeirat[]>();

/**
 * THE STUDIO CATALOGUE IN A LANGUAGE — `studio-i18n-en` D6. The rows above, with each description's four parts
 * resolved from `mcp.tools.<name>.*` in `lang` (`both`: Hungarian first, then English, per part).
 *
 * ⚠ The language is the caller's explicit choice. Only the Studio route passes the tenant's setting
 * (`aiSurfaceLanguage()`); a test passes its own, so a core test reads no tenant setting.
 */
export function studioTools(lang: AiSurfaceLanguage): readonly ToolLeirat[] {
  let t = studioToolsCache.get(lang);
  if (t === undefined) {
    t = STUDIO_TOOL_SOROK.map((r) =>
      sor(r.name, r.hu, r.en, studioToolLeiras(r.name, lang), r.annotations, r.atfedes, r.szerzodes, lang),
    );
    studioToolsCache.set(lang, t);
  }
  return t;
}

/**
 * The Hungarian catalogue, pinned. ⚠ Its callers stay unchanged: `scripts/check-hatar.mjs`,
 * `scripts/szerkeszto-hatar.mjs` (the generator of `docs/szerkeszto-hatar.md`, Hungarian), `tool-naplo.ts` (a default
 * parameter) and the tests. Only the route calls `studioTools` with the tenant's setting.
 */
export const STUDIO_TOOLS: readonly ToolLeirat[] = studioTools('hu');

/**
 * The budget of D6 under `both`, measured (today's maxima doubled, plus 5%): no description over 4,400 characters, all
 * of them under 95,000. `mcp-ai-surface.test.ts` pins it.
 *
 * ⚠ The total was measured on the 48 tools of 2026-11-20 and is not a vendor limit (studio-i18n-en design D6). It
 * grows by 2,000 per tool added since (`page-version-history` D10, 2026-11-27: the 48 already held 94,845 with their
 * titles, so no new tool fitted): a new tool's share, about today's average `both` description, while a longer old
 * description still fails it.
 */
export const BOTH_DESCRIPTION_MAX = 4400;
const BOTH_MEASURED_TOOLS = 48;
const BOTH_PER_NEW_TOOL = 2000;
export const BOTH_TOTAL_MAX = 95000 + BOTH_PER_NEW_TOOL * Math.max(0, STUDIO_TOOL_SOROK.length - BOTH_MEASURED_TOOLS);

/**
 * The `both` title: the Hungarian one, then the English one in parentheses. Exported for its format test (7.3); shown
 * only through `studioToolTitle`, which checks the budget first.
 */
export function bothTitle(name: string): string {
  return `${resolveCopy(`mcp.tools.${name}.title`, null, 'hu')} (${resolveCopy(`mcp.tools.${name}.title`, null, 'en')})`;
}

let bothTitlesFit: boolean | undefined;

/**
 * THE TOOL TITLE IN A LANGUAGE — `studio-i18n-en` 6.2. The title the client shows on the tool list and the permission
 * card, from `mcp.tools.<name>.title`, resolved like the descriptions: `hu`, `en`, or under `both` the Hungarian title
 * then the English one in parentheses, but only while the descriptions with their titles stay within the D6 budget
 * (each `both` description plus its title, and all of them together); otherwise the Hungarian title.
 */
export function studioToolTitle(name: string, lang: AiSurfaceLanguage): string {
  if (lang !== 'both') return resolveCopy(`mcp.tools.${name}.title`, null, lang);
  if (bothTitlesFit === undefined) {
    const both = studioTools('both');
    const sizes = both.map((t) => t.description.length + bothTitle(t.name).length);
    bothTitlesFit = sizes.every((n) => n <= BOTH_DESCRIPTION_MAX) && sizes.reduce((a, b) => a + b, 0) <= BOTH_TOTAL_MAX;
  }
  return bothTitlesFit ? bothTitle(name) : resolveCopy(`mcp.tools.${name}.title`, null, 'hu');
}

/** Név → leírat, egy katalóguson belül. */
export function katalogusIndex(tools: readonly ToolLeirat[]): ReadonlyMap<string, ToolLeirat> {
  return new Map(tools.map((t) => [t.name, t]));
}

/** A csak-olvasó nevek — EBBŐL dől el, mi NEM ír audit-sort (2.2, 2.4). */
export function readOnlyNames(tools: readonly ToolLeirat[]): ReadonlySet<string> {
  return new Set(tools.filter((t) => t.readOnly).map((t) => t.name));
}

/**
 * Az ember-olvasható leltár — a csatlakozó-lap (6.5) EBBŐL renderel, nem kézzel írt
 * listából. ⚠ Darabszámot nem ad vissza és nem is ír sehova: a prózába írt tool-szám
 * pontosan az a sodródás, ami miatt a `check:mcp-leltar` létezik.
 */
export function leltar(
  tools: readonly ToolLeirat[],
  locale: 'hu' | 'en',
): readonly { name: string; summary: string; readOnly: boolean }[] {
  return tools.map((t) => ({ name: t.name, summary: t.summary[locale], readOnly: t.readOnly }));
}
