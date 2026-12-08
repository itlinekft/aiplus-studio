/**
 * A TARTALOM-JEGYZÉK SORAI — `studio-menu-structure` D3, a referencia (a referencia-implementáció
 * `tartalom-jegyzek.tsx`, `lap-jegyzek.tsx`, `jegyzek-nezet.ts`) portja.
 *
 * TISZTA: a Studio-lap olvassa a tárat, ez csak a sorokat képzi — így a sorrend és a cím-szabály
 * tár nélkül mérhető. Lapok előbb (kulcs szerint: a családok egymás mellé kerülnek), cikkek
 * utána (a legfrissebb elöl). Minden sor KIMONDJA a típusát: a cikk-sor nem visel
 * Szerkesztést, és ez a fajtájához kötődik, nem a felület hiányának látszik.
 */
import type { PageDocument } from '../blocks/block-model.ts';
import type { LapAllapot } from './lap-allapot.ts';
import { azonossag } from '../../tenant/identity.ts';
import { markaUtotagMinta } from '../tenant-nevek.ts';

export const JEGYZEK_NEZETEK = ['lista', 'kartyak', 'tablazat'] as const;
export type JegyzekNezet = (typeof JEGYZEK_NEZETEK)[number];
/** The layouts' labels as catalogue keys (`studio-i18n-en` D2): `jegyzek-nezet-valto.tsx` resolves them on the client. */
export const NEZET_CIMKE_KOD: { readonly [N in JegyzekNezet]: `studio.list.views.${N}` } = {
  lista: 'studio.list.views.lista',
  kartyak: 'studio.list.views.kartyak',
  tablazat: 'studio.list.views.tablazat',
};
export const NEZET_KULCS = 'nezet';

export function nezetFeloldas(ertek: string | null | undefined): JegyzekNezet {
  return (JEGYZEK_NEZETEK as readonly string[]).includes(ertek ?? '') ? (ertek as JegyzekNezet) : 'lista';
}

const MARKA_UTOTAG = markaUtotagMinta(azonossag);

/**
 * A lap neve a jegyzékben. ⚠ A `seo.title` ELŐBB, mint a `header.title`: mérve 2026-09-25, a
 * `megoldasok` `header.title`-je „Mivel érkeznek hozzánk" — a hero sora, nem a lap neve.
 */
export function lapCim(dok: PageDocument | null): string | null {
  const seo = (dok?.seo as { title?: unknown } | undefined)?.title;
  if (typeof seo === 'string' && seo.trim() !== '') return seo.replace(MARKA_UTOTAG, '').trim();
  const fej = (dok?.header as { title?: unknown } | undefined)?.title;
  if (typeof fej === 'string' && fej.trim() !== '') return fej.trim();
  return null;
}

export type LapForras = {
  kulcs: string;
  /** A dokumentum a jegyzék nyelvén — `null`, ha ezen a nyelven nincs. */
  dok: PageDocument | null;
  /** Élő-e ezen a nyelven (`isPublished`). */
  elo: boolean;
  /** A nyilvános út (`urlFor`). */
  url: string;
  /**
   * A lap-állapot tengelye (`page-draft-layer` 3.2) — él / nem él / ütemezett / nincs publikált.
   * Hiányában az `elo`-ból (él / nem él).
   */
  allapot?: LapAllapot;
  /** A MÁSIK tengely: van-e ezen a nyelven mentett, nem közzétett draft. */
  draftVan?: boolean;
  /** A draft is stored and today's design cannot show it (`resolveEditorPage`); the row says so by name. */
  draftUnreadable?: boolean;
};

export type CikkForras = {
  slug: string;
  cim: string;
  frissitve: string | null;
  allapot: 'kozzeteve' | 'utemezve' | 'piszkozat';
  url: string;
  /** Van-e mentett, nem publikált draft (`articles-draft/`) — `article-lifecycle` 4.3. */
  draftVan?: boolean;
};

export type JegyzekSor =
  | {
      tipus: 'lap';
      kulcs: string;
      cim: string;
      blokkDb: number;
      /** A jegyzék nyelvén van-e dokumentum. Az alapnyelven mindig igaz — ott nem is írjuk ki. */
      vanNyelven: boolean;
      elo: boolean;
      url: string;
      /** `page-draft-layer` 3.2 — a két tengely KÜLÖN mező, egyik sem nyeli el a másikat. */
      allapot: LapAllapot;
      draftVan: boolean;
      /** The page's draft cannot be shown by today's design; the way out is the page's editor. */
      draftUnreadable: boolean;
    }
  | ({ tipus: 'cikk' } & CikkForras);

export function jegyzekSorok(lapok: readonly LapForras[], cikkek: readonly CikkForras[]): JegyzekSor[] {
  const lapSorok: JegyzekSor[] = [...lapok]
    .sort((a, b) => a.kulcs.localeCompare(b.kulcs, 'hu'))
    .map((l) => ({
      tipus: 'lap' as const,
      kulcs: l.kulcs,
      cim: lapCim(l.dok) ?? l.kulcs,
      blokkDb: l.dok?.blocks.length ?? 0,
      vanNyelven: l.dok !== null,
      elo: l.elo,
      url: l.url,
      allapot: l.allapot ?? (l.elo ? 'el' : 'nem-el'),
      draftVan: l.draftVan ?? false,
      draftUnreadable: l.draftUnreadable ?? false,
    }));
  const cikkSorok: JegyzekSor[] = [...cikkek]
    .sort((a, b) => (b.frissitve ?? '').localeCompare(a.frissitve ?? ''))
    .map((c) => ({ tipus: 'cikk' as const, ...c }));
  return [...lapSorok, ...cikkSorok];
}
