import type { ReactNode } from 'react';

import type { Locale } from '@/i18n/routing';
import { urlFor } from '@/lib/site-map';
import Header from '@/tenant/layout/components/Header';
import Footer from '@/tenant/layout/components/Footer';
import Spine from '@/tenant/layout/components/motion/Spine';
import HeroBackdrop from '@/tenant/layout/components/motion/HeroBackdrop';
import LineMark from '@/tenant/layout/components/motion/LineMark';
import KeywordH1 from '@/tenant/layout/components/KeywordH1';
import PageSection, { PAGE_CONTAINER, SECTION_TITLE } from '@/tenant/layout/components/PageSection';
import { FEJ_BLOKK, type PageDocument } from '@/lib/blocks/block-model';
import type { SolutionHeader } from '@/lib/blocks/templates';
import { planSections, type SectionPlan } from '@/lib/blocks/section-config';
import { BLOCK_COMPONENTS } from './solutionBlocks';
import { blokkKomponens } from './berloBlocks';
import { Mezo, torve } from './Mezo';

// A KÖZÖS RENDERELŐ — `solution-page-blocks` 4.1, 4.2, 4.3.
//
// Egy dokumentum → egy lap. Ez a fájl váltja fel az öt kézzel írt `page.tsx`-et és az
// index-lapot.
//
// ─────────────────────────────────────────────────────────────────────────────
// A MOTION-SZERZŐDÉS ITT LAKIK, NEM A DOKUMENTUMBAN (D5, 4.2)
// ─────────────────────────────────────────────────────────────────────────────
// A dokumentum nem ír elő motiont. A H1 mozgás-szerződését a renderelő adja, és a
// dokumentum egyetlen mezője sem tudja kikapcsolni:
//
//   `timing="load"` — betöltéskor fut le egyszer
//   `still`         — a SZÖVEG nem animálódik be, csak a vonal rajzol körülötte
//
// ⚠⚠ `lcp`-t A RENDERELŐ SOHA NEM TESZ KI. Tulajdonosi döntés 2026-09-23 (D5): az
// `lcp` mérhető ÁLLÍTÁS, nem előírható díszítés — mérve a `data-lcp` a 12 család-H1
// közül 0-n van, mert az LCP-elem a `Definition` lede-bekezdése.
//
// ⚠ ÉS EZÉRT KELL A `still`-t KIÍRNI, NEM ELHAGYNI. A `LineMark`-ban `lcp || still`
// adja a `data-still`-t. A MAI index-lap `lcp`-vel hívja a `LineMark`-ot, `still`
// NÉLKÜL — tehát ott a kikapcsolást az `lcp` hozza magával. Ha a renderelő csak
// elhagyná az `lcp`-t, az index-lap nyitó sora NÉMÁN beúszna: pontosan a `7fbb6b1`
// hibája, amit egyetlen kapu sem látott (a vizuális baseline `animations: 'disabled'`).
// Ezért áll itt kiírva a `still`.
//
// ─────────────────────────────────────────────────────────────────────────────
// A HERO ÖT MÉRT ALAKJA
// ─────────────────────────────────────────────────────────────────────────────
// Mérve 2026-09-23 a hat lapról. A váz közös (`main` → `Spine` → hero `PageSection`
// → `HeroBackdrop` → `div.measure`), a cím fölötti rész viszont laponként más:
//
//   `eyebrow`      — LINK a szülő lapra   (vallalatiranyitas)
//   `branchName`   — CÍMKE, kis mono caps (tartalom-agentekkel)
//   `keywordTitle` — `KeywordH1`          (agent-vezerelt-feluletek, index)
//   semmi                                 (gyartoszoftver, ugyviteli-rend)
//
// A `mt-4` a nagy soron SZABÁLY, nem mező: csak ott kell, ahol CÍMKE áll fölötte
// (mérve: egyedül a `tartalom-agentekkel`-en). A `keywordTitle` alatt nincs `mt-4`,
// sem az indexen, sem az agent-lapon.
//
// A nagy sor `as` propja is szabály: ha van `keywordTitle`, AZ a lap `<h1>`-e (D2
// döntés), tehát a nagy sor `p`. Ha nincs, a nagy sor maga a `h1`.

type Doc = PageDocument & { header?: SolutionHeader };

