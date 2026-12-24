# Studio feature surface

Generated from `src/lib/studio/feature-surface.ts` by `node --experimental-strip-types scripts/check-feature-surface.mjs --write`. Do not edit by hand.
The dependencies are declared by the authors; the gate checks that they are well formed, not that they match the imports.

## core

Studio core: access, site structure, pages, go-live

- MCP tools: `studio_allapot`, `plugin_verzio`, `szabalyok`, `studio_set_skill_supplement`, `studio_add_rule_entry`, `get_site_structure`, `get_page_layout`, `studio_set_page_fields`, `create_page`, `create_language_variant`, `create_page_template`, `create_legal_page`, `request_go_live`, `studio_list_editors`, `studio_get_guide`, `studio_get_next_step`, `studio_get_auto_connect`, `studio_set_auto_connect`
- Screens: `src/components/studio/indulas-panel.tsx`, `src/components/studio/editors-panel.tsx`, `src/components/studio/lap-keszlet-panel.tsx`, `src/components/studio/new-page-form.tsx`
- Content documents: `editors.json`, `studio/auto-connect.json`, `szabalyok/kiegeszitesek/site-guide.md`
- Settings (environment): `STUDIO_ENABLED`, `STUDIO_SESSION_SECRET`, `STUDIO_OAUTH_SIGNING_SECRET`, `STUDIO_PUBLIC_ORIGIN`, `STUDIO_SITE_URL`, `STUDIO_CONTENT_BACKEND`, `STUDIO_EDITORS_ADMIN`, `STUDIO_PLUGIN_GIT_URL`
- Depends on (declared): none

## site-language

A second site language: its content prepared first, the overview's state line, the new-page form's line and the check:locale-content gate

- MCP tools: `studio_prepare_site_language`
- Screens: `src/components/studio/agent-attekintes-fej.tsx`, `src/components/studio/new-page-form.tsx`
- Content documents: none
- Settings (environment): none
- Depends on (declared): `core`, `menu`

## menu

Site menu

- MCP tools: `edit_menu`
- Screens: `src/components/studio/nav-szerkeszto.tsx`
- Content documents: `nav.hu.json`, `nav.en.json`
- Settings (environment): none
- Depends on (declared): `core`

## page-history

Page versions and site snapshots

- MCP tools: `studio_get_page_history`, `studio_restore_page_version`, `studio_list_site_snapshots`, `studio_create_site_snapshot`, `studio_restore_site_snapshot`
- Screens: `src/components/studio/page-history-dialog.tsx`, `src/components/studio/site-snapshots-panel.tsx`
- Content documents: none
- Settings (environment): none
- Depends on (declared): `core`

## media

Images and uploads

- MCP tools: `studio_list_images`, `studio_set_image_alt`, `create_image_upload`, `set_block_image`
- Screens: `src/components/studio/kep-slot-feltolto.tsx`
- Content documents: none
- Settings (environment): `STUDIO_ASSET_PREFIX`
- Depends on (declared): `core`

## forms

Contact and enquiry forms

- MCP tools: `studio_list_forms`, `studio_set_form_fields`
- Screens: `src/components/studio/urlap-panel.tsx`
- Content documents: none
- Settings (environment): `STUDIO_URLAP_CIMZETT`, `STUDIO_URLAP_FELADO`, `STUDIO_URLAP_RESEND_KEY`
- Depends on (declared): `core`

## newsletter

Newsletter signup

- MCP tools: `studio_get_newsletter_status`, `studio_set_newsletter_signup`, `studio_remove_newsletter_subscriber`
- Screens: none
- Content documents: none
- Settings (environment): `STUDIO_NEWSLETTER_API_KEY`
- Depends on (declared): `core`, `forms`

## articles

Articles

- MCP tools: `add_article_image`, `cikk_audit`, `cikk_letrehoz`, `cikk_blokk_ir`, `studio_set_article_fields`, `studio_set_article_tags`
- Screens: `src/components/studio/cikk-nezet.tsx`
- Content documents: none
- Settings (environment): none
- Depends on (declared): `core`

## audits

Link and AI-readiness audits

- MCP tools: `audit_links`, `audit_ai_readiness`
- Screens: `src/components/studio/kereshetoseg-panel.tsx`
- Content documents: none
- Settings (environment): `STUDIO_AUDIT_BACKEND`
- Depends on (declared): `core`

## search-console

Search Console link

- MCP tools: `get_search_console_status`, `get_search_performance`, `set_search_console_verification`
- Screens: `src/components/studio/kereso-konzol-panel.tsx`
- Content documents: `kereso.json`
- Settings (environment): `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION`, `STUDIO_CONTENT_TOKEN_SERVICE_URL`
- Depends on (declared): `core`

## visitor-numbers

Visitor numbers

- MCP tools: `studio_get_visitor_numbers`
- Screens: `src/components/studio/meres-panel.tsx`
- Content documents: none
- Settings (environment): `STUDIO_CONTENT_TOKEN_SERVICE_URL`
- Depends on (declared): `core`

## integrations

Integrations registry

- MCP tools: `get_integrations`, `set_integration`
- Screens: none
- Content documents: `integrations.json`
- Settings (environment): none
- Depends on (declared): `core`

## design

Design jobs

- MCP tools: `create_design_upload`, `get_design`, `analyze_design`, `start_design_job`, `get_design_job`, `get_design_pack`, `submit_design_pack`
- Screens: `src/components/studio/kinezet-panel.tsx`
- Content documents: none
- Settings (environment): `STUDIO_DESIGN_SERVICE_URL`
- Depends on (declared): `core`, `brand`

## brand

Brand kit

- MCP tools: `create_brand_upload`, `set_brand_kit`, `get_brand_kit`
- Screens: `src/components/studio/marka-panel.tsx`
- Content documents: none
- Settings (environment): none
- Depends on (declared): `core`

## corner-cards

Corner cards

- MCP tools: `list_corner_cards`, `set_page_corner_card`
- Screens: `src/components/studio/sarokkartya-valaszto.tsx`
- Content documents: `sarokkartya.json`
- Settings (environment): none
- Depends on (declared): `core`

## company

Company details and site frame

- MCP tools: `get_company_details`, `set_company_details`, `get_site_frame`, `set_site_frame_field`
- Screens: `src/components/studio/ceg-panel.tsx`, `src/components/studio/keret-panel.tsx`
- Content documents: `ceg.json`
- Settings (environment): none
- Depends on (declared): `core`

## social

Social posts

- MCP tools: `create_social_post`, `update_social_post`, `get_social_post`, `list_social_posts`, `discard_social_post`, `duplicate_social_post`, `set_social_post_image`, `render_social_post_image`, `approve_social_post`, `record_social_post_sent`
- Screens: `src/components/studio/social-poszt-panel.tsx`
- Content documents: none
- Settings (environment): none
- Depends on (declared): `core`
