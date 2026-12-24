/**
 * The Studio's error codes — one closed registry, by surface (`studio-error-registry`, C16 rule 3).
 *
 * Every code the Studio returns to a client is in exactly the list of the surface that returns it (a code shared by two
 * surfaces is in both). A code that never reaches a person or a client is in `BELSO_HIBA_KODOK` with the reason.
 * `error-codes.test.ts` walks `src/lib` and `src/app` with the TypeScript checker and fails on any code-shaped value under
 * a `hiba` or `error` property that no list holds, so the set stays closed. `TROUBLESHOOTING.md` has an entry for every
 * code that is not internal (`scripts/setup/troubleshooting.test.mjs`).
 *
 * ⚠ This module imports nothing but the sign-in and invitation maps, with relative `.ts` paths: Node tests and the
 * scripts load it directly (`scripts/szerkeszto-hatar.mjs` reads the door list from this file's text).
 */
import { BELEPES_HIBAK } from './belepes-hiba.ts';
import { MEGHIVO_HIBAK } from './meghivo-hiba.ts';

/**
 * The editor door (`window.itStudio`, `ajto.ts`): `AjtoHibaKod` is this list's type. The Studio's server actions return
 * the same codes to the pane. The door contract (`npm run hatar`) lists them for the editor plugin.
 */
export const AJTO_HIBA_KODOK = [
  /** Nincs megnyitott lap-szerkesztő (rossz lap, vagy még nem töltött be). */
  'nincs_szerkeszto',
  /** A megadott blokk-id nem szerepel a lapon. */
  'ismeretlen_blokk',
  /** A megadott mező-út nem oldódik fel a blokk props-fáján. */
  'ismeretlen_mezo',
  /** A mező létezik, de nem szöveg, vagy tiltólistás (út-jellegű mezők). */
  'nem_szerkesztheto_mezo',
  /** A blokktípus nincs a lap `allow` listáján, vagy nincs hozzá minta. */
  'nem_engedett_blokktipus',
  /** Az argumentum alakja rossz. */
  'rossz_argumentum',
  /** A művelet létezik, de EBBEN a helyzetben nem építhető meg; az `uzenet` megnevezi. */
  'nem_tamogatott',
  /**
   * A művelet SZERKEZETI (blokk vagy kártya felvétele, törlése, mozgatása), a lap pedig
   * nem az alapnyelven van nyitva. A szerkezet nyelvenként azonos, és az alapnyelvi
   * mentés igazítja a többit (`studio-editor-fields` D6, D7) — a teendő a `hu` lap.
   */
  'szerkezet_zarolva',
  /** A mentés elbukott; az `uzenet` a szerver mondata. */
  'mentes_sikertelen',
  /** A lapnak nincs draftja — nincs mit közzétenni vagy elvetni (`page-draft-layer` D5). */
  'nincs_draft',
  /**
   * 1.16.0 — a tár-lap nincs elhelyezve: se fejléc-menüpont nem mutat rá, se menü-kivételt nem visel
   * (`publish-menu-placement`). Az élesítés NEM futott le. A teendő: hely választása (`menuSzerkeszt`)
   * vagy a kimondott kampány-kivétel (`menuKivetel`), utána ÚJ terv.
   */
  'menu_hely_kell',
  /**
   * A lap-készlet művelete (`studio-page-create`) az adott útra nem végezhető el: az út formája
   * rossz, foglalt, kódbeli lappal ütközik, már létezik, vagy nincs ilyen lap. Az `uzenet` megnevezi.
   */
  'ervenytelen_ut',
  /**
   * ⚠ A belépett szerkesztőnek nincs meg a művelethez kellő KÉPESSÉGE.
   *
   * Külön kód a `mentes_sikertelen`-től, mert a hívó következő lépése más: nem
   * újrapróbálás, hanem más alany vagy más művelet. A gép-alany például SOHA nem kap
   * `content.publish`-t — az újrapróbálás ott végtelen ciklus volna.
   */
  'nincs_jogosultsag',
  // 1.25.0 — `elofizetes_lejart` (1.17.0) is retired: the Studio carries no subscription lock (`studio-no-licence`).
  /**
   * 1.18.0 — az élesre ható művelet ALKALMAZÁSA az ajtón nem nyílik meg (`publish-via-studio-link`): a
   * terv-fázis megy, az élesítés a SZEMÉLY gombja a Studióban. A hívó következő lépése nem újrapróbálás és
   * nem más azonosító, hanem a terv megmutatása és a gomb megnevezése.
   */
  'szemely_teszi_elesre',
  /**
   * ⚠ ÉRDEMI ütközés: ugyanazt a dokumentumot közben más is módosította. A hívó
   * következő lépése az ÚJRAOLVASÁS, nem az újraküldés — a vak újraküldés felülírná
   * a másik szerkesztő munkáját.
   */
  'konfliktus',
  /**
   * 1.15.0 — a `sarokkartyaBeallit` kulcsa nem létező kártya ezen a nyelven. Ugyanaz a kód, mint a közös magé és
   * az MCP-é (`sarokkartya` spec: „Ismeretlen kulcs"); az `uzenet` a választhatókat sorolja. Írás NINCS.
   */
  'ismeretlen_kartya',
  /**
   * ⚠ KIEGÉSZÍTÉS a referenciához képest. A 2. szabály (JSON-szerializálható
   * visszatérés) a referenciában FEGYELEM — minden metódus vigyáz rá. Itt SZERKEZETI:
   * a `haromSzabaly` burkoló minden választ JSON-on átereszt, és ha az érték nem megy
   * át, ez a kód jön vissza. Néma `undefined` helyett nevesített hiba.
   */
  'nem_szerializalhato',
  /** `scheduled-publish` D2: the go-live time is in the past or less than a minute ahead. Nothing is written. */
  'idopont_mult',
  /** `scheduled-publish` D2: the go-live time is more than 366 days ahead. Nothing is written. */
  'idopont_tul_messze',
  // A block's changed link target (`link-mentes.ts`, `link-target-edit` D2/D5).
  'link_ervenytelen',
  // A block's map embed is not an allow-listed provider address (`embed-mentes.ts`, `map-embed` D2). Nothing is written.
  'embed_ervenytelen',
] as const;

