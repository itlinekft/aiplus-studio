/**
 * The Studio's feature surface, declared as checked data.
 *
 * Each feature is listed once with the MCP tools it registers, the screens it shows (component
 * files), the content documents it owns, the settings it reads (environment variable names) and
 * the features it depends on. `npm run check:feature-surface` compares this file with the tool
 * catalogue, the component tree, the source and the environment inventory, and regenerates
 * `docs/feature-surface.md` from it.
 *
 * This is a declaration only: nothing here lists, hides or gates anything at run time, and
 * nothing imports it except the gate and the settings registry's test. `dependsOn` is the
 * author's statement; the gate checks that it is well formed, not that it matches the imports.
 */

export type FeatureDeclaration = {
  /** Stable English id. */
  readonly id: string;
  readonly title: string;
  /** Studio MCP tool names, exactly as registered. */
  readonly tools: readonly string[];
  /** Component files under `src/components/` or `src/app/`, relative to the repository root. */
  readonly screens: readonly string[];
  /** Locale-free store document basenames the feature owns. */
  readonly contentKeys: readonly string[];
  /** Environment variable names the feature reads. */
  readonly settings: readonly string[];
  /** Ids of the features this one declares a dependency on. */
  readonly dependsOn: readonly string[];
};

export const FEATURES: readonly FeatureDeclaration[] = [
  {
    id: 'core',
    title: 'Studio core: access, site structure, pages, go-live',
    tools: ['studio_allapot', 'plugin_verzio', 'szabalyok', 'studio_set_skill_supplement', 'studio_add_rule_entry', 'get_site_structure', 'get_page_layout', 'studio_set_page_fields', 'create_page', 'create_language_variant', 'create_page_template', 'create_legal_page', 'request_go_live', 'studio_list_editors', 'studio_get_guide', 'studio_get_next_step', 'studio_get_auto_connect', 'studio_set_auto_connect'],
    screens: ['src/components/studio/indulas-panel.tsx', 'src/components/studio/editors-panel.tsx', 'src/components/studio/lap-keszlet-panel.tsx', 'src/components/studio/new-page-form.tsx'],
    // The last one holds the setting `guide.next_step_offers` (`settings-registry.ts`).
    contentKeys: ['editors.json', 'studio/auto-connect.json', 'szabalyok/kiegeszitesek/site-guide.md'],
    settings: ['STUDIO_ENABLED', 'STUDIO_SESSION_SECRET', 'STUDIO_OAUTH_SIGNING_SECRET', 'STUDIO_PUBLIC_ORIGIN', 'STUDIO_SITE_URL', 'STUDIO_CONTENT_BACKEND', 'STUDIO_EDITORS_ADMIN', 'STUDIO_PLUGIN_GIT_URL'],
    dependsOn: [],
  },
  {
    id: 'site-language',
    title: 'A second site language: its content prepared first, the overview\'s state line, the new-page form\'s line and the check:locale-content gate',
    tools: ['studio_prepare_site_language'],
    screens: ['src/components/studio/agent-attekintes-fej.tsx', 'src/components/studio/new-page-form.tsx'],
    contentKeys: [],
    settings: [],
    dependsOn: ['core', 'menu'],
  },
  {
    id: 'menu',
    title: 'Site menu',
    tools: ['edit_menu'],
    screens: ['src/components/studio/nav-szerkeszto.tsx'],
    contentKeys: ['nav.hu.json', 'nav.en.json'],
    settings: [],
    dependsOn: ['core'],
  },
  {
    id: 'page-history',
    title: 'Page versions and site snapshots',
    tools: ['studio_get_page_history', 'studio_restore_page_version', 'studio_list_site_snapshots', 'studio_create_site_snapshot', 'studio_restore_site_snapshot'],
    screens: ['src/components/studio/page-history-dialog.tsx', 'src/components/studio/site-snapshots-panel.tsx'],
    contentKeys: [],
    settings: [],
    dependsOn: ['core'],
  },
  {
    id: 'media',
    title: 'Images and uploads',
    tools: ['studio_list_images', 'studio_set_image_alt', 'create_image_upload', 'set_block_image'],
    screens: ['src/components/studio/kep-slot-feltolto.tsx'],
    contentKeys: [],
    settings: ['STUDIO_ASSET_PREFIX'],
    dependsOn: ['core'],
  },
  {
    id: 'forms',
    title: 'Contact and enquiry forms',
    tools: ['studio_list_forms', 'studio_set_form_fields'],
    screens: ['src/components/studio/urlap-panel.tsx'],
    contentKeys: [],
    settings: ['STUDIO_URLAP_CIMZETT', 'STUDIO_URLAP_FELADO', 'STUDIO_URLAP_RESEND_KEY'],
    dependsOn: ['core'],
  },
  {
    id: 'newsletter',
    title: 'Newsletter signup',
    tools: ['studio_get_newsletter_status', 'studio_set_newsletter_signup', 'studio_remove_newsletter_subscriber'],
    screens: [],
    contentKeys: [],
    settings: ['STUDIO_NEWSLETTER_API_KEY'],
    dependsOn: ['core', 'forms'],
  },
  {
    id: 'articles',
    title: 'Articles',
    tools: ['add_article_image', 'cikk_audit', 'cikk_letrehoz', 'cikk_blokk_ir', 'studio_set_article_fields', 'studio_set_article_tags'],
    screens: ['src/components/studio/cikk-nezet.tsx'],
    contentKeys: [],
    settings: [],
    dependsOn: ['core'],
  },
  {
    id: 'audits',
    title: 'Link and AI-readiness audits',
    tools: ['audit_links', 'audit_ai_readiness'],
    screens: ['src/components/studio/kereshetoseg-panel.tsx'],
    contentKeys: [],
    settings: ['STUDIO_AUDIT_BACKEND'],
    dependsOn: ['core'],
  },
  {
    id: 'search-console',
    title: 'Search Console link',
    tools: ['get_search_console_status', 'get_search_performance', 'set_search_console_verification'],
    screens: ['src/components/studio/kereso-konzol-panel.tsx'],
    contentKeys: ['kereso.json'],
    settings: ['GOOGLE_SITE_VERIFICATION', 'BING_SITE_VERIFICATION', 'STUDIO_CONTENT_TOKEN_SERVICE_URL'],
    dependsOn: ['core'],
  },
  {
    id: 'visitor-numbers',
    title: 'Visitor numbers',
    tools: ['studio_get_visitor_numbers'],
    screens: ['src/components/studio/meres-panel.tsx'],
    contentKeys: [],
    settings: ['STUDIO_CONTENT_TOKEN_SERVICE_URL'],
    dependsOn: ['core'],
  },
  {
    id: 'integrations',
    title: 'Integrations registry',
    tools: ['get_integrations', 'set_integration'],
    screens: [],
    contentKeys: ['integrations.json'],
    settings: [],
    dependsOn: ['core'],
  },
  {
    id: 'design',
    title: 'Design jobs',
    tools: ['create_design_upload', 'get_design', 'analyze_design', 'start_design_job', 'get_design_job', 'get_design_pack', 'submit_design_pack'],
    screens: ['src/components/studio/kinezet-panel.tsx'],
    contentKeys: [],
    settings: ['STUDIO_DESIGN_SERVICE_URL'],
    dependsOn: ['core', 'brand'],
  },
  {
    id: 'brand',
    title: 'Brand kit',
    tools: ['create_brand_upload', 'set_brand_kit', 'get_brand_kit'],
    screens: ['src/components/studio/marka-panel.tsx'],
    contentKeys: [],
    settings: [],
    dependsOn: ['core'],
  },
  {
    id: 'corner-cards',
    title: 'Corner cards',
    tools: ['list_corner_cards', 'set_page_corner_card'],
    screens: ['src/components/studio/sarokkartya-valaszto.tsx'],
    contentKeys: ['sarokkartya.json'],
    settings: [],
    dependsOn: ['core'],
  },
  {
    id: 'company',
    title: 'Company details and site frame',
    tools: ['get_company_details', 'set_company_details', 'get_site_frame', 'set_site_frame_field'],
    screens: ['src/components/studio/ceg-panel.tsx', 'src/components/studio/keret-panel.tsx'],
    contentKeys: ['ceg.json'],
    settings: [],
    dependsOn: ['core'],
  },
  {
    id: 'social',
    title: 'Social posts',
    tools: ['create_social_post', 'update_social_post', 'get_social_post', 'list_social_posts', 'discard_social_post', 'duplicate_social_post', 'set_social_post_image', 'render_social_post_image', 'approve_social_post', 'record_social_post_sent'],
    screens: ['src/components/studio/social-poszt-panel.tsx'],
    contentKeys: [],
    settings: [],
    dependsOn: ['core'],
  },
];
