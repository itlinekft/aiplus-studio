import type { ReactNode } from 'react';
import { Cimke } from './tema/Szakasz';

// PageSection — az aloldalak szakasz-burkolata, a „technologia" téma alakjában.
//
// A terv (`Megoldas-email-rendelesek.dc.html`) minden szakasza ugyanígy áll: felül egy
// szegély-vonal, 1240 px-es sáv, mono akcentus-címke (`01`), alatta a cím. Két elrendezés:
//
//   alap  — KÉT HASÁB (`A helyzet`, `Gyakori kérdések`): balra címke + cím, jobbra a tartalom
//   `wide` — EGYMÁS ALATT (`Amit építünk`, `Esetek`): cím fölül, a tartalom a teljes sávon
//   `span` — csak a tartalom, a teljes sávon (hero, ábra, felhívás) — cím, ha van, fölül
//
// A FÖLD: az `alt` (és a `surface="human"`) a terv második földje, #1a1916 — a
// `.surface-human` scope tokenként váltja át, így a benne álló kártyák (`bg-bg-card`) a
// fő földre (#131210) kerülnek, ahogy a terv mutatja. A preset varratja (`seam`) a témában
// nem rajzol: a szakasz-határ a felső szegély.
//
// A sorszám (`01`) CSS-számláló: csak a CÍMMEL bíró szakasz kap számot.

/** A lapok közös tartalomdoboza (a hívók egy része a `Spine`-nak adja át). */
export const PAGE_CONTAINER = 'tema-wrap';

type PageSectionProps = {
  /** A szakaszcím. Két hasábnál a bal hasábba kerül; `lg` alatt a tartalom fölé. */
  title?: ReactNode;
  /** A második föld (#1a1916). */
  alt?: boolean;
  /** A tartalom a teljes sávot kapja, a cím fölötte áll. */
  wide?: boolean;
  /** Csak a tartalom, a teljes sávon. */
  span?: boolean;
  /** `human` = a második föld (a preset világos felülete a témában). */
  surface?: 'machine' | 'human';
  /** A preset varrata — a témában nincs külön vonal (a szakasz felső szegélye viszi). */
  seam?: boolean;
  /** A függőleges levegő osztályai; alapból a terv `clamp(56px,8vw,104px)`-e. */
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
  seam: _seam = false,
  pad,
  id,
  className = '',
  children,
}: PageSectionProps) {
  const scope = alt || surface === 'human' ? 'surface-human' : '';
  const szamozott = title ? 'tema-szakasz' : '';
  const levego = pad ?? 'tema-pad';

  const fej = title ? (
    <div>
      <Cimke />
      {title}
    </div>
  ) : null;

  return (
    <section
      id={id}
      className={`relative bg-bg-primary border-t border-border ${szamozott} ${scope} ${className}`.replace(/\s+/g, ' ').trim()}
    >
      <div className={`${PAGE_CONTAINER} ${levego}`}>
        {span || wide ? (
          <>
            {fej ? <div className="mb-10 lg:mb-12">{fej}</div> : null}
            {children}
          </>
        ) : (
          <div className="grid gap-y-8 gap-x-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            {fej ?? <div className="hidden lg:block" />}
            <div className="min-w-0">{children}</div>
          </div>
        )}
      </div>
    </section>
  );
}

/** A szakaszcím alapformája — a terv h2-je (`tema-h2`, aloldali lépték). */
export const SECTION_TITLE = 'tema-h2 tema-h2--sm';
