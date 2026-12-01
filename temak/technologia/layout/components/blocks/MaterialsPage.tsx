import BlokkHorgony from '@/components/oldal-keret/BlokkHorgony';
import { Fragment } from 'react';
import type { Locale } from '@/i18n/routing';
import Header from '@/tenant/layout/components/Header';
import Footer from '@/tenant/layout/components/Footer';
import type { PageDocument } from '@/lib/blocks/block-model';
import { BLOCK_COMPONENTS } from './solutionBlocks';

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
          const Component = BLOCK_COMPONENTS[block.type as keyof typeof BLOCK_COMPONENTS];
          return (<Fragment key={block.id}><BlokkHorgony id={block.id} /><Component props={block.props as never} locale={locale} path={`/${doc.path}`} blockId={block.id} /></Fragment>);
        })}
      </main>
      <Footer locale={locale} />
    </>
  );
}
