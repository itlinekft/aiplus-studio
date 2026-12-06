import type { Metadata } from 'next';
// ⚠ A betűk importja a CSS-importok ELŐTT áll, mint az eredeti `next/font` import: a
// sorrend a CSS-darabolást dönti el (mérve 2026-09-28: a CSS-importok UTÁN a betű-CSS a
// `motion.css`-sel egy fájlba olvadt, és minden lapról eltűnt egy `<link rel=stylesheet>`).
import { htmlClassName } from '@/tenant/fonts';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { setRequestLocale, getTranslations } from 'next-intl/server';
import { routing, type Locale } from '@/i18n/routing';
import { clientMessages } from '@/i18n/clientMessages';
import { SITE_URL, pageMetadata, verificationMetadata } from '@/lib/seo';
import { berlo } from '@/tenant';
import { MotionMode } from '@/tenant/layout/gyoker';
// The core's own base rules (pointer cursor on controls) load after the tenant's styles, in the `base` layer.
import '@/components/oldal-keret/core-base.css';
import GoogleAnalytics from '@/components/GoogleAnalytics';
import DemoCegSav from '@/components/DemoCegSav';
import { organizationJsonLd, jsonLdScript, websiteJsonLd } from '@/lib/jsonLd';
import { oldalKapu } from '@/lib/oldal/server';
import { cegAdatok } from '@/lib/ceg-adatok';
import { defaultMetadata } from '@/lib/default-metadata';
import { futasidejuEllenorzoKod } from '@/lib/kereso-konzol/szerver';

// A betűk a bérlőé (`src/tenant/fonts.ts`): a `next/font` modul-szintű, literál hívást kíván.

// ⚠ A NYELV-KAPU a lenti `hasLocale` + `notFound()` (`store-page-catch-all` D3). A korábbi
// `dynamicParams = false` a GYEREK-szegmensekre is kiterjedt (mérve: listán kívüli tárbeli út 404),
// tehát a build után keletkezett lapot is elnyelte. Nélküle a pontos gyökér-út (`/foo.txt`) —
// az eredeti ok (seo-geo-visibility D1, akkor 500) — mérve 404.

// Static rendering (design D12): pre-generate both locales so the tree is not
// forced into dynamic rendering by next-intl.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'meta' });
  // a template sample line is never the site's title or description (`default-metadata.ts`)
  const defaults = defaultMetadata({
    title: t('title'),
    // design D4a: `ceg.json`'s `leiras` over the catalogue's sentence
    description: (await cegAdatok()).metaDescription[locale as Locale] ?? t('description'),
    siteName: berlo.azonossag.displayName,
  });
  return {
    metadataBase: new URL(SITE_URL),
    // `kereso-konzol` D6: the token the person set in the Studio, read at request time
    ...verificationMetadata(await futasidejuEllenorzoKod()),
    ...pageMetadata({
      locale,
      path: '/',
      title: defaults.title,
      description: defaults.description,
    }),
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // Enable static rendering for this request (design D12 — mandatory in every
  // layout AND page; without it next-intl opts the whole tree into dynamic).
  setRequestLocale(locale);

  // ⚠ CSAK a globális namespace-ek mennek a kliensre. `messages` prop nélkül a
  //   next-intl a TELJES katalógust szerializálná minden lap HTML-jébe — l.
  //   `src/i18n/clientMessages.ts`, és a MOTION-PAYLOAD-001 kaput.
  const messages = await clientMessages();
  // first-run-in-desktop D2: a new tenant's descriptor still holds sample values; nothing of it goes out while gated
  const epul = await oldalKapu();

  const webhely = websiteJsonLd(berlo.azonossag.displayName, SITE_URL);
  return (
    <html lang={locale} className={htmlClassName}>
      <body className="min-h-screen bg-bg-primary text-text-primary antialiased">
        {/* Organization schema. Restates what the page already says — never an
            extra claim made only to machines; see src/data/org.ts. */}
        {epul ? null : (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: jsonLdScript(organizationJsonLd(await cegAdatok())) }}
          />
        )}
        {/* `kereshetoseg-skill` D5: the site's name and home URL, once per page. */}
        {epul || !webhely ? null : <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(webhely) }} />}
        <MotionMode />
        <DemoCegSav locale={locale} />
        <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>
        <GoogleAnalytics locale={locale} />
        {/* ⚠ 2026-08-19 — a ScrollReveal leszerelve, 2026-08-26 óta a fájl sincs meg
            (docs/archive/README.md). Ez adta hozzá az
            `.animate-pending` osztályt, amitől a főoldal 63 eleme felúszott
            (49 staggerelt késleltetéssel). A CSS-oldali no-op már a helyén
            van (globals.css), de a JS is kikerül: felesleges
            IntersectionObserver + 1500 ms fallback időzítő minden oldalon.
            A helyére a szignatúra-vonal lép — ott a mozgásnak állítása van. */}
      </body>
    </html>
  );
}
