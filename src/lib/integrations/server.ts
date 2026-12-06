/**
 * INTEGRATIONS ON THE SERVER — `port-integrations` D1, D3, D4. The Next-side wiring: the content store and the tenant
 * file's defaults. The site's measurement and the Studio's panel and tools read through here, so all see one answer.
 */
import { cache } from 'react';

import { contentStore } from '@/lib/content-store/server';
import type { Integraciok } from '@/lib/tenant-szerzodes';
import { berlo } from '@/tenant';

import { privacyNoticePage, type PrivacyNoticePage } from './privacy-page';
import { leadEventsOn, readIntegrations, resolveRenderedGa, type ReadResult, type TenantDefaults } from './document';

const tenantFile: Integraciok = berlo.integraciok;

export const tenantDefaults: TenantDefaults & { readonly vercelWebAnalytics: boolean } = {
  gaMeasurementId: tenantFile.gaMeasurementId,
  vercelWebAnalytics: tenantFile.vercelWebAnalytics === true,
};

/** The document, once per render. */
export const siteIntegrations = cache(async (): Promise<ReadResult> => readIntegrations(contentStore().store));

/** The effective GA id for the page being rendered (D3); an unreadable document reads as no GA (D1). */
export async function renderedGa(): Promise<{ readonly id: string | null; readonly source: 'content' | 'tenant' }> {
  return resolveRenderedGa(await siteIntegrations(), tenantDefaults);
}

/** Whether the page's successful submits are counted (`analytics-lead-event` D4). */
export async function renderedLeadEvents(): Promise<boolean> {
  return leadEventsOn(await siteIntegrations());
}

/**
 * The site's privacy-notice page on a locale (`privacy-page.ts`: the first published of a closed list), or `null`.
 * The bar's link reads it on the visitor's locale.
 */
export async function publishedPrivacyNoticePage(locale: string): Promise<PrivacyNoticePage | null> {
  const { readPublishedPagePaths } = await import('@/lib/blocks/read');
  return privacyNoticePage(await readPublishedPagePaths(locale));
}

/**
 * The measurement gate: a privacy notice published on the DEFAULT locale. The bar's link checks the visitor's locale;
 * this gate asks for the canonical one only, so a site whose English notice is not out yet can still measure.
 */
export async function privacyNoticePublished(): Promise<boolean> {
  const { routing } = await import('@/i18n/routing');
  return (await publishedPrivacyNoticePage(routing.defaultLocale)) !== null;
}
