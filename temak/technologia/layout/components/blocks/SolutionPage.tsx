import type { ReactNode } from 'react';

import type { Locale } from '@/i18n/routing';
import { urlFor } from '@/lib/site-map';
import Header from '@/tenant/layout/components/Header';
import Footer from '@/tenant/layout/components/Footer';
import PageSection, { SECTION_TITLE } from '@/tenant/layout/components/PageSection';
import { FAQ_HEADING } from '@/tenant/layout/components/solutions/Faq';
import { FEJ_BLOKK, type PageDocument } from '@/lib/blocks/block-model';
import type { SolutionHeader } from '@/lib/blocks/templates';
import { planSections, type SectionPlan } from '@/lib/blocks/section-config';
import { BLOCK_COMPONENTS } from './solutionBlocks';
import { Mezo, torve } from './Mezo';

// A MEGOLDÁS-LAP RENDERELŐJE — a „technologia" téma (`Megoldas-email-rendelesek.dc.html`).
//
// A terv lapja: hero (mono morzsa → nagy H1 → bevezető → horgony-chipek a lap szakaszaira),
// utána szakaszok a két földön VÁLTAKOZVA, a végén akcentus-sáv a felhívással.
//
// ⚠ A SZAKASZ-TERV A MAGÉ (`planSections`): sorrend, inline-csoportosítás, a saját szakaszt
// vivő blokkok. A FÖLD-VÁLTAKOZÁST viszont a téma számolja, egyszerűen: minden nem-inline
// szakasz léptet, a kezdőfázis a `header.surfaceStart` (alapból `alt`, mint a magban). A
// preset `FIXED_ALT`-ja (a `Faq` mindig világos, a `Proof` sosem lép) a preset lapjainak
// MÉRT képét őrizte; a terv lapja szigorúan váltakozik, és a téma ehhez igazodik.
// A felhívás (`solution-cta`) nem lép: az akcentus-sáv a saját földje.
//
// A hero a preset öt mért alakját megtartja (`eyebrow` link · `branchName` címke ·
// `keywordTitle` kulcsszavas H1 · `title` nagy sor · `definition` · `lede` · `cta`); a
// terv morzsája az `eyebrow` + `branchName` egy sorban, `/` elválasztóval. A horgony-chipek
// a lap szakaszcímeiből GENERÁLÓDNAK — nincs külön mezőjük, és nem sodródhatnak el.

type Doc = PageDocument & { header?: SolutionHeader };

type Chip = { id: string; label: string };

/** A szakasz cím-felirata a chipekhez — ugyanaz a szöveg, ami a szakasz fejében áll. */
function chipLabel(plan: SectionPlan, locale: Locale): string | undefined {
  const p = plan.block.props as { title?: string; block?: { heading?: string } };
  if (plan.block.type === 'solution-cta') return undefined;
  if (p.title) return p.title;
  if (plan.block.type === 'solution-proof') return p.block?.heading;
  if (plan.block.type === 'solution-faq') return FAQ_HEADING[locale];
  return undefined;
}

/** A hero — a lap első szakasza. A `definition` blokk ide renderelődik, nem a folyamba. */
function Hero({ doc, locale, chips }: { doc: Doc; locale: Locale; chips: Chip[] }): ReactNode {
  const header = doc.header ?? {};
  const path = `/${doc.path}`;
  const definition = doc.blocks.find((b) => b.type === 'solution-definition');
  const DefinitionBlock = BLOCK_COMPONENTS['solution-definition'];
  const TitleTag = header.keywordTitle ? 'p' : 'h1';

  return (
    <section className="tema-wrap pt-[clamp(56px,9vw,112px)] pb-[clamp(48px,7vw,88px)]">
      {header.eyebrow || header.branchName ? (
        <p className="m-0 mb-8 flex flex-wrap gap-2.5 font-mono text-[13px] text-text-secondary">
          {header.eyebrow ? (
            <a
              href={urlFor(path.startsWith('/termekek') ? '/termekek' : '/megoldasok', locale)}
              className="text-text-secondary hover:text-accent transition-colors"
            >
              <Mezo b={FEJ_BLOKK} ut="eyebrow">{header.eyebrow}</Mezo>
            </a>
          ) : null}
          {header.eyebrow && header.branchName ? <span aria-hidden="true">/</span> : null}
          {header.branchName ? (
            <span className="text-accent">
              <Mezo b={FEJ_BLOKK} ut="branchName">{header.branchName}</Mezo>
            </span>
          ) : null}
        </p>
      ) : null}

      {header.keywordTitle ? (
        <h1 className="m-0 mb-6 font-mono text-[13px] font-normal uppercase tracking-[0.04em] text-text-secondary">
          <Mezo b={FEJ_BLOKK} ut="keywordTitle">{header.keywordTitle}</Mezo>
        </h1>
      ) : null}

      {header.title ? (
        <TitleTag className="m-0 max-w-[18ch] text-[clamp(36px,5.6vw,80px)] font-medium leading-[1.04] tracking-[-0.035em] text-balance">
          <Mezo b={FEJ_BLOKK} ut="title">{header.title}</Mezo>
        </TitleTag>
      ) : null}

      <div className="max-w-[56ch]">
        {definition ? (
          <DefinitionBlock
            props={definition.props as Parameters<typeof DefinitionBlock>[0]['props']}
            locale={locale}
            path={path}
            blockId={definition.id}
          />
        ) : null}

        {header.lede ? (
          <p className="m-0 mt-6 text-[17px] leading-[1.6] text-text-secondary">
            <Mezo b={FEJ_BLOKK} ut="lede">{header.lede}</Mezo>
          </p>
        ) : null}
      </div>

      {header.cta ? (
        <p className="m-0 mt-10">
          <a href={`${urlFor('/', locale)}#kapcsolat`} className="tema-btn tema-btn--accent">
            <Mezo b={FEJ_BLOKK} ut="cta">{header.cta}</Mezo>
          </a>
        </p>
      ) : null}

      {chips.length > 1 ? (
        <nav aria-label={header.title ?? undefined} className="mt-12 flex flex-wrap gap-2 font-mono text-[13px]">
          {chips.map((c) => (
            <a
              key={c.id}
              href={`#${c.id}`}
              className="max-w-[30ch] truncate border border-border px-3 py-2 text-text-primary hover:border-accent hover:text-text-primary transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {c.label}
            </a>
          ))}
        </nav>
      ) : null}
    </section>
  );
}

