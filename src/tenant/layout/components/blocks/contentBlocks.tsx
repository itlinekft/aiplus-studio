import type { ReactNode } from 'react';

import { urlFor } from '@/lib/site-map';
import { bold } from '@/lib/richText';
import PhaseExits, { type PhaseExitsLabels } from '@/tenant/layout/components/figures/PhaseExits';
import HandoverBoundary, { type HandoverBoundaryLabels } from '@/tenant/layout/components/figures/HandoverBoundary';
import { Table, TableScroll, Td } from '@/tenant/layout/components/blocks/table';
import Difference from '@/tenant/layout/components/Difference';
import type {
  ContentCardsProps,
  ContentDifferenceProps,
  ContentItemsProps,
  ContentSectionProps,
  ContentTableProps,
} from '@/lib/blocks/content-blocks';
import { TONE_CLASS, bodyMargins } from '@/lib/blocks/content-plan';
import { Mezo, szoveg, torve } from './Mezo';
import type { BlockComponentProps } from './solutionBlocks';
import { TartalomKepAbra } from './TartalomKepAbra';

// A TARTALMI LAP BLOKK-KOMPONENSEI — `content-page-blocks` 2.1.
//
// Ugyanaz a szerződés, mint a `solutionBlocks.tsx`-ben: `({ props, locale, path, blockId })`,
// a szöveg KIZÁRÓLAG a `props`-ból, `src/data` tartalmi singleton és `next-intl` nélkül. A
// `PageSection` a renderelőé (`ContentPage.tsx`), a blokk a szakasz BELSEJE.
//
// ⚠ A JSX BETŰRE A MIGRÁCIÓ ELŐTTI HÉT `page.tsx`-ÉT KÖVETI — osztály-sorrend, elem-fajta,
// `aria-*`. Az elfogadás a renderelt HTML egyezése (`tests/baseline/lap-html-parity.mjs`),
// tehát egy „szebb" átírás itt PIROS, nem ízlés kérdése.
//
// ⚠ A `Mezo` horgony-`span`-jei az egyetlen szándékos DOM-eltérés (Studio előnézet-
// szerkesztés, `studio-preview-editing` D2); a parity-eszköz ezeket kicsomagolja.

const LINK_CLASS = 'link-inline';

/** `content-section` — a próza-folyam. A cím a szakaszé, azt a renderelő írja ki. */
/** A `**kiemelés**` tinta-színű, félkövér alakja (`emphasisStyle: 'ink'`). */
const INK_STRONG = 'font-bold text-text-primary';

/** Osztálylista üres tagok nélkül — a margó nélküli első elem ne kapjon vezető szóközt. */
const cls = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' ');

/** Egy bekezdés szövege: `**kiemelés**` + sortörés, a kért kiemelés-alakkal. */
export function bekezdes(text: string, emphasis?: 'ink'): ReactNode {
  return emphasis === 'ink' ? torve(text, (s) => bold(s, INK_STRONG)) : szoveg(text);
}

