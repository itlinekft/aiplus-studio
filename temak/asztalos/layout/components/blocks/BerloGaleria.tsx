import type { ReactNode } from 'react';

import { isTartalomKep, type TartalomKep } from '@/lib/blocks/kep';
import { imageSrcSet, SIZES } from '@/lib/blocks/image-variants';

import { Mezo } from './Mezo';
import type { BlockComponentProps } from './solutionBlocks';
import { temaHref } from '../temaHref';

/**
 * A BÉRLŐ-SAJÁT GALÉRIA (`tenant-galeria`) — a téma (asztalos-terv „Munkáink" szakasza).
 *
 * A prop-alak RÖGZÍTETT (`.tema/uj-blokkok.json`), a mag nem ismeri: a típus a bérlő
 * deklarációja (`src/tenant/index.ts` `blockTypes`), a renderelő a bérlő táblája
 * (`berloBlocks.tsx`). A mező-keretek a `src/tenant/tartalmi-iranymutatas.ts`-ben.
 *
 * Az elrendezés a terv mozaikja: `auto-fill` rács 260 px-es oszlopokkal, 240 px-es sorokkal,
 * `dense` kitöltéssel; hatos ciklusban az 1. kép két sor magas, a 4. két oszlop széles
 * (az utóbbi csak `md`-től: egyhasábos rácson a két oszlop túlcsordulást adna — a terv 390 px-es
 * renderje pontosan ezt a hibát hordozza).
 *
 * A kép a `src`-ből jön (a seedben `public/tema/` alatti SVG-helyőrző); üres `src` mellett a
 * terv csíkos CSS-helyőrzője áll. Helyőrzőn (üres `src` vagy `/tema/…`) az `alt` szövege mono
 * címkében is látszik („fotó: …"), ahogy a terv rajzolja; valódi képen nem.
 *
 * A csempe kép-slot is (`items/<n>/kep`, a téma `kepMintak`-ja): ha ott ÉRVÉNYES tartalom-kép áll
 * (`set_block_image` vagy a szerkesztő tette oda), az nyer a `src` fölött, a saját alt-jával.
 */
export type BerloGaleriaProps = {
  title: string;
  intro?: string;
  items: { key: string; src: string; alt: string; caption: string; kep?: TartalomKep }[];
  cta?: string;
  href?: string;
};

/** A téma saját helyőrző-képei (`public/tema/`): rajtuk az `alt` címkeként is látszik, mint a tervben. */
const HELYORZO = '/tema/';

const elhelyezes =(i: number): string =>
  i % 6 === 0 ? 'row-span-2' : i % 6 === 3 ? 'md:col-span-2' : '';

export function BerloGaleriaBlock({ props, locale, blockId: b }: BlockComponentProps<BerloGaleriaProps>): ReactNode {
  return (
    <section
      id={b ?? 'munkaink'}
      data-blokk="tenant-galeria"
      className="bg-bg-secondary border-t border-[oklch(0.88_0.018_70)] scroll-mt-16"
    >
      <div className="tema-container py-16 md:py-24 flex flex-col gap-12">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 className="tema-h2">
            <Mezo b={b} ut="title">{props.title}</Mezo>
          </h2>
          {props.intro ? (
            <p className="m-0 max-w-[420px] text-[15px] leading-[1.6] text-text-secondary">
              <Mezo b={b} ut="intro">{props.intro}</Mezo>
            </p>
          ) : null}
        </div>
        <ul className="m-0 p-0 list-none grid gap-4 auto-rows-[240px] grid-flow-row-dense grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))]">
          {props.items.map((item, i) => {
            const kep = isTartalomKep(item.kep) ? item.kep : null;
            const src = kep?.url ?? item.src;
            return (
            <li key={item.key} className={elhelyezes(i)}>
              <figure
                className="tema-ph relative m-0 h-full overflow-hidden flex flex-col justify-end items-start gap-2 p-3.5"
                {...(b === undefined ? {} : { 'data-kep-blokk': b, 'data-kep-ut': `items/${i}/kep` })}
              >
                {src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={src}
                    alt={kep?.alt ?? item.alt}
                    {...(kep ? { width: kep.szelesseg, height: kep.magassag, ...imageSrcSet(kep, SIZES.half) } : {})}
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : null}
                {!kep && (!item.src || item.src.startsWith(HELYORZO)) ? (
                  <span className="tema-tag relative" aria-hidden={item.src ? true : undefined}>
                    <Mezo b={b} ut={`items/${i}/alt`}>{item.alt}</Mezo>
                  </span>
                ) : null}
                <figcaption className="relative text-sm font-medium leading-snug text-text-primary bg-[var(--color-tag)] px-2.5 py-2 rounded-[3px]">
                  <Mezo b={b} ut={`items/${i}/caption`}>{item.caption}</Mezo>
                </figcaption>
              </figure>
            </li>
            );
          })}
        </ul>
        {props.cta && props.href ? (
          <div className="flex justify-center">
            <a href={temaHref(props.href, locale)} className="tema-btn">
              <Mezo b={b} ut="cta">{props.cta}</Mezo>
            </a>
          </div>
        ) : null}
      </div>
    </section>
  );
}
