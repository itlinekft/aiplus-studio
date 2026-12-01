/** A bérlő működési területe (renderelve: `berlo:init`). A mondatok `MINTA:`-k — cseréld. */
import { szukit, type FaqEntry, type Localized } from '../lib/blocks/types.ts';

/** Üres, ha a bérlő nem adott meg területet (D28) — a Studióban tölthető ki. */
export const PRIMARY_CITIES: readonly string[] = ["Budapest"];
export const SERVICE_AREA_CITIES: readonly string[] = PRIMARY_CITIES;

const lista = PRIMARY_CITIES.join(', ');

export const geoSentence: Localized = szukit({
  hu: `MINTA: ügyfeleinket itt szolgáljuk ki: ${lista}.`,
  en: `SAMPLE: we serve clients in ${lista}.`,
});

export const geoFooterLine: Localized = szukit({ hu: `MINTA: ${lista}`, en: `SAMPLE: ${lista}` });

export const geoBlock: { heading: Localized; body: Localized[]; areaLabel: Localized } = {
  heading: szukit({ hu: 'MINTA: hol dolgozunk', en: 'SAMPLE: where we work' }),
  body: [geoSentence],
  areaLabel: szukit({ hu: 'MINTA: terület', en: 'SAMPLE: area' }),
};

export const geoFaq: FaqEntry = {
  q: szukit({ hu: 'MINTA: hol dolgoztok?', en: 'SAMPLE: where do you work?' }),
  a: geoSentence,
};

export const AREA_SERVED = [
  ...PRIMARY_CITIES.map((name) => ({ '@type': 'City' as const, name })),
  { '@type': 'Country' as const, name: 'Hungary' },
];
