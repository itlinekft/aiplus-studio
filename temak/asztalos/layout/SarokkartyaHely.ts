/**
 * BÉRLŐ-BELÉPŐ: `SarokkartyaHely` — `hosted-tenants` M1.2.
 *
 * KOMPONENSENKÉNT KÜLÖN FÁJL, MÉRVE: egy közös gyűjtő-belépő (`index.ts`) minden importáló
 * szegmenshez az ÖSSZES újra-exportált renderelő kliens-hivatkozását kötötte — 67–72 / 133
 * erőforrás tért el, a kliens-JS +12 kB (`check:azonossag --alap HEAD`, 2026-10-04).
 * ⚠ Átmeneti: a komponens még a mag helyén lakik; a következő lépés ide költözteti (1.3).
 */
export { default } from '@/tenant/layout/components/sarokkartya/SarokkartyaHely';
