import { getTranslations } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import ContactForm from './ContactForm';
import { Mezo } from './blocks/Mezo';
import { TartalomKepAbra } from './blocks/TartalomKepAbra';
import { cegAdatok } from '@/lib/ceg-adatok';
import { urlapAdat } from '@/components/urlap/adat';
import type { Kapcsolattarto, Urlap } from '@/lib/urlap/mezok';
import { telHivatkozas, valodiErtek } from '@/lib/valodi-ertek';
import { berlo } from '@/tenant';
import { keretMezo } from '@/lib/oldal-keret/server';
import LineMark from './motion/LineMark';
import SpineTick from './motion/SpineTick';

// Kapcsolat — a lap záró szekciója. Az űrlap működése változatlan
// (ContactForm a kliens-határ); ami változott, az a KERET.
//
// Brief:  a márka-brief (docs/knowledge/) §3 (a vonal a keret) · §7 (mit nem)
// Minta:  src/tenant/layout/components/Hero.tsx · src/tenant/layout/components/About.tsx
// CSS:    src/tenant/layout/styles/motion.css (.lm) — itt nincs @keyframes
//
// AMI INNEN KIKERÜLT, és miért:
//
//  1. `text-center` a szakaszcímen — a főoldal 33 központosított blokkjának
//     egyike. A cím most a szignatúra-vonalon ül, balra zárva.
//  2. `data-animate` — a 63 elemes felúszás-halmaz maradéka. Törölve.
//  3. Az ikonok `w-10 h-10 rounded-lg bg-bg-card border border-border`
//     doboza. Két lekerekített doboz két ikonnal: pontosan az a kártyaforma,
//     amit a lapról ki kell venni. Az ikon marad, a doboza nem.
//  4. `text-text-secondary` az elérhetőségeken. A telefonszám és az e-mail
//     nem másodlagos szöveg, hanem a szekció TARTALMA — tinta-fényerőt kap.
//     (A halvány törzsszöveg 130 előfordulása a brief §7 külön panasza.)
//
// AMI A HELYÉRE LÉPETT: minden elérhetőség egy soron ül, alatta vonal. A sor
// hover-jele nem fényudvar (`.card-hover`), hanem az, hogy a vonal akcentusra
// vált — a szignatúra a legkisebb léptékben. A 08/B `.lnk` primitív (a vonal
// végigfutó cseréje) még nincs meg, ezért ez ma színváltás, nem rajzolás.
/**
 * `heading` + `blockId`: a főoldal `landing-contact` blokkja adja (`landing-page-blocks`).
 * A `/kapcsolat` lap nélkülük hívja, és a katalógus címsorát kapja — l. a
 * `LandingContactProps` fejlécét, hogy a többi mező miért marad a katalógusban.
 *
 * `first-tenant-fixes`: az űrlap CSAK akkor jelenik meg, ha a blokk hordoz `urlap`-ot (a mag
 * `KapcsolatUrlap`-ja küld és mond igazat); a `kapcsolattartok` megadva személyenként egy sort ad
 * a cég-telefon és -cím helyett. Minta-érték (`MINTA:`) nem-demó bérlőn semmiként jelenik meg.
 */
