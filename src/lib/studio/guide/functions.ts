/**
 * THE STUDIO'S FUNCTION INDEX — `studio-ai-guide` D1.
 *
 * One row per function the person can ask for: the MCP tools and the door operations that carry it, the editor-plugin
 * skills that teach it in depth, what goes live when, and the developer topic it belongs to. Both AI readers hang from
 * this list: the person's Claude reads it through `studio_get_guide` (the text is catalogue copy,
 * `mcp.guide.<id>.{title,ask,steps,live}`), and the open repo's developer page is generated from it.
 *
 * `check:guide` holds it whole against the code: every registered Studio tool and every door operation is in a row,
 * every row has its text in both languages, and the live mode agrees with the tools' annotations and the door's
 * two-phase operations. The `skills` names cross into the editor template, so the provisioner's plugin build checks
 * them (`plugin-skillek.ts`).
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it (the gate does).
 */

/** The developer topics of the open repo's guide (`AGENTS.md`, `docs/guide/<topic>.md`). */
export const GUIDE_TOPICS = ['setup', 'publish', 'content', 'design', 'modules', 'extension-points', 'update', 'hosting'] as const;
export type GuideTopic = (typeof GUIDE_TOPICS)[number];

/**
 * What a function does to the live site.
 * - `read-only`: nothing changes.
 * - `draft`: it writes a draft, a proposal or a stored setting; the live site does not change.
 * - `person-step`: the live site (or a rule Claude follows from then on) changes only by the person's button or yes.
 */
export const GUIDE_LIVE_MODES = ['read-only', 'draft', 'person-step'] as const;
export type GuideLiveMode = (typeof GUIDE_LIVE_MODES)[number];

export type GuideFunction = {
  readonly id: string;
  readonly topic: GuideTopic;
  readonly live: GuideLiveMode;
  readonly tools: readonly string[];
  readonly doorOps: readonly string[];
  readonly skills: readonly string[];
};

const f = (
  id: string,
  topic: GuideTopic,
  live: GuideLiveMode,
  tools: readonly string[],
  doorOps: readonly string[],
  skills: readonly string[],
): GuideFunction => Object.freeze({ id, topic, live, tools: Object.freeze([...tools]), doorOps: Object.freeze([...doorOps]), skills: Object.freeze([...skills]) });

