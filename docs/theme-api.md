# Public theme API

Generated from `ownership.json` (`tenantApi.themeApi`, `tenantApi.layoutLegacy`) by `scripts/theme-api-doc.mjs`. Do not edit by hand:
run `node scripts/theme-api-doc.mjs --write`.

A theme's layout (`src/tenant/layout/**`, and the `layout/` of `preset/` and `temak/*`) renders the core's block model, so it
imports core modules. This page names the ones you may import, and the ones that are tolerated today but not promised.
Everything else a layout imports from the core is outside the theme API.

Beside this list there are two older seams, which are also stable: the tenant API `@/lib/tenant-api` (see
`docs/extension-points.md`), and the contract modules in `tenantApi.contract`.

## The promise

- A module in the first table is **public**. A change that removes or narrows one of its exports ships as a studio-core
  MAJOR version, or with a migration note in the release notes. A new export is a minor change.
- A module in the second table is **legacy**: the layouts shipped today import it, and it is not promised. It may change
  in any release. Prefer the first table or `@/lib/tenant-api`. The list is frozen: it is only extended by a reviewed
  edit of `ownership.json`, and `check:mag` warns when a layout stops importing an entry.
- `check:mag` M15 fails when a theme the core ships imports a core module that is in neither table, and warns about it
  in a tenant's own `src/tenant/layout`.

## How to ask for a module to be added

Add its path to `tenantApi.themeApi` in `ownership.json` in the core, regenerate this page, and say in the change why the
module is safe to promise. A module in the second table is promoted by moving its path to the first.

## Public: `tenantApi.themeApi`

