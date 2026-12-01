import { cn } from '@/lib/utils';
import LineMark from './LineMark';

// RuleCard — a vonalfejes blokk. Ez váltja ki a „körbekeretezett, lekerekített
// kártya" mintát az egész oldalon.
//
// Tézis:  a mozgás-tézis (docs/knowledge/) → anchors[primitive: "metric"]
// Brief:  a márka-brief (docs/knowledge/) §3 — „kártya → a keret a kártya doboza"
//
// A szerkezet a szignatúrából következik, nem díszítésből:
//   a cím a vonal FÖLÖTT ül · a vonal a doboz felső éle · a törzs ALATTA lóg.
// Más éle a doboznak nincs. A 12 316 px-es főoldalon 15 szekció ugyanazt a
// bordered-rounded rácsot ismételte — a forma monotóniája olvasódott sablonnak,
// nem a szöveg. Ez a blokk ugyanazt a tartalmat viszi, a szignatúrával keretezve.
//
// A `seq` a rács indexe: a vonalak egymás után rajzolódnak, nem egyszerre
// (group: "sequence" — a gyártósor-olvasat). Az eltolás eltolt `animation-range`,
// nem `animation-delay` — az görgetés-idővonalon nem működik.

export type RuleCardProps = {
  title: React.ReactNode;
  children: React.ReactNode;
  /** a cím szemantikai szintje a lapon */
  as?: 'h2' | 'h3' | 'p' | 'span';
  /** a rács hányadik eleme — a sorrendhez */
  seq?: number;
  /** 'none' = statikus végállapot (ALAP) · 'scroll' = a görgetés rajzolja.
   *
   *  ⚠ AZ ALAP 2026-08-28-án 'scroll'-ról 'none'-ra VÁLTOTT. Mérve: a főoldalon
   *  32 `.lm` van, ebből 21 tétel-szintű — a rajzolás így nem szignatúra volt
   *  többé, hanem alapzaj, és pont azt a monotóniát adta vissza, ami miatt a
   *  keretes-lekerekített kártyák lekerültek. A VONAL MARAD (az a kártya
   *  egyetlen éle, lásd fent) — csak nem rajzolódik ki minden görgetésre.
   *  A mozdulat a H1-en és a szakaszcímeken él, ahol állít is valamit. */
  timing?: 'scroll' | 'none';
  /** A cím TÖRHET több sorba. Alapból nem: a szignatúra ott a legerősebb, ahol
   *  a cím egy sor. De a magyar szakcímek hosszúak — 2026-08-19-én ÖT szekció-
   *  átírás akadt el ezen egyszerre („a RuleCard nem enged wrap-et"). A levágott
   *  cím rosszabb, mint a gyengébb mozdulat, ezért a döntés a hívóé. */
  wrap?: boolean;
  /** Horgony a blokkra (`#services-oktatas`). Ismétlődő igény: a menü és a
   *  szolgáltatás-aloldal is ide linkel. */
  id?: string;
  className?: string;
  titleClassName?: string;
};

export default function RuleCard({
  title,
  children,
  as = 'h3',
  seq,
  timing = 'none',
  wrap = false,
  id,
  className = '',
  titleClassName = '',
}: RuleCardProps) {
  return (
    <div className={cn('rule-card', className)} id={id}>
      <LineMark
        frame="card"
        timing={timing}
        as={as}
        seq={seq}
        wrap={wrap}
        className={titleClassName}
      >
        {title}
      </LineMark>
      {children}
    </div>
  );
}
