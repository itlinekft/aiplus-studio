/**
 * AZ `audit_ai_readiness` MCP-TOOL VÁLASZA — `port-audits` 3.2.
 *
 * ⚠ CSAK OLVAS: összegyűjti a pillanatképet (`gyujtes.ts`), pontoz (`pontozas.ts`), és visszaadja a
 * mérést. Semmit nem ír, és a pontszám nem blokkol semmit.
 */
import type { ContentStore } from '../content-store/contract.ts';
import { aiBemenetGyujt, type GyujtesOpciok } from './gyujtes.ts';
import { aiKeszultseg } from './pontozas.ts';

/** Amit a pontszám SZÁNDÉKOSAN nem mér — kimondva, hogy a hívó ne higgye mértnek. */
export const NEM_MERI: readonly string[] = [
  'A szöveg minőségét és igazságát (arra a cikk_audit és a szerkesztő való).',
  'A linkek elérhetőségét (arra az audit_links való).',
  'Hossz- és kulcsszó-szabályt: ebben a magban egyiket sem mérte senki, ezért nem pontozzuk. A cím és a leírás ajánlott hossza a kereshetőség skill javaslata, nem pontszám.',
  'A bérlő saját blokkjainak JSON-LD-jét: azt a téma renderelője írja, a mag nem látja. A mag GYIK-blokkjaiból a FAQPage-et a mag adja ki, de nem pontozza.',
  'Hogy a gépi felület valóban frissült-e a hoszton: a sitemap és az llms.txt legfeljebb 10 perc késéssel újragenerálódik.',
];

export async function aiReadinessValasz(store: ContentStore, o: GyujtesOpciok): Promise<Record<string, unknown>> {
  const be = await aiBemenetGyujt(store, o);
  const r = aiKeszultseg(be);
  return {
    ok: true,
    score: r.score,
    formula: 'round(100 × (Σ súly − Σ bukott súly) / Σ súly), csak az alkalmazható ellenőrzéseken',
    checks: r.checks,
    findings: r.findings,
    measured: {
      lapNyelv: be.lapok.length,
      sitemapLap: be.tagsag.length,
      menupont: be.menu.length,
      publikaltCikk: be.cikkek.length,
      nyelvek: be.nyelvek,
    },
    notMeasured: NEM_MERI,
    note:
      'CSAK OLVAS, determinisztikus: ugyanarra a tárra ugyanazt adja. Minden lelet `javitas` mezője a javítás VÁZLATA — mutasd meg ' +
      'a szerkesztőnek; az írás a megnevezett eszközzel a draftba megy, az élesítés az övé. Javítás után futtasd újra.',
  };
}
