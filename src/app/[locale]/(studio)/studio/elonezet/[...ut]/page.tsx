import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';

import { routing, type Locale } from '@/i18n/routing';
import { readDocument, resolveEditorPage } from '@/lib/blocks/read';
import { storePath } from '@/lib/blocks/store-page';
import { lapAllapot } from '@/lib/studio/lap-allapot';
import { previewSource } from '@/lib/studio/preview-source';
import { currentSubject } from '@/lib/studio/server';
import StorePage from '@/tenant/layout/StorePage';
import ElonezetSav from '@/components/studio/elonezet-sav';
import { resolveCopy } from '@/lib/copy-resolver';
import { studioUiLang } from '@/lib/studio/ui-lang-server';

/**
 * A DRAFT-ELŐNÉZET — `page-draft-layer` 4.1, D4.
 *
 * A lap a DRAFTJA szerint (`resolveEditorPage`: draft-first, with a named state for a draft that cannot be shown), a nyilvános tár-route
 * renderelőjével (`TEMPLATE_RENDERERS`) — tehát ugyanaz a kimenet, ugyanazok a mező-horgonyok
 * (`<Mezo>`: `data-blokk-id`, `data-mezo-ut`), amikre a Studio helyben szerkesztése kapaszkodik.
 *
 * ⚠ MIÉRT NEM a nyilvános út `?studio=1`-e (eltérés a referenciától, D4): ennek a telepítésnek a nyilvános
 * lapjai előre gyártottak; egy sütit olvasó ág mindet dinamikussá tenné. Ez a route a Studio
 * kapuzott fáján él: a proxy (`studioGate`) kikapcsolt Studión 404-et ad, és itt a belépett alany
 * kötelező.
 *
 * ⚠ A látogató ide soha nem jut: a draft CSAK itt oldódik fel, a nyilvános olvasó draftért nem
 * is olvas (`read.test.ts` 1.3).
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

type Props = { params: Promise<{ locale: Locale; ut: string[] }> };

export default async function DraftElonezet({ params }: Props) {
  const { locale, ut } = await params;
  const path = storePath(ut);
  if ((await currentSubject()) === null) {
    const elotag = locale === routing.defaultLocale ? '' : `/${locale}`;
    redirect(`/studio/belepes?vissza=${encodeURIComponent(`${elotag}/studio/elonezet/${path}/`)}`);
  }
  setRequestLocale(locale);

  const { page: lap, draftUnreadable } = await resolveEditorPage(path, locale);
  // A draft today's design cannot show: the preview says so with the way out, instead of a server error or the
  // published page passed off as the draft.
  if (draftUnreadable) {
    const elotag = locale === routing.defaultLocale ? '' : `/${locale}`;
    const uiLang = await studioUiLang();
    return (
      <main className="mx-auto max-w-xl p-6 text-sm" data-studio-draft-unreadable-preview={path}>
        <p className="font-semibold">{resolveCopy('studio.home.draftUnreadableTitle', { lap: path }, uiLang)}</p>
        <p className="mt-2">
          <a className="underline underline-offset-2" href={`${elotag}/studio/?lap=${encodeURIComponent(path)}`}>
            {resolveCopy('studio.home.draftUnreadableOpenEditor', {}, uiLang)}
          </a>
        </p>
      </main>
    );
  }
  if (lap === null) notFound();
  // A page the visitor cannot see (no published document, hidden, or scheduled) is `unpublished`: the pill's own rule
  // (`lapAllapot`). The read is strict and may throw on a corrupt published document; `previewSource` then keeps the
  // draft/published bar, so the preview never fails on this read.
  const forras = await previewSource(lap.source, async () => lapAllapot(await readDocument(path, locale)));

  return (
    <>
      {/* ⚠ JELÖLÉS (spec: „a felület MEGJELÖLI"): a szerkesztő tudja, melyik változatot látja.
          A mondatok EGY helyen (`elonezet-sav.tsx`) — a vázlat-út ugyanazt a sávot rendereli. */}
      <ElonezetSav forras={forras} />
      <StorePage doc={lap.doc} locale={locale} />
    </>
  );
}