export default async function Contact({
  locale,
  heading,
  blockId,
  path = '/',
  urlap,
  kapcsolattartok,
  kep,
}: {
  locale: Locale;
  heading?: string;
  blockId?: string;
  path?: string;
  urlap?: Urlap;
  kapcsolattartok?: readonly Kapcsolattarto[];
  /** The front page's image slot (`tema.ts` `kepMintak`), drawn after the contact rows; none, nothing. */
  kep?: unknown;
}) {
  const t = await getTranslations({ locale, namespace: 'contact' });
  const tc = await getTranslations({ locale, namespace: 'cegadat' });
  const demo = berlo.demoCeg !== null;
  // first-run-in-desktop D4a: the company lines from `ceg.json` over the descriptor; first-tenant-fixes D6: a
  // sample value shows as nothing on a non-demo tenant.
  const c = await cegAdatok();
  const { geoBlock, SERVICE_AREA_CITIES } = c;
  // design-import-complete 2.5: the published frame's paragraph replaces the catalogue's service-area sentences.
  const bevezeto = await keretMezo(locale, 'kapcsolat.bevezeto');
  const bekezdesek = bevezeto ? [bevezeto] : geoBlock.body.map((p) => valodiErtek(p[locale], demo)).filter(Boolean);
  const phone = valodiErtek(c.REGISTERED_DETAILS.phone, demo);
  const email = valodiErtek(c.REGISTERED_DETAILS.email, demo);
  const adoszam = valodiErtek(c.REGISTERED_DETAILS.taxNumber, demo);
  const tax = adoszam ? `${tc('adoszam')}: ${adoszam}` : '';
  const adat = await urlapAdat({ urlap, locale, oldal: path, blokk: blockId, telefon: phone, email });
  const emberek = kapcsolattartok ?? [];

  // Egy sor: ikon + érték, alatta a vonal. A `group` azért kell, hogy az ikon
  // is a sorral együtt váltson — külön hover-jel két külön jelzés lenne.
  const rowCls =
    'group flex items-center gap-3 border-b border-border py-4 text-text-primary transition-colors hover:border-accent hover:text-accent';
  const iconCls = 'w-5 h-5 flex-shrink-0 text-text-muted transition-colors group-hover:text-accent';

  return (
    // `relative`, vízszintes padding NÉLKÜL — hogy a gerinc és a szakaszjelölő
    // egy függőlegesben maradjon (motion.css 02).
    // Az azonosító `kapcsolat`, nem `contact` — mérve 2026-08-27: a fejléc
    // ötödik menüpontja (`/#kapcsolat`) HALOTT linkre vitt, és vele a /set, a
    // /hogyan-dolgozunk és a /kinek-nem-valo záró CTA-ja is. A projekt többi
    // kapcsolat-szekciója (BbContact, az eoi-oldal) már `kapcsolat`-ot használ;
    // ez az egy volt a kivétel. Azonosító-javítás, nem szövegváltozás.
    <section id="kapcsolat" className="relative px-4 sm:px-6 lg:px-8 py-12 md:py-16 bg-bg-secondary">
      <div className="w-full max-w-6xl mx-auto">
        {/* A szakaszjelölő. A konténer vízszintes padding NÉLKÜLI (a padding a
            szekción van), tehát a bal éle BETŰRE a szövegoszlop éle — ugyanaz,
            amihez a `Spine` igazodik. A geometriát a MOTION-SPINE-006 méri. */}
        <SpineTick />
        {/* A szakaszcím a vonalon ül. `frame="fill"`: a keret itt a tartalmi
            sáv szélessége — ugyanaz a mozdulat, mint a heróban, kisebb léptékben. */}
        <LineMark as="h2" frame="fill" className="text-2xl sm:text-3xl font-bold mb-12">
          {heading === undefined ? t('heading') : <Mezo b={blockId} ut="heading">{heading}</Mezo>}
        </LineMark>

        <div className={`grid grid-cols-1 gap-12 md:gap-16${adat ? ' md:grid-cols-2' : ''}`}>
          {adat ? <ContactForm adat={adat} /> : null}

          {/* Közvetlen elérhetőség — sorok, nem kártyák. */}
          <div>
            {emberek.length > 0 ? (
              // Kapcsolattartók (D6): személyenként egy blokk — név, szerep, majd a saját telefonja és címe
              // ugyanazon a soron-alatta-vonal rajzon, mint a cég elérhetőségei.
              <ul className="space-y-8">
                {emberek.map((sz, i) => {
                  const tel = valodiErtek(sz.telefon, demo);
                  const mail = valodiErtek(sz.email, demo);
                  return (
                    <li key={`${sz.nev}-${i}`}>
                      <p className="font-bold text-text-primary">{sz.nev}</p>
                      {sz.szerep ? <p className="mt-1 text-sm text-text-secondary">{sz.szerep}</p> : null}
                      <ul className="mt-2">
                        {tel ? (
                          <li>
                            <a href={telHivatkozas(tel)} className={rowCls}>
                              <TelefonIkon className={iconCls} />
                              <span className="font-mono">{tel}</span>
                            </a>
                          </li>
                        ) : null}
                        {mail ? (
                          <li>
                            <a href={`mailto:${mail}`} className={rowCls}>
                              <LevelIkon className={iconCls} />
                              <span className="font-mono">{mail}</span>
                            </a>
                          </li>
                        ) : null}
                      </ul>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <ul>
                {phone ? (
                  <li>
                    <a href={telHivatkozas(phone)} className={rowCls}>
                      <TelefonIkon className={iconCls} />
                      {/* A szám adat, tehát mono (brief §5: „ahol adat van, ott mono"). */}
                      <span className="font-mono">{phone}</span>
                    </a>
                  </li>
                ) : null}
                {email ? (
                  <li>
                    <a href={`mailto:${email}`} className={rowCls}>
                      <LevelIkon className={iconCls} />
                      <span className="font-mono">{email}</span>
                    </a>
                  </li>
                ) : null}
              </ul>
            )}

            {/* Cégadat: metaadat, ezért halk vonal fölötte és mono az adószámon. */}
            <div className="mt-10 border-t border-border pt-6 text-sm">
              <p className="text-text-secondary">{t('companyName')}</p>
              {/* Székhely: org.ts-ből, csak ha be van jegyezve (D7). */}
              {c.seatLine ? <p className="mt-1 text-text-secondary">{c.seatLine}</p> : null}
              {tax ? <p className="mt-1 font-mono text-text-muted">{tax}</p> : null}
            </div>
          </div>
        </div>

        {/* ── Hol dolgozunk ─────────────────────────────────────────────────
            ÚJ 2026-09-23. Mérve aznap (Google HU autocomplete,
            meresek/kulcsszavak-2026-09-23.md): a „szoftverfejlesztő cég"
            kiegészítései „…budapesten", „…budapest", „…szeged", „…szegeden" —
            a két város maga a vevő kérdése. A lap eddig EGYET sem mondott ki
            (mérve grep-pel: a `Budapest` szó nulla előfordulás a src/-ben).

            ⛔ EZ NEM A SZÉKHELY, és nem is lesz az. A bejegyzett cím
            közöletlen marad (kereshetoseg.md §6), a Google-profil pontosan
            ezért service-area listázás. Ez egy MÁSIK tény: hol dolgozunk.
            A szöveg a `geo.ts`-ből jön, nem ide írva — ugyanaz a mondat áll a
            láblécben és a /megoldasok/ definíciós blokkjában is.

            Teljes szélességű sor a rács ALATT, nem a jobb hasábban: három
            bekezdés az elérhetőségek mellé zsúfolva szétverné a két oszlop
            arányát, és a szekció tartalma az elérhetőség, nem ez. */}
        <div className="mt-16 border-t border-border pt-10">
          <div className="measure">
            <h3 className="text-lg font-bold">{geoBlock.heading[locale]}</h3>
            {bekezdesek.map((p, i) => (
              <p key={i} className="mt-4 leading-relaxed text-text-secondary" {...(bevezeto ? { 'data-keret': 'kapcsolat.bevezeto' } : {})}>
                {p}
              </p>
            ))}
            {/* Az ellátott terület FELSOROLÁS, és a fenti bekezdés után áll,
                nem helyette: a mondat mondja ki, hogy ezek nem telephelyek,
                hanem ahonnan megbízást vállalunk. Fordított sorrendben ez
                városváltozat-halmaz volna, amit a kereshetoseg.md §1 tilt. */}
            <p className="mt-6 text-sm text-text-secondary">
              {/* A CÍMKE a halkabb, a VÁROSOK a világosabbak: a tartalom a
                  városnév, a „Ellátott terület" csak megnevezi. Fordítva
                  rendeltem meg először, és a képernyőn azonnal látszott, hogy
                  a lap a címkét olvastatja el és a tartalmat halványítja. */}
              <span className="text-text-muted">{geoBlock.areaLabel[locale]}:</span>{' '}
              {SERVICE_AREA_CITIES.join(' · ')}
            </p>
          </div>
        </div>
        <TartalomKepAbra kep={kep} b={blockId} />
      </div>
    </section>
  );
}

function TelefonIkon({ className }: { className: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
      />
    </svg>
  );
}

function LevelIkon({ className }: { className: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
      />
    </svg>
  );
}
