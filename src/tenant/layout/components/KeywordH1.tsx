import type { ReactNode } from 'react';

// A lap kulcsszavas H1-e — kicsi, mono, a nagy nyitómondat FÖLÖTT.
//
// MIÉRT KÜLÖN ELEM (2026-09-21, tulajdonosi döntés a versenytárs-kutatás után,
// docs/knowledge/versenytars-kifejezesek-2026-09.md §5): a keresők a H1-ből
// olvassák ki, miről szól a lap, és a három kulcslapon a H1 egy helyzet- vagy
// hitvallás-mondat volt, a vevő szava nélkül. A nagy mondat NEM tűnik el és
// nem változik: ugyanott, ugyanakkorán áll, ugyanazzal a vonal-mozdulattal —
// csak `p`-ként, és továbbra is az az LCP-elem. Ez a sor pedig statikus: nem
// animálódik, nem rajzol, tehát a hero „LCP soha nem animálódik" szabálya és a
// MOTION-RAIL `h1`-kapuja változatlanul áll.
//
// Mono, mert címke-szerepe van (brief §5: ahol adat/címke van, ott mono), és
// text-secondary, nem muted: ez a lap tárgya, nem metaadat.
export default function KeywordH1({ children }: { children: ReactNode }) {
  return (
    <h1 className="mb-6 font-mono text-sm sm:text-base font-bold tracking-tight text-text-secondary text-balance">
      {children}
    </h1>
  );
}