export const GUIDE_FUNCTIONS: readonly GuideFunction[] = Object.freeze([
  f('site-overview', 'content', 'read-only', ['get_site_structure', 'studio_allapot', 'get_page_layout', 'plugin_verzio'], ['verzio', 'sugo', 'allapot', 'lapSzerkezet', 'mezoMutat', 'archivum'], ['studio-navigacio', 'studio-ajto']),
  f('page-text', 'content', 'draft', ['studio_set_page_fields'], ['mezoIr', 'seoIr', 'fejIr', 'elemFelvesz', 'elemTorol', 'elemMozgat', 'ment', 'reloadDraft'], ['lap-szerkesztes', 'studio-ajto']),
  f('page-blocks', 'content', 'draft', [], ['blokkFelvesz', 'blokkTorol', 'blokkMozgat'], ['lap-szerkesztes', 'studio-ajto']),
  f('new-page', 'content', 'draft', ['create_page', 'create_page_template', 'create_legal_page'], ['lapLetrehoz', 'sablonLetrehoz', 'lapKlonoz'], ['uj-layout']),
  f('language-version', 'content', 'person-step', ['create_language_variant'], ['nyelviValtozat'], ['uj-layout']),
  // A second language on the site (site-second-language-guided): its content first, then the switch in code.
  f('site-language', 'content', 'person-step', ['studio_prepare_site_language'], [], []),
  f('publish', 'publish', 'person-step', [], ['kozzetetel', 'draftPublikal', 'lathatova', 'lapLathatova', 'kozzetetelEsElesites', 'draftPublikalEsElesit'], ['kesz-jelentes', 'studio-ajto']),
  f('unpublish-archive', 'publish', 'person-step', [], ['visszavonas', 'lapVisszavon', 'lapArchival', 'lapokArchival', 'lapVisszaallit'], ['studio-ajto']),
  // No tool or door operation of its own: a schedule is `lathatova` with a time, and `publish` owns that operation, so
  // G1/G2 cannot tie this row to the code. Keep its text in step with `publish` and the schedule dialog by hand.
  f('schedule', 'publish', 'person-step', [], [], ['lap-szerkesztes', 'cikk-iras']),
  f('menu', 'content', 'person-step', ['edit_menu'], ['menuSzerkeszt', 'menuKivetel', 'menuKivetelVissza'], ['studio-navigacio', 'studio-ajto']),
  f('page-history', 'content', 'draft', ['studio_get_page_history', 'studio_restore_page_version'], [], ['lap-szerkesztes']),
  f('site-snapshot', 'content', 'person-step', ['studio_list_site_snapshots', 'studio_create_site_snapshot', 'studio_restore_site_snapshot'], [], ['lap-szerkesztes']),
  f('article', 'content', 'draft', ['cikk_letrehoz', 'cikk_blokk_ir', 'cikk_audit', 'studio_set_article_fields', 'studio_set_article_tags', 'add_article_image'], [], ['cikk-iras', 'forras-lap']),
  f('images', 'content', 'draft', ['studio_list_images', 'studio_set_image_alt', 'create_image_upload', 'set_block_image'], ['kepBeallit'], ['kep']),
  f('corner-card', 'content', 'draft', ['list_corner_cards', 'set_page_corner_card'], ['sarokkartyaBeallit'], ['studio-ajto']),
  f('forms', 'content', 'draft', ['studio_list_forms', 'studio_set_form_fields'], [], ['erdeklodesek']),
  f('site-frame', 'content', 'draft', ['get_site_frame', 'set_site_frame_field'], [], ['lap-szerkesztes']),
  f('links', 'content', 'read-only', ['audit_links'], [], ['lap-szerkesztes']),
  f('findability', 'content', 'read-only', ['audit_ai_readiness'], [], ['kereshetoseg', 'ai-lathatosag']),
  f('company-details', 'setup', 'person-step', ['get_company_details', 'set_company_details'], [], ['indulas', 'kereshetoseg']),
  f('go-live', 'setup', 'person-step', ['request_go_live'], [], ['indulas']),
  f('search-console', 'modules', 'person-step', ['get_search_console_status', 'get_search_performance', 'set_search_console_verification'], [], ['kereso-konzol']),
  f('visitor-numbers', 'modules', 'read-only', ['studio_get_visitor_numbers'], [], ['meres']),
  f('measurement', 'modules', 'person-step', ['get_integrations', 'set_integration'], [], ['meres']),
  // `studio-newsletter` D8: `hirlevel` sets the signup up and drafts a campaign; the plugin build checks it against the template (`plugin-skillek.ts`).
  f('newsletter', 'modules', 'person-step', ['studio_get_newsletter_status', 'studio_set_newsletter_signup', 'studio_remove_newsletter_subscriber'], [], ['hirlevel']),
  f('editors', 'setup', 'read-only', ['studio_list_editors'], [], ['studio-navigacio']),
  f('auto-connect', 'setup', 'person-step', ['studio_get_auto_connect', 'studio_set_auto_connect'], [], ['studio-navigacio']),
  f('writing-rules', 'content', 'person-step', ['szabalyok', 'studio_set_skill_supplement', 'studio_add_rule_entry'], [], ['alapszabalyok', 'kozossegi-beallitasok']),
  f('design', 'design', 'person-step', ['create_design_upload', 'get_design', 'analyze_design', 'start_design_job', 'get_design_job', 'get_design_pack', 'submit_design_pack'], [], ['design-valtoztatas', 'tervezesi-brief']),
  f('brand', 'design', 'person-step', ['create_brand_upload', 'set_brand_kit', 'get_brand_kit'], [], ['marka']),
  f('social-post', 'modules', 'person-step', ['create_social_post', 'update_social_post', 'get_social_post', 'list_social_posts', 'discard_social_post', 'duplicate_social_post', 'set_social_post_image', 'render_social_post_image', 'approve_social_post', 'record_social_post_sent'], [], ['kozossegi-poszt']),
  f('guide', 'setup', 'read-only', ['studio_get_guide'], [], ['studio-utmutato', 'segitseg']),
  // `studio-computed-next-step` D4: the order lives in the core; `segitseg` routes the person's question to it.
  f('next-step', 'setup', 'read-only', ['studio_get_next_step'], [], ['segitseg']),
]);

/** The parts of a function's guide text in the catalogue: `mcp.guide.<id>.<part>`. */
export const GUIDE_TEXT_PARTS = ['title', 'ask', 'steps', 'live'] as const;
export type GuideTextPart = (typeof GUIDE_TEXT_PARTS)[number];

export function guideTextKey(id: string, part: GuideTextPart): string {
  return `mcp.guide.${id}.${part}`;
}

/** The function by its id, or `undefined`. */
export function guideFunction(id: string): GuideFunction | undefined {
  return GUIDE_FUNCTIONS.find((x) => x.id === id);
}
