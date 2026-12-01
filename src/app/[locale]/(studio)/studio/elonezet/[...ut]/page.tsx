import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';

import { routing, type Locale } from '@/i18n/routing';
import { resolvePage } from '@/lib/blocks/read';
import { storePath } from '@/lib/blocks/store-page';
import { currentSubject } from '@/lib/studio/server';
import StorePage from '@/tenant/layout/StorePage';
import ElonezetSav from '@/components/studio/elonezet-sav';

/**
 * A DRAFT-ELŐNÉZET — `page-draft-layer` 4.1, D4.
 *
 * A lap a DRAFTJA szerint (`resolvePage(…, { draft: true })`), a nyilvános tár-route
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

  const lap = await resolvePage(path, locale, { draft: true });
  if (lap === null) notFound();

  return (
    <>
      {/* ⚠ JELÖLÉS (spec: „a felület MEGJELÖLI"): a szerkesztő tudja, melyik változatot látja.
          A mondatok EGY helyen (`elonezet-sav.tsx`) — a vázlat-út ugyanazt a sávot rendereli. */}
      <ElonezetSav forras={lap.source === 'draft' ? 'draft' : 'published'} />
      <StorePage doc={lap.doc} locale={locale} />
    </>
  );
}
