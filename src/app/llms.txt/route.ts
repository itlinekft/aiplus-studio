import { urlFor } from '@/lib/site-map';
import { nyilvanosLapok } from '@/lib/page-membership';
import { readPublishedArticles } from '@/lib/cms/article-read';
import { cegAdatok } from '@/lib/ceg-adatok';
import { demoCegAktiv } from '@/lib/demo-ceg';
import { mintaErtek } from '@/lib/valodi-ertek';
import { berlo } from '@/tenant';
import { berloApp } from '@/tenant/app';
import { llms } from '@/tenant/llms-lapok';
import { markaUtotagMinta } from '@/lib/tenant-nevek';
import { pageMeta } from '@/lib/pageModules';
import { SITE_URL } from '@/lib/seo';
import { CSATLAKOZO_LAP_UT, MCP_VEGPONT_UT } from '@/lib/mcp/vegpont';
import { routing, type Locale } from '@/i18n/routing';
import type { MagNyelv } from '@/lib/blocks/types';
import { CIKK_NYELV } from '@/lib/cms/cikk-nyelv';
import { epulAdat, oldalKapu } from '@/lib/oldal/server';
import { readPublishedDocument } from '@/lib/blocks/read';

// /llms.txt (machine-readable-surface, "llms.txt"; design D2).

const { llmsAssistantNotes } = berloApp.katalogus;
//
// A static segment wins over [locale], and the dotted path skips the proxy, so
// this handler answers /llms.txt directly — until 2026-09 the path fell through
// to [locale] = "llms.txt" and returned a 500 (D1).
//
// Built at build time from the same data the pages render: the page list from
// the route registry, each line from that page's own generateMetadata, contact
// seat, introduction and services from `await cegAdatok()` (`ceg.json` over the descriptor, design D4a).
// Nothing here is typed twice.
export const dynamic = 'force-static';
// ⚠ BIZTONSÁGI HÁLÓ, nem a frissítés útja: a tár-webhook frissít (`frissitUt`). 10 s, a tár-fej TTL-je; ez a
// route ISR-ként frissül a Vercelen (STALE → friss), a sitemap nem, ezért az már nem ISR.
export const revalidate = 10;

const MARKA_UTOTAG = markaUtotagMinta(berlo.azonossag);
const stripSuffix = (t: string) => t.replace(MARKA_UTOTAG, '');

// A csak-magyar bérlő (hosted-tenants 1.6, D12): az angol fél csak akkor, ha a bérlőnek van `en`-je.
const DEMO = demoCegAktiv();
const ANGOL = (routing.locales as readonly string[]).includes('en');
const EN = 'en' as Locale;
/** A bérlő-szöveg angol alakja — csak az `ANGOL` ágon hívva. */
const angol = (v: unknown): string => (v as Partial<Record<MagNyelv, string>>).en ?? '';

async function pageLines(locale: Locale): Promise<string[]> {
  const lines: string[] = [];
  // 1.7 — a lapok a MENÜ sorrendjében sorolódnak fel, hogy a gépi felszín ugyanazt
  // az információ-architektúrát mutassa, amit a látogató lát. A tagságot az `index`
  // dönti el (kódban), nem ez.
  // A tagság a sitemapével AZONOS forrásból (`store-page-catch-all` D6): a tárbeli lap csak a
  // publikált nyelvén szerepel. A leírás a lap saját metaadat-függvényéből (`pageMeta`); egy
  // `null` itt törött lap, és a build-naplónak ezt ki kell mondania.
  for (const lap of await nyilvanosLapok(locale)) {
    if (!lap.locales.includes(locale)) continue;
    const meta = await pageMeta(lap.path, locale);
    if (!meta) {
      console.warn(`[llms.txt] WARNING no metadata for ${lap.path} (${locale})`);
      continue;
    }
    // `kereshetoseg-skill` D3: a template sample is never a page's description on a machine surface
    if (!DEMO && (mintaErtek(meta.title) || mintaErtek(meta.description))) {
      console.warn(`[llms.txt] WARNING sample metadata left out for ${lap.path} (${locale})`);
      continue;
    }
    lines.push(`- [${stripSuffix(meta.title)}](${SITE_URL}${urlFor(lap.path, locale)}): ${meta.description}`);
  }
  // A bérlő lap-táblán kívüli lapjai (pl. kampány-lapok) — a nyelv lapjai után.
  for (const lap of llms.tobbletLapok(locale)) {
    if (!DEMO && (mintaErtek(lap.title) || mintaErtek(lap.description))) continue;
    lines.push(`- [${stripSuffix(lap.title)}](${SITE_URL}${urlFor(lap.path, locale)}): ${lap.description}`);
  }
  return lines;
}

