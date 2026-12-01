import { LANDING_PATH } from '@/lib/blocks/document-key';
import BlokkHorgony from '@/components/oldal-keret/BlokkHorgony';
import type { Locale } from '@/i18n/routing';
import Header from '@/tenant/layout/components/Header';
import Footer from '@/tenant/layout/components/Footer';
import type { PageDocument } from '@/lib/blocks/block-model';
import { planLanding } from '@/lib/blocks/landing-plan';
import { BLOCK_COMPONENTS } from './solutionBlocks';

/**
 * Egy `l1-landing` dokumentum teljes renderelése — a „technologia" téma héjában.
 *
 * A SORREND és a SZÖVEG a dokumentumból jön (`planLanding`), a hero az első és egyetlen.
 * ⚠ A preset kettős felülete (világos „ember"-sáv + varrat) a témában nincs: a terv két
 * sötét földet váltogat, és azt a szakasz-komponens maga választja (a terv szakaszonként
 * dönt, nem a blokk-típus szerint). A szakasz-sorszám (`01 — …`) CSS-számláló a `main`-en.
 */
export default function LandingPage({ doc, locale }: { doc: PageDocument; locale: Locale }) {
  const { hero, sections } = planLanding(doc.blocks, doc.path);
  // `form-field-types` proof 5.1 (2026-11-28): an l1-landing SUBPAGE handed its forms the front page's path, so the form
  // route checked a subpage's send against the front page's block. The front page keeps '/', every other page its own.
  const path = doc.path === LANDING_PATH ? '/' : `/${doc.path}`;
  const render = (block: PageDocument['blocks'][number]) => {
    const Component = BLOCK_COMPONENTS[block.type as keyof typeof BLOCK_COMPONENTS];
    if (!Component) {
      throw new Error(`[LandingPage] nincs komponens a(z) "${block.type}" típushoz — blokk: "${block.id}"`);
    }
    return (<><BlokkHorgony id={block.id} /><Component props={block.props as never} locale={locale} path={path} blockId={block.id} /></>);
  };

  return (
    <>
      <Header />
      <main className="relative pt-16">
        {render(hero)}
        {sections.map(({ block }) => (
          <div key={block.id}>{render(block)}</div>
        ))}
      </main>
      <Footer locale={locale} />
    </>
  );
}
