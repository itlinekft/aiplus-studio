import type { ReactNode } from 'react';

import type { JelNev } from '@/lib/sarokkartya/kartya';

/**
 * A SAROKKÁRTYA JEL-KÉSZLETE — `sarokkartya` D6. A nevek a `src/lib/sarokkartya/kartya.ts`
 * `JEL_NEVEK`-jéből jönnek; a `satisfies Record<JelNev, …>` miatt egy új név rajz nélkül
 * FORDÍTÁSI hiba (`tsc`), tehát a készlet és a rajzok nem csúszhatnak szét.
 *
 * Minden jel egy ÁLLÍTÁST rajzol (amit ajánlunk), nem egy márkát: saját rajz, védjegy nélkül.
 * A `szin` a kártya szegélye és a jel „háttér"-része — a jel tulajdona, nem a kártyáé.
 */
export type JelDef = { szin: string; rajz: () => ReactNode };

export const JELEK = {
  /** Táblázatból rendszer: hátul egy zöld táblázat, elöl egy rendszer-ablak, köztük a piros nyíl. */
  'tablazat-rendszer': {
    szin: '#21a366',
    rajz: () => (
      <svg className="sk__jel" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
        <g className="sk__jel-hatter">
          <rect x="3" y="5" width="25" height="22" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <rect x="3" y="5" width="25" height="5.5" rx="2" fill="currentColor" />
          <path d="M3 16h25M3 21.5h25M11.5 10.5V27M20 10.5V27" stroke="currentColor" strokeWidth="1.1" />
        </g>
        <path className="sk__jel-nyil" d="M24 32c-6 0-9-2-10-6" fill="none" strokeWidth="1.8" strokeLinecap="round" />
        <path className="sk__jel-nyil" d="M20.5 29.5l3.5 2.5-3.2 3" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <g>
          <rect x="22" y="19" width="23" height="25" rx="2.5" className="sk__jel-ablak" strokeWidth="1.6" />
          <path d="M22 24.5h23" className="sk__jel-vonal" strokeWidth="1.2" />
          <circle cx="25.5" cy="21.8" r="1.2" className="sk__jel-kiemeles" />
          <rect x="25.5" y="28" width="16" height="3.2" rx="1" className="sk__jel-kiemeles" />
          <rect x="25.5" y="33.5" width="11" height="2.4" rx="1" className="sk__jel-halvany" />
          <rect x="25.5" y="38.3" width="13" height="2.4" rx="1" className="sk__jel-halvany" />
        </g>
      </svg>
    ),
  },
} satisfies Record<JelNev, JelDef>;
