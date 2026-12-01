/** A bérlő-réteg adat-belépője (renderelve: `berlo:init`). A szerződés: `src/lib/tenant-szerzodes.ts`. */
import type { BerloAdat } from '../lib/tenant-szerzodes.ts';
import szovegSzabalyok from './copy-rules.json' with { type: 'json' };
import * as geo from './geo.ts';
import { azonossag } from './identity.ts';
import { integraciok } from './integraciok.ts';
import * as org from './org.ts';
import { NAV_SEAT_LIMIT, siteMap } from './site-map.ts';
import { tema } from './tema.ts';

export const berlo = {
  azonossag,
  integraciok,
  siteMap,
  navSeatLimit: NAV_SEAT_LIMIT,
  org,
  geo,
  // A cég szövegszabályai (`copy-rules.json`, a bérlőé: bővítheted). A Studio közzététel előtt
  // ezekkel méri a lapot, és egy ÚJ szabálysértésnél nem teszi közzé. Az alap készlet a mért
  // alap nélküli adatvédelmi és jogi állításokat tiltja.
  szovegSzabalyok,
  // Demó-cég mód (`demo-tenant-mode`): kitalált cégnél sáv minden lapon + `noindex`; különben `null`.
  demoCeg: null,
  // A választott téma adata (`berlo:init --tema`): saját blokktípusok és mező-keretek.
  ...tema,
} satisfies BerloAdat;
