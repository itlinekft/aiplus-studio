/**
 * A CÉGADAT a magnak — a bérlő-réteg `org` és `geo` része, a mai export-nevekkel.
 *
 * `tenant-seams` 4.1: a `src/data/{org,geo}.ts` a bérlő-rétegbe költözött; a mag (JSON-LD,
 * lábléc, kapcsolat-blokk, definíció, MCP, `llms.txt`) innen olvas, egy helyről. ⚠ Relatív,
 * kiterjesztéses import: a modult Node-ból futó kód is töltheti.
 */
import { berlo } from '../tenant/index.ts';

export type { Seat } from './tenant-szerzodes.ts';

export const { LEGAL_NAME, REGISTERED_DETAILS, seatLine, FOUNDING_YEAR, SAME_AS } = berlo.org;

export const {
  PRIMARY_CITIES,
  SERVICE_AREA_CITIES,
  geoSentence,
  geoFooterLine,
  geoBlock,
  geoFaq,
  AREA_SERVED,
} = berlo.geo;
