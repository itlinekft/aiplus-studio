import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import ContactForm from './ContactForm';
import { Mezo } from './blocks/Mezo';
import { cegAdatok } from '@/lib/ceg-adatok';
import { Cimke } from './tema/Szakasz';
import { urlapAdat } from '@/components/urlap/adat';
import type { Kapcsolattarto, Urlap } from '@/lib/urlap/mezok';
import { telHivatkozas, valodiErtek } from '@/lib/valodi-ertek';
import { berlo } from '@/tenant';
import { keretMezo } from '@/lib/oldal-keret/server';

// KAPCSOLAT — a „technologia" téma két alakja. Az űrlap a MAGÉ (`KapcsolatUrlap`, csak ha a blokk
// hordoz `urlap`-ot — `first-tenant-fixes`), a kapcsolattartók a blokkból, az adat a katalógusból (`contact.*`) és a `geo.ts`-ből jön;
// a szöveg-mező csak a címsor (l. a `LandingContactProps` fejlécét).
//
//   `sav`   — a FŐOLDAL záró szakasza (`Fooldal.dc.html`, „Kapcsolat"): akcentus-sáv, balra
//             a nagy cím sötét tintával, jobbra az űrlap a lap földjén álló kártyában, alatta
//             a telefon és az e-mail körvonalas, mono gombként.
//   `lap`   — a kapcsolat-szakasz egy lapon (`Kapcsolat.dc.html`): balra cím és elérhetőség
//             vonal fölött, jobbra az űrlap-kártya a második földön; alatta „hol dolgozunk".
//
// Az azonosító `kapcsolat`: a lapok felhívásai (`/#kapcsolat`) ide ugranak.
export default async function Contact({
  locale,
  heading,
  blockId,
  variant = 'lap',
  path = '/',
  urlap,
  kapcsolattartok,
}: {
  locale: Locale;
  heading?: string;
  blockId?: string;
  variant?: 'sav' | 'lap';
  path?: string;
  urlap?: Urlap;
  kapcsolattartok?: readonly Kapcsolattarto[];
}) {
  const t = await getTranslations({ locale, namespace: 'contact' });
  const demo = berlo.demoCeg !== null;
  // first-run-in-desktop D4a: the company lines from `ceg.json` over the descriptor.
  const c = await cegAdatok();
  const { geoBlock, SERVICE_AREA_CITIES } = c;
  // design-import-complete 2.5: the published frame's paragraph replaces the catalogue's service-area sentences.
  const bevezeto = await keretMezo(locale, 'kapcsolat.bevezeto');
  const bekezdesek = bevezeto ? [bevezeto] : geoBlock.body.map((p) => valodiErtek(p[locale], demo)).filter(Boolean);
  const tc = await getTranslations({ locale, namespace: 'cegadat' });
  const phone = valodiErtek(c.REGISTERED_DETAILS.phone, demo);
  const email = valodiErtek(c.REGISTERED_DETAILS.email, demo);
  const adoszam = valodiErtek(c.REGISTERED_DETAILS.taxNumber, demo);
  const tax = adoszam ? `${tc('adoszam')}: ${adoszam}` : '';
  const adat = await urlapAdat({ urlap, locale, oldal: path, blokk: blockId, telefon: phone, email });
  const emberek = kapcsolattartok ?? [];

  const cim = heading === undefined ? t('heading') : <Mezo b={blockId} ut="heading">{heading}</Mezo>;

  const form = adat ? <ContactForm adat={adat} /> : null;

  if (variant === 'sav') {
    return (
      <section id="kapcsolat" className="tema-szakasz tema-sav">
        <div className="tema-wrap tema-pad grid items-end gap-10 grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))]">
          <div>
            <Cimke />
            <h2 className="m-0 max-w-[14ch] text-[clamp(36px,5vw,68px)] font-medium leading-[1.04] tracking-[-0.035em] text-balance">
              {cim}
            </h2>
            <div className="mt-8 flex flex-wrap gap-3">
              {email ? (
                <a href={`mailto:${email}`} className="tema-btn tema-btn--ink font-mono text-[15px]">
                  {email}
                </a>
              ) : null}
              {phone ? (
                <a
                  href={telHivatkozas(phone)}
                  className="tema-btn tema-btn--ghost font-mono text-[15px] border-[#131210] text-[#131210]"
                >
                  {phone}
                </a>
              ) : null}
            </div>
          </div>
          {form ? (
            <div className="bg-bg-secondary text-text-primary border border-[#131210] p-[clamp(24px,3.5vw,40px)]">{form}</div>
          ) : null}
        </div>
      </section>
    );
  }

  const rowCls =
    'block py-1.5 font-mono text-sm text-text-primary hover:text-accent transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

  return (
    <section id="kapcsolat" className="tema-szakasz border-t border-border">
      <div className="tema-wrap tema-pad grid items-start gap-x-20 gap-y-14 grid-cols-[repeat(auto-fit,minmax(min(100%,360px),1fr))]">
        <div className="flex flex-col gap-7">
          <div>
            <Cimke />
            <h2 className="m-0 max-w-[12ch] text-[clamp(40px,5.6vw,80px)] font-medium leading-[1.02] tracking-[-0.035em] text-balance">
              {cim}
            </h2>
          </div>
          {emberek.length > 0 ? (
            <ul className="m-0 p-0 list-none flex flex-col gap-5 border-t border-border pt-6">
              {emberek.map((sz, i) => {
                const tel = valodiErtek(sz.telefon, demo);
                const mail = valodiErtek(sz.email, demo);
                return (
                  <li key={`${sz.nev}-${i}`}>
                    <p className="m-0 text-base font-medium text-text-primary">{sz.nev}</p>
                    {sz.szerep ? <p className="m-0 font-mono text-xs text-text-muted">{sz.szerep}</p> : null}
                    {tel ? (
                      <a href={telHivatkozas(tel)} className={rowCls}>
                        {tel}
                      </a>
                    ) : null}
                    {mail ? (
                      <a href={`mailto:${mail}`} className={rowCls}>
                        {mail}
                      </a>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex flex-col gap-0.5 border-t border-border pt-6">
              {email ? (
                <a href={`mailto:${email}`} className={rowCls}>
                  {email}
                </a>
              ) : null}
              {phone ? (
                <a href={telHivatkozas(phone)} className={rowCls}>
                  {phone}
                </a>
              ) : null}
            </div>
          )}
          <div className="font-mono text-xs leading-relaxed text-text-muted">
            <p className="m-0">{t('companyName')}</p>
            {c.seatLine ? <p className="m-0">{c.seatLine}</p> : null}
            {tax ? <p className="m-0">{tax}</p> : null}
          </div>
        </div>

        {form ? <div className="bg-bg-secondary border border-border p-[clamp(24px,3.5vw,40px)]">{form}</div> : null}
      </div>

      {/* Hol dolgozunk — a `geo.ts` mondata (NEM székhely: az a `seatLine`, ha be van jegyezve).
          A terv „Irodák" szakaszának helye; városonkénti kártya és térkép helyett a mag
          egyetlen mondata és az ellátott terület felsorolása. */}
      <div className="tema-wrap pb-[clamp(56px,8vw,96px)]">
        <div className="border-t border-border pt-10 max-w-[60ch]">
          <h3 className="m-0 text-[28px] font-medium tracking-[-0.02em]">{geoBlock.heading[locale]}</h3>
          {bekezdesek.map((p, i) => (
            <p key={i} className="m-0 mt-4 text-base leading-[1.55] text-text-lead" {...(bevezeto ? { 'data-keret': 'kapcsolat.bevezeto' } : {})}>
              {p}
            </p>
          ))}
          <p className="m-0 mt-6 font-mono text-sm text-text-secondary">
            <span className="text-text-muted">{geoBlock.areaLabel[locale]}:</span> {SERVICE_AREA_CITIES.join(' · ')}
          </p>
        </div>
      </div>
    </section>
  );
}
