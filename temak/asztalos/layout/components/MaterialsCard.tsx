import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { MaterialTag } from '@/lib/blocks/explainer-blocks';
import LineMark from './motion/LineMark';

// Tudástár-kártya — a /tudastar rácsa és a főoldali „Friss anyagok" közös eleme.
//
// Minta:  src/tenant/layout/components/Hero.tsx (a kanonikus példa) · motion/LineMark.tsx
// Brief:  a márka-brief (docs/knowledge/) §3 (a vonal a keret) · §5 (ahol adat
//         van, ott mono) · §7 (tiltólista) · §10/4 (a régi akcentusok sorsa)
// CSS:    src/tenant/layout/styles/motion.css (.lm, .rule-card) — itt nincs @keyframes
//
// AMI INNEN KIKERÜLT, és miért:
//
//  1. A KÁRTYADOBOZ: `bg-bg-card border border-border rounded-xl overflow-hidden`.
//     A 15 szekciós főoldal ugyanezt a körbekeretezett, lekerekített rácsot
//     ismételte — a forma monotóniája olvasódott sablonnak, nem a szöveg. Most
//     a keret a szignatúra-vonal: a cím a vonal FÖLÖTT ül, a törzs ALATTA lóg.
//     Az `overflow: hidden` külön is baj volt: SCROLL CONTAINERT csinál, és
//     némán elnyeli a leszármazottak `view()` idővonalát (motion.css fejléc) —
//     a bélyegkép későbbi pásztázó reveal-je (katalógus I1) ezen a dobozon
//     belül el sem indulna. Ezért nincs `overflow-hidden` a képen sem: az
//     `object-cover` amúgy sem lóg ki.
//  2. `card-hover` — a 43 kék fényudvaros elem egyike a főoldalon. A
//     `rgba(59,130,246,…)` a RÉGI kék akcentust égette be literálként, tehát a
//     B irányú tokencserét túl is élte volna.
//  3. A `rounded-full` címke-pirulák. Két bajuk volt a dobozon túl: a
//     `weekly` `text-amber-400`-at kapott — a borostyán viszont 2026-08-19 óta
//     a HIBAJEL (`--color-signal`, brief §4/B) —, az `article` pedig
//     `text-sky-400`-at, vagyis a kivezetett kék akcentus rokonát (§10/4).
//     Helyettük egy mono metasor: típus · nyelv · hossz · közönség · dátum.
//     Ahol adat van, ott mono (§5) — a `.mtc__k` kickerével egy nyelven.
//  4. A bélyegképre ragasztott hossz-plakett (`bg-black/70 rounded`) és a
//     lejátszásgomb `group-hover:scale-110`-je. A hossz átkerült a metasorba
//     (nem takar képet, és nem külön doboz), a nagyítás pedig az a „minden
//     elem mozog valahova" gesztus, amit a slop-definíció megnevez.
//
// A BÉLYEGKÉP MARAD, és statikus. A katalógus I1 (pásztázó reveal + rácsatolt
// címkék) nincs megírva a motion.css-ben; addig a kép nem fade-el, nem úszik
// fel, hanem egyszerűen ott van — ez a helyes köztes állapot, nem hiány.
//
// AMI HIÁNYZIK, és látszik is: a kártya hover-mozdulata (a vonal végigmegy az
// alsó élen, sarokban fordul, felszalad — katalógus 04/K3) nincs a
// motion.css-ben. Amíg nincs, a hover jele a CÍM akcentusra váltása:
// állapotváltás, nem beúszás, tehát megfelel a §6-nak, de nem a szignatúra.

export interface MaterialsCardProps {
  /** `content-pages-wave3`: ReactNode, hogy a Studio mező-horgonya (`Mezo`) köré ülhessen — csak szövegként renderelődik. */
  title: ReactNode;
  description: ReactNode;
  thumbnail?: string;
  duration?: string;
  tag?: MaterialTag;
  tagLabel?: string;
  langLabel?: string;
  audienceLabels?: string[];
  date: string;
  href?: string;
  soon?: boolean;
  soonLabel?: string;
  /** A rács hányadik eleme — a vonalak EGYMÁS UTÁN rajzolódnak, nem egyszerre
   *  (gyártósor-olvasat, brief §3). Eltolt `animation-range` viszi, nem
   *  `animation-delay`: az görgetés-idővonalon nem működik. */
  seq?: number;
}

