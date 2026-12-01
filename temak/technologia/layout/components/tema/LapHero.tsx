import type { ReactNode } from 'react';

import { FEJ_BLOKK } from '@/lib/blocks/block-model';
import { Mezo } from '@/tenant/layout/components/blocks/Mezo';

// AZ ALOLDALAK HEROJA — a „technologia" téma (a megoldás-lap és a kapcsolat-lap heroja):
// sík föld, mono kulcsszavas H1 (ha van), a nagy cím, alatta a lap saját bevezetője.
// A cím a lap `<h1>`-e, hacsak nincs kulcsszavas H1 — akkor az a H1, a nagy sor `<p>`
// (a mag konvenciója, `KeywordH1`).
export function LapHero({
  keywordTitle,
  title,
  pad,
  children,
}: {
  keywordTitle?: string;
  title?: string;
  /** A függőleges levegő felülírása (a dokumentum `heroPad`-je). */
  pad?: string;
  children?: ReactNode;
}) {
  const TitleTag = keywordTitle ? 'p' : 'h1';
  return (
    <section className={`tema-wrap ${pad ?? 'pt-[clamp(56px,9vw,112px)] pb-[clamp(48px,7vw,88px)]'}`}>
      {keywordTitle ? (
        <h1 className="m-0 mb-6 font-mono text-[13px] font-normal uppercase tracking-[0.04em] text-text-secondary">
          <Mezo b={FEJ_BLOKK} ut="keywordTitle">{keywordTitle}</Mezo>
        </h1>
      ) : null}
      {title ? (
        <TitleTag className="m-0 max-w-[18ch] text-[clamp(36px,5.6vw,80px)] font-medium leading-[1.04] tracking-[-0.035em] text-balance">
          <Mezo b={FEJ_BLOKK} ut="title">{title}</Mezo>
        </TitleTag>
      ) : null}
      {children ? <div className="max-w-[60ch]">{children}</div> : null}
    </section>
  );
}
