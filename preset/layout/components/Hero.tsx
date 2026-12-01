import type { LandingHeroProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';
import LineMark from './motion/LineMark';
import HeroBackdrop from './motion/HeroBackdrop';
import KeywordH1 from './KeywordH1';

// A hero — a szignatúra-mozdulat legnagyobb léptéke.
//
// Tézis:  a mozgás-tézis (docs/knowledge/)  (gesture: "draw")
// Brief:  a márka-brief (docs/knowledge/) §3 (a mozdulat) · §6 (kemény szabályok)
// Döntés: 2026-08-19, a tulajdonos — „pozicionálás + szignatúra" a termékdemó-hero helyett.
//
// AMI INNEN KIKERÜLT, és miért — mind a négy MÉRT slop-jel volt:
//
//  1. HeroCanvas (198 sor, 'use client') — 55 pontos részecske-háló kék élekkel,
//     végigfutó impulzusokkal, rAF-hurokkal. A mozgás-tézis `never` listájának
//     szó szerinti tétele: „részecskeháttér". Ráadásul a fő szálon futó
//     animáció az LCP-elem mögött.
//  2. `text-center` a teljes hero-tartalmon. A főoldalon 33 helyen volt középre
//     zárás; ez a monoton, központosított oszlop maga a sablon-alak. A szöveg
//     BALRA zárt, mert a vonal balról jobbra rajzol — a kettő egy irány.
//  3. `gradient-text` a H1 MÁSODIK SORÁN (#3b82f6 → #00ff88). A tulajdonos slop-
//     definíciójának első tétele a „lilás-kékes gradiens"; a végpont pedig
//     pontosan a brief §7 tiltott acid-zöldje. Most sima akcentus.
//  4. `animate-bounce` görgetés-jel. Mesterséges figyelemfelhívás; a lap alja
//     amúgy is látszik, és a vonal maga mutatja, hogy lefelé folytatódik.
//
// AMI MARADT: a pont-rács textúra. Ez az EGYETLEN vizuális eszköz, amit a
// 2026-08-18-i megbeszélésen kifejezetten dicsértek („ezek a pontok mennek
// mindenhol… ez az, ami ilyen nagyon high-techet kölcsönöz anélkül, hogy
// bármi technikai dolgot mondana" — Andris, az Accenture-t nézve).
//
// A H1 az LCP-elem: SOHA nem animálódik be (`lcp`). Az első festéskor teljes
// átlátszatlansággal ott van, és csak a vonal mozog körülötte.

export default function Hero({ props: c, blockId }: { props: LandingHeroProps; blockId?: string }) {

  return (
    <section className="hero-dot-grid relative isolate min-h-[78vh] sm:min-h-[88vh] flex flex-col justify-center px-4 sm:px-6 lg:px-8 pt-24 pb-16">
      {/* A JEL. Nem dísz és nem részecske-háttér: a szignatúra-mozdulat
          monumentális léptékben — egy vízszintes és egy függőleges szár,
          derékszögben. Ez ugyanaz a gesztus, amit a `LineMark` kicsiben
          csinál (rajzol → 90°-ban fordul → aláfekszik), csak akkorára nőve,
          hogy már nem olvasható betűként, csak felületként.

          MIÉRT NEM PIROS. A brief §3: a piros NEM felület. Az egész képet
          betöltő akcentus pont az a hiba, amit a `LineUp` első kiadásán
          mértünk („a kép háromnegyede piros lett"). A jel ezért tinta-tónusú,
          a földtől egy-két fokkal világosabb — a hangsúlyt a mérete adja,
          nem a színe.

          CSAK A HERÓBAN, és csak amíg az első képernyő tart: a szekcióhoz
          tapad, a `motion.css` a hero saját `view()` idővonalára köti.

          LCP: két CSS-színátmenet, nulla kép, nulla JS. Nem tud festést
          késleltetni — mérve, lásd a commit üzenetét.

          2026-08-30, tulajdonosi döntés: a háttérréteg mégis bekerül. Előbb egy
          29 KB-os WebP-ként, még aznap RAJZOLT GRÁFKÉNT (HeroBackdrop) — a fenti
          „nulla kép" invariáns tehát ÁLL: kép nincs, a réteg geometria, és a
          kliensen épül, az LCP-festés után. A szignatúra-mozdulat előbbre fest,
          a háttér csak a jobb üres sávot tölti tónussal. */}
      <HeroBackdrop variant="network" opacity={0.5} />
      <div className="hero-mark" aria-hidden="true" />

      <div className="w-full max-w-6xl mx-auto relative z-10">
        {/* A mozdulat: a vonal kirajzolja a címet, a végén 90°-ban elfordul,
            aláfekszik, és kifut a keret — itt a tartalmi sáv — széléig.
            A méret a `.lm`-en van, nem a szón: a szó örökli, a rajzoló fej
            pedig ugyanabból a betűméretből számolja a hosszát. */}
        {/* A keresők H1-e (KeywordH1, 2026-09-21): a vevő szava, kicsiben. A
            nagy hitvallás-mondat alatta változatlan — `p`-ként, és továbbra is
            ő az LCP-elem. */}
        <KeywordH1><Mezo b={blockId} ut="h1">{c.h1}</Mezo></KeywordH1>
        <LineMark
          as="p"
          frame="fill"
          timing="load"
          lcp
          wrap
          measure="22ch"
          className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight"
        >
          <Mezo b={blockId} ut="tagline1">{c.tagline1}</Mezo>{' '}
          <span className="text-accent"><Mezo b={blockId} ut="tagline2">{c.tagline2}</Mezo></span>
        </LineMark>

        <p className="mt-10 measure text-lg sm:text-xl text-text-secondary leading-relaxed">
          <Mezo b={blockId} ut="subtitle">{c.subtitle}</Mezo>
        </p>

        {/* A három állítás. A vonalka NEM dísz: ugyanaz a szignatúra a
            legkisebb léptékben — akcentus, mert ez a MOZGÓ piros szerepe.
            Korábban `bg-gradient-to-r from-accent to-success` volt, tehát
            kék→acid-zöld színátmenet egy 2px-es vonalkán. */}
        <ul className="mt-10 flex flex-col gap-4 max-w-2xl">
          {c.beliefs.map((belief, i) => (
            <li key={belief.key} className="flex items-center gap-4">
              <span className="h-0.5 w-10 flex-shrink-0 bg-accent" aria-hidden="true" />
              <span className="text-base sm:text-lg text-text-primary leading-snug">
                <Mezo b={blockId} ut={`beliefs/${i}/text`}>{belief.text}</Mezo>
              </span>
            </li>
          ))}
        </ul>

        <div className="mt-12">
          <a
            href="#kapcsolat"
            className="inline-block px-8 py-4 bg-accent hover:bg-accent-hover text-bg-primary font-semibold text-lg transition-colors"
          >
            <Mezo b={blockId} ut="cta">{c.cta}</Mezo>
          </a>
        </div>
      </div>
    </section>
  );
}
