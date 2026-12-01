import BlokkHorgony from '@/components/oldal-keret/BlokkHorgony';
import { Fragment, type ReactNode } from 'react';

import type { Locale } from '@/i18n/routing';
import Header from '@/tenant/layout/components/Header';
import Footer from '@/tenant/layout/components/Footer';
import { LapHero } from '@/tenant/layout/components/tema/LapHero';
import Definition from '@/tenant/layout/components/solutions/Definition';
import { FEJ_BLOKK, type PageDocument } from '@/lib/blocks/block-model';
import type { ExplainerHeader, ExplainerSectionProps } from '@/lib/blocks/explainer-blocks';
import type { SolutionFaqProps } from '@/lib/blocks/solution-blocks';
import { liftDefinition } from '@/lib/blocks/lift';
import { BLOCK_COMPONENTS, SolutionFaqBlock } from './solutionBlocks';
import { ExplainerSectionBlock } from './explainerBlocks';
import { Mezo } from './Mezo';

type Doc = PageDocument & { header?: ExplainerHeader };

/**
 * A hero — négy mért változat (`content-pages-wave3` design D2):
 *   · `title`, `keywordTitle` nélkül → a cím a `h1`, rajzolt (`LineMark`): `mi-az-agentic-ai`, `mcp`
 *   · `keywordTitle` + `title`       → kulcsszavas `h1` + sima nagy `p`: `szoftverfejlesztes-…`
 *   · `keywordTitle`, `title` nélkül → csak a kulcsszavas `h1`: `kapcsolat`
 * A `lede` a cím alatt `mt-8`-cal, cím nélkül margó nélkül; a `definition` a végén.
 */
function Hero({ header, path, locale }: { header: ExplainerHeader; path: string; locale: Locale }): ReactNode {
  return (
    <LapHero keywordTitle={header.keywordTitle} title={header.title} pad={header.heroPad}>
      {header.lede ? (
        <p className={`m-0 ${header.title ? 'mt-10 ' : ''}text-[clamp(18px,1.6vw,21px)] leading-[1.5] text-text-lead text-pretty`}>
          <Mezo b={FEJ_BLOKK} ut="lede">{header.lede}</Mezo>
        </p>
      ) : null}
      {header.definition ? <Definition def={liftDefinition(header.definition)} locale={locale} path={path} /> : null}
    </LapHero>
  );
}

/**
 * Egy `l5-explainer` dokumentum — `content-pages-wave3` 2.2.
 *
 * A háttér-váltakozás a magyarázó szakaszokon és a GYIK-on fut (az első szakasz váltott);
 * a felhívás, a csatlakozó-lap és a kapcsolat-szakasz a saját hátterét hozza.
 */
export default function ExplainerPage({ doc, locale }: { doc: Doc; locale: Locale }) {
  if (!doc.header) throw new Error(`[ExplainerPage] a dokumentumból hiányzik a header: /${doc.path}`);
  const path = `/${doc.path}`;
  let n = 0;
  const egyBlokk = (block: (typeof doc.blocks)[number]) => {
    if (block.type === 'explainer-section') {
      const alt = n++ % 2 === 0;
      return (
        <ExplainerSectionBlock
          key={block.id}
          props={block.props as ExplainerSectionProps}
          locale={locale}
          path={path}
          blockId={block.id}
          alt={alt}
        />
      );
    }
    if (block.type === 'solution-faq') {
      const alt = n++ % 2 === 0;
      return (
        <SolutionFaqBlock
          key={block.id}
          props={{ ...(block.props as SolutionFaqProps), alt }}
          locale={locale}
          path={path}
          blockId={block.id}
        />
      );
    }
    const Component = BLOCK_COMPONENTS[block.type as keyof typeof BLOCK_COMPONENTS];
    if (!Component) throw new Error(`[ExplainerPage] nincs komponens a(z) "${block.type}" típushoz — blokk: "${block.id}"`);
    return <Component props={block.props as never} locale={locale} path={path} blockId={block.id} />;
  };
  const blocks = doc.blocks.map((block) => (
    <Fragment key={block.id}>
      <BlokkHorgony id={block.id} />
      {egyBlokk(block)}
    </Fragment>
  ));

  return (
    <>
      <Header />
      <main id="tartalom" className="relative pt-16">
        <Hero header={doc.header} path={path} locale={locale} />
        {blocks}
      </main>
      <Footer locale={locale} />
    </>
  );
}
