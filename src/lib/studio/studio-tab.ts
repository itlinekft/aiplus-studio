/**
 * A STUDIO FÜLEI — `studio-menu-structure` D1. A referencia (a referencia-implementáció `studio-mod.ts`
 * `aktivTabFeloldas`, `studio/page.tsx` `TAB_SORREND`) portja; az Agent fül NINCS (háttere nincs).
 *
 * Tisztán adat és feloldó — szerver- és kliens-komponens egyaránt importálja.
 */
export const STUDIO_TABOK = ['elonezet', 'menu', 'cikkek', 'lapok', 'seo', 'indulas', 'ceg', 'keret', 'kozossegi'] as const;

export type StudioTab = (typeof STUDIO_TABOK)[number];

/**
 * The tabs' labels as catalogue keys (`studio-i18n-en` D2): this module is imported by client components, so it
 * returns codes; the client resolves them with `useTranslations` under the Studio's provider, the server with
 * `resolveCopy`.
 */
export const TAB_LABEL_KEY = Object.fromEntries(STUDIO_TABOK.map((t) => [t, `studio.tabs.${t}`])) as {
  readonly [T in StudioTab]: `studio.tabs.${T}`;
};

export const TAB_KULCS = 'tab';

/** A fül-sor ezt küldi minden váltáskor és mountkor — a lap-szerkesztő ebből tudja, mit rejtsen. */
export const TAB_AKTIV_ESEMENY = 'studio:tab-aktiv';

/** BEJÖVŐ kérés a fül-sornak (`batch-lifecycle-mezomutat` D6): az ajtó `mezoMutat`-ja erre vált fület. */
export const TAB_VALTAS_ESEMENY = 'studio:tab-valtas';

/** A lap-fülek — ezek egy kiválasztott lapról szólnak, lap nélkül üresek. */
export const LAP_TABOK: readonly StudioTab[] = ['elonezet', 'lapok', 'seo'];

/**
 * Az aktív fül. Ismert `?tab=` nyer; lap-fül lap nélkül NEM (üres panelt mutatna). Az
 * alapértelmezés lappal az Előnézet, nélküle a Tartalmak — a referencia `elonezet`-je lap
 * nélkül üres keretet adna.
 */
export function aktivTab(kert: string | null | undefined, vanLap: boolean): StudioTab {
  const t = (kert ?? '').trim() as StudioTab;
  if ((STUDIO_TABOK as readonly string[]).includes(t) && (vanLap || !LAP_TABOK.includes(t))) return t;
  return vanLap ? 'elonezet' : 'cikkek';
}

/**
 * A MENÜ PANEL LAPRA CÉLOZVA — `publish-menu-placement` D5. Az Élesítés `menu_hely_kell` válasza ide
 * visz: `?tab=menu&elhelyez=<lap>`. ⚠ A többi paraméter MARAD (`mod=agent`, `lap=`) — a sima
 * `?tab=menu` a panel-nézetből a teljes nézetbe dobna.
 */
export const ELHELYEZ_KULCS = 'elhelyez';

export function menuHelyUrl(jelenlegi: string, lap: string): string {
  const u = new URL(jelenlegi);
  u.searchParams.set(TAB_KULCS, 'menu');
  u.searchParams.set(ELHELYEZ_KULCS, lap.replace(/^\/+|\/+$/g, ''));
  return u.toString();
}

/**
 * Target Studio URL after archiving the currently open page or article (`BH-15`).
 * Drops the now-archived `?lap=` / `?cikk=` parameters and preserves the active view mode:
 * - agent view → `/studio/?mod=agent`
 * - full view  → `/studio/?mod=teljes&tab=cikkek` (explicit `mod=teljes` prevents a stale `studio_mod=agent` cookie redirect)
 */
export function postArchiveUrl(currentHref: string, view: 'agent' | 'szerkeszto'): string {
  const u = new URL(currentHref);
  u.search = '';
  u.hash = '';
  if (view === 'agent') {
    u.searchParams.set('mod', 'agent');
  } else {
    u.searchParams.set('mod', 'teljes');
    u.searchParams.set(TAB_KULCS, 'cikkek');
  }
  return u.toString();
}

/**
 * THE AGENT VIEW'S PERSON-STEP PANELS — `agent-view-person-steps`. In the Cowork pane (`mod=agent`) these tabs render
 * their panel without the tab row, so the person's buttons (Menü mentése, Jóváhagyom, the company save, Keret publikálása) never need the
 * full view (owner 2026-11-10: the pane stays in the agent view).
 */
