/**
 * NEM KANONIKUS HOSZTOK — `internal-tenant` 1.5, design D9 (spec: „A non-canonical host is not indexed").
 *
 * Egy bérlő-oldal több hoszton is szolgálhat (egy átállás alatt pl. `dev.pelda.hu`), miközben a kanonikus oldal
 * máshol él (`STUDIO_SITE_URL`). A `STUDIO_NOINDEX_HOSTS` (vesszővel elválasztott hosztnevek) sorolja azokat,
 * amelyeken semmi nem kerülhet a keresőbe.
 *
 * ## ⚠ Miért FEJLÉC, és miért nem `<meta name="robots">`
 *
 * A lapok STATIKUSAN renderelődnek (`[locale]/layout.tsx` `generateStaticParams`, a kezdőlap `force-static`):
 * ugyanaz a HTML megy ki minden hosztra, a render idején nincs kérés-hoszt. Egy hosztfüggő meta-címke ezért vagy
 * minden lapot dinamikussá tenne, vagy egyetlen hoszton sem jelenne meg. Ehelyett a `next.config.ts` `headers()`-e
 * kap hosztonként egy `X-Robots-Tag: noindex, nofollow` szabályt (`has: host`, a felcsatolt hosztok mintájára,
 * `hoszt-csatolas.ts`): ez a statikus lapon, a sitemapon, az `llms.txt`-n és a képeken is hat, és a kereső a
 * meta-címkével egyenértékűnek veszi. Ugyanez a demó-cég mód megoldása.
 *
 * A kanonikus URL nem változik: a `metadataBase` és a `canonical` a `SITE_URL`-ből (`STUDIO_SITE_URL`) épül,
 * hoszttól függetlenül — a listázott hoszton is a kanonikus hosztra mutat.
 *
 * ⚠ BUILD-időben olvasva (mint a `STUDIO_SITE_URL`): a változtatása újratelepítést kér. A hibás alak, és a
 * kanonikus hoszt a listán, a buildet DOBJA — egy némán eltűnt kanonikus oldal az a hiba, amit csak a kereső
 * vesz észre, hetekkel később.
 *
 * Tiszta, alias nélküli modul: a Node-tesztek közvetlenül importálják.
 */
import { hosztMinta } from './hoszt-csatolas.ts';

const HOSZT = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

/** A fejléc értéke — a demó-cég mód (`next.config.ts`) ugyanezt küldi. */
export const NOINDEX_FEJLEC = { key: 'X-Robots-Tag', value: 'noindex, nofollow' } as const;

/**
 * A listázott hosztok, kisbetűvel. Üres vagy hiányzó változó: üres lista. Hibás elem vagy a kanonikus hoszt
 * (`siteUrl` hosztja): hiba, a javítás megnevezésével.
 */
export function noindexHosztok(env: Record<string, string | undefined>, siteUrl: string): readonly string[] {
  const nyers = env.STUDIO_NOINDEX_HOSTS?.trim();
  if (!nyers) return [];
  const kanonikus = new URL(siteUrl).hostname;
  const hosztok: string[] = [];
  for (const elem of nyers.split(',')) {
    const h = elem.trim().toLowerCase();
    if (!h) continue;
    if (!HOSZT.test(h)) {
      throw new Error(`[noindex-hosztok] STUDIO_NOINDEX_HOSTS: ${JSON.stringify(elem.trim())} is not a bare lowercase host name (no scheme, port or path) — fix the entry and redeploy`);
    }
    if (h === kanonikus) {
      throw new Error(`[noindex-hosztok] STUDIO_NOINDEX_HOSTS lists the canonical host ${h} (STUDIO_SITE_URL) — that would remove the site from search; list only non-canonical hosts and redeploy`);
    }
    if (!hosztok.includes(h)) hosztok.push(h);
  }
  return hosztok;
}

/** Igaz, ha a kérés hosztja (a `hosztNev` alakjában: kisbetű, port nélkül) a listán van. */
export function noindexHoszt(hoszt: string, hosztok: readonly string[]): boolean {
  return hosztok.includes(hoszt);
}

/** A `next.config.ts` `headers()`-ének szabályai: hosztonként `X-Robots-Tag: noindex, nofollow` minden útra. */
export function noindexFejlecSzabalyok(hosztok: readonly string[]): { source: string; has: { type: 'host'; value: string }[]; headers: { key: string; value: string }[] }[] {
  return hosztok.map((h) => ({ source: '/:path*', has: [{ type: 'host' as const, value: hosztMinta(h) }], headers: [{ ...NOINDEX_FEJLEC }] }));
}
