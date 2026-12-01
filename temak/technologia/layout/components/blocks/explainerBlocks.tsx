/**
 * A MAGYARÁZÓ LAPOK BLOKK-KOMPONENSEI — `content-pages-wave3` 2.1.
 *
 * A markup a négy régi `page.tsx`-é, változatlanul (`mi-az-agentic-ai`,
 * `szoftverfejlesztes-ai-agentekkel`, `mcp`, `kapcsolat`); a szöveg a dokumentumé, minden
 * szövegmező `Mezo` horgonnyal.
 */
import type { ReactNode } from 'react';

import PageSection, { SECTION_TITLE } from '@/tenant/layout/components/PageSection';
import { richText } from '@/tenant/layout/components/solutions/richText';
import { urlFor } from '@/lib/site-map';
import type {
  ContactSectionProps,
  ExplainerCtaProps,
  ExplainerSectionProps,
  MaterialsGridProps,
} from '@/lib/blocks/explainer-blocks';
import Contact from '@/tenant/layout/components/Contact';
import MaterialsGrid from '@/tenant/layout/components/MaterialsGrid';
import { Mezo } from './Mezo';
import type { BlockComponentProps } from './solutionBlocks';
import { TartalomKepAbra } from './TartalomKepAbra';

/** A felsorolás jele — a téma mono akcentus-nyila (a terv „A helyzet" sorainak jele). */
export const BULLET = (
  <span className="flex-shrink-0 pt-[3px] font-mono text-[13px] text-accent" aria-hidden="true">
    →
  </span>
);

export function ExplainerSectionBlock({
  props,
  locale,
  blockId: b,
  alt = false,
}: BlockComponentProps<ExplainerSectionProps> & { alt?: boolean }): ReactNode {
  return (
    <PageSection
      alt={alt}
      wide={props.table !== undefined}
      title={
        <h2 id={props.anchor} className={SECTION_TITLE}>
          <Mezo b={b} ut="title">
            {props.title}
          </Mezo>
        </h2>
      }
    >
      {props.paragraphs.map((p, i) => (
        <p key={i} className="mt-6 lg:mt-0 mb-6 measure text-text-secondary leading-relaxed">
          <Mezo b={b} ut={`paragraphs/${i}`}>
            {richText(p, locale)}
          </Mezo>
        </p>
      ))}
      {props.bullets ? (
        <ul className="measure flex flex-col gap-3">
          {props.bullets.map((bullet, i) => (
            <li key={i} className="flex gap-4">
              {BULLET}
              <span className="text-text-primary leading-relaxed">
                <Mezo b={b} ut={`bullets/${i}`}>
                  {richText(bullet, locale)}
                </Mezo>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <TartalomKepAbra kep={props.kep} b={b} />
      {props.table ? (
        <div
          className="mt-2 overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          tabIndex={0}
          role="group"
          aria-label={props.title}
        >
          <table className="w-full min-w-[40rem] text-left border-collapse">
            <thead>
              <tr className="border-b border-border">
                <th className="py-3 pr-4" aria-hidden="true" />
                {props.table.columns.map((c, i) => (
                  <th
                    key={i}
                    scope="col"
                    className="py-3 pr-4 text-xs font-semibold uppercase tracking-[0.12em] text-text-muted"
                  >
                    <Mezo b={b} ut={`table/columns/${i}`}>
                      {c}
                    </Mezo>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {props.table.rows.map((row, r) => (
                <tr key={row.key} className="border-b border-border/60 align-top">
                  <th scope="row" className="py-3 pr-4 font-medium whitespace-nowrap">
                    <Mezo b={b} ut={`table/rows/${r}/label`}>
                      {row.label}
                    </Mezo>
                  </th>
                  {row.cells.map((cell, c) => (
                    <td key={c} className="py-3 pr-4 text-sm text-text-secondary leading-relaxed">
                      <Mezo b={b} ut={`table/rows/${r}/cells/${c}`}>
                        {cell}
                      </Mezo>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </PageSection>
  );
}

/** A záró felhívás: bekezdés + gomb. Sosem váltott háttéren (mérve mindkét lapon). */
export function ExplainerCtaBlock({ props, locale, blockId: b }: BlockComponentProps<ExplainerCtaProps>): ReactNode {
  // A `?tema=…` lekérdezés az `urlFor` UTÁN megy vissza: az `urlFor` záró per-jelet tesz az
  // útvonalra, és a lekérdezést is útvonalnak nézné (`/kapcsolat?tema=demo/`).
  const [ut, lekerdezes] = props.href.split('?');
  const href = `${urlFor(ut, locale)}${lekerdezes ? `?${lekerdezes}` : ''}`;
  // A „technologia" téma záró sávja: akcentus-föld, balra a mondat sötét tintával, jobbra a
  // sötét gomb (a terv „CTA" szakasza).
  return (
    <section className="tema-sav">
      <div className="tema-wrap tema-pad flex flex-wrap items-end justify-between gap-8">
        <p className="m-0 max-w-[30ch] text-[clamp(24px,2.8vw,36px)] font-medium leading-[1.2] tracking-[-0.02em]">
          <Mezo b={b} ut="lead">
            {props.lead}
          </Mezo>
        </p>
        <a href={href} className="tema-btn tema-btn--ink">
          <Mezo b={b} ut="label">
            {props.label}
          </Mezo>
        </a>
      </div>
    </section>
  );
}

/** A közös kapcsolat-szakasz, a lap saját címsorával (a többi a katalógusé). */
export function ContactSectionBlock({ props, locale, path, blockId }: BlockComponentProps<ContactSectionProps>): ReactNode {
  return <Contact locale={locale} heading={props.heading} blockId={blockId} path={path} urlap={props.urlap} kapcsolattartok={props.kapcsolattartok} />;
}

/** A tudástár rácsa — kliens-komponens, a teljes szöveg propként (`l5-materials`). */
export function MaterialsGridBlock({ props, blockId }: BlockComponentProps<MaterialsGridProps>): ReactNode {
  return <MaterialsGrid props={props} blockId={blockId} />;
}
