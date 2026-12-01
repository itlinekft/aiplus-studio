import BlokkHorgony from '@/components/oldal-keret/BlokkHorgony';
import type { ReactNode } from 'react';

import type { Locale } from '@/i18n/routing';
import Header from '@/tenant/layout/components/Header';
import Footer from '@/tenant/layout/components/Footer';
import Spine from '@/tenant/layout/components/motion/Spine';
import HeroBackdrop from '@/tenant/layout/components/motion/HeroBackdrop';
import LineMark from '@/tenant/layout/components/motion/LineMark';
import KeywordH1 from '@/tenant/layout/components/KeywordH1';
import PageSection, { PAGE_CONTAINER, SECTION_TITLE } from '@/tenant/layout/components/PageSection';
import { FEJ_BLOKK, type PageDocument } from '@/lib/blocks/block-model';
import type { ContentHeader } from '@/lib/blocks/content-blocks';
import { planContentSections, type ContentSectionPlan } from '@/lib/blocks/content-plan';
import { blokkKomponens } from './berloBlocks';
import { ContentSectionBlock, bekezdes } from './contentBlocks';
import { TONE_CLASS } from '@/lib/blocks/content-plan';
import { inboundLabelsFor } from '@/lib/blocks/inbound-link';
import { Mezo, torve } from './Mezo';

// A TARTALMI LAP KÖZÖS RENDERELŐJE — `content-page-blocks` 2.2.
//
// Egy `l4-content` dokumentum → egy lap. A váz a migráció előtti hét `page.tsx` közös
// alakja: `main` → `Spine` → hero `PageSection` (`HeroBackdrop` + `div.measure`) → a
// szakaszok. A háttér, a levegő és a szélesség a `planContentSections()`-é (D3).
//
// ─────────────────────────────────────────────────────────────────────────────
// A HERO MOZGÁS-SZERZŐDÉSE: `timing="load"` + `lcp`, AHOGY MA (design D5)
// ─────────────────────────────────────────────────────────────────────────────
// A hét lap H1-e ma így áll. A `LineMark` `lcp`-ből a `data-lcp`-t ÉS a `data-still`-t
// is kiteszi, tehát a szöveg nem úszik be. A megoldás-család `still`-re váltott, mert ott
// MÉRVE nem a H1 az LCP-elem; ezen a családon ezt senki nem mérte. A csere egy LCP-mérés
// után EGY SOR itt — addig a mai kimenet marad.
//
// ⚠ A dokumentum egyetlen mezője sem kapcsolja ki: a `LineMark` hívása itt áll, rögzítve.

type Doc = PageDocument & { header?: ContentHeader };

function Hero({ header }: { header: ContentHeader }): ReactNode {
  return (
    <PageSection pad="py-16 md:py-24" span className="relative isolate">
      <HeroBackdrop variant={header.backdrop} align={header.backdropAlign} />
      <div className="measure">
        {header.keywordTitle ? <KeywordH1><Mezo b={FEJ_BLOKK} ut="keywordTitle">{header.keywordTitle}</Mezo></KeywordH1> : null}
        <LineMark
          as={header.keywordTitle ? 'p' : 'h1'}
          frame="fill"
          timing="load"
          lcp
          wrap={header.titleWrap ?? true}
          className="text-3xl sm:text-4xl font-bold"
        >
          <Mezo b={FEJ_BLOKK} ut="title">{header.title}</Mezo>
        </LineMark>
        {/* `content-pages-wave2`: második cím és bevezető bekezdések (mérve négy lapon). */}
        {header.subheading ? <h2 className="mt-12 text-2xl sm:text-3xl font-bold"><Mezo b={FEJ_BLOKK} ut="subheading">{header.subheading}</Mezo></h2> : null}
        {(header.intro ?? []).map((p, i) => (
          <p
            key={p.key}
            className={`${header.subheading ? 'mt-6' : i === 0 ? 'mt-8' : 'mt-4'} ${TONE_CLASS[p.tone]}`}
          >
            {bekezdes(p.text, p.emphasisStyle)}
          </p>
        ))}
        {header.callout ? (
          <p className="mt-8 border-l-2 border-accent pl-4 text-lg leading-relaxed"><Mezo b={FEJ_BLOKK} ut="callout">{header.callout}</Mezo></p>
        ) : null}
        {/* A dátum a mondat mellett áll, nem a lábjegyzetben: dátum nélkül a szám
            ígéretnek olvasódik, nem mérésnek. */}
        {header.calloutNote ? (
          <p className="mt-3 pl-4 text-sm text-text-muted"><Mezo b={FEJ_BLOKK} ut="calloutNote">{header.calloutNote}</Mezo></p>
        ) : null}
      </div>
    </PageSection>
  );
}