export async function GET() {
  // first-run-in-desktop D2: before the go-live only the name and that the site is being built
  if (await oldalKapu()) {
    const e = await epulAdat();
    return new Response([`# ${e.nev}`, '', ...Object.values(e.uzenet).map((m) => `> ${m}`), ''].join('\n'), {
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  const { REGISTERED_DETAILS, seatLine: seat, llmsIntro, llmsServices } = await cegAdatok();
  // `kereshetoseg-skill` D3: the public view has left a template sample empty; an empty value is no line.
  const contact = [
    `- ${REGISTERED_DETAILS.name}`,
    ...(seat ? [`- Székhely / Registered office: ${seat}`] : []),
    ...(REGISTERED_DETAILS.email ? [`- E-mail: ${REGISTERED_DETAILS.email}`] : []),
    ...(REGISTERED_DETAILS.phone ? [`- Telefon / Phone: ${REGISTERED_DETAILS.phone}`] : []),
    ...(REGISTERED_DETAILS.taxNumber ? [`- Adószám / Tax number: ${REGISTERED_DETAILS.taxNumber}`] : []),
  ];

  /**
   * A MÁSIK GÉPI FELÜLET MEGNEVEZVE — `studio-mcp-surface` 6.7.
   *
   * ⚠⚠ MIÉRT ÁLL EZ ITT, ÉS MIÉRT MINDKÉT NYELVI FELÉBEN. A két felület NEM
   * helyettesíti egymást: ezt a fájlt az a crawler olvassa, ami tool-hívást nem tud
   * indítani; az MCP-t az az ügynök, ami igen. Egy felület, ami a másikról hallgat,
   * arra kényszeríti a fogyasztót, hogy TALÁLGASSA, létezik-e a másik — és a találgatás
   * itt „nincs" felé dől el, mert egy nem létező végpont próbája hibának látszik.
   *
   * ⚠ Az ÚT a `lib/mcp/vegpont.ts`-ből jön, nem beírva: ugyanezt az utat hirdeti a
   * csatlakozó-lap is, és két szövegkonstans közül az egyik elírása sehol nem bukna el.
   *
   * The slashed form is the one advertised, and the reader is a machine. Measured 2026-09-24: `POST /api/mcp` → 308
   * → `/api/mcp/`; since `mcp-url-no-redirect` the proxy serves the slash-less form too, with no redirect, so this
   * line no longer warns about a 308.
   */
  // The connector page is optional; its line is written only where the page is published in that language.
  const csatlakozoEl: Record<MagNyelv, boolean> = {
    hu: (await readPublishedDocument('mcp', 'hu')) !== null,
    en: ANGOL && (await readPublishedDocument('mcp', 'en')) !== null,
  };
  const mcp = (nyelv: MagNyelv) =>
    nyelv === 'hu'
      ? [
          '## Gépi felület (MCP)',
          '',
          `- Nyilvános MCP-szerver, Streamable HTTP transporton, hitelesítés nélkül, CSAK OLVASÓ: ${SITE_URL}${MCP_VEGPONT_UT}`,
          '- Ez a cím záró perjellel a hivatalos. Perjel nélkül is ugyanez a szerver felel.',
          ...(csatlakozoEl.hu ? [`- Csatlakozás, beállítás és a tool-leltár: ${SITE_URL}${urlFor(CSATLAKOZO_LAP_UT, 'hu')}`] : []),
          '- Írni ezen a felületen nem lehet; árat, megbízó-nevet és címet nem ad.',
        ]
      : [
          '## Machine interface (MCP)',
          '',
          `- Public MCP server over Streamable HTTP, no authentication, READ-ONLY: ${SITE_URL}${MCP_VEGPONT_UT}`,
          '- This address, with the trailing slash, is the canonical one. Without the slash the same server answers.',
          ...(csatlakozoEl.en ? [`- Setup and tool inventory: ${SITE_URL}${urlFor(CSATLAKOZO_LAP_UT, 'en')}`] : []),
          '- It cannot be written to, and gives no prices, client names or street address.',
        ];

  const cikkek = (await readPublishedArticles())
    // `kereshetoseg-skill` D3: the template's sample article is no article of the company
    .filter((a) => DEMO || !(mintaErtek(a.title) || mintaErtek(a.summary)))
    .map((a) => `- [${a.title}](${SITE_URL}/articles/${a.slug}.html): ${a.summary}`);

  // A section with no line is left out whole: an empty heading tells a reader there is something it cannot find.
  const szakasz = (cim: string, sorok: readonly string[]): string[] => (sorok.length ? [cim, '', ...sorok, ''] : []);
  const pont = (xs: readonly string[]) => xs.filter((x) => x.trim() !== '').map((x) => `- ${x}`);
  const idezet = (x: string) => (x.trim() ? [`> ${x}`, ''] : []);

  const body = [
    `# ${berlo.azonossag.legalName}`,
    '',
    ...idezet(llmsIntro.hu ?? ''),
    ...(ANGOL ? idezet(angol(llmsIntro)) : []),
    ...szakasz('## Szolgáltatások', pont(llmsServices.map((s) => s.hu ?? ''))),
    ...szakasz('## Oldalak (magyar)', await pageLines('hu')),
    // A cikkek a saját nyelvük felében (D16): magyar cikk itt, angol az angol félben.
    ...(CIKK_NYELV === 'hu' ? szakasz('## Cikkek', cikkek) : []),
    ...szakasz('## Megjegyzések AI-asszisztenseknek', pont(llmsAssistantNotes.map((n) => n.hu ?? ''))),
    ...mcp('hu'),
    '',
    '## Kapcsolat',
    '',
    ...contact,
    '',
    ...(ANGOL
      ? [
          '---',
          '',
          ...szakasz('## Services', pont(llmsServices.map(angol))),
          ...szakasz('## Pages (English)', await pageLines(EN)),
          ...(CIKK_NYELV === 'en' ? szakasz('## Articles (English)', cikkek) : []),
          ...szakasz('## Notes for AI assistants', pont(llmsAssistantNotes.map(angol))),
          ...mcp('en'),
          '',
        ]
      : [
          ...(CIKK_NYELV === 'en' ? szakasz('## Cikkek (angolul)', cikkek) : []),
        ]),
  ].join('\n');

  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