export function ContentSectionBlock({
  props,
  locale,
  blockId,
  leadGap,
  measure = false,
  inbound = {},
}: BlockComponentProps<ContentSectionProps> & {
  /** A mért első-elem kivétel (`BlockInstance.layout.leadGap`, design D4). */
  leadGap?: string;
  /** Mért kivétel (`layout.measure`): a törzs `measure` burokban, a burok viszi a nyitó margót. */
  measure?: boolean;
  /** A `link` `inbound: true` elemeinek feliratai, a cél útja szerint (`inbound-link.ts`). */
  inbound?: Readonly<Record<string, string>>;
}): ReactNode {
  const body = props.body ?? [];
  const margins = bodyMargins(body, blockId ?? '(névtelen)', measure ? '' : leadGap);

  const items = body.map((item, i) => {
    const ut = `body/${i}`;
    switch (item.kind) {
      case 'p':
        return (
          <p key={item.key} className={cls(margins[i], TONE_CLASS[item.tone])}>
            <Mezo b={blockId} ut={`${ut}/text`}>
              {bekezdes(item.text, item.emphasisStyle)}
            </Mezo>
          </p>
        );
      case 'numbered': {
        const meta = item.meta === 'muted' ? 'text-text-muted' : 'text-text-secondary';
        const titled = item.items.some((it) => it.title !== undefined);
        return (
          <ol key={item.key} className={cls(margins[i], `flex flex-col ${titled ? 'gap-8' : 'gap-6'}`)}>
            {item.items.map((it, j) => (
              <li key={it.key} className="grid grid-cols-[2.5rem_1fr] gap-x-4">
                <span className={`font-mono text-sm ${meta} tabular-nums pt-1`}>
                  {String(j + 1).padStart(2, '0')}
                </span>
                {it.title === undefined ? (
                  <p className="text-lg leading-relaxed">
                    <Mezo b={blockId} ut={`${ut}/items/${j}/body`}>
                      {szoveg(it.body)}
                    </Mezo>
                  </p>
                ) : (
                  <div>
                    <h3 className="text-lg font-bold">
                      <Mezo b={blockId} ut={`${ut}/items/${j}/title`}>
                        {torve(it.title)}
                      </Mezo>
                    </h3>
                    <p className="mt-2 text-text-secondary leading-relaxed">
                      <Mezo b={blockId} ut={`${ut}/items/${j}/body`}>
                        {szoveg(it.body)}
                      </Mezo>
                    </p>
                    {it.output !== undefined ? (
                      <p className="mt-3 text-sm">
                        <span className={meta}>
                          <Mezo b={blockId} ut={`${ut}/outputLabel`}>
                            {item.outputLabel}
                          </Mezo>{' '}
                        </span>
                        <span className="text-accent">
                          <Mezo b={blockId} ut={`${ut}/items/${j}/output`}>
                            {it.output}
                          </Mezo>
                        </span>
                      </p>
                    ) : null}
                  </div>
                )}
              </li>
            ))}
          </ol>
        );
      }
      case 'items':
        return (
          <div key={item.key} className={cls(margins[i], 'flex flex-col gap-8')}>
            {item.items.map((it, j) => (
              <div key={it.key}>
                <h3 className="text-lg font-bold">
                  <Mezo b={blockId} ut={`${ut}/items/${j}/name`}>
                    {torve(it.name)}
                  </Mezo>
                </h3>
                <p className="mt-2 text-text-secondary leading-relaxed">
                  <Mezo b={blockId} ut={`${ut}/items/${j}/body`}>
                    {szoveg(it.body)}
                  </Mezo>
                </p>
              </div>
            ))}
          </div>
        );
      case 'entries':
        return (
          <div key={item.key} className={cls(margins[i], 'measure flex flex-col gap-14')}>
            {item.items.map((it, j) => (
              <article key={it.key}>
                <h2 className="text-xl sm:text-2xl font-bold leading-snug">
                  <Mezo b={blockId} ut={`${ut}/items/${j}/heading`}>
                    {torve(it.heading)}
                  </Mezo>
                </h2>
                <p className="mt-4 text-text-secondary leading-relaxed">
                  <Mezo b={blockId} ut={`${ut}/items/${j}/body`}>
                    {szoveg(it.body)}
                  </Mezo>
                </p>
                <p className="mt-4 border-l-2 border-accent pl-4 leading-relaxed">
                  <Mezo b={blockId} ut={`${ut}/items/${j}/instead`}>
                    {szoveg(it.instead)}
                  </Mezo>
                </p>
              </article>
            ))}
          </div>
        );
      case 'figure':
        return <ContentFigure key={item.key} item={item} margin={margins[i]} />;
      case 'chain':
        // A nyíl `aria-hidden`: felolvasva a „jobbra mutató nyíl" nem mond semmit, a
        // sorrendet az `ol` szemantikája hordozza.
        return (
          <ol
            key={item.key}
            className={`${margins[i]} flex flex-wrap items-center gap-x-3 gap-y-2 font-semibold`}
          >
            {(item.steps ?? []).map((step, j) => (
              <li key={`${j}-${step}`} className="flex items-center gap-3">
                {j > 0 ? (
                  <span className="text-accent" aria-hidden="true">
                    →
                  </span>
                ) : null}
                <span>
                  <Mezo b={blockId} ut={`${ut}/steps/${j}`}>
                    {step}
                  </Mezo>
                </span>
              </li>
            ))}
          </ol>
        );
      case 'cta':
        // A cél RÖGZÍTETT: a főoldal kapcsolat-szekciója, nem külön útvonal.
        return (
          <p key={item.key} className={margins[i]}>
            <a href={`${urlFor('/', locale)}#kapcsolat`} className={LINK_CLASS}>
              <Mezo b={blockId} ut={`${ut}/label`}>
                {torve(item.label)}
              </Mezo>
            </a>
          </p>
        );
      case 'link': {
        if (item.inbound) {
          // A felirat a CÉL lapé — itt nincs horgony, mert itt nincs mit átírni.
          const label = inbound[item.href];
          if (label === undefined) {
            throw new Error(
              `[contentBlocks] nincs befelé mutató felirat ehhez: ${item.href} — blokk: "${blockId}", ${i + 1}. elem`,
            );
          }
          return (
            <p key={item.key} className={margins[i]}>
              <a href={urlFor(item.href, locale)} className={LINK_CLASS}>
                {label}
              </a>
            </p>
          );
        }
        return (
          <p key={item.key} className={margins[i]}>
            <a href={urlFor(item.href, locale)} className={LINK_CLASS}>
              <Mezo b={blockId} ut={`${ut}/label`}>
                {torve(item.label)}
              </Mezo>
            </a>
          </p>
        );
      }
    }
  });

  // `studio-images` D1: a deklarált kép-slot a törzs UTÁN.
  const kep = <TartalomKepAbra kep={props.kep} b={blockId} />;
  return measure ? (
    <div className={cls(leadGap ?? 'mt-6 lg:mt-0', 'measure')}>
      {items}
      {kep}
    </div>
  ) : (
    <>
      {items}
      {kep}
    </>
  );
}

