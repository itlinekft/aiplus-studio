import { LANDING_PATH } from '@/lib/blocks/document-key';
import BlokkHorgony from '@/components/oldal-keret/BlokkHorgony';
import type { Locale } from '@/i18n/routing';
import Header from '@/tenant/layout/components/Header';
import Footer from '@/tenant/layout/components/Footer';
import Spine from '@/tenant/layout/components/motion/Spine';
import type { PageDocument } from '@/lib/blocks/block-model';
import { planLanding } from '@/lib/blocks/landing-plan';
import { blokkKomponens } from './berloBlocks';

/**
 * Egy `l1-landing` dokumentum teljes renderelése — `landing-page-blocks` 2.3.
 *
 * A héj a migráció előtti `src/app/[locale]/page.tsx`-é, változatlanul: fejléc, a gerinc
 * `max-w-6xl` mértéken, a hero, utána a szakaszok a felület-burokkal és a varratokkal.
 * Ami változott: a SORREND és a SZÖVEG a dokumentumból jön, a felületet és a varratot
 * a `planLanding` számolja a blokk-típusból.
 */
export default function LandingPage({ doc, locale }: { doc: PageDocument; locale: Locale }) {
  // `form-field-types` proof 5.1 (2026-11-28): an l1-landing SUBPAGE handed its forms the front page's path, so the form
  // route checked a subpage's send against the front page's block. The front page keeps '/', every other page its own.
  const path = doc.path === LANDING_PATH ? '/' : `/${doc.path}`;
  const render = (block: PageDocument['blocks'][number]) => {
    // The core table, then the tenant's own blocks (`berloBlocks.tsx`).
    const Component = blokkKomponens(block.type);
    if (!Component) {
      throw new Error(`[LandingPage] nincs komponens a(z) "${block.type}" típushoz — blokk: "${block.id}"`);
    }
    return (<><BlokkHorgony id={block.id} /><Component props={block.props as never} locale={locale} path={path} blockId={block.id} /></>);
  };

  // A front page that opens with a tenant block (a theme's own hero, `tema-karcsu` D8) renders its blocks in document
  // order on one surface: `planLanding`'s surface map knows only the core's ten types and would throw on it.
  if (doc.blocks[0]?.type.startsWith('tenant-')) {
    return (
      <>
        <Header />
        <main className="relative">
          {doc.blocks.map((block) => (
            <div key={block.id}>{render(block)}</div>
          ))}
        </main>
        <Footer locale={locale} />
      </>
    );
  }
  // A tenant block between core blocks (a kept gallery on a published front page, measured 2026-11-19: the preview
  // build threw on it) takes the surface of the section before it, without a seam; `planLanding` plans the core ones.
  const core = doc.blocks.filter((b) => !b.type.startsWith('tenant-'));
  const planned = planLanding(core, doc.path);
  const hero = planned.hero;
  const byBlock = new Map(planned.sections.map((s) => [s.block, s]));
  let surfaceBefore: 'machine' | 'human' = 'machine';
  const sections = doc.blocks
    .filter((b) => b !== hero)
    .map((block) => {
      const s = byBlock.get(block) ?? { block, surface: surfaceBefore, seamBefore: false };
      surfaceBefore = s.surface;
      return s;
    });
  return (
    <>
      <Header />
      <main className="relative">
        {/* A gerinc. A főoldal mértéke `max-w-6xl`. */}
        <Spine container="max-w-6xl mx-auto" />

        {render(hero)}
        {/* A kettős felület (2026-08-28, 00-dontesek.md §10): sötét, amit a rendszer
            csinál; világos, amit az ember lát és eldönt. Ahol a felület VÁLT, oda
            varrat kerül — l. `landing-plan.ts`. */}
        {sections.map(({ block, surface, seamBefore }) => (
          <div key={block.id} className={surface === 'human' ? 'surface-human' : undefined}>
            {seamBefore && <div className="surface-seam" aria-hidden />}
            {render(block)}
          </div>
        ))}
      </main>
      <Footer locale={locale} />
    </>
  );
}
