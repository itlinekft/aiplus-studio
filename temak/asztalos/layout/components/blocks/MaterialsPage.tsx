import BlokkHorgony from '@/components/oldal-keret/BlokkHorgony';
import { Fragment } from 'react';
import type { Locale } from '@/i18n/routing';
import Header from '@/tenant/layout/components/Header';
import Footer from '@/tenant/layout/components/Footer';
import type { PageDocument } from '@/lib/blocks/block-model';
import { blokkKomponens } from './berloBlocks';

/**
 * Egy `l5-materials` dokumentum (a tudástár) — `content-pages-wave3` 2.3. A héj a régi
 * `materials/page.tsx`-é: nincs gerinc és nincs külön hero, a rács maga a lap.
 */
export default function MaterialsPage({ doc, locale }: { doc: PageDocument; locale: Locale }) {
  return (
    <>
      <Header />
      <main className="pt-16">
        {doc.blocks.map((block) => {
          // A mag táblája, utána a bérlő-saját blokkoké (`berloBlocks.tsx`).
          const Component = blokkKomponens(block.type);
          if (!Component) {
            throw new Error(`[MaterialsPage] nincs komponens a(z) "${block.type}" típushoz — blokk: "${block.id}"`);
          }
          return (<Fragment key={block.id}><BlokkHorgony id={block.id} /><Component props={block.props as never} locale={locale} path={`/${doc.path}`} blockId={block.id} /></Fragment>);
        })}
      </main>
      <Footer locale={locale} />
    </>
  );
}