/**
 * The MCP tools and the API routes: the `error` field of a refusal (`StudioHiba.error` is this list's type).
 */
export const API_HIBA_KODOK = [
  // The API envelope (`api-valasz.ts`), the transport route, OAuth and the rate brake.
  'bad_request',
  'invalid_request',
  'method_not_allowed',
  'missing_capability',
  'not_found',
  'rate_limited',
  'service_unavailable',
  'unauthenticated',
  // MCP tools: articles, parts, pages, templates, images, the plugin version, the public site's search.
  'kep_kell',
  'kep_vagy_kepek',
  'nincs-talalat',
  'no_plugin_repo',
  'not_configured',
  'page_create_failed',
  'template_create_failed',
  'unknown_article',
  'unknown_part',
  // An article's tags break the tag rule (`article-tags` D1/D2). Nothing is written.
  'invalid_tags',
  // A redirect row of the site frame could never fire (`page-redirects` D3): its old address is a live page, a code
  // route, a reserved prefix or a locale code, or its new address carries a locale prefix. Nothing is written.
  'redirect_from_unservable',
  // Reading a page (`lap-olvasas.ts`).
  'hibas_dokumentum',
  'ismeretlen_nyelv',
  'nincs_lap',
  // A page's earlier versions (`page-history.ts`, `page-version-history` D1/D4).
  'nincs_elozmeny_tar',
  'regi_valtozat_ervenytelen',
  // The site's images and the image's own alt (`media-list.ts`, `media-list` D3).
  'kep_alt_ervenytelen',
  // A named snapshot of the whole site and its restore (`site-snapshot.ts`, `r2-site-snapshot` D9).
  'snapshot_not_found',
  'snapshot_name_invalid',
  'snapshot_unreachable',
  'snapshot_too_large',
  'snapshot_invalid_document',
  // The two-phase plan (`terv.ts`).
  'elavult-terv',
  'terv-megerositest-var',
  // A language variant of a page (`nyelvi-valtozat.ts`).
  'ervenytelen-keres',
  'foglalt-valtozat',
  'nincs-jog',
  'nincs-lap',
  'utkozes',
  // Preparing a second site language (`site-language.ts`, `studio_prepare_site_language`; site-second-language-guided
  // D9). The sixteenth code, `conflict`, is listed with the design upload below.
  'already-prepared',
  'untranslated-fields',
  'unknown-fields',
  'missing-labels',
  'unknown-labels',
  'unsupported-language',
  'base-language',
  'no-permission',
  'stale-plan',
  'publish-gate',
  'privacy-page-not-expected',
  'privacy-page-own-wording',
  'privacy-page-over-limit',
  'privacy-page-fallback',
  'language-already-on',
  // A skill supplement (`skill-supplements.ts`); `nincs-jog`, `elavult-terv` and `utkozes` are above.
  'ervenytelen-skill',
  'nincs-valtozas',
  'tiltott-karakter',
  'tul-hosszu',
  'tul-sok-kiegeszites',
  // The rules-list writer (`rule-list-writer.ts`); `nincs-jog`, `tul-hosszu`, `tiltott-karakter`, `elavult-terv`, `utkozes` are above.
  'duplikalt-bejegyzes',
  'ervenytelen-lista',
  'lista-olvashatatlan',
  'ures-szoveg',
  // The article gate (`article-gate.ts`, `shared-studio-plugin` D4): an unapproved named client (also a social post's
  // blocking finding), unreadable rules lists on a shared site, a hidden or control character. Nothing is written.
  'hidden_character',
  'named_client',
  // On a per-tenant site a social post's named client is this non-blocking finding instead (merge review 4.6).
  'named_client_warning',
  'rule_lists_unreadable',
  // Image upload (`assets.ts`).
  'bad_base64',
  'too_large',
  'unsupported_type',
  // The social image (`social-kep-keres.ts`, `social-kep-rajzolo.ts`).
  'betu_nem_toltheto',
  'hianyzo_betu',
  'json_kell',
  'rajzolas_sikertelen',
  'rossz_keres',
  'szoveg_nem_fer',
  'tul_nagy',
  // The brand kit (`marka/`).
  'bad_ticket',
  'ervenytelen_keszlet',
  'kinezet_elonezeten',
  'kinezet_fut',
  'konfliktus',
  'lekepezes_ketseges',
  'marka_munka_fut',
  'nem_svg',
  'nincs_elonezeten',
  'nincs_jogosultsag',
  'nincs_keszlet',
  'nincs_viewbox',
  'svg_tiltott',
  'terv_elavult',
  // The design upload, read and analysis (`design-feltoltes.ts`, `design-olvasas.ts`, `design-elemzes.ts`,
  // `design-artifact.ts`).
  'analysis_refused',
  'analysis_unavailable',
  'artifact_layout',
  'bad_blob_manifest',
  'bad_canvas',
  'conflict',
  'missing_blob',
  'missing_board',
  'no_design_page',
  'no_such_file',
  'no_such_version',
  'not_a_zip',
  'not_in_whitelist',
  'not_text',
  'ticket_used',
  'too_many_files',
  'unsafe_path',
  // An integration change (`integrations/change.ts`): the publish check found no privacy-notice link.
  'privacy_notice_missing',
  // OAuth's own token endpoint codes (RFC 6749 §5.2, `oauth/token`).
  'invalid_grant',
  'server_error',
  'unsupported_challenge_method',
  'unsupported_grant_type',
  // The JWT bearer grant of auto-connect (`studio-auto-connect` D3, D6): RFC 8707's resource refusal, and ID-JAG's refusal
  // of a valid assertion whose address is no active editor here.
  'access_denied',
  'invalid_target',
  // The express admin setup's endpoint (`studio-auto-connect` D8): RFC 6750's refusal of a missing, foreign, expired or
  // used setup token.
  'invalid_token',
  // An article's body blocks (`cms/blocks.ts`) and saving an article (`cikk-mentes.ts`).
  'article_exists',
  'blank_line',
  'empty_text',
  'h1_heading',
  'image_block',
  'image_text',
  'invalid_slug',
  'iras_sikertelen',
  'unknown_block',
  // A legal page from the company details (`legal-pages/create.ts`, `create_legal_page`).
  'company_details_missing',
  'legal_page_exists',
  'legal_page_too_long',
  'no_explainer_page',
  'page_set_refused',
  // Placing an image on a page (`kep-elhelyezes.ts`) and the corner card (`sarokkartya-beallitas.ts`).
  'bad_url',
  'draft_conflict',
  'meret_ismeretlen',
  'no_such_page',
  'no_such_slot',
  // The design job and its pack (`design-munka/tar.ts`, `design-munka/pack.ts`).
  'answer_too_large',
  'batch_and_file',
  'design_not_buildable',
  'duplicate_file',
  'empty_content',
  'ervenytelen_id',
  'file_too_large',
  'job_running',
  'no_job',
  'no_pack',
  'no_such_batch',
  'no_such_part',
  'not_an_output',
  'nothing_received',
  'nothing_to_submit',
  'pack_done',
  'pack_mismatch',
  'szemely_veti_el',
  // The Search Console reader (`kereso-konzol/kliens.ts`): the state, with `_` for `-`.
  'kotes_nem_igazolt',
  'nem_erheto_el',
  'nincs_bekapcsolva',
  'nincs_ellenorzo_kod',
  'nincs_hozzaferes',
  // A social post: the store's refusals (`social-poszt-tar.ts`).
  'alt_hossz',
  'alt_ismeretlen_kep',
  'cim_kell',
  'csak_ember',
  'csak_youtube',
  'elvetett',
  'ervenytelen_alt',
  'ervenytelen_cel',
  'ervenytelen_cimke',
  'ervenytelen_fajta',
  'ervenytelen_formatum',
  'ervenytelen_hashtag',
  'ervenytelen_ido',
  'ervenytelen_kampany',
  'ervenytelen_kategoria',
  'ervenytelen_kep',
  'ervenytelen_lathatosag',
  'ervenytelen_permalink',
  'ervenytelen_post_id',
  'ervenytelen_video',
  'ervenytelen_visszajelzes',
  'hatterkep_formatum',
  'ido_mult',
  'ismeretlen_platform',
  'ismetlodo_kep',
  'kep_nem_talalhato',
  'kikuldve',
  'mar_kikuldve',
  'mar_letezik',
  'mar_piszkozat',
  'mas_platform',
  'nem_kikuldheto',
  'nincs_jovahagyva',
  'nincs_kikuldve',
  'tul_sok_dia',
  'tul_sok_kep',
  'ures_cim',
  'ures_kepek',
  'ures_szoveg',
  'ures_valtozas',
  'yt_cim_kell',
  // A social post: the blocking findings of its check (`social-poszt.ts`); the first one is the approval's refusal.
  'atiras-kert',
  'demo-jeloles',
  'demo-kep',
  'demo-kep-feltoltott',
  'hashtag-szam',
  'ido-ablak',
  'ido-elmult',
  'kep-arany',
  'kep-darab',
  'kep-formatum',
  'kep-hianyzik',
  'kep-szam',
  'szoveg-hossz',
  'szovegszabaly',
  'yt-cim-hianyzik',
  'yt-cim-hossz',
  'yt-cimke-hossz',
  'yt-ido-lathatosag',
  'yt-kep-arany',
  'yt-kep-meret',
  'yt-tiltott-jel',
  'yt-video-hianyzik',
] as const;

