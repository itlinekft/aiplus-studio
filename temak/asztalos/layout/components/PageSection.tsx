import type { ReactNode } from 'react';

// PageSection — az aloldalak szekció-burkolata, a TÉMA alakjában (asztalos-terv).
//
// A preset két hasábja (bal: cím, jobb: próza) helyett a terv rendje: a szakaszcím FÖLÜL, alatta
// a tartalom, az 1200 px-es konténerben (`tema-container`). A próza mértéke változatlan
// (`measure`, 56ch) — a széles konténer nem a sorhosszon jön be; a `wide` és a `span` engedi,
// hogy a táblázat és a rács kilépjen a prózasávból.
//
// Az `alt` a terv világosabb szalagja (`bg-bg-secondary`, vékony vonallal fölötte és alatta).
// A `surface` és a `seam` a preset kettős felületéé: a témában egy felület van, a propok a
// hívók kedvéért maradnak (a `surface-human` scope a témában nem színez át).

/** A lapok közös tartalomdoboza. A preset `Spine` hívásai még ezt kapják (a gerinc rejtett). */
export const PAGE_CONTAINER = 'tema-container';

type PageSectionProps = {
  /** A szakaszcím — a tartalom FÖLÉ kerül. */
  title?: ReactNode;
  /** A világosabb szalag. */
  alt?: boolean;
  /** A tartalom NEM kap `measure` korlátot — táblázat, rács, ábra. */
  wide?: boolean;
  /** A gyerek a teljes konténert kapja, cím nélkül — H1-blokk, teljes szélességű elem. */
  span?: boolean;
  /** A preset kettős felülete — a témában hatástalan. */
  surface?: 'machine' | 'human';
  /** A preset varrata — a témában hatástalan. */
  seam?: boolean;
  /** A függőleges levegő osztályai. */
  pad?: string;
  id?: string;
  className?: string;
  children: ReactNode;
};

export default function PageSection({
  title,
  alt = false,
  wide = false,
  span = false,
  pad = 'py-14 md:py-20',
  id,
  className = '',
  children,
}: PageSectionProps) {
  const ground = alt ? 'bg-bg-secondary border-y border-[oklch(0.88_0.018_70)]' : '';

  return (
    <section id={id} className={`${pad} ${ground} ${className}`.trim()}>
      <div className={PAGE_CONTAINER}>
        {span ? (
          children
        ) : (
          <div className="flex flex-col gap-8">
            {title ? <div>{title}</div> : null}
            <div className={wide ? '' : 'measure'}>{children}</div>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * A szakaszcím alapformája (a betűt a téma címsor-szabálya adja: Newsreader 400). Külön export,
 * mert a hívó néha `LineMark`-ot ad helyette, és akkor ez a stílus kell rá.
 */
export const SECTION_TITLE = 'text-[clamp(30px,3.2vw,40px)] leading-[1.1] text-balance';
