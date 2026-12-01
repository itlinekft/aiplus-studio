import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import ContactForm from './ContactForm';
import { Mezo } from './blocks/Mezo';
import { cegAdatok } from '@/lib/ceg-adatok';
import { urlapAdat } from '@/components/urlap/adat';
import type { Kapcsolattarto, Urlap } from '@/lib/urlap/mezok';
import { telHivatkozas, valodiErtek } from '@/lib/valodi-ertek';
import { berlo } from '@/tenant';
import { keretMezo } from '@/lib/oldal-keret/server';

// KAPCSOLAT — a téma (asztalos-terv kapcsolat-lapja): balra a világos kártyában az űrlap,
// jobbra az elérhetőségek definíció-listája, alatta a terület-helyőrző és a működési terület.
//
// A LOGIKA A MAGÉ: az űrlap a mag `KapcsolatUrlap`-ja (`first-tenant-fixes`: csak ha a blokk hordoz
// `urlap`-ot; a mezők a blokké), a kapcsolattartók a blokkból, a telefon, az e-mail és a cégadat a
// katalógusból, a székhely csak ha be van jegyezve (D7), a „hol dolgozunk" a `geo.ts`-ből — EZ
// NEM SZÉKHELY. A szakasz azonosítója `kapcsolat`: a lapok felhívásai erre a horgonyra ugranak.
//
// A címsor: a főoldal `landing-contact` blokkja és a `contact-section` adja; nélküle a katalógusé.
//
// ⚠ A definíció-lista feliratai a téma szavai (a katalógusban nincs rájuk kulcs).
const FELIRAT: Record<string, { elerhetoseg: string; telefon: string; email: string; ceg: string }> = {
  hu: { elerhetoseg: 'Elérhetőség', telefon: 'Telefon', email: 'E-mail', ceg: 'Cégadat' },
  en: { elerhetoseg: 'Contact details', telefon: 'Phone', email: 'E-mail', ceg: 'Company' },
};

export default async function Contact({
  locale,
  heading,
  blockId,
  path = '/',
  urlap,
  kapcsolattartok,
}: {
  locale: Locale;
  heading?: string;
  blockId?: string;
  path?: string;
  urlap?: Urlap;
  kapcsolattartok?: readonly Kapcsolattarto[];
}) {
  const t = await getTranslations({ locale, namespace: 'contact' });
  const f = FELIRAT[locale] ?? FELIRAT.en;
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

  const dt = 'text-[12px] uppercase tracking-[0.12em] text-text-muted';
  const dd = 'm-0 text-lg font-medium text-text-primary';
  const sor = 'flex flex-col gap-1 pb-[18px] border-b border-border';

  return (
    <section id="kapcsolat" className="scroll-mt-16">
      <div className="tema-container py-16 md:py-24 flex flex-col gap-12">
        <h2 className="tema-h2 max-w-[720px]">
          {heading === undefined ? t('heading') : <Mezo b={blockId} ut="heading">{heading}</Mezo>}
        </h2>

        <div className="grid items-start gap-12 grid-cols-1 lg:grid-cols-3">
          {adat ? (
            <div className="lg:col-span-2 min-w-0 rounded-md border border-border bg-bg-secondary p-[clamp(24px,4vw,40px)]">
              <ContactForm adat={adat} />
            </div>
          ) : null}

          <aside className="flex flex-col gap-7 min-w-0">
            <div className="flex flex-col gap-[22px]">
              <h3 className="m-0 text-[30px] font-normal leading-tight" style={{ fontFamily: 'var(--font-display)' }}>
                {f.elerhetoseg}
              </h3>
              <dl className="m-0 flex flex-col gap-[18px]">
                {emberek.map((sz, i) => {
                  const tel = valodiErtek(sz.telefon, demo);
                  const mail = valodiErtek(sz.email, demo);
                  return (
                    <div key={`${sz.nev}-${i}`} className={sor}>
                      <dt className={dt}>{sz.szerep ?? f.elerhetoseg}</dt>
                      <dd className={dd}>{sz.nev}</dd>
                      {tel ? (
                        <dd className="m-0 text-base text-text-primary">
                          <a href={telHivatkozas(tel)} className="hover:text-accent transition-colors">
                            {tel}
                          </a>
                        </dd>
                      ) : null}
                      {mail ? (
                        <dd className="m-0 text-base text-text-primary">
                          <a href={`mailto:${mail}`} className="hover:text-accent transition-colors break-all">
                            {mail}
                          </a>
                        </dd>
                      ) : null}
                    </div>
                  );
                })}
                {emberek.length === 0 && phone ? (
                  <div className={sor}>
                    <dt className={dt}>{f.telefon}</dt>
                    <dd className={dd}>
                      <a href={telHivatkozas(phone)} className="hover:text-accent transition-colors">
                        {phone}
                      </a>
                    </dd>
                  </div>
                ) : null}
                {emberek.length === 0 && email ? (
                  <div className={sor}>
                    <dt className={dt}>{f.email}</dt>
                    <dd className={dd}>
                      <a href={`mailto:${email}`} className="hover:text-accent transition-colors break-all">
                        {email}
                      </a>
                    </dd>
                  </div>
                ) : null}
                <div className="flex flex-col gap-1">
                  <dt className={dt}>{f.ceg}</dt>
                  <dd className="m-0 text-base leading-[1.6] text-text-primary">
                    {t('companyName')}
                    {c.seatLine ? (
                      <>
                        <br />
                        {c.seatLine}
                      </>
                    ) : null}
                    {tax ? (
                      <>
                        <br />
                        <span className="text-text-muted">{tax}</span>
                      </>
                    ) : null}
                  </dd>
                </div>
              </dl>
            </div>
            <div className="tema-ph aspect-[4/3]" aria-hidden="true" />
            <div className="flex flex-col gap-2 text-sm leading-[1.6] text-text-secondary">
              <p className="m-0 font-semibold text-text-primary">{geoBlock.heading[locale]}</p>
              {bekezdesek.map((p, i) => (
                <p key={i} className="m-0" {...(bevezeto ? { 'data-keret': 'kapcsolat.bevezeto' } : {})}>
                  {p}
                </p>
              ))}
              <p className="m-0">
                <span className="text-text-muted">{geoBlock.areaLabel[locale]}:</span> {SERVICE_AREA_CITIES.join(' · ')}
              </p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
