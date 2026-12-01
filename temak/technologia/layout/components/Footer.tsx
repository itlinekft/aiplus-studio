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

// A LÁBLÉC — a „technologia" téma alakjában (`.tema/export/*.dc.html` <footer>): a lap
// legsötétebb földje, balra a logó, jobbra a működési hely és az elérhetőség mono sorban.
// Az ADAT a preseté, változatlanul: a menü a nav-dokumentum `footer` szerepű tételei
// (`menuFor`), a cégadat a katalógusból, a székhely csak ha be van jegyezve (D7), a
// működési hely a `geo.ts`-ből. A terv egysoros láblécét egy második, halk sor egészíti
// ki: a lábléc-menü és a jogi sor — a terv ezekről nem dönt, de a lapnak szüksége van rájuk.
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

  const elo = new Set((await readPublishedPagePaths(locale)).map((p) => `/${p}`));
  // design-import-complete 3.2: a section entry shows only while its block is in the published page.
  const navDoc = await readNavDocument(locale);
  const eloE = await menuEloSzuro(locale, navDoc, elo);
  const footerMenu = menuFor(navDoc, 'footer', { elo: eloE });
  // design-import-complete 2.5: the footer's text and own links from the published site frame. This theme has no
  // catalogue description line, so without a frame nothing changes.
  const lablecSzoveg = await keretMezo(locale, 'lablec.szoveg');
  const keretLinkek = await lablecLinkek(locale);
  const linkek = [
    ...footerMenu.map((item) => ({ key: item.href!, href: urlFor(item.href!, locale), cimke: item.label, kulso: false })),
    ...keretLinkek.map((l) => ({ ...l, key: `keret-${l.key}` })),
  ];

  const linkCls =
    'hover:text-text-primary transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

  return (
    <footer className="bg-bg-deep text-[#a8a49a] border-t border-border">
      <div className="tema-wrap py-10">
        <div className="flex flex-wrap items-center justify-between gap-6 text-sm">
          <Logo size="sm" />
          <div className="flex flex-wrap gap-x-6 gap-y-2 font-mono text-[13px]">
            <span>{c.geoFooterLine[locale]}</span>
            {c.seatLine ? <span>{c.seatLine}</span> : null}
            {mail ? (
              <a href={`mailto:${mail}`} className={linkCls}>
                {mail}
              </a>
            ) : null}
            {tel ? <span>{tel}</span> : null}
          </div>
        </div>

        {lablecSzoveg ? <p className="m-0 mt-6 max-w-[60ch] text-sm leading-relaxed">{lablecSzoveg}</p> : null}

        <div className="mt-8 pt-6 border-t border-border flex flex-wrap items-start justify-between gap-6 text-[13px]">
          {linkek.length || sutiSavKell(berlo.integraciok) ? (
            <nav aria-label={t('footer.navLabel')} className="flex flex-wrap gap-x-6 gap-y-2">
              {linkek.map((l) => (
                <a key={l.key} href={l.href} className={linkCls} {...(l.kulso ? { rel: 'noopener' } : {})}>
                  {l.cimke}
                </a>
              ))}
              {/* The consent bar's reopen button — only when the tenant measures (no GA id: no bar, no button). */}
              {sutiSavKell(berlo.integraciok) ? <SutiBeallitasokGomb label={t('consent.settings')} className={linkCls} /> : null}
            </nav>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap gap-x-6 gap-y-2 font-mono text-xs text-text-muted">
            <span>{t('contact.companyName')}</span>
            {adoszam ? <span>{adoszam}</span> : null}
            <span>{t('footer.copyright')}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