/** A blokkok, amelyek a szakasz-fejet MAGUK rakják ki (két hasáb, a bal hasábban a bevezetővel). */
const SAJAT_FEJ: ReadonlySet<string> = new Set(['solution-situation']);

/** A teljes sávot kérő blokkok — a cím fölül, a tartalom alatta a teljes szélességen. */
const SZELES: ReadonlySet<string> = new Set([
  'solution-build',
  'solution-cases',
  'solution-not-included',
  'solution-branch-cards',
  'solution-figure',
  'solution-video',
]);

/** Egy szakasz a folyamban, a hozzá tartozó INLINE blokkokkal együtt. */
function Section({
  plan,
  inlinePlans,
  alt,
  doc,
  locale,
}: {
  plan: SectionPlan;
  inlinePlans: readonly SectionPlan[];
  alt: boolean;
  doc: Doc;
  locale: Locale;
}): ReactNode {
  const path = `/${doc.path}`;
  const render = (p: SectionPlan) => {
    const Component = BLOCK_COMPONENTS[p.block.type as keyof typeof BLOCK_COMPONENTS];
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

  // A felhívás: akcentus-sáv, a teljes szélességen.
  if (plan.block.type === 'solution-cta') {
    return (
      <section id={plan.block.id} className="tema-sav">
        <div className="tema-wrap tema-pad">
          {render(plan)}
          {inlinePlans.map(render)}
        </div>
      </section>
    );
  }

  // A saját szakaszt vivő blokk (`Proof`, `Faq`) MAGA írja ki a `PageSection`-jét; a földet
  // a burok tokenje váltja (`.surface-human`), így a blokk propja nélkül is a helyes földre kerül.
  if (plan.ownsSection) {
    return <div className={alt ? 'surface-human' : undefined}>{render(plan)}</div>;
  }

  const title = (plan.block.props as { title?: string }).title;
  const sajatFej = SAJAT_FEJ.has(plan.block.type);

  return (
    <PageSection
      id={plan.block.id}
      alt={alt}
      span={plan.span || sajatFej}
      wide={SZELES.has(plan.block.type)}
      surface={plan.surface}
      className={sajatFej && title ? 'tema-szakasz' : ''}
      title={
        title && !sajatFej ? (
          <h2 className={SECTION_TITLE}>
            <Mezo b={plan.block.id} ut="title">
              {torve(title)}
            </Mezo>
          </h2>
        ) : undefined
      }
    >
      {render(plan)}
      {inlinePlans.length ? <div className="mt-14">{inlinePlans.map(render)}</div> : null}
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

  // A föld-váltakozás (l. a fejlécet): a felhívás nem lép.
  let kovetkezoAlt = (header.surfaceStart ?? 'alt') === 'alt';
  const foldek = groups.map(({ plan }) => {
    if (plan.block.type === 'solution-cta') return false;
    const alt = kovetkezoAlt;
    kovetkezoAlt = !kovetkezoAlt;
    return alt;
  });

  const chips: Chip[] = groups
    .map(({ plan }) => ({ id: plan.block.id, label: chipLabel(plan, locale) }))
    .filter((c): c is Chip => c.label !== undefined);

  return (
    <>
      <Header />
      <main id="tartalom" className="relative pt-16">
        <Hero doc={doc} locale={locale} chips={chips} />
        {groups.map(({ plan, inline }, i) => (
          <Section key={plan.block.id} plan={plan} inlinePlans={inline} alt={foldek[i]} doc={doc} locale={locale} />
        ))}
      </main>
      <Footer locale={locale} />
    </>
  );
}
