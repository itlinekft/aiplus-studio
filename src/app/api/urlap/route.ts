/**
 * `POST /api/urlap/` — the site's contact form (`first-tenant-fixes` 1.4). Public, no session.
 * The whole behaviour is `src/lib/urlap/fogad.ts`; this file only wires the platform pieces.
 */
import { readPublishedDocument } from '@/lib/blocks/read';
import { keroIp } from '@/lib/mcp/rata-fek';
import { createThrottle } from '@/lib/studio/login-throttle';
import { URLAP_FEK, URLAP_TORZS_MAX, urlapFogad } from '@/lib/urlap/fogad';
import { erdeklodesKuld, urlapBeallitas } from '@/lib/urlap/kuldes';
import { SITE_URL } from '@/lib/seo';
import { routing } from '@/i18n/routing';
import { berlo } from '@/tenant';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// per instance, like the public MCP's limit (design D5): the console's counts make a spread burst visible
const FEK = createThrottle(URLAP_FEK);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

/** Whether this site can mail a form, for the Studio's go-live check: a boolean, no value, no name. */
export function GET(): Response {
  return json(200, { mail: urlapBeallitas(process.env).ok });
}

export async function POST(request: Request): Promise<Response> {
  const szoveg = await request.text().catch(() => '');
  let torzs: unknown = null;
  if (szoveg.length > 0 && szoveg.length <= URLAP_TORZS_MAX) {
    try {
      torzs = JSON.parse(szoveg);
    } catch {
      torzs = null;
    }
  }
  const v = await urlapFogad(torzs, keroIp(request), {
    dokumentum: (ut, nyelv) => readPublishedDocument(ut, nyelv),
    nyelvek: routing.locales,
    fek: FEK,
    beallitas: () => urlapBeallitas(process.env),
    kuld: (b, e) => erdeklodesKuld(b, e),
    oldalNev: berlo.azonossag.displayName,
    host: new URL(SITE_URL).host,
    log: (sor) => console.info(sor),
  });
  return json(v.status, v.body);
}
