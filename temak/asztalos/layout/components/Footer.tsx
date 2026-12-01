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

// A LÁBLÉC — a téma (asztalos-terv) sötét, négyhasábos lábléce: szómárka + leírás, cégadat,
// elérhetőség, oldalak; alul vonal, alatta a jogi sor.
//
// A LOGIKA VÁLTOZATLAN: a menü a nav-dokumentumból (`role: 'footer'`, csak publikált lapra),
// a cégadat a katalógusból és az `org.ts`-ből, a székhely csak ha be van jegyezve (D7), a
// működési terület a `geo.ts`-ből — EZ NEM SZÉKHELY, hanem az, hogy hol dolgozunk.
//
// ⚠ A hasáb-feliratok a téma saját szavai (a katalógusban nincs rájuk kulcs, a katalógus a
// mag-szerződés része). Nyelvenként itt állnak; ismeretlen nyelven az angol.
const FELIRAT: Record<string, { ceg: string; elerhetoseg: string; oldalak: string; fooldal: string }> = {
  hu: { ceg: 'Műhely', elerhetoseg: 'Elérhetőség', oldalak: 'Oldalak', fooldal: 'Főoldal' },
  en: { ceg: 'Workshop', elerhetoseg: 'Contact', oldalak: 'Pages', fooldal: 'Home' },
};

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
  const f = FELIRAT[locale] ?? FELIRAT.en;

  const elo = new Set((await readPublishedPagePaths(locale)).map((p) => `/${p}`));
  // design-import-complete 3.2: a section entry shows only while its block is in the published page.
  const navDoc = await readNavDocument(locale);
  const eloE = await menuEloSzuro(locale, navDoc, elo);
  const footerMenu = menuFor(navDoc, 'footer', { elo: eloE });
  // design-import-complete 2.5: the footer's text and own links from the published site frame, else the catalogue.
  const lablecSzoveg = (await keretMezo(locale, 'lablec.szoveg')) ?? valodiErtek(c.metaDescription[locale], demo);
  const keretLinkek = await lablecLinkek(locale);

  const label = 'text-[12px] uppercase tracking-[0.12em] text-[var(--color-on-dark-muted)]';
  const link =
    'text-[var(--color-on-dark-body)] hover:text-[var(--color-on-dark-accent)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-on-dark-accent)]';

  return (
    <footer className="mt-auto bg-[var(--color-bg-footer)] text-[var(--color-on-dark-body)]">
      <div className="tema-container pt-16 pb-8 flex flex-col gap-12">
        <div className="grid gap-9 grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))]">
          <div className="flex flex-col gap-3">
            <Logo size="sm" tone="light" />
            <p className="m-0 text-sm leading-relaxed text-[var(--color-on-dark-soft)]">{lablecSzoveg}</p>
          </div>
          <div className="flex flex-col gap-2 text-sm leading-normal">
            <span className={label}>{f.ceg}</span>
            <span>{t('contact.companyName')}</span>
            {c.seatLine ? <span>{c.seatLine}</span> : null}
            <span>{c.geoFooterLine[locale]}</span>
          </div>
          <div className="flex flex-col gap-2 text-sm leading-normal">
            <span className={label}>{f.elerhetoseg}</span>
            {tel ? <span>{tel}</span> : null}
            {mail ? (
              <a href={`mailto:${mail}`} className={link}>
                {mail}
              </a>
            ) : null}
          </div>
          <nav aria-label={t('footer.navLabel')} className="flex flex-col gap-2 text-sm leading-normal">
            <span className={label}>{f.oldalak}</span>
            <a href={urlFor('/', locale)} className={link}>
              {f.fooldal}
            </a>
            {footerMenu.map((item) => (
              <a key={item.href} href={urlFor(item.href!, locale)} className={link}>
                {item.label}
              </a>
            ))}
            {keretLinkek.map((l) => (
              <a key={`keret-${l.key}`} href={l.href} className={link} {...(l.kulso ? { rel: 'noopener' } : {})}>
                {l.cimke}
              </a>
            ))}
            {/* The consent bar's reopen button — only when the tenant measures (no GA id: no bar, no button). */}
            {sutiSavKell(berlo.integraciok) ? (
              <SutiBeallitasokGomb label={t('consent.settings')} className={`${link} text-left`} />
            ) : null}
          </nav>
        </div>
        <div className="pt-6 border-t border-[var(--color-on-dark-line)] flex flex-wrap justify-between gap-4 text-[13px] text-[var(--color-on-dark-muted)]">
          <span>{t('footer.copyright')}</span>
          {adoszam ? <span>{adoszam}</span> : null}
        </div>
      </div>
    </footer>
  );
}
