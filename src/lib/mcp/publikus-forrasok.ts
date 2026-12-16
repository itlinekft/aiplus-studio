/**
 * A NYILVÁNOS MCP PRODUKCIÓS FORRÁSAI — `studio-mcp-surface` 6.1–6.3.
 *
 * Ez a modul KÖTI a bérlő-réteg gondozott adatát a `publikus-adat.ts` tiszta leképezéseihez.
 * Itt, és csak itt, van bérlő-adat import — a leképező rétegnek selftestelhetőnek kell
 * maradnia, és a `src/data/*` modulok kiterjesztés nélküli importjai a `node --test`
 * alatt nem oldódnak fel (mérve).
 *
 * ## ⚠⚠ MEZŐNKÉNT VÁLOGATVA, SOHA SPREAD-DEL
 *
 * A `REGISTERED_DETAILS` hordozza a `seat`-et és a `registrationNumber`-t. Ma mindkettő
 * `null` — és az `org.ts` kimondja: *„a pillanatban, ahogy ez kitöltődik"*, a lábléc, a
 * kapcsolat-blokk, a JSON-LD és az `llms.txt` MIND állítaná. Egy `{...REGISTERED_DETAILS}`
 * itt ma ártalmatlan volna, és a KITÖLTÉS NAPJÁN válna szivárgássá, némán, felülvizsgálat
 * nélkül. Ezért a mezők egyenként állnak itt — és a selftest KITÖLTÖTT székhellyel méri,
 * hogy akkor sem jut ki.
 */
import type { CegNezet } from '@/lib/ceg-adatok';
import { readPublishedArticles } from '@/lib/cms/article-read';
import type { ArticleDocument } from '@/lib/cms/article-document';
import { berloApp } from '@/tenant/app';
import { nyilvanosLapok, type NyilvanosLap } from '@/lib/page-membership';
import { demoCegAktiv } from '@/lib/demo-ceg';
import { mintaErtek, mintaNelkul } from '@/lib/valodi-ertek';

import { buildPublicPages, type Forrasok } from './publikus-adat';

// A bérlő a katalógus-ADATOT adja; a kiadható mezők listája alább, a magban áll.
const { services, solutionBranchCards, techEcosystem } = berloApp.katalogus;

/**
 * The company half from `await cegAdatok()` (design D4a: `ceg.json` over the descriptor), and the live public page
 * membership from `nyilvanosLapok()` + `readPublishedArticles()` so `pages_<site>` matches `sitemap.xml` and
 * `llms.txt`. Still field by field: the file may hold a seat one day, and nothing here may pass it on unread.
 */
export async function produkciosForrasok(
  ceg: CegNezet,
  live?: { readonly pages: readonly NyilvanosLap[]; readonly articles: readonly ArticleDocument[] },
): Promise<Forrasok> {
  const { REGISTERED_DETAILS, FOUNDING_YEAR, geoSentence, PRIMARY_CITIES, SERVICE_AREA_CITIES, llmsIntro, llmsServices } = ceg;
  const demo = demoCegAktiv();
  const [pages, articles] = live ? [live.pages, live.articles] : await Promise.all([nyilvanosLapok(), readPublishedArticles()]);
  return {
    org: {
      name: REGISTERED_DETAILS.name,
      taxNumber: REGISTERED_DETAILS.taxNumber,
      email: REGISTERED_DETAILS.email,
      phone: REGISTERED_DETAILS.phone,
      seat: REGISTERED_DETAILS.seat,
      registrationNumber: REGISTERED_DETAILS.registrationNumber,
    },
    alapitva: FOUNDING_YEAR,
    geoMondat: geoSentence,
    varosok: [...new Set([...PRIMARY_CITIES, ...SERVICE_AREA_CITIES])],
    bemutatkozas: llmsIntro,
    szolgaltatasMondatok: llmsServices,
    // `kereshetoseg-skill` D3: the template's sample entries are not services the company offers
    szolgaltatasok: mintaNelkul(services, demo).map((s) => ({ id: s.id, title: s.title, description: s.description })),
    agak: mintaNelkul(solutionBranchCards, demo).map((c) => ({ path: c.path, name: c.name, summary: c.summary })),
    technologiak: techEcosystem.map((k) => ({ label: k.label, items: k.items })),
    lapok: buildPublicPages(
      pages.map((p) => ({ path: p.path, nodeRole: p.node?.role })),
      articles,
      { demo, isSample: mintaErtek },
    ),
  };
}
