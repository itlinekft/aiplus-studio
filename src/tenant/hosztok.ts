/**
 * A BÉRLŐ TOVÁBBI HOSZTJAI — bérlő-belépő (`src/proxy.ts`, `next.config.ts` olvassa a `HosztCsatolas`
 * alakon át). A friss bérlőnek nincs további hosztja: mindkét lista üres.
 * ⚠ Tiszta adat, Node-ból tölthető: nincs `@/` import, nincs React.
 */
import type { HosztCsatolas } from '../lib/hoszt-csatolas.ts';

/** A fő hoszton kívüli hosztok (saját eredet, saját fejlécek). */
export const hosztok: readonly HosztCsatolas[] = [];

/** A fő hoszt nem lokalizált fái (pl. ütemezett feladatok). */
export const foHosztNyersElotagok: readonly string[] = [];