| Module | Exports |
| --- | --- |
| `src/components/SutiHozzajarulas.tsx` | `SutiBeallitasokGomb`, `default`, `type:SutiSzovegek` |
| `src/components/YouTubeLejatszo.tsx` | `default`, `type:YouTubeLejatszoProps` |
| `src/components/glyphs/Glyphs.tsx` | `Glyph`, `GlyphRow`, `cardGlyphs`, `type:GlyphName`, `type:GlyphProps`, `type:GlyphStep` |
| `src/components/newsletter/NewsletterSignup.tsx` | `default`, `type:NewsletterClasses`, `type:NewsletterSignupData` |
| `src/components/newsletter/data.ts` | `newsletterProps`, `type:NewsletterPropsInput` |
| `src/components/oldal-keret/BlokkHorgony.tsx` | `default` |
| `src/components/oldal-keret/Savbar.tsx` | `default`, `type:SavbarAdat` |
| `src/components/urlap/KapcsolatUrlap.tsx` | `default`, `type:MezoSlot`, `type:UrlapAdat`, `type:UrlapOsztalyok`, `type:UrlapSlotok` |
| `src/components/urlap/adat.ts` | `type:UrlapAdatBe`, `urlapAdat` |
| `src/i18n/navigation.ts` | `Link`, `getPathname`, `redirect`, `usePathname`, `useRouter` |
| `src/i18n/routing.ts` | `routing`, `type:Locale` |
| `src/lib/blocks/block-model.ts` | `ERROR_LABEL`, `FEJ_BLOKK`, `KNOWN_TYPES`, `MENU_KIVETEL_INDOKOK`, `isPublished`, `seoHianyLathatohoz`, `seoHianyUzenet`, `seoRendereleshez`, `type:Block`, `type:BlockInstance`, `type:BlockOf`, `type:BlockPropsMap`, `type:Localized`, `type:MenuKivetel`, `type:MenuKivetelIndok`, `type:Page`, `type:PageDocument`, `type:PageOf`, `type:PageSeo`, `validatePage` |
| `src/lib/blocks/content-blocks.ts` | `CONTENT_BODY_KINDS`, `type:ContentBodyItem`, `type:ContentBodyKind`, `type:ContentCardsProps`, `type:ContentDifferenceProps`, `type:ContentHeader`, `type:ContentItemsProps`, `type:ContentSectionProps`, `type:ContentTableProps`, `type:ContentTone`, `type:NumberedItem` |
| `src/lib/blocks/explainer-blocks.ts` | `type:ContactSectionProps`, `type:ExplainerCtaProps`, `type:ExplainerHeader`, `type:ExplainerSectionProps`, `type:MaterialTag`, `type:MaterialsGridProps`, `type:McpConnectorProps` |
| `src/lib/blocks/kep.ts` | `KEP_MEZO`, `isTartalomKep`, `type:TartalomKep` |
| `src/lib/blocks/landing-blocks.ts` | `type:EvidenceMetric`, `type:KeySplit`, `type:LandingAboutProps`, `type:LandingContactProps`, `type:LandingEvidenceProps`, `type:LandingFaqProps`, `type:LandingHeroProps`, `type:LandingMetricsProps`, `type:LandingNotForYouProps`, `type:LandingPersonaProps`, `type:LandingSolutionsProps`, `type:LandingWorkflowProps`, `type:TimelineItem` |
| `src/lib/blocks/read.ts` | `UNKNOWN_TENANT_BLOCK_SKIPPED`, `allowIgazitas`, `documentKey`, `draftDocumentKey`, `dropUnknownTenantBlocks`, `isUnpublishedDocument`, `readArchivedPagePaths`, `readDocument`, `readDocumentSlugs`, `readDraftDocument`, `readPublishedDocument`, `readPublishedDocumentSlugs`, `readPublishedPagePaths`, `readStorePagePaths`, `resolveEditorPage`, `resolvePage`, `type:EditorPage`, `type:ResolvedPage`, `validateStoredDocument` |
| `src/lib/blocks/solution-blocks.ts` | `CASE_STATUSES`, `type:BlockTitle`, `type:CaseStatus`, `type:Flat`, `type:SolutionBranchCardsProps`, `type:SolutionBuildProps`, `type:SolutionCase`, `type:SolutionCasesProps`, `type:SolutionCtaProps`, `type:SolutionDefinitionProps`, `type:SolutionFaqProps`, `type:SolutionFigureProps`, `type:SolutionModulesProps`, `type:SolutionNotIncludedProps`, `type:SolutionProofProps`, `type:SolutionProseProps`, `type:SolutionSituationProps`, `type:SolutionVideoItem`, `type:SolutionVideoProps`, `type:SolutionWhySeparateProps` |
| `src/lib/ceg-adatok.ts` | `cegAdatok`, `cegAdatokNyers`, `cegAlap`, `type:CegNezet` |
| `src/lib/cms/article-chrome.ts` | `articleChrome`, `articleLang`, `type:ArticleChrome` |
| `src/lib/cms/article-share-image.ts` | `articleShareImage` |
| `src/lib/cms/markdown.ts` | `imgProps`, `inlineNodes`, `okosIdezojel`, `pandocId`, `renderMarkdown`, `textOf`, `type:Figura`, `type:MarkdownOpts`, `type:MdNode` |
| `src/lib/jsonLd.ts` | `articleJsonLd`, `faqDokumentumbol`, `faqJsonLd`, `jsonLdScript`, `organizationJsonLd`, `serviceJsonLd`, `websiteJsonLd` |
| `src/lib/nav/nav-document.ts` | `(all of ./nav-model.ts)`, `loadNavDocument`, `navDocumentFile` |
| `src/lib/nav/nav-read.ts` | `navDocumentKey`, `readNavDocument` |
| `src/lib/oldal-keret/layout.ts` | `lablecLinkek`, `notFoundAdat`, `savbarAdat` |
| `src/lib/oldal-keret/server.ts` | `keretMezo`, `oldalKeret` |
| `src/lib/richText.tsx` | `bold` |
| `src/lib/sarokkartya/kartya.ts` | `BEALLITAS_KULCS`, `FOGLALT_KULCSOK`, `JEL_NEVEK`, `KARTYAK_PREFIX`, `KARTYA_KULCS_RE`, `isJelNev`, `kartyaHibai`, `kartyaKulcs`, `type:JelNev`, `type:KartyaHiba`, `type:Sarokkartya`, `type:SarokkartyaBeallitas`, `validateBeallitas`, `validateSarokkartya` |
| `src/lib/sarokkartya/server.ts` | `feloldLapKartyat` |
| `src/lib/seo.ts` | `SITE_URL`, `localePath`, `ogKep`, `ogLocale`, `pageMetadata`, `type:PageMetaInput`, `verificationMetadata` |
| `src/lib/suti-hozzajarulas.ts` | `BAR_PRESENT_EVENT`, `BEALLITASOK_ESEMENY`, `GA_ID`, `HOZZAJARULAS_MAX_AGE`, `HOZZAJARULAS_SUTI`, `gaSutik`, `gaTorloSorok`, `gtagIndito`, `meresBetoltheto`, `meresKore`, `olvasValasz`, `sendLeadEvent`, `sutiSavKell`, `sutiSzovegKulcs`, `type:LeadEvent`, `type:MeresKore`, `type:Valasz`, `valaszSor` |
| `src/lib/urlap/mezok.ts` | `ALAP_MEZOK`, `CIMKE_MAX`, `ERTEK_HATAR`, `GOMB_MAX`, `JELOLO_ERTEK`, `KAPCSOLATTARTO_MAX`, `KAPCSOLAT_TIPUSOK`, `MEZO_FAJTAK`, `MEZO_MAX`, `NOTICE_MAX`, `OPCIOS_FAJTAK`, `OPCIO_MAX`, `PLACEHOLDER_MAX`, `STEP_MAX`, `SUBJECT_MAX`, `SZOVEGES_FAJTAK`, `THANKS_MAX`, `THANKS_TEXT_MAX`, `adatkezelesHianyzik`, `adatkezelesHivatkozas`, `dokumentumUt`, `fieldSteps`, `kapcsolatBlokkHibak`, `kapcsolattartoHibak`, `mezoKulcsok`, `submissionCondition`, `type:Adatkezeles`, `type:KapcsolatBovites`, `type:Kapcsolattarto`, `type:MezoFajta`, `type:OptionRule`, `type:ThanksRule`, `type:Urlap`, `type:UrlapMezo`, `urlapHibak`, `urlapMezoi` |
| `src/lib/utils.ts` | `cn` |
| `src/lib/youtube.ts` | `durationLabel`, `youtubeEmbedSrc`, `youtubeEmbedUrl`, `youtubeId`, `youtubePlaylistId`, `youtubePlaylistUrl`, `youtubeWatchInList`, `youtubeWatchUrl` |