export default function MaterialsCard({
  title,
  description,
  thumbnail,
  duration,
  tag,
  tagLabel,
  langLabel,
  audienceLabels = [],
  date,
  href,
  soon = false,
  soonLabel = 'hamarosan',
  seq,
}: MaterialsCardProps) {
  const isExternal = !!href && /^https?:\/\//.test(href);
  const linkProps =
    !soon && href
      ? isExternal
        ? { href, target: '_blank', rel: 'noopener' }
        : { href }
      : {};

  // A metasor sorrendje az olvasat sorrendje: MI (típus) · MILYEN NYELVEN ·
  // MENNYI IDŐ · KINEK · MIKOR. A szövegek a katalógusból jönnek, itt csak
  // egymás mellé kerülnek.
  const meta = [tagLabel, langLabel, duration, ...audienceLabels, date].filter(Boolean);

  const inner = (
    <>
      {/* A cím a vonal FÖLÖTT ül, a vonal a blokk felső éle — és a doboz-padding
          alól kifutva a blokk VALÓDI széléig ér (`frame="card"`).

          A `min-h` MÉRÉSBŐL jön, nem ízlésből: a főoldali három cím 63 / 83 /
          75 karakter, egy 309 px-es oszlopban (1280 px, három hasáb) 2–3 sor.
          A `.lm` ALULRA igazít, tehát a rövidebb cím vonala magasabban állna —
          a rács legerősebb vizuális eleme három különböző magasságban. A
          `min-h` ezt köti meg: 5rem = három sor `leading-snug`-gal (66 px) +
          a vonal-köz (9 px) + a vonal (2 px). Négysoros címnél újra elcsúszna. */}
      <LineMark
        frame="card"
        as="h3"
        wrap
        seq={seq}
        className={cn(
          'min-h-[5rem] text-base font-semibold',
          !soon && href && 'transition-colors group-hover:text-accent group-focus-visible:text-accent',
        )}
      >
        {/* A `.lm__word` sorköze 1 — ez a hero display-címére helyes, egy két-
            három sorba törő 16 px-es kártyacímnél viszont összeérnének a sorok.
            Az inline span sorköze megemeli a sordobozt, a primitívhez nyúlás nélkül. */}
        <span className="leading-snug">{title}</span>
      </LineMark>

      <div className="relative aspect-video bg-bg-secondary">
        {thumbnail && !soon ? (
          // `alt=""`: a kép a saját címe MELLETT áll ugyanabban a linkben —
          // a cím megismétlése a képernyőolvasónak zaj, nem információ.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbnail} alt="" className="w-full h-full object-cover" loading="lazy" />
        ) : (
          <div className="flex items-center justify-center h-full text-text-muted font-mono text-xs uppercase tracking-[0.15em]">
            {soonLabel}
          </div>
        )}

        {/* A lejátszás-jel az EGYETLEN megmaradt doboz, és tartalmi oka van:
            a képernyőképek világos felületén egy csupasz háromszög elveszne,
            kontrasztlemez nélkül nem olvasható. Nem kártyakeret — vezérlőjel:
            szögletes (a lekerekítés a kivezetett doboznyelvhez tartozott),
            nincs blur, és nem nagyít hoverre. A háromszög akcentus: ez az
            AKTÍV állapot jele (§3). */}
        {tag === 'video' && !soon && (
          <span
            aria-hidden
            className="absolute inset-0 flex items-center justify-center pointer-events-none"
          >
            <span className="flex items-center justify-center w-11 h-11 bg-bg-primary/80">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" className="text-accent">
                <path d="M8 5v14l11-7z" />
              </svg>
            </span>
          </span>
        )}
      </div>

      {/* text-secondary, nem text-muted: a brief §7 tiltólistájának második
          tétele a halvány szürke törzsszöveg. */}
      <p className="mt-4 text-sm leading-relaxed text-text-secondary">{description}</p>

      {/* A metaadat mono, és a blokk aljára van tolva (`mt-auto`): így a rács
          egy sorában a metasorok is egy vonalban állnak, a leírás hosszától
          függetlenül. A méretek a `.mtc__k` kickeréből jönnek. */}
      {meta.length > 0 && (
        <p className="mt-auto pt-4 font-mono text-[0.6875rem] uppercase tracking-[0.11em] text-text-muted">
          {meta.join(' · ')}
        </p>
      )}
    </>
  );

  const baseClass = cn(
    'rule-card h-full',
    soon && 'opacity-50 pointer-events-none',
    !soon &&
      href &&
      'group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent',
  );

  if (soon || !href) {
    return <div className={baseClass}>{inner}</div>;
  }
  return (
    <a className={baseClass} {...linkProps}>
      {inner}
    </a>
  );
}
