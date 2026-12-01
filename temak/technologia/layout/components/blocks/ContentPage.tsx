import BlokkHorgony from '@/components/oldal-keret/BlokkHorgony';
import type { ReactNode } from 'react';

import type { Locale } from '@/i18n/routing';
import Header from '@/tenant/layout/components/Header';
import Footer from '@/tenant/layout/components/Footer';
import PageSection, { SECTION_TITLE } from '@/tenant/layout/components/PageSection';
import { LapHero } from '@/tenant/layout/components/tema/LapHero';
import { FEJ_BLOKK, type PageDocument } from '@/lib/blocks/block-model';
import type { ContentHeader } from '@/lib/blocks/content-blocks';
import { planContentSections, type ContentSectionPlan } from '@/lib/blocks/content-plan';
import { BLOCK_COMPONENTS } from './solutionBlocks';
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
    // A „technologia" téma heroja (`LapHero`): sík föld — a preset háttér-ábrája
    // (`header.backdrop`) a témában nem rajzol, a mező a dokumentumban marad.
    <LapHero keywordTitle={header.keywordTitle} title={header.title}>
      <div className="mt-2">
        {/* `content-pages-wave2`: második cím és bevezető bekezdések (mérve négy lapon). */}
        {header.subheading ? <h2 className={`${SECTION_TITLE} mt-12`}><Mezo b={FEJ_BLOKK} ut="subheading">{header.subheading}</Mezo></h2> : null}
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
    </LapHero>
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
    const Own = BLOCK_COMPONENTS[block.type as keyof typeof BLOCK_COMPONENTS];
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
    const Component = BLOCK_COMPONENTS[block.type as keyof typeof BLOCK_COMPONENTS];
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
        <Hero header={doc.header} />
        {plans.map((plan) => (
          <Section key={plan.block.id} plan={plan} doc={doc} locale={locale} inbound={inbound} />
        ))}
      </main>
      <Footer locale={locale} />
    </>
  );
}