/**
 * A kódból rajzolt ábrák (`content-pages-wave2`). A `phase-exits` széles, ezért vízszintesen
 * görgethető, fókuszálható burokban ül (a burok neve az ábra alt-szövege); a
 * `handover-boundary` közvetlenül, a szakasz első elemeként.
 */
function ContentFigure({
  item,
  margin,
}: {
  item: Extract<ContentSectionProps['body'][number], { kind: 'figure' }>;
  margin: string;
}): ReactNode {
  if (item.figure === 'phase-exits') {
    const labels = item.labels as PhaseExitsLabels;
    return (
      <div
        className={cls(margin, 'overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent')}
        tabIndex={0}
        role="group"
        aria-label={labels.alt}
      >
        <div className="min-w-[30rem]">
          <PhaseExits labels={labels} />
        </div>
      </div>
    );
  }
  if (item.figure === 'handover-boundary') {
    // Burok nélkül áll (mérve) — margóval csak egy burok vihetné, ami nincs.
    if (margin) throw new Error('[contentBlocks] a handover-boundary ábra margó nélkül, szakasz-elsőként áll');
    return <HandoverBoundary labels={item.labels as HandoverBoundaryLabels} />;
  }
  throw new Error(`[contentBlocks] ismeretlen ábra: ${JSON.stringify((item as { figure?: unknown }).figure)}`);
}

const CARD_CLASS = {
  accent: 'block bg-bg-card border border-border rounded-lg p-6 hover:border-accent transition-colors',
  campaign:
    'eoi-card-hover block bg-bg-card border border-border rounded-lg p-6 hover:border-campaign transition-colors',
} as const;

