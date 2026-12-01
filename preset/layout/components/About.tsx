import { bold } from '@/lib/richText';
import type { LandingAboutProps } from '@/lib/blocks/landing-blocks';
import { Mezo } from './blocks/Mezo';
import LineMark from './motion/LineMark';
import Timeline from './Timeline';
import SpineTick from './motion/SpineTick';

// Rólunk — a lap egyetlen összefüggő prózablokkja.
//
// Brief:  a márka-brief (docs/knowledge/) §3 (a mozdulat) · §7 (mit nem) · §11.5
// Minta:  src/tenant/layout/components/Hero.tsx — a szekció ugyanazt a szerkezetet beszéli
// CSS:    src/tenant/layout/styles/motion.css (.lm, .tx__key) — itt nincs @keyframes
//
// Itt a vonal NEM kártyát keretez, mert nincs mit rácsba tenni: egy szakaszt
// nyit meg (a cím fölött), és egy mért tényt húz alá. Kártyarácsot csinálni
// három bekezdésből pont az a forma-monotónia lenne, ami miatt a főoldal
// 15-ször ugyanannak olvasódik.
//
// AMI INNEN KIKERÜLT, és miért — mind a négy MÉRT slop-jel volt:
//
//  1. `text-center` a szakaszcímen. A főoldalon 33 helyen volt középre zárás;
//     a monoton, központosított oszlop maga a sablon-alak. A vonal balról
//     jobbra rajzol — a szöveg is onnan indul.
//  2. `data-animate`. A felúszás globálisan már no-op (globals.css), de az
//     attribútum a 63 elemes, staggerelt slop-jel maradéka. Törölve.
//  3. A SET-doboz: `bg-bg-card border border-accent/30 rounded-lg p-5`.
//     A keret a vonal, nem a doboz — a bekezdés FÖLÖTT áll az akcentus-vonal,
//     és a szöveg alatta lóg. Ugyanaz a szerkezet, mint a RuleCard-é.
//  4. `measure mx-auto` a szekció egészén. Ettől a szövegoszlop bal éle
//     szekciónként máshol volt, tehát a gerincnek nem volt hova igazodnia.
//     Most a burok `max-w-6xl` (mint a hero), a szöveg mértéke pedig
//     BALRA zárt `measure` — egy függőleges, két lépték.
//
// A KIEMELÉS SZÍNNEL, NEM FÉLKÖVÉRREL (2026-08-18-i döntés, brief §11.5).
// A katalógusszöveg `**...**` jelölését a `bold()` React-csomóponttá alakítja;
// a SÚLYT visszavesszük (`font-normal`), a hangsúlyt az akcentus viszi.
// A `text1` egyetlen kiemelése MÉRT tény („2004-ben alakult" / „founded in
// 2004"), ezért
// az kapja a `.tx__key`-t: a szó tinta-fényerőre vált, az akcentust a vonal
// hozza, és a görgetés rajzolja alá. Képernyőnként legfeljebb egy ilyen van
// (mozgaskatalogus 03/C) — a többi kiemelés ezért marad sima akcentus.
export default function About({ props: c, blockId: b }: { props: LandingAboutProps; blockId?: string }) {
  const setMention = c.setMention ?? '';

  // A színnel emelt kulcsszó. `font-normal`, mert a `bold()` <strong>-ot ad,
  // és a <strong> alapértelmezett félkövérje pont az, amit a döntés kivált.
  const keyword = 'text-accent font-normal';

  return (
    // `relative`, vízszintes padding NÉLKÜL: így a szekció be tud állni egy
    // `.spine-host` alá anélkül, hogy a gerinc és a szakaszjelölő elcsúszna
    // (motion.css 02 — mérve 32px eltérés, ha a padding a gazdán van).
    <section id="about" className="relative px-4 sm:px-6 lg:px-8 py-12 md:py-16">
      <div className="w-full max-w-6xl mx-auto">
        {/* A szakaszjelölő. A konténer vízszintes padding NÉLKÜLI (a padding a
            szekción van), tehát a bal éle BETŰRE a szövegoszlop éle — ugyanaz,
            amihez a `Spine` igazodik. A geometriát a MOTION-SPINE-006 méri. */}
        <SpineTick />
        <LineMark as="h2" frame="fill" className="text-2xl sm:text-3xl font-bold mb-10">
          <Mezo b={b} ut="heading">{c.heading}</Mezo>
        </LineMark>

        <div className="measure">
          <div className="space-y-6 text-lg text-text-secondary leading-relaxed">
            <p><Mezo b={b} ut="lead">{bold(c.lead, 'tx__key')}</Mezo></p>
            <p><Mezo b={b} ut="body">{bold(c.body, keyword)}</Mezo></p>
            <p className="text-text-primary font-medium"><Mezo b={b} ut="claim">{bold(c.claim, keyword)}</Mezo></p>
          </div>

          {setMention && (
            // A vonal a blokk felső éle — 2px, mint a `--line-w-sm`. Akcentus,
            // mert ez kiemelt állítás; a metaadat alatta halk vonalat kap.
            <p className="mt-8 border-t-2 border-accent pt-5 text-base text-text-secondary">
              <Mezo b={b} ut="setMention">{bold(setMention, keyword)}</Mezo>{' '}
              {/* A link: a SZÓ tinta, a VONAL akcentus — ugyanaz a szereposztás,
                  mint a szignatúrában (brief §3). Hoveren a vonal világosodik,
                  mert a világosabb piros az aktívabb állapot (globals.css).
                  A 08/B `.lnk` primitív (aláhúzás-csere) még nincs meg. */}
              <a
                href={c.setLinkHref}
                className="whitespace-nowrap text-text-primary font-medium border-b-2 border-accent pb-px transition-colors hover:border-accent-hover hover:text-accent"
              >
                <Mezo b={b} ut="setLinkLabel">{c.setLinkLabel}</Mezo>
              </a>
            </p>
          )}

          <p className="mt-8 border-t border-border pt-6 text-base text-text-secondary">
            <Mezo b={b} ut="partners">{c.partners}</Mezo>
          </p>
        </div>

        {/* Az idősor a `measure` szövegmértéken KÍVÜL áll, mert nem próza:
            öt pontnak a teljes `max-w-6xl` sáv kell, hogy vízszintesen elférjen.
            A gerinc így is egy — a szekció bal éle nem mozdul. */}
        <h3 className="mt-14 font-mono text-xs uppercase tracking-[0.14em] text-text-muted">
          <Mezo b={b} ut="timelineHeading">{c.timelineHeading}</Mezo>
        </h3>
        <Timeline items={c.timeline} blockId={b} />
      </div>
    </section>
  );
}