/** A hero — a lap első szakasza. A `definition` blokk ide renderelődik, nem a folyamba. */
function Hero({ doc, locale }: { doc: Doc; locale: Locale }): ReactNode {
  const header = doc.header ?? {};
  const path = `/${doc.path}`;
  const definition = doc.blocks.find((b) => b.type === 'solution-definition');
  const DefinitionBlock = BLOCK_COMPONENTS['solution-definition'];

  const titleClass = header.branchName
    ? 'mt-4 text-3xl sm:text-4xl font-bold'
    : 'text-3xl sm:text-4xl font-bold';

  return (
    <PageSection pad="py-16 md:py-24" span className="relative isolate">
      <HeroBackdrop variant={header.backdrop ?? 'circuit'} />
      <div className="measure">
        {header.eyebrow ? (
          <p className="mb-6">
            <a
              href={urlFor(path.startsWith('/termekek') ? '/termekek' : '/megoldasok', locale)}
              className="link-cross text-sm"
            >
              <Mezo b={FEJ_BLOKK} ut="eyebrow">{header.eyebrow}</Mezo>
            </a>
          </p>
        ) : null}

        {header.branchName ? (
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-text-secondary">
            <Mezo b={FEJ_BLOKK} ut="branchName">{header.branchName}</Mezo>
          </p>
        ) : null}

        {header.keywordTitle ? <KeywordH1><Mezo b={FEJ_BLOKK} ut="keywordTitle">{header.keywordTitle}</Mezo></KeywordH1> : null}

        {header.title ? (
          (header.titleAnimated ?? true) ? (
            <LineMark
              as={header.keywordTitle ? 'p' : 'h1'}
              frame="fill"
              timing="load"
              still
              wrap
              className={titleClass}
            >
              <Mezo b={FEJ_BLOKK} ut="title">{header.title}</Mezo>
            </LineMark>
          ) : (
            <p className="text-3xl sm:text-4xl font-bold leading-[1.1]"><Mezo b={FEJ_BLOKK} ut="title">{header.title}</Mezo></p>
          )
        ) : null}

        {definition ? (
          <DefinitionBlock
            props={definition.props as Parameters<typeof DefinitionBlock>[0]['props']}
            locale={locale}
            path={path}
            blockId={definition.id}
          />
        ) : null}

        {header.lede ? (
          <p className="mt-6 text-lg text-text-secondary leading-relaxed"><Mezo b={FEJ_BLOKK} ut="lede">{header.lede}</Mezo></p>
        ) : null}

        {header.cta ? (
          <p className="mt-8">
            <a href={`${urlFor('/', locale)}#kapcsolat`} className="cta-button">
              <Mezo b={FEJ_BLOKK} ut="cta">{header.cta}</Mezo>
            </a>
          </p>
        ) : null}
      </div>
    </PageSection>
  );
}

/**
 * Egy szakasz a folyamban, a hozzá tartozó INLINE blokkokkal együtt.
 *
 * ⚠ AZ INLINE BLOKK A SZAKASZ GYEREKE, NEM TESTVÉRE. Ha külön `PageSection`-t
 * kapna, a lapon eggyel több háttér-váltás volna, és onnantól az EGÉSZ váltakozás
 * elcsúszna — mérve: a `modules`, a `publishLimit` és a `whySeparate` ma a megelőző
 * szakasz belsejében áll.
 */
function Section({
  plan,
  inlinePlans,
  doc,
  locale,
}: {
  plan: SectionPlan;
  inlinePlans: readonly SectionPlan[];
  doc: Doc;
  locale: Locale;
}): ReactNode {
  const path = `/${doc.path}`;
  const render = (p: SectionPlan) => {
    // The core table, then the tenant's own blocks (`berloBlocks.tsx`).
    const Component = blokkKomponens(p.block.type);
    if (!Component) return null;
    return (
      <Component
        key={p.block.id}
        props={p.block.props as never}
        locale={locale}
        path={path}
        blockId={p.block.id}
      />
    );
  };

  const title = (plan.block.props as { title?: string }).title;

  // A saját szakaszt vivő blokk (`Proof`, `Faq`) MAGA írja ki a `PageSection`-jét.
  // A seamet ilyenkor a renderelő teszi ki elé, mert a primitívnek nincs `seam` propja
  // — mérve: az index-lapon ma is kézzel írt `<div className="surface-seam">` áll ott.
  if (plan.ownsSection) {
    return (
      <>
        {plan.seamBefore ? <div className="surface-seam" aria-hidden /> : null}
        {render(plan)}
      </>
    );
  }

  return (
    <PageSection
      alt={plan.alt}
      span={plan.span}
      pad={plan.pad}
      surface={plan.surface}
      seam={plan.seamBefore}
      title={
        title ? (
          <h2 className={SECTION_TITLE}>
            <Mezo b={plan.block.id} ut="title">
              {torve(title)}
            </Mezo>
          </h2>
        ) : undefined
      }
    >
      {render(plan)}
      {inlinePlans.map(render)}
    </PageSection>
  );
}

/** Egy lap-dokumentum teljes renderelése. */
export default function SolutionPage({ doc, locale }: { doc: Doc; locale: Locale }) {
  const header = doc.header ?? {};
  // A `definition` a hero belseje, nem a szakasz-folyam tagja — ezért kimarad innen.
  const flow = doc.blocks.filter((b) => b.type !== 'solution-definition');
  const plans = planSections(flow, {
    surfaceStart: header.surfaceStart,
    figureContinues: header.figureContinues,
  });

  // Az inline blokkokat a MEGELŐZŐ szakasz gyerekeivé csoportosítjuk.
  const groups: { plan: SectionPlan; inline: SectionPlan[] }[] = [];
  for (const plan of plans) {
    if (plan.inline && groups.length > 0) {
      groups[groups.length - 1].inline.push(plan);
      continue;
    }
    groups.push({ plan, inline: [] });
  }

  return (
    <>
      <Header />
      <main id="tartalom" className="relative pt-16">
        {/* A gerinc (tézis: anchors[spine]) — a lap mértéke `measure`. */}
        <Spine container={PAGE_CONTAINER} />
        <Hero doc={doc} locale={locale} />
        {groups.map(({ plan, inline }) => (
          <Section key={plan.block.id} plan={plan} inlinePlans={inline} doc={doc} locale={locale} />
        ))}
      </main>
      <Footer locale={locale} />
    </>
  );
}
