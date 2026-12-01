/**
 * A GYÖKÉR-LAYOUT BÉRLŐ-BELÉPŐJE — `hosted-tenants` M1.2.
 *
 * KÜLÖN a `./index.ts`-től, MÉRVE: amíg a gyökér-layout a közös belépőből kérte a `MotionMode`-ot,
 * a Next a lap-renderelőket (StorePage, LandingPage …) a gyökér-szegmenshez kötötte — 71 / 133
 * erőforrás tért el, két script-chunk és egy stylesheet-link vándorolt el a gyökérről
 * (`check:azonossag --alap HEAD`, 2026-10-04). A gyökér ezért csak a globális stílust és a
 * kliens-oldali mozgás-módot kapja innen; a sorrend a kaszkád része, ne rendezd át.
 *
 * ⚠ Átmeneti állapot: a CSS és a komponens még a mag helyén lakik (lásd `./index.ts`).
 */
import '@/tenant/layout/styles/globals.css';
import '@/tenant/layout/styles/motion.css';
import '@/tenant/layout/styles/links.css';
// A téma rétege UTOLSÓKÉNT: a preset mozgás-vonalait ez kapcsolja ki (l. a fájl fejlécét).
import '@/tenant/layout/styles/tema.css';

export { default as MotionMode } from '@/tenant/layout/components/motion/MotionMode';
