/**
 * AZ ÚT-ŐR — egy ÚJ tár-lap útja, a terv ELŐTT (`studio-page-create` D3).
 *
 * ⚠ Miért kell, és miért nem elég a `check:pages`: a tár lapjait a `[locale]/[...rest]`
 * rendereli, a LEGALACSONYABB elsőbbséggel. Egy kódbeli route-tal ütköző tár-lap a Studióban
 * szerkeszthető, a látogató soha nem látja — és a `check:pages` csak a KÖVETKEZŐ commitnál
 * venné észre, a tükörben. A Studio futásidőben hoz létre lapot, tehát futásidőben kell dönteni.
 *
 * TISZTA MODUL: a kódbeli route-listát és a `siteMap` csomópontjait PARAMÉTERKÉNT kapja (a
 * hívó a generált `statikus-utak.generated.json`-ból és a `siteMap`-ből adja), így a teszt
 * kitalált listákkal mérhet.
 *
 * Ami NEM itt dől el: hogy van-e már dokumentuma az útnak — az a tár kérdése, a szolgáltatás
 * méri (`lap-keszlet.ts`), és a `planCreateFrom` is megtagadja a felülírást.
 */

/** Az elutasítás oka — ZÁRT halmaz, a belépési hibák mintájára (`belepes-hiba.ts`). */
export type UtOrKod = 'forma' | 'fenntartott' | 'utkozes_route' | 'utkozes_csomopont';

export type UtOrHiba = { kod: UtOrKod; uzenet: string };

export type UtOrKornyezet = {
  /** Kódbeli statikus utak, vezető `/`-rel (`/kapcsolat`). */
  statikus: readonly string[];
  /** Szülők, amelyek alatt dinamikus szegmens MINDENT elnyel (`/kamara` ← `kamara/[slug]`). */
  dinamikusElotagok: readonly string[];
  /** A lap-tábla csomópontjai, amelyeknek NINCS tár-dokumentuma (kódlap, átirányítás, tervezett). */
  csomopontok: readonly string[];
  /** A nem-alap nyelvkódok — az első szegmensként a nyelvi prefixszel ütköznének. */
  nyelviElotagok: readonly string[];
};

/**
 * Az első szegmensek, amelyeket a Next, a proxy vagy egy nem-`[locale]` route foglal.
 * ⚠ A `proxy.ts` matcherének statikus fái is itt vannak: azok alatt a kérés a lokalizált
 * route-okig el sem jut.
 */
export const FENNTARTOTT_ELSO_SZEGMENSEK: readonly string[] = [
  'studio',
  'api',
  'articles',
  '_next',
  '.well-known',
  'llms.txt',
  'robots.txt',
  'sitemap.xml',
  'newsletter',
  'presentations',
  'thumbnails',
  'article-images',
  'newsletter-images',
];

/** Kisbetűs kebab-szegmensek, legfeljebb három mélység. */
const FORMA = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*){0,2}$/;

/** A bemenet normalizálása: a vezető és záró `/` lekerül. A belső alakot NEM javítjuk. */
export const utNormal = (ut: string): string => ut.trim().replace(/^\/+|\/+$/g, '');

/** `null` = az út létrehozható (a tár-oldali létezést a hívó méri). */
export function utOr(nyers: string, k: UtOrKornyezet): UtOrHiba | null {
  const ut = utNormal(nyers);
  if (!FORMA.test(ut)) {
    return {
      kod: 'forma',
      uzenet:
        `Az út („${nyers}") kisbetűs, ékezet nélküli, kötőjeles szegmensekből álljon, legfeljebb ` +
        'három mélységben (pl. `megoldasok/uj-lap`).',
    };
  }
  const elso = ut.split('/')[0]!;
  if (FENNTARTOTT_ELSO_SZEGMENSEK.includes(elso) || k.nyelviElotagok.includes(elso)) {
    return { kod: 'fenntartott', uzenet: `A(z) „${elso}/" előtag foglalt — ide tár-lap nem kerülhet.` };
  }
  const teljes = `/${ut}`;
  if (k.statikus.includes(teljes)) {
    return {
      kod: 'utkozes_route',
      uzenet: `A(z) ${teljes} útnak kódbeli lapja van; egy tár-lap itt árnyékban maradna, a látogató soha nem látná.`,
    };
  }
  const elnyelo = k.dinamikusElotagok.find((e) => teljes.startsWith(`${e}/`));
  if (elnyelo !== undefined) {
    return {
      kod: 'utkozes_route',
      uzenet: `A(z) ${elnyelo}/ alatti utakat egy kódbeli dinamikus lap szolgálja ki; a tár-lap ott árnyékban maradna.`,
    };
  }
  if (k.csomopontok.includes(teljes)) {
    return {
      kod: 'utkozes_csomopont',
      uzenet: `A(z) ${teljes} út a lap-táblában foglalt (kódlap, átirányítás vagy tervezett lap).`,
    };
  }
  return null;
}
