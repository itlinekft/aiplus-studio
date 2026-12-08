import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { ArticleFrame } from 'studio-article-frame';
import { routing, type Locale } from '@/i18n/routing';
import { articleDraftKey, readArticleForEdit } from '@/lib/cms/article-read';
import { renderMarkdown } from '@/lib/cms/markdown';
import { loadFigures } from '@/lib/cms/figures';
import { contentStore } from '@/lib/content-store/server';
import { currentSubject } from '@/lib/studio/server';
import ArticleShell from '@/tenant/layout/ArticleShell';
import ElonezetSav from '@/components/studio/elonezet-sav';

/**
 * A CIKK DRAFT-ELŐNÉZETE — `article-lifecycle` 4.1.
 *
 * A lap draft-előnézetének (`studio/elonezet/[...ut]`) párja: a cikk a DRAFTJA szerint
 * (`readArticleForEdit`: draft ?? élő), a nyilvános cikk-route renderelőjével (`ArticleShell`),
 * a sávval megjelölve. A Studio kapuzott fáján él — a látogató ide nem jut, és a draft csak itt
 * oldódik fel (a nyilvános olvasó az `articles-draft/`-ot nem is listázza).
 *
 * ⚠ A LÁTHATÓSÁGTÓL FÜGGETLENÜL renderel: a rejtett és az ütemezett cikket is meg kell tudni
 * nézni, mielőtt élesítik — épp ezért van előnézet.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

type Props = { params: Promise<{ locale: Locale; slug: string }> };

export default async function CikkElonezet({ params }: Props) {
  const { locale, slug } = await params;
  if ((await currentSubject()) === null) {
    const elotag = locale === routing.defaultLocale ? '' : `/${locale}`;
    redirect(`/studio/belepes?vissza=${encodeURIComponent(`${elotag}/studio/elonezet-cikk/${slug}/`)}`);
  }
  const doc = await readArticleForEdit(slug);
  if (doc === null) notFound();
  const draftVan = (await contentStore().store.read(articleDraftKey(slug))) !== null;

  const nodes = renderMarkdown(doc.body, { slug, heroImage: doc.heroImage, figures: loadFigures(slug) });
  return (
    <>
      <ElonezetSav forras={draftVan ? 'draft' : 'published'} />
      <ArticleFrame locale={locale}>
        <ArticleShell article={doc} nodes={nodes} />
      </ArticleFrame>
    </>
  );
}