/**
 * The Studio's server actions: codes they return to the pane that are not door codes. The pane shows their `uzenet`.
 */
export const AKCIO_HIBA_KODOK = [
  // Go-live of a draft (`elesites-mentes.ts`): a check refused it.
  'blokkolva',
  // A company-details suggestion changed since the person saw it (`ceg-javaslat.ts`).
  'javaslat_valtozott',
  // `invite-colleague` (`editors/colleague-invite.ts`): the pane's invite, re-issue and revoke.
  'not_allowed',
  'invalid_name',
  'invalid_email',
  'invalid_role',
  'editor_exists',
  'not_invited',
  'unknown_editor',
  'last_active_admin',
  'too_many_invitations',
  'admin_not_from_pane',
  // `invitation-step-up`: a link needs the signed-in admin's own password.
  'wrong_password',
  'password_required',
  // `page-redirects` D3: the pane's frame save passes the frame save's refusal through.
  'redirect_from_unservable',
  // `studio-auto-connect` D4 (`auto-connect.ts`): the admin's auto-connect row. The pane maps each to its catalogue line.
  'invalid_issuer',
  'too_many_issuers',
  'no_pinned_origin',
  'nothing_to_change',
  // 8.3: the MCP tool only narrows; switching on and adding an issuer are the pane's.
  'needs_pane',
] as const;

