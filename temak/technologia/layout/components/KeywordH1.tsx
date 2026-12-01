import type { ReactNode } from 'react';

// A lap kulcsszavas H1-e — kicsi, mono, a nagy nyitómondat FÖLÖTT (a mag konvenciója:
// a keresők a H1-ből olvassák ki, miről szól a lap; a nagy mondat `p`-ként marad az LCP).
// A „technologia" témában a terv fölcímkéjének alakja: mono, verzál, halk, 13 px.
export default function KeywordH1({ children }: { children: ReactNode }) {
  return (
    <h1 className="m-0 mb-6 font-mono text-[13px] font-normal uppercase tracking-[0.04em] text-text-secondary text-balance">
      {children}
    </h1>
  );
}
