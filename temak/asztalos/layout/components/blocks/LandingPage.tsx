import { LANDING_PATH } from '@/lib/blocks/document-key';
import BlokkHorgony from '@/components/oldal-keret/BlokkHorgony';
import { Fragment } from 'react';
import type { Locale } from '@/i18n/routing';
import Header from '@/tenant/layout/components/Header';
import Footer from '@/tenant/layout/components/Footer';
import type { PageDocument } from '@/lib/blocks/block-model';
import { LANDING_HERO_TYPE } from '@/lib/blocks/landing-plan';
import { blokkKomponens } from './berloBlocks';

/**
 * Egy `l1-landing` dokumentum teljes renderelése — a téma (asztalos) héja.
 *
 * Fejléc, a hero, utána a szakaszok a dokumentum sorrendjében, lábléc. A téma EGY felületen
 * fut: a preset sötét/világos váltakozása (`planLanding` felülete és varrata) és a gerinc itt
 * nincs — a szakaszok a saját szalagjukat maguk festik (a terv szerint).
 *
 * ⚠ A `planLanding` azért nem hívódik, mert a felület-térképe csak a mag tíz típusát ismeri, és
 * egy bérlő-saját blokkra (`tenant-galeria`) dobna. A hero-szabályát viszont a téma is tartja,
 * ugyanazzal a hangos hibával: a hero az első blokk, és egyszer áll a lapon (az LCP-elem nem
 * kerülhet görgetés mögé).
 */
export default function LandingPage({ doc, locale }: { doc: PageDocument; locale: Locale }) {
  const [hero, ...sections] = doc.blocks;
  if (hero?.type !== LANDING_HERO_TYPE) {
    throw new Error(
      `[LandingPage] a(z) /${doc.path} első blokkja "${LANDING_HERO_TYPE}" kell legyen, ez "${hero?.type ?? '(nincs blokk)'}".`,
    );
  }
  const masodik = sections.find((b) => b.type === LANDING_HERO_TYPE);
  if (masodik) {
    throw new Error(`[LandingPage] a(z) /${doc.path} második "${LANDING_HERO_TYPE}" blokkja: "${masodik.id}". Egy lapon egy hero áll.`);
  }

  // `form-field-types` proof 5.1 (2026-11-28): an l1-landing SUBPAGE handed its forms the front page's path, so the form
  // route checked a subpage's send against the front page's block. The front page keeps '/', every other page its own.
  const path = doc.path === LANDING_PATH ? '/' : `/${doc.path}`;
  const render = (block: PageDocument['blocks'][number]) => {
    const Component = blokkKomponens(block.type);
    if (!Component) {
      throw new Error(`[LandingPage] nincs komponens a(z) "${block.type}" típushoz — blokk: "${block.id}"`);
    }
    return (<Fragment key={block.id}><BlokkHorgony id={block.id} /><Component props={block.props as never} locale={locale} path={path} blockId={block.id} /></Fragment>);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="relative flex-1">
        {render(hero)}
        {sections.map(render)}
      </main>
      <Footer locale={locale} />
    </div>
  );
}
