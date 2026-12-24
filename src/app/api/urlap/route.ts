/**
 * `POST /api/urlap/` — the site's contact form (`first-tenant-fixes` 1.4). Public, no session.
 * The whole behaviour is `src/lib/urlap/fogad.ts`; this file only wires the platform pieces.
 */
import { getTranslations } from 'next-intl/server';
import { sentPagePath } from '@/components/urlap/bekuldes';
import { readPublishedDocument } from '@/lib/blocks/read';
import { keroIp } from '@/lib/mcp/rata-fek';
import { createThrottle } from '@/lib/studio/login-throttle';
import { cegAdatok } from '@/lib/ceg-adatok';
import { URLAP_FEK, URLAP_TORZS_MAX, urlapFogad, type UrlapValasz } from '@/lib/urlap/fogad';
import { dokumentumUt, mezoKulcsok, urlapMezoi, type Urlap } from '@/lib/urlap/mezok';
import { nativeBody, nativePage, refererUrl } from '@/lib/urlap/native';
import { valodiErtek } from '@/lib/valodi-ertek';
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
  const native = (request.headers.get('content-type') ?? '').startsWith('application/x-www-form-urlencoded');
  let torzs: unknown = null;
  if (szoveg.length > 0 && szoveg.length <= URLAP_TORZS_MAX) {
    if (native) {
      const referer = request.headers.get('referer');
      const b = nativeBody(szoveg, referer);
      // a subpage form that says '/' names the page the post came from, as the script does
      torzs = { ...b, oldal: sentPagePath(String(b.oldal), refererUrl(referer)?.pathname, String(b.nyelv)) };
    } else {
      try {
        torzs = JSON.parse(szoveg);
      } catch {
        torzs = null;
      }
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
  if (!native) return json(v.status, v.body);
  // the way back keeps the language prefix the visitor came with
  return answerPage(v, torzs as Record<string, unknown> | null, refererUrl(request.headers.get('referer'))?.pathname);
}

/** The same sentences the script shows, on a page (`form-steps-and-conditions` D6). */
async function answerPage(v: UrlapValasz, b: Record<string, unknown> | null, cameFrom: string | undefined): Promise<Response> {
  const locale = routing.locales.find((l) => l === b?.nyelv) ?? routing.defaultLocale;
  const t = await getTranslations({ locale, namespace: 'urlap' });
  let message: string;
  if ('ok' in v.body) message = v.body.thanks ?? t('siker');
  else if (v.body.kod === 'tul_sok') message = t('tulSok');
  else if ((v.body.kod === 'hibas_mezo' || v.body.kod === 'tul_hosszu') && v.body.mezo) {
    const sentence = t.raw(v.body.kod === 'hibas_mezo' ? 'hibasMezo' : 'tulHosszu') as string;
    message = sentence.replace('{mezo}', await fieldLabel(b, v.body.mezo, locale, (k) => t(`fajta.${k}`)));
  } else if (v.body.kod === 'nem_kuldheto') {
    const c = await cegAdatok();
    const demo = berlo.demoCeg !== null;
    const telefon = valodiErtek(c.REGISTERED_DETAILS.phone, demo);
    const email = valodiErtek(c.REGISTERED_DETAILS.email, demo);
    message = telefon ? t('nemKuldhetoTelefon', { telefon }) : email ? t('nemKuldhetoEmail', { email }) : t('nemKuldheto');
  } else message = t('ismeretlen');
  const html = nativePage({ locale, title: berlo.azonossag.displayName, message, back: cameFrom ?? String(b?.oldal ?? '/'), backLabel: t('homeLink') });
  return new Response(html, { status: v.status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

/** The label the visitor saw for a refused field: the published block's, never the request's words. */
async function fieldLabel(b: Record<string, unknown> | null, key: string, locale: string, kindName: (kind: Parameters<typeof mezoKulcsok>[0][number]['fajta']) => string): Promise<string> {
  const doc = await readPublishedDocument(dokumentumUt(String(b?.oldal ?? '/')), locale).catch(() => null);
  const urlap = (doc?.blocks.find((x) => x.id === b?.blokk)?.props as { urlap?: Urlap } | undefined)?.urlap;
  if (!urlap) return key;
  const mezok = urlapMezoi(urlap);
  const m = mezok[mezoKulcsok(mezok).indexOf(key)];
  return m ? m.cimke?.trim() || kindName(m.fajta) : key;
}
