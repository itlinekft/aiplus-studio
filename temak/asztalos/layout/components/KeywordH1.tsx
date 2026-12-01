import type { ReactNode } from 'react';

// A lap kulcsszavas H1-e — kicsi, a nagy nyitómondat FÖLÖTT.
//
// MIÉRT KÜLÖN ELEM (2026-09-21): a keresők a H1-ből olvassák ki, miről szól a lap; a nagy
// mondat `p`-ként marad alatta, és továbbra is az az LCP-elem.
//
// A TÉMÁBAN (asztalos-terv) ez a fölcímke-sor: 13 px, verzál, ritkított, halk — a terv
// „EGYEDI KONYHÁK ÉS GARDRÓBOK · …" sora. A `tema-sans` kivonja a címsor-szabály alól
// (tema.css), különben Newsreaderben állna.
export default function KeywordH1({ children }: { children: ReactNode }) {
  return <h1 className="tema-sans tema-eyebrow mb-5 font-normal text-balance">{children}</h1>;
}
