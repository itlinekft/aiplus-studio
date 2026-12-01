import type { ComponentType } from 'react';

import type { Locale } from '@/i18n/routing';
import type { PageDocument } from '@/lib/blocks/block-model';
import type { KnownTemplateKey, SolutionHeader } from '@/lib/blocks/templates';
import type { ContentDocument } from '@/lib/blocks/content-page';
import ContentPage from './ContentPage';
import LandingPage from './LandingPage';
import ExplainerPage from './ExplainerPage';
import MaterialsPage from './MaterialsPage';
import SolutionPage from './SolutionPage';

/**
 * A SABLON → RENDERELŐ LEKÉPEZÉS — `store-page-catch-all` D2, a referencia (a referencia-implementáció
 * `[...rest]`) alakjában: komponens-térkép `satisfies`-szal. Egy új sablon renderelő nélkül
 * FORDÍTÁSI hiba (a `KnownTemplateKey` a `templates.ts`-ből jön).
 *
 * ⚠ A header-cast EGY helyen: a dokumentum `header`-je sablononként más alakú, és a
 * renderelő a sajátját várja — eddig ez kilenc route-fájlban állt.
 */
export type StorePageProps = { doc: PageDocument; locale: Locale };

export const TEMPLATE_RENDERERS = {
  'l1-landing': ({ doc, locale }) => <LandingPage doc={doc} locale={locale} />,
  'l2-solution': ({ doc, locale }) => <SolutionPage doc={doc as PageDocument & { header?: SolutionHeader }} locale={locale} />,
  'l3-index': ({ doc, locale }) => <SolutionPage doc={doc as PageDocument & { header?: SolutionHeader }} locale={locale} />,
  'l4-content': ({ doc, locale }) => <ContentPage doc={doc as ContentDocument} locale={locale} />,
  'l5-explainer': ({ doc, locale }) => <ExplainerPage doc={doc} locale={locale} />,
  'l5-materials': ({ doc, locale }) => <MaterialsPage doc={doc} locale={locale} />,
} satisfies Record<KnownTemplateKey, ComponentType<StorePageProps>>;

/** A dokumentum a sablonja szerint. ⚠ Ismeretlen sablon NÉV SZERINT dob — nem 200, nem néma üres lap. */
export default function StorePage({ doc, locale }: StorePageProps) {
  const Renderer = (TEMPLATE_RENDERERS as Record<string, ComponentType<StorePageProps> | undefined>)[doc.template];
  if (Renderer === undefined) {
    throw new Error(
      `[store-page] a(z) /${doc.path} (${locale}) sablonjához ("${doc.template}") nincs renderelő. ` +
        `Ismert: ${Object.keys(TEMPLATE_RENDERERS).join(', ')}.`,
    );
  }
  return <Renderer doc={doc} locale={locale} />;
}
