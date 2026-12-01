// SABLON-KULCS — `l<1-9>-<név>`, és a layout-család a PREFIX.
//
// Tézis: `openspec/changes/block-model-foundation/design.md` D6.
//
// A minta a referencia-implementációból jön, mert bevált; a NÉVTÁBLA a sajátunk, és ebben a
// change-ben SZÁNDÉKOSAN ÜRES marad. Ahhoz ugyanis előbb meg kell nézni, hány
// valódi laptípus van a 32 oldalban — és ez meg is történt:
//
//   `docs/knowledge/meresek/laptipusok-2026-09-23.md` (block-model-foundation 0.1):
//   11 ujjlenyomat / ~5 család, a legnagyobb a 10 lapos `111000`.
//
// ⚠ A mérés MEGVAN, a névtábla mégsem születik meg itt. A 0.1 ujjlenyomatokat
// adott (szekció-sorrend + `PageSection`-használat), nem NEVEKET; a név
// termék-döntés, és a `solution-page-blocks` 1.0/1.1 az első hely, ahol egy
// valódi lap valódi kulcsot kap (`l2-solution`, `l3-index`). Aki ide nevet ír
// anélkül, hogy egy lap tényleg használná, olyan taxonómiát fagyaszt be, amit
// semmi nem cáfolhat.

/**
 * A kulcs alakja: `l` + egy 1–9 jegy + legalább egy `-<szegmens>`.
 * A szegmens kisbetű és szám (`[a-z0-9]+`), a kötőjel elválaszt.
 *
 *   érvényes:   `l2-solution`, `l3-index`, `l1-home`, `l4-article-long`
 *   érvénytelen: `l0-x` (0 nincs), `l10-x` (kétjegyű), `l2` (nincs szegmens),
 *                `L2-solution` (nagybetű), `l2-Solution`, `l2-` (üres szegmens)
 */
export const TEMPLATE_KEY_PATTERN = /^l([1-9])(?:-[a-z0-9]+)+$/;

/** A layout-család: a kulcs `l<n>` prefixe, számként. */
export type LayoutFamily = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

/**
 * A sablon-kulcs típusa. Ma `string`-re tágul, mert a névtábla üres — amint a
 * `LAYOUT_NAMES` feltöltődik, ez szűkíthető a kulcsok uniójára.
 */
export type TemplateKey = string;

/**
 * A layout-családok NEVEI. ⚠ SZÁNDÉKOSAN ÜRES — l. a fájl fejlécét.
 *
 * Ha ide sor kerül, a kulcsa a család SZÁMA, az értéke a `Localized` név.
 */
export const LAYOUT_NAMES: Readonly<Partial<Record<LayoutFamily, string>>> = {};

const LABEL = '[blocks.template-key]';

/**
 * A kulcsból a layout-családot adja. ÉRVÉNYTELEN kulcsra DOB (D3: hangos hiba).
 *
 * ⚠ MIÉRT DOB, és nem ad `null`-t. Egy elgépelt sablon-kulcs (`l2solution`) a
 * `null`-ágon némán „nincs család"-ot jelentene, és a hívó a fallback-sablonnal
 * rendereine — vagyis a lap MEGJELENNE, rossz elrendezéssel. Ez pontosan az a
 * hibaosztály, amiért a `check:*` kapuk születtek: a néma helyettesítés úgy néz
 * ki, mint egy szándékos döntés.
 */
export function layoutFamily(key: string): LayoutFamily {
  const m = TEMPLATE_KEY_PATTERN.exec(key);
  if (!m) {
    throw new Error(
      `${LABEL} Érvénytelen sablon-kulcs: "${key}". ` +
        `A várt alak: l<1-9>-<szegmens>[-<szegmens>…], ahol a szegmens [a-z0-9]+ ` +
        `(pl. "l2-solution"). A layout-család a kulcs "l<n>" prefixe.`,
    );
  }
  return Number(m[1]) as LayoutFamily;
}

/** Érvényes sablon-kulcs-e. A `layoutFamily` dobós párja, ha csak kérdezni akarsz. */
export function isTemplateKey(value: unknown): value is TemplateKey {
  return typeof value === 'string' && TEMPLATE_KEY_PATTERN.test(value);
}

/**
 * A család ember-olvasható neve, ha a névtábla ismeri.
 *
 * ⚠ `undefined`-ot ad, és ez NEM hiba: ma a tábla üres, és a hívónak (Studio,
 * lista-nézet) a számot kell mutatnia, nem kitalált nevet. A „nincs neve" és a
 * „rossz a kulcs" két külön eset — az utóbbi a `layoutFamily`-ben dob.
 */
export function layoutName(key: string): string | undefined {
  return LAYOUT_NAMES[layoutFamily(key)];
}