## Legacy, not promised: `tenantApi.layoutLegacy`

| Module | Exports |
| --- | --- |
| `src/lib/blocks/content-page.ts` | `CONTENT_TEMPLATE`, `contentPageMetadata`, `readContentDocument`, `type:ContentDocument` |
| `src/lib/blocks/content-plan.ts` | `LAST_SECTION_PAD`, `LEAD_GAP`, `OWN_FRAME_TYPES`, `TONE_CLASS`, `bodyMargins`, `planContentSections`, `type:ContentSectionPlan` |
| `src/lib/blocks/document-key.ts` | `LANDING_PATH`, `PAGES_ARCHIVE_PREFIX`, `PAGES_DRAFT_PREFIX`, `PAGES_PREFIX`, `ROUTE_HOSTED`, `archiveDocumentKey`, `archiveDraftKey`, `belsoUtOf`, `documentKey`, `draftDocumentKey`, `draftKeyPath`, `isRouteHosted`, `publicPathOf`, `storePathOf` |
| `src/lib/blocks/image-variants.ts` | `SIZES`, `VARIANT_WIDTHS`, `hasVariants`, `imageSrcSet`, `parseVariantWidth`, `variantUrl`, `variantWidths` |
| `src/lib/blocks/inbound-link.ts` | `inboundLabelsFor`, `inboundLinkText` |
| `src/lib/blocks/landing-number.ts` | `landingNumber` |
| `src/lib/blocks/landing-plan.ts` | `LANDING_HERO_TYPE`, `LANDING_SURFACE`, `planLanding`, `type:LandingSectionPlan`, `type:LandingSurface` |
| `src/lib/blocks/lift.ts` | `liftDefinition`, `liftFaq`, `liftFigure`, `liftProof` |
| `src/lib/blocks/owns-section.ts` | `OWNS_SECTION_TYPES` |
| `src/lib/blocks/registry.ts` | `KNOWN_TYPES`, `type:BlockPropsByType`, `type:BlockType` |
| `src/lib/blocks/section-config.ts` | `planSections`, `seamCount`, `type:SectionPlan`, `type:Surface` |
| `src/lib/blocks/templates.ts` | `KNOWN_TEMPLATES`, `L1_LANDING_ALLOW`, `L2_SOLUTION_ALLOW`, `L3_INDEX_ALLOW`, `L4_CONTENT_ALLOW`, `L5_EXPLAINER_ALLOW`, `L5_MATERIALS_ALLOW`, `TEMPLATES`, `allowFor`, `type:KnownTemplateKey`, `type:SolutionHeader`, `type:SolutionPage`, `type:TemplateDefinition` |
| `src/lib/cms/article-document.ts` | `ARTICLE_ERROR_LABEL`, `ARTICLE_TYPE`, `articleBlocks`, `articleLastModified`, `isArticlePublished`, `isArticleScheduled`, `type:ArticleDocument`, `validateArticle` |
| `src/lib/mcp/publikus-katalogus.ts` | `PUBLIC_TOOLS`, `TENANT_UTOTAG` |
| `src/lib/mcp/vegpont.ts` | `CSATLAKOZO_LAP_UT`, `LLMS_TXT_UT`, `MCP_VEGPONT_UT` |
| `src/lib/nav/elo.ts` | `menuEloSzuro` |
| `src/lib/oldal/article-frame-parts.ts` | `articleFrameParts`, `type:ArticleFrameParts` |
| `src/lib/oldal/kapcsolat-cel.ts` | `KAPCSOLAT_HORGONY`, `KAPCSOLAT_LAP`, `contactButtonRepeatsMenu`, `contactEntriesOnTop`, `isContactHref`, `kapcsolatCel`, `kodosKapcsolatLinkek`, `type:ContactCheckEntry`, `type:HeaderEntry`, `type:KapcsolatCel`, `type:KodosLink`, `vanKapcsolatSzakasz` |
| `src/lib/sortores.ts` | `SORTORES`, `SORTORES_JEL`, `kanonikus`, `mezobeJelolve`, `mezobolErtek`, `sorokra`, `toresNelkul`, `vanTores` |
| `src/lib/valodi-ertek.ts` | `mintaErtek`, `mintaNelkul`, `telHivatkozas`, `valodiErtek` |
