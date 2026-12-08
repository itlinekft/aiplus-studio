/**
 * A LAP OLVASÁSA NAVIGÁLÁS NÉLKÜL — `page-read-create` D2, a referencia `get_page_layout` és
 * `lapSzerkezet` alakjában.
 *
 * ⚠ MIÉRT KELL: az ajtó `allapot()`-ja csak a MEGNYITOTT lapot látja. Egy minta-lap szerkezetéért az
 * agent eddig navigált — és a navigálás elvitte a szerkesztő nézetét (mérve a referencián,
 * 2026-09-13; az `uj-layout` skill ezért tiltja). Ez a modul a TÁRBÓL olvas, a Studio nézetéhez nem nyúl.
 *
 * ⚠ DRAFT-FIRST, és ezt a válasz KIMONDJA (`source`): a szerkesztő a draftot látja, az agentnek is
 * azt kell látnia — de tudnia kell, hogy nem a publikált változat.
 *
 * ⚠ A MEZŐ-UTAK az ajtó SAJÁT gyűjtőjéből jönnek (`mezoketGyujt`), nem egy másolatból: két gyűjtő
 * szétcsúszna, és az agent olyan utat kapna, amit a `mezoIr` elutasít.
 */
import type { ContentStore } from '../content-store/contract.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { validatePage } from '../blocks/block-model.ts';
import { validateStoredDocument } from '../blocks/read.ts';
import { blockShownAs, headerShownAs, type ShownAs } from '../blocks/shown-as.ts';
import { berloKepMintak, osszesBlokkTipus } from '../blocks/berlo-tipusok.ts';
import { PAGES_PREFIX, documentKey, draftDocumentKey, publicPathOf } from '../blocks/document-key.ts';
import { routing } from '../../i18n/routing.ts';
import { utNormal } from '../pages/ut-or.ts';
import { FEJ_SZOVEG_MEZOK } from './ajto.ts';
import { mezoketGyujt } from './ajto-allapot.ts';
import { kepSlotok } from './lap-kep.ts';
import { mcpNext } from './mcp-copy.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';

/** `page-text-fields-tool` D9: the SEO keys the connector writes, the two texts the person writes; the rest stays on the SEO tab. */
export const SEO_TEXT_KEYS = ['title', 'description'] as const;

const dec = new TextDecoder();
const LAP_KULCS = /^pages(?:-draft)?\/(.+)\.([a-z]{2})\.json$/;

export type LapForras = 'draft' | 'published';

export type SzerkeszthetoMezo = {
  /** `<blockId>/<field>` — egyben a `create_page` `fields` kulcsa. */
  path: string;
  blockId: string;
  /** Az ajtó `mezoIr(blockId, field, …)` második argumentuma, betűre. */
  field: string;
  baseValue: string;
  /** Választható mező: csak ezek egyike írható. */
  ertekek?: readonly string[];
  /** What the visitor sees an opening's text as (`shown-as.ts`); absent on every other field. */
  shownAs?: ShownAs;
};

export type LapElrendezes = {
  path: string;
  url: string;
  locale: string;
  source: LapForras;
  hasDraft: boolean;
  sablon: string;
  allow: readonly string[];
  /** A fejléc szöveg-mezői (`fejIr`), a `header/<mező>` úttal. */
  fej: { path: string; field: string; baseValue: string; shownAs?: ShownAs }[];
  /** `page-text-fields-tool` D9: the SEO title and description, keyed as `studio_set_page_fields` takes them; absent reads `""`. */
  seoFields: { path: string; baseValue: string }[];
  blocks: { id: string; type: string; name?: string }[];
  editableFields: SzerkeszthetoMezo[];
  /** Hány tömb-elem mezője maradt ki (`include: 'elements'` nélkül). */
  omittedElementFields: number;
  /** `studio-images` D7 — a lap kép-slotjai (a `set_block_image` `field`-je az `ut`). */
  imageSlots: { ut: string; blokkId: string; blokkTipus: string; van: boolean; mai?: unknown }[];
};

export type LapOlvasasHibaKod = 'nincs_lap' | 'ismeretlen_nyelv' | 'hibas_dokumentum';

export type LapOlvasasEredmeny =
  | { ok: true; lap: LapElrendezes }
  | { ok: false; error: LapOlvasasHibaKod; message: string; nextStep: string };

/** A nyilvános URL a nyelvi előtaggal — a nem-alap nyelv előtagot kap. */
export function lapUrl(path: string, locale: string): string {
  const alap = publicPathOf(path);
  if (locale === routing.defaultLocale) return alap;
  return alap === '/' ? `/${locale}` : `/${locale}${alap}`;
}

function olvas(bytes: Uint8Array): PageDocument {
  const doc = parsePageDocument(bytes);
  validatePage(doc, osszesBlokkTipus());
  return doc;
}

/**
 * What the Studio's own reader can show, this reads too. The strict read first (unchanged for every healthy page); when
 * it refuses, the Studio's reader decides: it aligns the tenant slots of `allow` to today's design
 * (`validateStoredDocument`), so a draft with only a removed type left on its allow list is a healthy draft here as well,
 * and the connector never calls a draft unreadable that the Studio opens.
 */
function olvasStudioSzerint(bytes: Uint8Array, path: string, locale: string): PageDocument {
  try {
    return olvas(bytes);
  } catch (strict) {
    try {
      return validateStoredDocument(parsePageDocument(bytes), path, locale);
    } catch {
      throw strict;
    }
  }
}

