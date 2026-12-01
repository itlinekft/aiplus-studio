/**
 * A `check:studio-elo` S6-jának bérlő-paraméterei — `hosted-tenants` 6.5b.
 *
 * Az S6 („a publikus lap nem sérült") a MAG állítása, de a mért tartalom a BÉRLŐÉ: melyik
 * cikkeknek kell élniük, és legalább hány URL-t sorol a sitemap. Ezek ezért nem állhatnak a
 * mag fájljában — a bérlő adja meg őket:
 *
 * - `STUDIO_ELO_CIKKEK`       vesszővel elválasztott cikk-slugok. Üres vagy hiányzó ⇒ a cikk-rész
 *                             KIMARAD, és ezt egy `INFO` sor ki is mondja (nem némán).
 * - `STUDIO_ELO_SITEMAP_MIN`  pozitív egész; hiány (vagy üres) ⇒ 100. Érvénytelen érték HIBA
 *                             (`ERROR S6`), nem visszaesés az alapra — egy elgépelt minimum
 *                             különben csendben a 100-at mérné.
 *
 * Tiszta függvény: a teszt (`check-studio-elo-beallitas.test.mjs`) ezen mér és mutál.
 */

export const SITEMAP_MIN_ALAP = 100;
const SLUG = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * @param {{ cikkek?: string, sitemapMin?: string }} nyers — a két env-változó nyers értéke
 * @returns {{ cikkek: string[], sitemapMin: number | null, hibak: string[], info: string[] }}
 *   `sitemapMin === null` ⇔ a minimum érvénytelen (a `hibak` megmondja, miért)
 */
export function s6Beallitas({ cikkek, sitemapMin } = {}) {
  const hibak = [];
  const info = [];

  const lista = (cikkek ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
  const rossz = lista.filter((s) => !SLUG.test(s));
  if (rossz.length > 0) hibak.push(`STUDIO_ELO_CIKKEK érvénytelen slug: ${rossz.map((s) => JSON.stringify(s)).join(', ')}`);
  if (lista.length === 0) info.push('a cikk-rész KIMARAD: a STUDIO_ELO_CIKKEK üres vagy nincs megadva (skipped)');

  let min = SITEMAP_MIN_ALAP;
  const nyersMin = (sitemapMin ?? '').trim();
  if (nyersMin !== '') {
    min = /^\d+$/.test(nyersMin) ? Number(nyersMin) : Number.NaN;
    if (!Number.isSafeInteger(min) || min < 1) {
      hibak.push(`STUDIO_ELO_SITEMAP_MIN érvénytelen: ${JSON.stringify(sitemapMin)} (pozitív egész kell)`);
      min = null;
    }
  }

  return { cikkek: rossz.length > 0 ? [] : lista, sitemapMin: min, hibak, info };
}
