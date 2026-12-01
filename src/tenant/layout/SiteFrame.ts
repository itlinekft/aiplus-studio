/**
 * TENANT ENTRY POINT: `SiteFrame` — `site-search` 5.3.
 *
 * The site's own header, menu and footer around a core page that has no block document (the visitor's search page).
 * Core reaches the tenant layout only through entry points (check:mag M2), so the frame is one, like `LandingPage`.
 * One file per component, as the other layout entry points (a shared re-export barrel bloats every segment's client JS).
 */
export { default } from '@/tenant/layout/components/SiteFrame';