/** `content-cards` — link-kártyák a két ág-indexen. */
export function ContentCardsBlock({
  props,
  locale,
  blockId,
}: BlockComponentProps<ContentCardsProps>): ReactNode {
  const cls = CARD_CLASS[props.accent ?? 'accent'];
  return (
    <ul className="mt-10 grid grid-cols-1 gap-5">
      {(props.cards ?? []).map((card, i) => (
        <li key={card.key}>
          <a href={urlFor(card.href, locale)} className={cls}>
            <h3 className="text-xl font-semibold text-text-primary">
              <Mezo b={blockId} ut={`cards/${i}/title`}>
                {torve(card.title)}
              </Mezo>
            </h3>
            <p className="mt-3 text-sm text-text-secondary leading-relaxed">
              <Mezo b={blockId} ut={`cards/${i}/summary`}>
                {szoveg(card.summary)}
              </Mezo>
            </p>
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * `content-items` — megnevezett tételek, SORSZÁM NÉLKÜL. A képzés-lap öt közönsége nem
 * sorrendben következik egymásból; a számozás rangsort sugallna.
 */
export function ContentItemsBlock({ props, blockId }: BlockComponentProps<ContentItemsProps>): ReactNode {
  return (
    <div className="mt-10 flex flex-col gap-8">
      {(props.items ?? []).map((item, i) => (
        <div key={item.key}>
          <h3 className="text-lg font-bold">
            <Mezo b={blockId} ut={`items/${i}/name`}>
              {torve(item.name)}
            </Mezo>
          </h3>
          <p className="mt-2 text-text-secondary leading-relaxed">
            <Mezo b={blockId} ut={`items/${i}/body`}>
              {szoveg(item.body)}
            </Mezo>
          </p>
        </div>
      ))}
    </div>
  );
}

/**
 * `content-table` — az eszköz-táblázat. Az URL-eket a `repoBase` + `slug` és az
 * `npmPackage` adja, nem mező — egy sor így nem hivatkozhat rossz repóra.
 */
export function ContentTableBlock({ props, blockId }: BlockComponentProps<ContentTableProps>): ReactNode {
  const hasRepoLinks = Boolean(props.repoBase?.trim());
  const showNoteCol = !hasRepoLinks && ((props.columns?.length ?? 0) >= 3 || (props.rows ?? []).some((r) => r.note !== undefined));
  return (
    <div>
      <div
        tabIndex={0}
        role="group"
        aria-label={props.label}
        className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        <TableScroll>
          <Table head={props.columns ?? []}>
            {(props.rows ?? []).map((row, i) => (
              <tr key={row.key}>
                <Td strong>
                  <Mezo b={blockId} ut={`rows/${i}/name`}>
                    {row.name}
                  </Mezo>
                </Td>
                <Td>
                  <Mezo b={blockId} ut={`rows/${i}/what`}>
                    {szoveg(row.what)}
                  </Mezo>
                </Td>
                {hasRepoLinks ? (
                  <Td>
                    {/* aria-label, mert hét sorban a puszta „GitHub" linkszöveg egy
                        linklistában megkülönböztethetetlen. */}
                    <a
                      href={`${props.repoBase}/${row.slug ?? ''}`}
                      rel="noopener"
                      aria-label={`${row.name} — GitHub`}
                      className={LINK_CLASS}
                    >
                      GitHub
                    </a>
                    {row.npmPackage ? (
                      <>
                        {' · '}
                        <a
                          href={`https://www.npmjs.com/package/${row.npmPackage}`}
                          rel="noopener"
                          aria-label={`${row.npmPackage} — npm`}
                          className={LINK_CLASS}
                        >
                          npm
                        </a>
                      </>
                    ) : null}
                  </Td>
                ) : showNoteCol ? (
                  <Td>
                    <Mezo b={blockId} ut={`rows/${i}/note`}>
                      {szoveg(row.note ?? '')}
                    </Mezo>
                  </Td>
                ) : null}
              </tr>
            ))}
          </Table>
        </TableScroll>
      </div>
    </div>
  );
}

/**
 * A `Difference` szakasz saját keretben (`content-pages-wave2`): varrat, ember-felület, varrat —
 * pontosan így állt a `hogyan-dolgozunk` régi `page.tsx`-ében, a lap végén.
 */
export function ContentDifferenceBlock({ props, blockId }: BlockComponentProps<ContentDifferenceProps>): ReactNode {
  return (
    <>
      <div className="surface-seam" aria-hidden />
      <div className="surface-human">
        <Difference props={props} blockId={blockId} />
      </div>
      <div className="surface-seam" aria-hidden />
    </>
  );
}
