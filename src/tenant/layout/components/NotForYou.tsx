import type { Locale } from '@/i18n/routing';
import { urlFor } from '@/lib/site-map';
import type { LandingNotForYouProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';
import LineMark from './motion/LineMark';
import SpineTick from './motion/SpineTick';

// „Kinek nem való" — a főoldal 7. szekciója, és a fan-out sziget másik zárása.
//
// Taszk:  openspec/changes/site-rebuild/tasks.md 4.7
// Oldal:  src/app/[locale]/kinek-nem-valo/page.tsx (6.3)
// Adat:   src/data/notForYou.ts — UGYANAZ a modul, amiből az oldal dolgozik
//
// MIÉRT VAN EGYÁLTALÁN. Mérve 2026-08-26: a `/kinek-nem-valo` oldalra a
// `/mibe-kerul`-ön kívül SEMMI nem mutatott, a főoldalról és a menüből nulla
// bejövő hivatkozás. Három megírt oldal ült egy szigeten, ahova nem vezetett út.
// Ez a szekció az egyik híd (a másik a `Workflow.tsx` átvezetése).
//
// MIÉRT NINCS BENNE EGYETLEN ÚJ MONDAT SEM. A szekció szövege KÉT FORRÁSBÓL
// jön, és mindkettő már megírt, jóváhagyásra váró anyag:
//   · a cím és a felütés a `notForYouPage` névtérből — betűre az, ami az
//     oldal tetején áll;
//   · az öt helyzet CÍME a `notForYou.ts`-ből, ugyanabból a tömbből, amit az
//     oldal renderel.
// Ez nem takarékosság: ha a szekció saját szöveget kapna, a két felület
// elkezdene külön életet élni, és fél év múlva a főoldal mást tagadna, mint az
// oldal. Egy forrás, két lépték — a lista itt csak a HAT CÍM, az indoklás és a
// „helyettük kit" az oldalon van.
//
// ⚠ A CÉLOLDAL MA `noindex` (a szövege a tulajdonos jóváhagyására vár, 6.3). Ez a link
// ettől ÉRVÉNYES: a `check-sitemap.mjs` R3 szabálya a `nav` és a `deep` szerepre
// köt indexelési kötelezettséget, a `fanout` szerepre nem — a fan-out oldal
// attól még olvasható, hogy a keresőnek nem kínáljuk. Ha az oldal indexre vált,
// ezen a szekción nem kell változtatni.
//
// FORMA: nincs kártya, nincs doboz. A hat tagadás EGY lista, tételenként egy
// akcentus-vonalkával — ugyanaz a legkisebb léptékű szignatúra, ami a Hero
// három állításánál és a `Difference` oszlopainál is a felsorolásjel.
export default function NotForYou({
  props: c,
  locale,
  blockId: b,
}: {
  props: LandingNotForYouProps;
  locale: Locale;
  blockId?: string;
}) {

  return (
    // Vízszintes padding NÉLKÜL a szekción — hogy a szekció bal éle a
    // szövegoszlop éle legyen, és a lapszintű gerinc jelölője elhelyezhető
    // legyen rá elcsúszás nélkül (motion.css · 02).
    <section id="kinek-nem-valo" className="relative px-4 sm:px-6 lg:px-8 py-12 md:py-16">
      <div className="max-w-6xl mx-auto">
        {/* A szakaszjelölő. A konténer vízszintes padding NÉLKÜLI (a padding a
            szekción van), tehát a bal éle BETŰRE a szövegoszlop éle — ugyanaz,
            amihez a `Spine` igazodik. A geometriát a MOTION-SPINE-006 méri. */}
        <SpineTick />
        <LineMark as="h2" frame="fill" wrap className="text-2xl sm:text-3xl font-bold">
          <Mezo b={b} ut="heading">{c.heading}</Mezo>
        </LineMark>

        {/* text-secondary, nem text-muted: a brief §7 tiltólistájának második
            tétele a halvány szürke törzsszöveg. */}
        <p className="mt-8 measure text-lg leading-relaxed text-text-secondary"><Mezo b={b} ut="lede">{c.lede}</Mezo></p>

        {/* A hat cím, indoklás nélkül. Aki egyben magára ismer, annak a
            következő lépés az oldal — ezért van a link közvetlenül a lista
            alatt, és ezért nem ismételjük meg itt a „helyettük kit" felét. */}
        <ul className="mt-10 flex measure flex-col gap-4">
          {c.items.map((item, i) => (
            <li key={item.key} className="flex items-start gap-4">
              <span className="mt-3 h-0.5 w-4 flex-shrink-0 bg-accent" aria-hidden="true" />
              <span className="text-base leading-relaxed text-text-primary sm:text-lg">
                <Mezo b={b} ut={`items/${i}/heading`}>{item.heading}</Mezo>
              </span>
            </li>
          ))}
        </ul>

        {/* A linkszöveg ÖNMAGÁBAN megmondja, hova visz és mit talál ott — egy
            „Tovább →" a fan-out réteg egészét értéktelenné teszi, mert a
            látogató nem tudja, megéri-e a kattintás. Vonal alatta, nem pirula
            körülötte; a hover jele a vonal színe (PersonaPicker másodlagos
            linkjeivel egy nyelven). */}
        <p className="mt-10">
          <a
            href={urlFor('/kinek-nem-valo', locale)}
            className="border-b-2 border-border pb-1 text-base text-text-primary transition-colors hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            <Mezo b={b} ut="moreLink">{c.moreLink}</Mezo>
          </a>
        </p>
      </div>
    </section>
  );
}
