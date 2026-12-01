import { valodiErtek } from '@/lib/valodi-ertek';
import { berlo } from '@/tenant';
import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { urlFor } from '@/lib/site-map';
import { menuFor } from '@/lib/nav/nav-document';
import { readNavDocument } from '@/lib/nav/nav-read';
import { menuEloSzuro } from '@/lib/nav/elo';
import { readPublishedPagePaths } from '@/lib/blocks/read';
import Logo from './Logo';
import { cegAdatok } from '@/lib/ceg-adatok';
import { keretMezo } from '@/lib/oldal-keret/server';
import { lablecLinkek } from '@/lib/oldal-keret/layout';
import { SutiBeallitasokGomb } from '@/components/SutiHozzajarulas';
import { sutiSavKell } from '@/lib/suti-hozzajarulas';

// Ported from Footer.astro — server component, strings via next-intl.
//
// A LÁBLÉC MOST MÁR LINKEL, 2026-08-27. A menü-átterv öt vevői helyzetre szűkíti
// a fejlécet, és ami kikerül belőle, annak kell egy másik hely — különben a
// Tudástárhoz a főoldalról nem vezet út. A lista a `siteMap.ts`-ből jön
// (`role: 'footer'`), nem beírt hrefekből: pontosan ez a szétcsúszás vitte oda a
// dolgot, hogy négy hónapon át három menücél egyetlen sitemapben sem szerepelt.
//
// ⚠ A /kamara és az /articles NINCS itt, pedig az átterv a láblécbe sorolta:
// egyiknek sincs index-oldala, csak `[slug]` route-ja, tehát a link 404-re
// menne. A siteMap node-jainál ott áll ugyanez, hogy a következő kör ne higgye
// kifelejtésnek.
export default async function Footer({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale });
  // `first-tenant-fixes` D6: minta-érték (`MINTA:`) nem-demó bérlőn semmiként jelenik meg.
  const demo = berlo.demoCeg !== null;
  // first-run-in-desktop D4a: the company lines from `ceg.json` over the descriptor.
  const c = await cegAdatok();
  const tel = valodiErtek(c.REGISTERED_DETAILS.phone, demo);
  const mail = valodiErtek(c.REGISTERED_DETAILS.email, demo);
  const adoszamErtek = valodiErtek(c.REGISTERED_DETAILS.taxNumber, demo);
  const adoszam = adoszamErtek ? `${t('cegadat.adoszam')}: ${adoszamErtek}` : '';
  const nav = await getTranslations({ locale, namespace: 'nav' });

  // A lábléc menüje a nav-dokumentumból (1.5). A `role: 'footer'` szűrés a KÓDBAN
  // marad (D1) — a dokumentum a sorrendet és a feliratot adja, nem a szerepet.
  const elo = new Set((await readPublishedPagePaths(locale)).map((p) => `/${p}`));
  // design-import-complete 3.2: a section entry shows only while its block is in the published page.
  const navDoc = await readNavDocument(locale);
  const eloE = await menuEloSzuro(locale, navDoc, elo);
  const footerMenu = menuFor(navDoc, 'footer', { elo: eloE });
  // design-import-complete 2.5: the footer's text and own links from the published site frame, else the catalogue.
  const lablecSzoveg = (await keretMezo(locale, 'lablec.szoveg')) ?? valodiErtek(c.metaDescription[locale], demo);
  const keretLinkek = await lablecLinkek(locale);

  return (
    <footer className="border-t border-border bg-bg-secondary px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto py-12">
        <div className="flex flex-col md:flex-row justify-between items-start gap-8">
          <div>
            <Logo size="sm" />
            <p className="mt-4 text-text-secondary text-sm max-w-xs">{lablecSzoveg}</p>
          </div>
          <div className="text-sm text-text-muted space-y-1">
            <p>{t('contact.companyName')}</p>
            {/* A székhely csak akkor, ha be van jegyezve (org.ts, input 0.11) —
                addig semmi nem állít SZÉKHELYET (seo-geo-visibility D7). */}
            {c.seatLine ? <p>{c.seatLine}</p> : null}
            {/* ⚠ EZ NEM SZÉKHELY, hanem az, hogy hol dolgozunk — a kettő két
                külön tény, és csak a második publikus (geo.ts fejléc). Minden
                lap láblécében áll, mert a városnév egy lapon nem elég: a vevő
                bármelyik lapra érkezhet a keresőből. Mérve 2026-09-23: a
                `Budapest` szó addig nulla előfordulás volt a src/-ben. */}
            <p>{c.geoFooterLine[locale]}</p>
            {adoszam ? <p>{adoszam}</p> : null}
            {mail ? (
              <p>
                <a href={`mailto:${mail}`} className="hover:text-text-primary transition-colors">
                  {mail}
                </a>
              </p>
            ) : null}
            {tel ? <p>{tel}</p> : null}
          </div>
        </div>
        <nav aria-label={t('footer.navLabel')} className="mt-8 flex flex-wrap gap-x-6 gap-y-2">
          {footerMenu.map((item) => (
            <a
              key={item.href}
              href={urlFor(item.href!, locale)}
              className="text-sm text-text-muted hover:text-text-primary transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {item.label}
            </a>
          ))}
          {keretLinkek.map((l) => (
            <a
              key={`keret-${l.key}`}
              href={l.href}
              {...(l.kulso ? { rel: 'noopener' } : {})}
              className="text-sm text-text-muted hover:text-text-primary transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {l.cimke}
            </a>
          ))}
          {/* The consent bar's reopen button — only when the tenant measures (no GA id: no bar, no button). */}
          {sutiSavKell(berlo.integraciok) ? (
            <SutiBeallitasokGomb
              label={t('consent.settings')}
              className="text-sm text-text-muted hover:text-text-primary transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            />
          ) : null}
        </nav>
        <div className="mt-8 pt-8 border-t border-border text-center text-text-muted text-xs">
          {t('footer.copyright')}
        </div>
      </div>
    </footer>
  );
}
