/** A bérlő külső szolgáltatói — csak szerveren olvasott adat (renderelve: `berlo:init`). */
import type { Integraciok } from '../lib/tenant-szerzodes.ts';

export const integraciok = {
  gaMeasurementId: null,
  vercelWebAnalytics: false,
  meresKore: 'statisztika',
  siteVerification: { google: [] },
  csp: {"script":[],"connect":[],"frame":["https://www.youtube-nocookie.com"],"formAction":[]},
} satisfies Integraciok;
