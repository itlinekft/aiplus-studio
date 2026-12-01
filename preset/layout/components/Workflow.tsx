import Image from 'next/image';
import type { Locale } from '@/i18n/routing';
import type { LandingWorkflowProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';
import { urlFor } from '@/lib/site-map';
import SpecBottleneck from './figures/SpecBottleneck';
import LineMark from './motion/LineMark';
import SpineTick from './motion/SpineTick';

// Workflow — „Hogyan dolgozunk". A lap EGYETLEN helye, ahol a sorszámozás nem
// dísz: itt tényleg sorrend van, és a sorrend maga az állítás
// (márka-brief §3 „gyártósor" · mozgaskatalogus.html 07).
// Ezért kapja meg a `proc` primitívet: két oszlop (sorszám | törzs), köztük
// EGYETLEN vonal, amit a görgetés tölt fel, és lépésenként egy akcentus-tick
// köti a sorszámot a vonalhoz.
//
// AMI INNEN KIKERÜLT, és miért — a MÉRT 1430 px (a főoldal leghosszabb
// szekciója a 12 208-ból) nagyobb részét nem a tartalom vitte, hanem a forma:
//
//  1. A CIKCAKK. `sm:flex-row-reverse` + `sm:text-right` minden második
//     lépésen. Nem állított semmit — a szem lépésenként új helyen kereste a
//     szöveg elejét, és a középső vonal ettől lett elválasztó, nem folyamat.
//     Most mind az öt lépés ugyanonnan indul: a vonal balról jobbra rajzol,
//     a szöveg is onnan olvasódik (1. kemény szabály).
//  2. A KILENC DOBOZ. Lépésenként `bg-bg-card border border-border rounded-lg`,
//     alatta négyszer `border-l-4 … bg-bg-card rounded-r-lg` az idézeteknél.
//     A keret mostantól a vonal; a doboz elmarad.
//  3. A KARIKA. 48 px-es `rounded-full` akcentus-keret a sorszám körül,
//     jelvényként. A sorszám metaadat, nem érdem: mono, tabular-nums, halk.
//     Ami JELÖL, az a tick a vonalig — és az animálódik, a szám soha
//     (mozgaskatalogus 05).
//  4. `data-animate` a szekción — a „minden érkezik valahonnan" mérésből
//     (63 felúszó elem, ebből 49 staggerelt) ez volt egy tétel.
//  5. `text-center` a címen és a kulcsmondaton — a 33 központosított gyökérből
//     kettő.
//
// A NÉGY IDÉZET nem lett új kártyarács (ez volt a kérés), hanem mindegyik oda
// került, ahol tényleg mond valamit. A szöveg maga változatlan — a katalógus
// nem az enyém:
//   · keyMessage      → a szakasz felütése: ez a szekció állítása
//   · specBottleneck  → a 02. lépéshez („Specifikálunk"): szó szerint arról
//                       szól, miért AZ a lépés a szűk keresztmetszet
//   · analogy         → a 03. lépéshez („AI agentek implementálnak"): az
//                       építésvezető-hasonlat a VEZETÉSRŐL szól, nem a
//                       folyamat egészéről; a lap tetején csak a keyMessage-t
//                       mondta volna el másodszor
//   · paradigmShift + notBuilding → a záró állítás. Egy vonallal aláhúzva:
//     „the bottom line" (brief §3) — nem két dobozban egymás mellett.
//
// ═══════════════════════════════════════════════════════════════════════════
// 2026-08-27 — 4.4: A SZEKCIÓ RÖVIDÜL, ÉS ÁTVEZET A `/hogyan-dolgozunk`-RA
// ═══════════════════════════════════════════════════════════════════════════
//
// MIÉRT AZ ÁTVEZETÉS. Mérve 2026-08-26: a `/hogyan-dolgozunk` oldalra NULLA
// bejövő hivatkozás volt — sem a főoldalról, sem a menüből. Egy megírt oldal
// ült egy szigeten. Ez a szekció a híd: a főoldal a folyamat VÁZÁT mondja el
// (öt lépés + a szűk keresztmetszet ábrája), az oldal pedig azt, amit egy
// megrendelő aláírás előtt ténylegesen megkérdez.
//
// AMI EZZEL EGYÜTT LEKERÜLT — a `notBuilding` PÁROS (tagline + detail):
//
//   „A kódolás kora lejárt — a funkció kora elkezdődött."
//   „Nem az számít, hogyan készül a szoftver, hanem hogy mit old meg."
//
// Nem terjedelmi okból. A második mondat MÉRT ISMÉTLÉS: az `oldVsNew` „Fókusz"
// dimenziója ugyanezt állítja („Hogyan csináljuk (implementáció)" → „Mit
// oldunk meg (eredmény)"), és azt a KÖVETKEZŐ szekció, a `Difference`
// rendereli — két szekcióval odébb, ugyanaz a mondat. A `check-content-dedup`
// ezt nem fogja el (nincs rá mintája), ezért olvasás fogta el.
// A szöveg nem veszett el: `_archive.workflow.notBuilding`, a jegyzék a
// `docs/archive/README.md`.
//
// AMI SZÁNDÉKOSAN MARADT, hogy a rövidítés ne vigyen el bizonyítékot:
//   · az öt lépés és a két lépés-jegyzet — ez a szekció TARTALMA;
//   · a `SpecBottleneck` ábra — ez az egyetlen hely a lapon, ahol a
//     megfordulás LÁTHATÓ, nem csak olvasható;
//   · a `paradigmShift` záró állítás — egy mondat, és sehol máshol nem áll.
//
// ⚠ AMIT A RÖVIDÍTÉS NEM TEHET (dedup-plafonok, mérve): az építésvezető-
// analógia 1/1 TELE, a „spec-driven" 2/2 TELE, a „napok-hetek, nem hónapok"
// fordulat 1/2 — és pont ez az a mondat, amit egy folyamat-szekció reflexből
// leírna. Egyik állítás sem írható le újra más szavakkal, más névtérben.

export default function Workflow({
  props: c,
  locale,
  blockId: b,
}: {
  props: LandingWorkflowProps;
  locale: Locale;
  blockId?: string;
}) {
  // A lépéshez kötött megjegyzés a lépés SAJÁT mezője (`steps[].note`) — 2026-09-26
  // előtt egy pozicionális tömb kötötte a 02. és 03. lépéshez, ami egy lépés-
  // átrendezésnél némán rossz lépés alá vitte volna a mondatot.
  return (
    <section id="workflow" className="px-4 sm:px-6 lg:px-8 py-12 md:py-16">
      <div className="max-w-6xl mx-auto">
        {/* A szakaszjelölő. A konténer vízszintes padding NÉLKÜLI (a padding a
            szekción van), tehát a bal éle BETŰRE a szövegoszlop éle — ugyanaz,
            amihez a `Spine` igazodik. A geometriát a MOTION-SPINE-006 méri. */}
        <SpineTick />
        <LineMark as="h2" frame="fill" className="text-2xl sm:text-3xl font-bold">
          <Mezo b={b} ut="heading">{c.heading}</Mezo>
        </LineMark>

        {/* A szekció állítása. Korábban akcentus-színű, középre zárt sor volt;
            a piros a MOZGÓ vonal szerepe, nem törzsszövegé (brief §3). Ami
            kiemeli, az a méret és a tinta-fényerő. */}
        <p className="mt-6 measure text-lg sm:text-xl text-text-primary leading-snug">
          <Mezo b={b} ut="keyMessage">{c.keyMessage}</Mezo>
        </p>

        {/* A térköz és a sorhossz a BURKOLÓN van, nem a `.proc`-on: a
            `.proc { margin: 0; padding: 0 }` a motion.css-ből jön, ami a
            globals.css UTÁN töltődik, tehát azonos fajsúlynál ő nyerne egy
            Tailwind `mt-*`-gal szemben.

            A rács a JOBB HASÁBÉRT van (2026-08-29). A `measure` a bal oszlopot
            zárja a sorhosszra; a maradék eddig üresen állt a `max-w-6xl`
            konténerben, és a lap ettől lett féloldalas. A kép NEM tölti ki a
            rést dísznek: a 01 magasságában ül, mert azt a lépést állítja
            („Megértjük" — az első lépés egy beszélgetés). Ha a lépések
            sorrendje változik, a kép vagy vele megy, vagy lekerül. */}
        <div className="mt-12 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-12 lg:items-start">
          <div className="measure">
            <div className="proc">
              {/* Egyetlen vonal az egész sorra, nem lépésenként külön szakasz —
                  különben a köztük lévő rés végigkísérné a szekciót
                  (mozgaskatalogus 07). */}
              <span className="proc__rail" aria-hidden="true">
                <span className="proc__fill" />
              </span>

              {/* `role="list"`: a `list-style: none` Safari/VoiceOver alatt
                  elveszi a lista-szemantikát, márpedig itt a SORREND a tartalom. */}
              <ol role="list" className="list-none m-0 p-0">
                {c.steps.map((step, i) => {
                  const note = step.note;
                  return (
                    <li key={step.key} className="proc__step">
                      {/* aria-hidden: a sorrendet a lista maga közli, a „01" csak
                          a látható jelölő — kétszer felolvasva zaj lenne. */}
                      <span className="proc__num" aria-hidden="true">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <h3 className="text-base sm:text-lg font-semibold text-text-primary">
                        <Mezo b={b} ut={`steps/${i}/title`}>{step.title}</Mezo>
                      </h3>
                      <p className="mt-1.5 text-text-secondary"><Mezo b={b} ut={`steps/${i}/description`}>{step.description}</Mezo></p>
                      {note && (
                        /* A lépéshez tartozó állítás. Tinta-fényerőn áll a
                           másodlagos leírás alatt: ez a rögzített mondat, nem a
                           lépés magyarázata. */
                        <p className="mt-3 text-text-primary font-medium"><Mezo b={b} ut={`steps/${i}/note`}>{note}</Mezo></p>
                      )}
                    </li>
                    );
                  })}
                </ol>
            </div>
          </div>

          {/* ⚠ `hidden lg:block` — MOBILON NINCS KÉP, és ez döntés, nem
              elmaradás. Egyhasábos elrendezésben a kép vagy a lista elé
              kerülne (akkor a folyamat előtt áll egy jelenet, amit még semmi
              nem magyaráz), vagy közé (akkor elvágja a vonalat, ami maga a
              szekció állítása — mozgaskatalogus 07). A képaláírás mondata a
              01 lépés szövegében amúgy is benne van, tehát mobilon nem vész
              el állítás, csak egy illusztráció.

              A KÉP FOTÓ, ÉS DUOTONE-BAN ÁLL. Saját felvétel egy előadásról,
              a lap tónusaira hangolva (`#15161a` → `#c4c4cf`). Kipróbáltam
              vonalas rajzként is, és a rajz szebben ült — de nem állított
              semmit, dísz lett volna a brief §7 tiltólistájáról. A fotó
              bizonyít: valódi tér, valódi ember, valódi képernyő. Színesen
              viszont KILÓGOTT: a zöld padló és a világos ég úgy világított a
              sötét lapon, ahogy a cikk-hero-irany.md írja le a papír-heroákat.
              A duotone az a pont, ahol a fotó fotó marad, de a lapban ül.
              Forrás: 578×965 px, ebből a kivágás 493×505 — ennél nagyobb
              hasábot nem bír el, mert felskálázna. */}
          <figure className="hidden lg:block m-0">
            <Image
              src="/figures/eloadas-foto-duo.webp"
              width={986}
              height={1010}
              alt={c.photo.alt}
              sizes="22rem"
              className="w-full h-auto rounded-lg border border-border"
            />
            <figcaption className="mt-3 text-sm text-text-muted leading-relaxed">
              <Mezo b={b} ut="photo/caption">{c.photo.caption}</Mezo>
            </figcaption>
          </figure>
        </div>

        {/* Az ábra ugyanazt állítja, amit a 02. lépés `specBottleneck` mondata —
            de arányként, egy pillantásra. Nem díszít: ha levesszük róla a két
            sávot, a szekcióból eltűnik az egyetlen hely, ahol a megfordulás
            LÁTHATÓ, nem csak olvasható.
            §13.3 képi nyelve: kódból származó, token-színezett SVG. Nem raszter
            — ez a lap felületén ül, tehát témát kell váltania és minden
            felbontáson élesnek kell lennie. */}
        <div className="mt-14 measure">
          <SpecBottleneck
            labels={c.figure}
          />
        </div>

        {/* A záró állítás. `wrap`, mert a mondat több sorba törik: ilyenkor a
            rajzoló fej egy sor magas marad, és a blokk alján fut végig — a
            RuleCard ezt nem tudja átadni (nincs `wrap` propja), ezért itt
            közvetlenül a LineMark áll.
            A `measure="34ch"` nem esztétika: a `.lm__word` sorköze fixen 1
            (a primitív rögzíti), és három sornál ez már összeragadna. Két
            sorra méretezve olvasható marad. */}
        <div className="mt-14 measure">
          <LineMark
            as="p"
            frame="fill"
            timing="none"
            wrap
            measure="34ch"
            className="text-xl sm:text-2xl font-semibold"
          >
            <Mezo b={b} ut="paradigmShift">{c.paradigmShift}</Mezo>
          </LineMark>

          {/* Az átvezetés. A linkszöveg ÖNMAGÁBAN megmondja, mit talál az
              olvasó a másik oldalon — egy „Tovább →" pont azt az információt
              hallgatja el, ami alapján a kattintás megérné. Vonal alatta, nem
              pirula körülötte; a hover jele a vonal színe.
              ⚠ A cél ma `noindex` (a szöveg jóváhagyásra vár, 6.1). A link
              ettől érvényes: az R3 szabály a `nav` és a `deep` szerepre köt
              indexelési kötelezettséget, a `fanout`-ra nem. */}
          <p className="mt-8">
            <a
              href={urlFor('/hogyan-dolgozunk', locale)}
              className="border-b-2 border-border pb-1 text-base text-text-primary transition-colors hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
            >
              <Mezo b={b} ut="moreLink">{c.moreLink}</Mezo>
            </a>
          </p>
        </div>
      </div>
    </section>
  );
}
