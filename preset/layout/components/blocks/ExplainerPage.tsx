import BlokkHorgony from '@/components/oldal-keret/BlokkHorgony';
import { Fragment, type ReactNode } from 'react';

import type { Locale } from '@/i18n/routing';
import Header from '@/tenant/layout/components/Header';
import Footer from '@/tenant/layout/components/Footer';
import Spine from '@/tenant/layout/components/motion/Spine';
import LineMark from '@/tenant/layout/components/motion/LineMark';
import KeywordH1 from '@/tenant/layout/components/KeywordH1';
import PageSection, { PAGE_CONTAINER } from '@/tenant/layout/components/PageSection';
import Definition from '@/tenant/layout/components/solutions/Definition';
import { FEJ_BLOKK, type PageDocument } from '@/lib/blocks/block-model';
import type { ExplainerHeader, ExplainerSectionProps } from '@/lib/blocks/explainer-blocks';
import type { SolutionFaqProps } from '@/lib/blocks/solution-blocks';
import { liftDefinition } from '@/lib/blocks/lift';
import { SolutionFaqBlock } from './solutionBlocks';
import { blokkKomponens } from './berloBlocks';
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
    <PageSection pad={header.heroPad ?? 'py-16 md:py-24'} span>
      <div className="measure">
        {header.keywordTitle ? <KeywordH1><Mezo b={FEJ_BLOKK} ut="keywordTitle">{header.keywordTitle}</Mezo></KeywordH1> : null}
        {header.title ? (
          header.keywordTitle ? (
            <p className="text-3xl sm:text-4xl font-bold leading-[1.1]"><Mezo b={FEJ_BLOKK} ut="title">{header.title}</Mezo></p>
          ) : (
            <LineMark as="h1" frame="fill" timing="load" lcp wrap className="text-3xl sm:text-4xl font-bold">
              <Mezo b={FEJ_BLOKK} ut="title">{header.title}</Mezo>
            </LineMark>
          )
        ) : null}
        {header.lede ? (
          <p className={`${header.title ? 'mt-8 ' : ''}text-lg text-text-primary leading-relaxed`}><Mezo b={FEJ_BLOKK} ut="lede">{header.lede}</Mezo></p>
        ) : null}
        {header.definition ? <Definition def={liftDefinition(header.definition)} locale={locale} path={path} /> : null}
      </div>
    </PageSection>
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
    // The core table, then the tenant's own blocks (`berloBlocks.tsx`).
    const Component = blokkKomponens(block.type);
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
        <Spine container={PAGE_CONTAINER} />
        <Hero header={doc.header} path={path} locale={locale} />
        {blocks}
      </main>
      <Footer locale={locale} />
    </>
  );
}