function Section({
  plan,
  doc,
  locale,
  inbound,
}: {
  plan: ContentSectionPlan;
  doc: Doc;
  locale: Locale;
  inbound: Readonly<Record<string, string>>;
}): ReactNode {
  const { block } = plan;
  const path = `/${doc.path}`;
  const title = (block.props as { title?: string }).title;

  if (plan.ownFrame) {
    // Saját keret (`content-difference`): a komponens maga a szakasz — nincs `PageSection`.
    const Own = blokkKomponens(block.type);
    if (!Own) throw new Error(`[ContentPage] nincs komponens a(z) "${block.type}" típushoz — blokk: "${block.id}", lap: ${path}`);
    return (<><BlokkHorgony id={block.id} /><Own props={block.props as never} locale={locale} path={path} blockId={block.id} /></>);
  }

  let content: ReactNode;
  if (block.type === 'content-section') {
    content = (
      <>
      <BlokkHorgony id={block.id} />
      <ContentSectionBlock
        props={block.props as Parameters<typeof ContentSectionBlock>[0]['props']}
        locale={locale}
        path={path}
        blockId={block.id}
        leadGap={block.layout?.leadGap}
        measure={block.layout?.measure}
        inbound={inbound}
      />
      </>
    );
  } else {
    // The core table, then the tenant's own blocks (`berloBlocks.tsx`).
    const Component = blokkKomponens(block.type);
    // ⚠ HANGOS HIBA: a sablon-ellenőrzés után ide csak regisztrált típus érhet — ha mégsem,
    // az a regiszter és a komponens-tábla szétcsúszása, amit a `check:blocks` is mér.
    if (!Component) {
      throw new Error(`[ContentPage] nincs komponens a(z) "${block.type}" típushoz — blokk: "${block.id}", lap: ${path}`);
    }
    content = (<><BlokkHorgony id={block.id} /><Component props={block.props as never} locale={locale} path={path} blockId={block.id} /></>);
  }

  return (
    <PageSection
      alt={plan.alt}
      span={plan.span}
      pad={plan.pad}
      surface={plan.surface}
      seam={plan.seam}
      title={
        title && !plan.span ? (
          <h2 className={SECTION_TITLE}>
            <Mezo b={block.id} ut="title">
              {torve(title)}
            </Mezo>
          </h2>
        ) : undefined
      }
    >
      {content}
    </PageSection>
  );
}

/** Egy `l4-content` lap-dokumentum teljes renderelése. */
export default async function ContentPage({ doc, locale }: { doc: Doc; locale: Locale }) {
  if (!doc.header?.title || !doc.header.backdrop) {
    throw new Error(`[ContentPage] a dokumentumból hiányzik a header.title vagy a header.backdrop: /${doc.path}`);
  }
  const plans = planContentSections(doc.blocks);
  const inbound = await inboundLabelsFor(doc.blocks, locale);

  return (
    <>
      <Header />
      <main id="tartalom" className="relative pt-16">
        {/* A gerinc (tézis: anchors[spine]) — a lap mértéke `measure`. */}
        <Spine container={PAGE_CONTAINER} />
        <Hero header={doc.header} />
        {plans.map((plan) => (
          <Section key={plan.block.id} plan={plan} doc={doc} locale={locale} inbound={inbound} />
        ))}
      </main>
      <Footer locale={locale} />
    </>
  );
}
