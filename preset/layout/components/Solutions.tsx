import type { Locale } from '@/i18n/routing';
import type { LandingSolutionsProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';
import { urlFor } from '@/lib/site-map';
import LineMark from './motion/LineMark';
import RuleCard from './motion/RuleCard';
import SpineTick from './motion/SpineTick';
import { GlyphRow, cardGlyphs } from '@/components/glyphs/Glyphs';

// Megoldások — az öt ág. Ez a szekció a régi `Services` HELYÉN áll, ugyanabban
// a sorrend-pozícióban (src/data/homeSections.ts).
//
// Terv:   docs/knowledge/weboldal-terv/01-fooldal.md §05
// Döntés: docs/knowledge/weboldal-terv/00-dontesek.md §1 és §2
// Adat:   src/data/solutionBranches.ts (a „mi épül belőle" sor) +
//         src/tenant/solutionsIndex.ts (az ág neve, a helyzet-mondata, az útvonala
//         és a szekció címe — ugyanaz az öt kártya áll a `/megoldasok` indexen,
//         és két helyen leírva némán szétcsúszna)
// Nyelv:  src/tenant/layout/components/Hero.tsx (a kanonikus példa) · motion/RuleCard.tsx
//
// MI VÁLTOZOTT ÉS MIÉRT. A régi szekció a HÉT szolgáltatást sorolta fel —
// terméknév-tengely. A 00-dontesek.md §1 megfordítja: „a belépési pont az,
// amivel a látogató érkezik. A konkrét munka az ág alatt bizonyíték, nem cím."
// Ezért a kártya CÍME a helyzet-mondat, nem az ág neve: az ág neve a link
// felirata a kártya alján, ahova a látogató már azután néz, hogy magára ismert.
//
// AZ OKTATÁS NEM KERÜL VISSZA. A §4 döntése szerint önálló menütétel lett
// (`/oktatas`), és a hét régi tételből a Monday és az n8n platform-integrációként
// az ágak SZÖVEGÉBE került, nem külön kártyaként. Aki ide hatodik kártyát tenne,
// előbb a §4-et olvassa el.
//
// NINCS SAJÁT CTA A SZEKCIÓ VÉGÉN, és ez szándékos. A régi változatban hét
// „Beszéljünk erről" gomb futott kártyánként, majd egy maradt a szekció végén;
// most maga az öt kártya A LINK, tehát egy nyolcadik felszólítás csak zajt adna
// a lap tíz `#kapcsolat` hivatkozásához. A záró CTA a `contact` szekcióé.
//
// A LINK A NYILVÁNTARTÁSBÓL ÉPÜL (`urlFor`), nem kézzel írt stringből: a
// `trailingSlash: true` mellett a slash nélküli alak egy fölösleges 308-at
// fűzne minden kattintás elé, a locale prefix pedig két helyen csúszna el.
// Az öt útvonal a `siteMap.ts` node-jainak `path`-e.

export default function Solutions({
  props: c,
  locale,
  blockId: b,
}: {
  props: LandingSolutionsProps;
  locale: Locale;
  blockId?: string;
}) {
  return (
    // A vízszintes padding a BELSŐ konténeren van, a szekción nincs: így a
    // szekció bal éle a szövegoszlop éle, és a lapszintű gerinc jelölője
    // (`.spine-tick`) elhelyezhető rá anélkül, hogy elcsúszna (motion.css · 02).
    <section id="megoldasok" className="relative px-4 sm:px-6 lg:px-8 py-12 md:py-16">
      <div className="max-w-6xl mx-auto">
        {/* A szakaszjelölő. A konténer vízszintes padding NÉLKÜLI (a padding a
            szekción van), tehát a bal éle BETŰRE a szövegoszlop éle — ugyanaz,
            amihez a `Spine` igazodik. A geometriát a MOTION-SPINE-006 méri. */}
        <SpineTick />
        <LineMark as="h2" frame="fill" wrap className="text-2xl sm:text-3xl font-bold">
          <Mezo b={b} ut="heading">{c.heading}</Mezo>
        </LineMark>

        {/* A `seq={i}` a rács indexe: a vonalak EGYMÁS UTÁN rajzolódnak, nem
            egyszerre (gyártósor-olvasat, brief §3). Eltolt `animation-range`
            viszi, nem `animation-delay` — az görgetés-idővonalon nem működik. */}
        <ul className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-12">
          {c.cards.map((branch, i) => (
            <li key={branch.key}>
              <a
                href={urlFor(branch.href, locale)}
                className="group block focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                {/* `wrap`: a helyzet-mondat hosszabb egy szónál, a LineMark
                    szava viszont alapból `nowrap` — enélkül a rács szétfeszülne
                    és a lap vízszintes görgetősávot kapna (l. RuleCard `wrap`
                    jegyzete). Wrap mellett a rajzoló fej egy sor magas marad. */}
                {/* A helyzet-mondat tárgyai, kirajzolva (glyphs/Glyphs.tsx
                    cardGlyphs) — csak ahol a mondat tárgyat nevez meg. */}
                {cardGlyphs[branch.href] ? (
                  <GlyphRow steps={cardGlyphs[branch.href]} className="mb-3 ml-5 md:ml-6" />
                ) : null}
                <RuleCard
                  as="h3"
                  seq={i}
                  wrap
                  title={<Mezo b={b} ut={`cards/${i}/situation`}>{branch.situation}</Mezo>}
                  titleClassName="text-base lg:text-lg font-semibold transition-colors group-hover:text-accent group-focus-visible:text-accent"
                >
                  {/* text-secondary, nem text-muted: a brief §7 tiltólistájának
                      második tétele a halvány szürke törzsszöveg. */}
                  <p className="text-sm leading-relaxed text-text-secondary">
                    <Mezo b={b} ut={`cards/${i}/build`}>{branch.build}</Mezo>
                  </p>

                  {/* Az ág NEVE a link felirata, nem a kártya címe. A vonal a
                      hover jele — ugyanaz a szignatúra a legkisebb léptékben,
                      mint a PersonaPicker kilépő útjainál. */}
                  <p className="mt-4 text-sm font-medium text-text-primary">
                    <span className="border-b-2 border-border pb-0.5 transition-colors group-hover:border-accent group-focus-visible:border-accent">
                      <Mezo b={b} ut={`cards/${i}/name`}>{branch.name}</Mezo>
                    </span>
                  </p>
                </RuleCard>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
