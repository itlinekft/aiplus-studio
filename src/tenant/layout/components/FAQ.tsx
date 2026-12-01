import type { Locale } from '@/i18n/routing';
import type { LandingFaqProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';
import { richText } from './solutions/richText';
import LineMark from './motion/LineMark';
import SpineTick from './motion/SpineTick';

// GYIK — öt kifogás, natív <details>/<summary> nyitással (MÉRVE: 690 px).
//
// Minta:  src/tenant/layout/components/Hero.tsx  (a kanonikus példa — ugyanaz a nyelv)
// Brief:  a márka-brief (docs/knowledge/) §3 (a vonal a keret, a fej elfordul)
//         · §4/B (a megkülönböztetést a SZERKEZET viszi) · §6 (kemény szabályok)
// CSS:    src/tenant/layout/styles/motion.css (.lm) — itt nincs @keyframes és nincs saját mozgás
//
// AMI INNEN KIKERÜLT, és miért — mind mért slop-jel volt a 15 szekciós,
// 12 208 px-es főoldalon:
//
//  1. `text-center` + `mb-12` a szakaszcímen (a lap 33 központosított blokkjából
//     egy). Most balra zárt: a vonal balról jobbra rajzol, a szöveg is onnan indul.
//  2. `data-animate` a szekción — a 63 felúszó elem egyike. A slop
//     definíciója (2026-08-18) nem színről szól, hanem mozgásról: minden
//     vizuális elem, ami be-, ki- vagy átcsúszik, bejön vagy kimegy.
//  3. A kártyadoboz mind az öt tételen:
//     `border border-border rounded-lg bg-bg-card overflow-hidden`.
//     Az `overflow: hidden` nem csak doboz volt: SCROLL CONTAINERT csinál, és
//     némán elnyeli a leszármazottak `view()` idővonalát (a referencia-kör mért
//     tanulsága, motion.css fejléc) — a szignatúra-vonal rajzolása ezen a
//     dobozon belül el sem indult volna.
//  4. A `+` jel `group-open:rotate-45`-tel, `text-text-muted` színnel. Univerzális
//     akkordeon-glifa, ami semmit nem mond a márkáról. A helyén ugyanaz az EGY
//     mozdulat áll, ami a logón és a hero-n: a RAJZOLÓ FEJ. Zárva függőlegesen
//     áll a vonal végén, akcentussal (ez a mozgó piros szerepe, §3); nyitáskor
//     90°-ot fordul, belefekszik a vonalba, és tintára vált — pontosan a §3
//     koreográfiájának 2. és 3. lépése, csak a legkisebb léptékben.
//
// AMI MARADT: a natív <details>. Nulla JS, billentyűzetről működik, keresésre
// és nyomtatásra a böngésző nyitja — ezt semmilyen React-akkordeon nem adja
// vissza. A nyitás/zárás grid-rows átmenete a globals.css `.faq-content`-je.
//
// A NYITOTT TÉTEL JELE a válasz alatti akcentus-vonal. Azért a feltárt sávon
// BELÜL van, és nem `group-open:` állapotosztállyal a <details> alatt: zárt
// állapotban a böngésző a summary-n kívüli tartalmat nem rendereli
// (`content-visibility: hidden`), tehát az onnan induló átmenet úgysem futna
// le — a vonal így a nyitással együtt tárul fel, animált ürügy nélkül.

export default function FAQ({
  props: c,
  locale,
  blockId: b,
}: {
  props: LandingFaqProps;
  locale: Locale;
  blockId?: string;
}) {

  return (
    // A vízszintes padding a BELSŐ konténeren van, a szekción nincs: így a
    // szekció bal éle a szövegoszlop éle, és a lapszintű gerinc jelölője
    // (`.spine-tick`) elhelyezhető rá anélkül, hogy elcsúszna (motion.css · 02).
    <section className="relative px-4 sm:px-6 lg:px-8 py-12 md:py-16">
      <div className="max-w-6xl mx-auto">
        {/* A szakaszjelölő. A konténer vízszintes padding NÉLKÜLI (a padding a
            szekción van), tehát a bal éle BETŰRE a szövegoszlop éle — ugyanaz,
            amihez a `Spine` igazodik. A geometriát a MOTION-SPINE-006 méri. */}
        <SpineTick />
        <LineMark as="h2" frame="fill" wrap className="text-2xl sm:text-3xl font-bold">
          <Mezo b={b} ut="heading">{c.heading}</Mezo>
        </LineMark>

        {/* A kifogások oszlopa szűkebb a szekciónál, de a BAL éle ugyanott van:
            a szöveg mértéke a válaszé, a szekció rácsa viszont nem mozdul. */}
        <div className="mt-12 measure space-y-7">
          {c.items.map((item, i) => (
            // Két nevesített csoport: a NYITÁS a <details>-é (`item`), a HOVER a
            // summary-é (`head`). Egy közös csoporttal a nyitott válasz fölött
            // mozgó egér is akcentusra váltaná a kérdést — az pedig azt
            // mondaná, hogy a kérdés kattintható, pedig ott már a válasz van.
            // ⛔ 2026-08-29 — `open` ALAPÉRTELMEZETTEN: furcsa, hogy ki kell
            // nyitni, és az ok szerkezeti. Az
            // accordion akkor van a helyén, ha a látogató KERES egy tételt sok
            // közül; itt négy kifogás van, és nem keresi őket, hanem pont az
            // ellenkezője igaz: még nem tudja, hogy ez a kifogása. Egy csukott
            // sor azt kéri tőle, hogy előre ismerje fel a saját ellenvetését —
            // a válasz viszont pont attól ér valamit, hogy olvasás közben
            // találja meg. Négy nyitott válasz nem tesz átláthatatlanná egy
            // lapot; a `measure` oszlop és a szakaszcím-vonal tartja a ritmust.
            // A <details> MEGMARAD: a becsukhatóság így is a látogatóé, csak az
            // alapállapot fordult meg. Nulla JS, billentyűzetről is működik.
            <details key={item.key} open className="group/item">
              {/* Nincs padding a summary-n: a vonal a `.lm` alján fut, a fej
                  pedig ehhez a vonalhoz igazodik (`bottom-px` = a 2 px-es vonal
                  közepe). Bármilyen alsó térköz elszakítaná a kettőt. */}
              {/* `list-none` + `block` + a webkit-marker elrejtése: a natív
                  háromszög három böngészőben háromféle, és mindhárom idegen a
                  szignatúrától — a nyitás jelét a rajzoló fej viszi. */}
              <summary className="group/head relative block cursor-pointer list-none select-none [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
                <LineMark
                  as="h3"
                  frame="fill"
                  // Tétel-szint: a vonal ÁLL, nem rajzolódik. A rajzoló fej itt
                  // funkció is — ez jelzi a nyitást a natív háromszög helyett —,
                  // ezért a fej marad, csak a kiírás-mozdulat kerül le.
                  timing="none"
                  wrap
                  seq={i}
                  // A `measure` nem a vonalé, hanem a szövegé: a kérdés
                  // legfeljebb 36 karakter széles sávban tördel (a leghosszabb
                  // HU/EN kérdés 33 kar.), így a sor VÉGE mindig szabadon marad
                  // a fejnek — enélkül egy hosszabb kérdés alácsúszna.
                  measure="36ch"
                  className="text-base sm:text-lg font-medium transition-colors group-hover/head:text-accent group-focus-visible/head:text-accent"
                >
                  {/* A `.lm__word` sorköze 1 — ez a hero-léptékű display-
                      címre helyes, egy 18 px-es, két sorba törő kérdésnél
                      viszont összeérnének a sorok. Az inline span sorköze
                      megemeli a sordobozt anélkül, hogy a primitívhez nyúlnánk. */}
                  <span className="leading-snug"><Mezo b={b} ut={`items/${i}/q`}>{item.q}</Mezo></span>
                </LineMark>

                {/* A rajzoló fej. Zárva: áll a vonal végén, akcentus (a mozgó
                    piros). Nyitva: `-rotate-90` az ALSÓ élére forgatva —
                    belefekszik a vonalba, és tintára vált, mert a lerakott
                    vonal tinta (§3). A görbe és az idő a mozgás-rétegből jön,
                    nem innen: ez állapotváltás, nem görgetés-vezérelt mozgás. */}
                <span
                  aria-hidden
                  className="absolute right-0 bottom-px h-3 w-0.5 origin-bottom bg-accent transition duration-[var(--motion-state-ms)] ease-[var(--motion-state)] group-open/item:-rotate-90 group-open/item:bg-text-primary motion-reduce:transition-none"
                />
              </summary>

              <div className="faq-content">
                <div className="faq-content-inner">
                  {/* text-secondary, nem text-muted: a brief §7 tiltólistájának
                      második tétele a halvány szürke törzsszöveg. A 65ch a
                      válasz sorhossza — a válaszok 300+ karakteresek, ezek
                      folyószövegként olvasódnak, nem listaként. */}
                  <p className="max-w-[65ch] pt-5 leading-relaxed text-text-secondary">
                    <Mezo b={b} ut={`items/${i}/a`}>{richText(item.a, locale)}</Mezo>
                  </p>
                  <span aria-hidden className="mt-5 block h-0.5 bg-accent" />
                </div>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
