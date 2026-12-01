import type { ReactNode } from 'react';
import SpineTick from './motion/SpineTick';

// PageSection — az aloldalak szekció-burkolata, KÉTHASÁBOS, BALRA HORGONYZOTT.
//
// Döntés: 2026-08-29: az oldalak vizuálisan élénkebbek lesznek.
// Ezzel egyszerre dőlt el a legrégebbi nyitott layout-kérdés is: EGY rendszer
// van, nem kettő. Az aloldalak ugyanabba a balra horgonyzott rendszerbe
// kerülnek, mint a főoldal.
//
// ── A MÉRÉS, AMI EZT KIVÁLTOTTA (1440 px, 2026-08-29) ─────────────────────
//
// Az aloldalakon a tartalom a szélesség HARMADÁT használta. Az `/oktatas/`-on
// a gerinc x = 353, a szöveg 373–850 — a jobb oldali 590 px (a viewport 41%-a)
// MINDEN szekciónál üres volt. Ehhez jött, hogy minden szekció ugyanaz a doboz:
// `h2` + bekezdés, a `/mibe-kerul/`-ön hatszor egymás után. Nem a díszítés
// hiányzott, hanem a szerkezet: egyetlen ritmus, a szélesség harmadán.
//
// ── AMIT A KÉT HASÁB MEGOLD ───────────────────────────────────────────────
//
//   · a szakaszcím KIKERÜL a bal hasábba, tehát a próza fölött nem ül fej —
//     a szem egy pillantással látja, hol tart, és mi jön;
//   · a próza mértéke VÁLTOZATLAN (`measure`, 56ch) — a szélesedés nem a
//     sorhosszon jön be, mert az olvashatóságot rontaná (l. `14dad30`);
//   · a `wide` és a `span` engedi, hogy a táblázat és a rács KILÉPJEN a
//     prózasávból. Ettől lesz ritmusa a lapnak: keskeny szöveg, széles adat.
//
// ⚠ A GERINC SZERZŐDÉSE. A `Spine` `container` propja BETŰRE ugyanaz kell
// legyen, mint az itteni konténer (`max-w-6xl mx-auto`), különben a gerinc nem
// a szövegoszlop margóján fut. Ez NÉMA hiba — screenshot nem mutatja. A
// `tests/motion/spine.spec.ts` MOTION-SPINE-001 pont ezt méri (26 px rés).
//
// ⚠ MOBILON EGY HASÁB. `lg` alatt a fej a próza fölé kerül vissza, tehát a
// jelenlegi, mért mobil-elrendezés nem változik.

/** A lapok közös tartalomdoboza. A `Spine` hívásának EZT kell kapnia. */
export const PAGE_CONTAINER = 'max-w-6xl mx-auto';

/** A szekciók vízszintes paddingja — a `Spine` `PAD`-jével azonos. */
const PAD = 'px-4 sm:px-6 lg:px-8';

type PageSectionProps = {
  /** A szakaszcím. A bal hasábba kerül; `lg` alatt a próza fölé. */
  title?: ReactNode;
  /** Világos-e a szekció alapja (a meglévő `bg-bg-secondary` váltakozás). */
  alt?: boolean;
  /** A jobb hasáb NEM kap `measure` korlátot — táblázat, rács, ábra. */
  wide?: boolean;
  /** A gyerek MINDKÉT hasábot átfogja — H1-blokk, teljes szélességű elem. */
  span?: boolean;
  /**
   * A KETTŐS FELÜLET (00-dontesek.md §10, brief §4). A szabály egy mondat:
   *
   *     SÖTÉT  = amit a RENDSZER csinál (mért adat, leszállított bizonyíték, a
   *              MI módszerünk)
   *     VILÁGOS = amit az EMBER lát és eldönt (a saját helyzete, a döntése)
   *
   * ⚠ NEM RITMUS ÉS NEM DÍSZ. A felület maga jelent valamit, ezért csak oda
   * kerülhet, ahol a lap tényleg a látogató felé fordul. A besorolás forrása a
   * `homeSurface` a `homeSections.ts`-ben: az aloldalak a főoldali megfelelőjük
   * felületét öröklik (a megoldás-index a `solutions`-ét, a /kinek-nem-valo a
   * `notForYou`-ét, a /hogyan-dolgozunk záró blokkja a `difference`-ét).
   *
   * ⛔ ÁBRÁS SZEKCIÓ NEM KAPHAT `human`-t. A `check-figures` 2/B a gépfelület
   * földjéhez méri a rajzoló tokeneket; ember-felületen NÉMÁN rossz eredményt
   * adna. A 2/C szakasz ezt a főoldalra őrzi, 2026-08-29 óta az aloldalakra is.
   */
  surface?: 'machine' | 'human';
  /**
   * Varrat a szekció TETEJÉN — ugyanaz az egy vonal, ami a sötét oldalon
   * rajzol, viszi tovább a határon (brief §3).
   *
   * ⚠ A hívó teszi ki, mert egy JSX-ben inline írt szekció nem tudja, mi volt
   * előtte. Az elfelejtett varratot a `MOTION-SURFACE-005` kapu fogja el: az
   * a varratok számát a felületVÁLTÁSOK számához méri, laponként.
   */
  seam?: boolean;
  /** A függőleges levegő osztályai. ⚠ Az átállításkor a hívók a SAJÁT eredeti
   *  értéküket adják át, hogy a vízszintes szerkezet cseréje a függőleges
   *  ritmuson BETŰRE semmit ne változtasson — így a diff olvasható marad. */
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
  surface = 'machine',
  seam = false,
  pad = 'py-14 md:py-16',
  id,
  className = '',
  children,
}: PageSectionProps) {
  const ground = alt ? 'bg-bg-secondary' : '';
  const scope = surface === 'human' ? 'surface-human' : '';

  return (
    <>
      {seam ? <div className="surface-seam" aria-hidden /> : null}
      <section
        id={id}
        className={`${PAD} ${pad} ${ground} ${scope} ${className}`.trim()}
      >
        <div className={PAGE_CONTAINER}>
          {/* A szakaszjelölő. A `PAGE_CONTAINER` vízszintes padding NÉLKÜLI
              (a padding a `section`-ön van), tehát a bal éle BETŰRE a
              szövegoszlop éle — ugyanaz, amihez a `Spine` is igazodik. Ezért
              ülhet itt a tick anélkül, hogy elcsúszna. */}
          <SpineTick />
          {span ? (
            children
          ) : (
            <div className="lg:grid lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] lg:gap-x-14">
              {/* A bal hasáb. Üresen is ott van: enélkül a próza visszaugrana a
                  konténer bal élére, és a lap két különböző bal élt mutatna. */}
              <div>{title}</div>
              <div className={wide ? '' : 'measure'}>{children}</div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

/**
 * A szakaszcím alapformája. Külön export, mert a hívó néha `LineMark`-ot ad
 * helyette (ott a vonal a fej része), és akkor ez a stílus kell rá.
 */
export const SECTION_TITLE = 'text-2xl sm:text-3xl font-bold text-balance';
