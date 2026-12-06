import { Analytics } from '@vercel/analytics/next';
import { getTranslations } from 'next-intl/server';

import type { Locale } from '@/i18n/routing';
import { barShown, measurementIdFor, ownReopen as needsOwnReopen } from '@/lib/integrations/render';
import { privacyNoticePath } from '@/lib/integrations/privacy-page';
import { publishedPrivacyNoticePage, renderedGa, renderedLeadEvents } from '@/lib/integrations/server';
import { urlFor } from '@/lib/site-map';
import { siteEnv } from '@/lib/site-env';
import { meresKore, sutiSzovegKulcs } from '@/lib/suti-hozzajarulas';
import type { Integraciok } from '@/lib/tenant-szerzodes';
import { berlo } from '@/tenant';
import SutiHozzajarulas from './SutiHozzajarulas';

// Measurement, behind prior consent (Eht. 155. § (4); `src/lib/suti-hozzajarulas.ts`, the `consent-analytics` spec).
//
// GA4: the measurement id reaches the client only on the Vercel PRODUCTION deploy (the public host):
// previews and localhost would otherwise send hits into the same property. VERCEL_ENV is read at build
// time, which is fine for the statically rendered tree — each deploy is built for one environment. The
// CSP allows the Google hosts through the tenant's `integraciok.csp` (script-src + connect-src).
//
// The GA id is the EFFECTIVE one (`port-integrations` D3): the content's `integrations.json` entry when there is one,
// else the tenant file's `gaMeasurementId`. When it comes only from the content, the tenant footer has no
// „Süti-beállítások” button (tenant code keys it to the file), so the bar renders its own (`ownReopen`).
//
// The bar: shown only when the site measures (an effective GA id); on a preview it still records the
// choice, GA just never loads there. With `locale` the bar is shown (the localized site); without it
// (the standalone articles, which carry neither the site's CSS nor its catalogue) only an earlier
// „Elfogadom” loads GA.
//
// Vercel Web Analytics: cookieless, so it runs WITHOUT the consent bar and counts every visitor (GA counts
// only those who accept). Production only, like GA, and only when the tenant enables it
// (`integraciok.vercelWebAnalytics`); the script and its beacon are same-origin (`/_vercel/insights/*`),
// so the CSP's 'self' already covers them.
// Read through the contract, not the tenant's literal types (a sample tenant's `false` would narrow it).
const integraciok: Integraciok = berlo.integraciok;
// studio-vps-mode D2: the deploy kind comes from `SITE_ENV` (a VPS) or `VERCEL_ENV` (Vercel). Vercel Web Analytics keeps
// `VERCEL_ENV` itself: its beacon (`/_vercel/insights`) exists only on Vercel.
const PRODUCTION = siteEnv(process.env) === 'production';
const VERCEL_ANALYTICS = process.env.VERCEL_ENV === 'production' && integraciok.vercelWebAnalytics === true;
const KOR = meresKore(integraciok);

// The privacy link: the site's published privacy notice (`src/lib/integrations/privacy-page.ts`: `/adatkezeles`, …, or
// the core's legal page `/jogi#adatkezeles`), the same page the measurement gate asks for; with none published the link
// is hidden rather than pointing at a 404.
async function adatkezelesHref(locale: Locale): Promise<string | undefined> {
  try {
    const page = await publishedPrivacyNoticePage(locale);
    return page === null ? undefined : urlFor(privacyNoticePath(page), locale);
  } catch (e) {
    console.warn(`[GoogleAnalytics] WARNING the published page list could not be read (${locale}); the bar shows no privacy link: ${(e as Error).message}`);
    return undefined;
  }
}

export default async function GoogleAnalytics({ locale }: { locale?: Locale }) {
  const vercel = VERCEL_ANALYTICS ? <Analytics /> : null;
  const ga = await renderedGa();
  if (!barShown(ga)) return vercel;
  const measurementId = measurementIdFor(ga, PRODUCTION);
  const ownReopen = needsOwnReopen(ga, integraciok.gaMeasurementId);
  const leadEvents = await renderedLeadEvents();
  if (!locale) {
    return (
      <>
        {vercel}
        <SutiHozzajarulas measurementId={measurementId} kor={KOR} leadEvents={leadEvents} />
      </>
    );
  }
  const t = await getTranslations({ locale, namespace: 'consent' });
  return (
    <>
      {vercel}
      <SutiHozzajarulas
        measurementId={measurementId}
        kor={KOR}
        leadEvents={leadEvents}
        privacyHref={await adatkezelesHref(locale)}
        szovegek={{ label: t('label'), text: t(sutiSzovegKulcs(KOR)), accept: t('accept'), reject: t('reject'), more: t('more'), ...(ownReopen ? { settings: t('settings') } : {}) }}
      />
    </>
  );
}