/** The sign-in page's codes: the keys of `BELEPES_HIBAK` (the map stays where it is). */
export const BELEPES_HIBA_KODOK = Object.keys(BELEPES_HIBAK) as readonly (keyof typeof BELEPES_HIBAK)[];

/** The invitation page's codes: the keys of `MEGHIVO_HIBAK`. */
export const MEGHIVO_HIBA_KODOK = Object.keys(MEGHIVO_HIBAK) as readonly (keyof typeof MEGHIVO_HIBAK)[];

/**
 * Codes that never reach a person or a client, each with the reason. They need no troubleshooting entry; an entry may
 * still name one.
 */
export const BELSO_HIBA_KODOK = {
  elofizetes_lejart: 'Retired in door 1.25.0 (`studio-no-licence`): no path produces it any more; kept registered so the troubleshooting entry D-11 still explains an old log line or an older plugin.',
  http: "The mail sender's result (`mail.ts`): the caller logs it; the person sees the invitation's or the sign-in's own outcome.",
  elerhetetlen: "The mail sender's result (`mail.ts`): the caller logs it; the person sees the invitation's or the sign-in's own outcome.",
  formatum: "The social post's time parser (`social-poszt.ts`): mapped to a sentence before any reply.",
  nem_letezo: "The social post's time parser (`social-poszt.ts`): mapped to a sentence before any reply.",
  hianyzik: 'Why `readOldal` fell back to the protected reading (`oldal/read.ts`): logged; the person sees the page state.',
  olvashatatlan: 'Why `readOldal` fell back to the protected reading (`oldal/read.ts`): logged; the person sees the page state.',
  nincs_kulcs: "The signed console query (`oldal-allapot`, `indexnow-keres`): read by the operator console's client, which logs it.",
  boritek: "The signed console query (`oldal-allapot`, `indexnow-keres`): read by the operator console's client, which logs it.",
  content_token_rejected: "The content token lapsed (`oldal-allapot` console query, answered 503): read by the operator console, which logs it.",
  kulcs: "The signed console query (`oldal-allapot`, `indexnow-keres`): read by the operator console's client, which logs it.",
  alairas: "The signed console query (`oldal-allapot`, `indexnow-keres`): read by the operator console's client, which logs it.",
  ido: "The signed console query (`oldal-allapot`, `indexnow-keres`): read by the operator console's client, which logs it.",
  berlo: "The signed console query (`oldal-allapot`, `indexnow-keres`): read by the operator console's client, which logs it.",
  payload: "The signed console query (`oldal-allapot`, `indexnow-keres`): read by the operator console's client, which logs it.",
  'bad-types': "The public presence route `/api/block-types/` (`live-block-types`): read only by the Studio's own live-type probe, which turns it into the plan's sentence.",
} as const;

/** Every code a person or a client can meet, by surface: each needs a troubleshooting entry. */
export const PERSON_VISIBLE_CODES: Readonly<Record<'door' | 'api' | 'action' | 'signIn' | 'invite', readonly string[]>> = {
  door: AJTO_HIBA_KODOK,
  api: API_HIBA_KODOK,
  action: AKCIO_HIBA_KODOK,
  signIn: BELEPES_HIBA_KODOK,
  invite: MEGHIVO_HIBA_KODOK,
};

/** Every registered code, internal ones included: the scan's closed set. */
export const ALL_ERROR_CODES: ReadonlySet<string> = new Set([
  ...Object.values(PERSON_VISIBLE_CODES).flat(),
  ...Object.keys(BELSO_HIBA_KODOK),
]);

/**
 * The type of an MCP tool's or an API route's `error` code: a reply type uses it instead of `string`. A tool that wraps a
 * door save passes the door's refusal code through unchanged, so the door codes are part of it.
 */
export type ApiHibaKod = (typeof API_HIBA_KODOK)[number] | (typeof AJTO_HIBA_KODOK)[number];
