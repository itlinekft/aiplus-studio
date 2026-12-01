import { cn } from '@/lib/utils';

// LineMark — a szignatúra-mozdulat. EGY vonal: kirajzolja a szöveget, a végén
// 90°-ban elfordul, bemegy alá, majd kiszélesedik a keret széléig.
//
// Tézis:  a mozgás-tézis (docs/knowledge/)  (gesture: "draw")
// Szótár: docs/knowledge/mozgaskatalogus.html    (H1 · a névvonal)
// CSS:    src/tenant/layout/styles/motion.css                  (itt nincs @keyframes)
//
// A keret adja a léptéket, a mozdulat ugyanaz (márka-brief §3 táblája):
//   frame="tight"  → a keret a szó         (logó)
//   frame="fill"   → a keret a szülő       (fejléc, szakaszcím)
//   frame="card"   → a keret a kártya doboza — és a lerakott vonal MAGA
//                    a doboz felső éle. Ezért a vonal kifut a doboz-padding
//                    alól: a `--card-pad`-ot a szülő adja (lásd RuleCard).
//
// KÉT KÜLÖN TENGELY, és 2026-09-23-ig ÖSSZE VOLTAK KEVERVE:
//
//   `lcp`   — ÁLLÍTÁS: ez a szöveg a lap LCP-eleme. Mérhető, tehát igaz vagy
//             hamis lehet. `data-lcp`-t tesz ki, ami MA már csak jelölés.
//   `still` — KAPCSOLÓ: a szöveg ne animálódjon be, csak a vonal rajzoljon
//             körülötte. `data-still`-t tesz ki, és a CSS EZ ALAPJÁN kapcsol.
//
// ⚠ MIÉRT VÁLT SZÉT. Korábban a CSS a `[data-lcp]`-re kapcsolt, tehát az
// „ez az LCP-elem" ÁLLÍTÁS egyben az animáció kikapcsolója is volt. Amikor
// 2026-09-23-án a megoldás-család H1-eiről lekerült a `lcp` — helyesen, mert
// a mérés szerint HAMIS volt (az LCP-elem a `Definition` lede-bekezdése,
// `megoldas-lcp-2026-09-23.md`) —, ezzel NÉMÁN bekapcsolt négy lap hero-H1-én
// az `lmReveal`: a főcím az első festéskor üres lett, és 1,4 s alatt úszott be.
// Egyetlen kapu sem látta: a vizuális baseline `animations: 'disabled'`-del
// fotóz, a motion-specek meg csak a főoldalt nyitották meg.
//
// A tanulság a szerződésben van: egy MÉRHETŐ ÁLLÍTÁST soha ne használj
// viselkedés-kapcsolónak. Ha az állítás megdől, a viselkedés is elmozdul.

export type LineMarkProps = {
  children: React.ReactNode;
  /** 'tight' = a keret a szó · 'fill' = a szülő szélessége · 'card' = a kártya doboza */
  frame?: 'tight' | 'fill' | 'card';
  /** 'load' = betöltéskor fut le egyszer; 'scroll' = a görgetés hajtja */
  timing?: 'load' | 'scroll' | 'none';
  /** vékonyabb vonal kártya-léptékhez (a `card` keret magától ezt kapja) */
  size?: 'md' | 'sm';
  /** ÁLLÍTÁS: ez a szöveg a lap LCP-eleme. Csak jelölés (`data-lcp`) — a
   *  mérés dönti el, hogy igaz-e, és NEM ez kapcsolja az animációt. */
  lcp?: boolean;
  /** KAPCSOLÓ: a szöveg ne animálódjon be, csak a vonal rajzoljon körülötte
   *  (mozgáskatalógus 00/02). A `lcp` magával hozza, de önállóan is adható. */
  still?: boolean;
  /** 'own'      = saját aláhúzás + kifutás (kártya, önálló cím)
   *  'external' = a lerakott vonalat egy KÜLSŐ elem hordozza (a fejlécben a
   *               HeaderRule). Ilyenkor csak a rajzoló fej van itt, és az a
   *               külső vonal magasságáig ér le — így EGY vonal lesz belőle,
   *               nem kettő. Ez volt a döntés: a szó alól továbbfut a menüig. */
  rule?: 'own' | 'external';
  /** A szöveg TÖRHET több sorba. Ilyenkor a rajzoló fej egy sor magas marad,
   *  és a blokk alján fut végig — nem nyúlik ki a teljes szövegtömb
   *  magasságára. A hero H1-énél ez a helyes: ott a szöveg `still`, tehát nem
   *  a szöveg mozog, hanem a toll, ami épp befejezte. */
  wrap?: boolean;
  /** A szövegtömb sorhossza (`--lm-measure`), pl. `"18ch"`. A vonal ettől
   *  függetlenül a keret széléig fut — a mérték a szövegé, nem a vonalé. */
  measure?: string;
  /** A rács hányadik eleme — a `sequence` csoport-viselkedéshez
   *  (mozgás-tézis → group: "sequence"). A vonalak nem egyszerre
   *  rajzolódnak, hanem egymás után, mint a gyártósoron. Az eltolás NEM
   *  `animation-delay` (görgetés-idővonalon nem működik), hanem eltolt
   *  `animation-range` — a katalógus 09. szakaszának mért tanulsága. */
  seq?: number;
  className?: string;
  /** a szöveget hordozó elem (alapértelmezés: span) */
  as?: 'span' | 'h1' | 'h2' | 'h3' | 'p';
};

export default function LineMark({
  children,
  frame = 'fill',
  timing = 'scroll',
  size = 'md',
  lcp = false,
  still = false,
  className = '',
  as: Tag = 'span',
  rule = 'own',
  seq,
  wrap = false,
  measure,
}: LineMarkProps) {
  const vars: Record<string, string | number> = {};
  if (seq) vars['--seq'] = seq;
  if (measure) vars['--lm-measure'] = measure;
  return (
    <span
      className={cn(
        'lm',
        frame === 'tight' && 'lm--tight',
        frame === 'card' && 'lm--card',
        size === 'sm' && 'lm--sm',
        timing === 'load' && 'lm--load',
        timing === 'scroll' && 'lm--scroll',
        rule === 'external' && 'lm--ext-rule',
        wrap && 'lm--wrap',
        className,
      )}
      style={Object.keys(vars).length ? (vars as React.CSSProperties) : undefined}
    >
      <span className="lm__inner">
        <Tag
          className="lm__word"
          {...(lcp ? { 'data-lcp': '' } : {})}
          {...(lcp || still ? { 'data-still': '' } : {})}
        >
          {children}
        </Tag>
        {rule === 'own' && <span className="lm__under" aria-hidden />}
        <span className="lm__head" aria-hidden />
      </span>
      {rule === 'own' && <span className="lm__ext" aria-hidden />}
    </span>
  );
}