// `keret`: the frame's publish (header bar, footer, 404 page, redirects) is the person's step too; Claude's
// `set_site_frame_field` link lands here (page-redirects proof 4.2, 2026-11-28: the link opened the overview instead).
export const AGENT_PANEL_TABOK: readonly StudioTab[] = ['menu', 'kozossegi', 'ceg', 'keret', 'cikkek'];

export function agentPanelTab(kert: string | null | undefined): StudioTab | null {
  const t = (kert ?? '').trim() as StudioTab;
  return AGENT_PANEL_TABOK.includes(t) ? t : null;
}

/** Claude's planned menu operations, carried in the Studio link (`?tab=menu&mod=agent&menuTerv=…`). */
export const MENU_TERV_KULCS = 'menuTerv';

/** The operations as a URL-safe parameter (base64url of the JSON). */
export function menuTervParam(muveletek: readonly unknown[]): string {
  const json = JSON.stringify(muveletek);
  const b64 = typeof Buffer !== 'undefined' ? Buffer.from(json, 'utf8').toString('base64') : btoa(unescape(encodeURIComponent(json)));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The operations back from the parameter, or `null` when it is not a JSON array (the caller validates the items). */
export function menuTervOlvas(param: string | null | undefined): unknown[] | null {
  if (!param || param.length > 8000) return null;
  try {
    const b64 = param.replace(/-/g, '+').replace(/_/g, '/');
    const json =
      typeof Buffer !== 'undefined' ? Buffer.from(b64, 'base64').toString('utf8') : decodeURIComponent(escape(atob(b64)));
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

/** The agent-view link that opens Claude's menu plan pre-filled for the person's save. */
export function menuTervUrl(eredet: string, muveletek: readonly unknown[]): string {
  return `${eredet.replace(/\/+$/, '')}/studio/?${TAB_KULCS}=menu&mod=agent&${MENU_TERV_KULCS}=${menuTervParam(muveletek)}`;
}

/** The same Studio link without Claude's menu plan: a saved plan must not be planned again on the reload. */
export function tervNelkuliUrl(href: string): string {
  const u = new URL(href);
  if (!u.searchParams.has(MENU_TERV_KULCS)) return href;
  u.searchParams.delete(MENU_TERV_KULCS);
  return u.toString();
}

/** The agent overview's entries to the person-step panels: the label's key and an agent-view link for each. */
export function agentBelepok(elotag: string): { tab: StudioTab; cimkeKod: `studio.tabs.${StudioTab}`; href: string }[] {
  const alap = elotag.replace(/\/+$/, '');
  return AGENT_PANEL_TABOK.map((tab) => ({ tab, cimkeKod: TAB_LABEL_KEY[tab], href: `${alap}/studio/?${TAB_KULCS}=${tab}&mod=agent` }));
}

/**
 * THE AGENT VIEW'S TAB ROW — `studio-agent-pane-layout` D1. The row's entries in its order: the overview first, then the
 * person-step panels with Tartalmak leading. `attekintes` is not a `StudioTab`, so the full view's row never sees it.
 */
export type AgentPaneId = 'attekintes' | StudioTab;

/** The panel tabs in the row's order; the same set as `AGENT_PANEL_TABOK` (a unit test holds them together). */
export const AGENT_PANE_ORDER: readonly StudioTab[] = ['cikkek', 'menu', 'kozossegi', 'ceg', 'keret'];

export function agentPaneEntries(elotag: string): { id: AgentPaneId; labelKey: string; href: string }[] {
  const alap = elotag.replace(/\/+$/, '');
  return [
    { id: 'attekintes', labelKey: 'studio.tabs.overview', href: `${alap}/studio/?mod=agent` },
    ...AGENT_PANE_ORDER.map((tab) => ({ id: tab, labelKey: TAB_LABEL_KEY[tab], href: `${alap}/studio/?${TAB_KULCS}=${tab}&mod=agent` })),
  ];
}

/** The current entry: an open page or article belongs to Tartalmak, even with a `?tab=`; else the panel; else the overview. */
export function agentPaneCurrent(agentFul: StudioTab | null, lapUt: string | null, cikkSzlug: string | null): AgentPaneId {
  if (lapUt !== null || cikkSzlug !== null) return 'cikkek';
  return agentFul ?? 'attekintes';
}