/** A tár lapjai (alapnyelven), draft-first — a `get_page_layout` `path` nélküli alakja. */
export async function lapLista(
  store: ContentStore,
): Promise<{ path: string; url: string; blocks: number; source: LapForras }[]> {
  const utak = new Set<string>();
  for (const k of await store.list(PAGES_PREFIX)) {
    const m = LAP_KULCS.exec(k);
    if (m && m[2] === routing.defaultLocale) utak.add(m[1].replaceAll('__', '/'));
  }
  const ki: { path: string; url: string; blocks: number; source: LapForras }[] = [];
  for (const path of [...utak].sort()) {
    const r = await lapSzerkezetOlvas(store, { ut: path });
    if (r.ok) ki.push({ path, url: r.lap.url, blocks: r.lap.blocks.length, source: r.lap.source });
  }
  return ki;
}

/** Egy lap szerkezete. Nem ír, nem navigál. */
export async function lapSzerkezetOlvas(
  store: ContentStore,
  keres: { ut: string; nyelv?: string; elemek?: boolean },
): Promise<LapOlvasasEredmeny> {
  const path = utNormal(keres.ut);
  const locale = keres.nyelv ?? routing.defaultLocale;
  if (!(routing.locales as readonly string[]).includes(locale)) {
    return {
      ok: false,
      error: 'ismeretlen_nyelv',
      message: `Ismeretlen nyelv: "${locale}".`,
      nextStep: mcpNext('pageRead.unknownLocale', { locales: routing.locales.join(', ') }),
    };
  }

  const draft = await store.read(draftDocumentKey(path, locale));
  const publikalt = draft === null ? await store.read(documentKey(path, locale)) : null;
  const nyers = draft ?? publikalt;
  if (nyers === null) {
    return {
      ok: false,
      error: 'nincs_lap',
      message: `Nincs ilyen lap a tárban: "${path}" (${locale}).`,
      nextStep: mcpNext('pageRead.noPage'),
    };
  }

  let doc: PageDocument;
  try {
    doc = olvasStudioSzerint(nyers.bytes, path, locale);
  } catch (err) {
    console.warn(`[lap-olvasas] WARNING: ${path} (${locale}) nem validál: ${String(err)}`);
    // A DRAFT today's design cannot show (a discarded design left it): a fixed sentence and the way out, which is the
    // person's discard in the page's editor. The developer's text and the stored type never reach the answer.
    if (draft !== null) {
      const elotag = locale === routing.defaultLocale ? '' : `/${locale}`;
      return {
        ok: false,
        error: 'hibas_dokumentum',
        message: mcpNext('pageRead.unreadableDraft', { path, locale }),
        nextStep: mcpNext('pageRead.unreadableDraftNext', { href: `${elotag}/studio/?lap=${encodeURIComponent(path)}` }),
      };
    }
    return {
      ok: false,
      error: 'hibas_dokumentum',
      message: `A(z) "${path}" dokumentuma nem validál: ${err instanceof Error ? err.message : String(err)}`,
      nextStep: mcpNext('pageRead.invalidDocument'),
    };
  }

  const mezok: SzerkeszthetoMezo[] = [];
  let kihagyott = 0;
  for (const b of doc.blocks) {
    for (const m of mezoketGyujt(b.props, b.type)) {
      // Tömb-elem mezője: az útban szám-szegmens van (`items/0/q`).
      if (!keres.elemek && m.ut.split('/').some((sz) => /^\d+$/.test(sz))) {
        kihagyott++;
        continue;
      }
      const shownAs = blockShownAs(b.type, m.ut);
      mezok.push({
        path: `${b.id}/${m.ut}`,
        blockId: b.id,
        field: m.ut,
        baseValue: m.ertek,
        ...(m.ertekek ? { ertekek: m.ertekek } : {}),
        ...(shownAs ? { shownAs } : {}),
      });
    }
  }

  const fejlec = (doc.header ?? {}) as Record<string, unknown>;
  return {
    ok: true,
    lap: {
      path,
      url: lapUrl(path, locale),
      locale,
      source: draft === null ? 'published' : 'draft',
      hasDraft: draft !== null,
      sablon: doc.template,
      allow: doc.allow,
      fej: FEJ_SZOVEG_MEZOK.flatMap((mezo) => {
        if (typeof fejlec[mezo] !== 'string') return [];
        const shownAs = headerShownAs(fejlec, mezo);
        return [{ path: `header/${mezo}`, field: mezo, baseValue: fejlec[mezo] as string, ...(shownAs ? { shownAs } : {}) }];
      }),
      seoFields: SEO_TEXT_KEYS.map((k) => {
        const v = (doc.seo as Record<string, unknown> | undefined)?.[k];
        return { path: `seo/${k}`, baseValue: typeof v === 'string' ? v : '' };
      }),
      blocks: doc.blocks.map((b) => ({ id: b.id, type: b.type, ...(b.name === undefined ? {} : { name: b.name }) })),
      editableFields: mezok,
      omittedElementFields: kihagyott,
      imageSlots: kepSlotok(doc, berloKepMintak()).map(({ mezoUt: _m, ...s }) => s),
    },
  };
}

/** Az AJTÓ `lapSzerkezet` válasza — a referencia-ajtó alakja, betűre (`forras: 'publikalt'`). */
export type AjtoLapSzerkezet = {
  ok: true;
  ut: string;
  nyelv: string;
  sablon: string;
  forras: 'draft' | 'publikalt';
  allow: readonly string[];
  blokkok: { id: string; type: string; name?: string }[];
};

export function ajtoLapSzerkezet(l: LapElrendezes): AjtoLapSzerkezet {
  return {
    ok: true,
    ut: l.path,
    nyelv: l.locale,
    sablon: l.sablon,
    forras: l.source === 'draft' ? 'draft' : 'publikalt',
    allow: l.allow,
    blokkok: l.blocks,
  };
}

