/**
 * MEZŐ- ÉS TÍPUS-FELIRATOK — a prop-kulcsból és a blokktípusból ember-olvasható felirat.
 *
 * `studio-editor-fields` 1.3 · D2, D3. Referencia: `a referencia `src/lib/studio/mezo-cimkek.ts`.
 *
 * ⚠ A KULCS MARAD, A FELIRAT VÁLTOZIK. Ez a modul KIZÁRÓLAG megjelenítést fordít: a tár, az
 * ajtó és a dokumentum végig a kulcsot látja. Aki a kulcsra keres (grep, ajtó, séma),
 * ugyanazt találja, mint eddig.
 *
 * ⚠ Eltérés a referenciától, kimondva: ott a kulcsok MAGYAROK (`cim`, `leiras`), itt ANGOLOK
 * (`title`, `q`, `a`) — a térkép tehát nem átvehető, csak az alakja. A lista MÉRVE
 * (2026-09-25, a tár 12 dokumentumának minden props-kulcsa, rekurzívan); a
 * `check:lap-szerkezet` `H4` ága méri, hogy a tárban nincs térkép nélküli szerkeszthető kulcs.
 *
 * ⚠ A FALLBACK HÁLÓ, NEM CÉL: a camelCase-t szóközzé bontja, de ékezetet és fordítást nem
 * tud — egy új kulcs angolul jelenne meg. Ezért a kapu.
 *
 * `studio-i18n-en` 5.3: the labels themselves live in the catalogue (`studio.fieldLabel.*`, `studio.blockType.*`);
 * this module keeps only the keys.
 */
import { KNOWN_TYPES } from '../blocks/registry.ts';
import { azonossag } from '../../tenant/identity.ts';

/**
 * The field keys that have a label. The label itself is the catalogue's (`studio.fieldLabel.<key>` in
 * `messages/mag/{hu,en}.json`, `studio-i18n-en` 5.3): this module also runs in the browser, so it holds the keys, not
 * the text. `check:lap-szerkezet` H4 asks `vanCimke`; `mezo-cimkek.test.ts` pins that every key has both labels.
 */
const CIMKEK: ReadonlySet<string> = new Set([
  // — szöveg —
  'title',
  'heading',
  'label',
  'name',
  // ⚠ NEM a lap címe: csak a JSON-LD `Service.name`-je (`Definition.tsx`). A főcím a fejléc `title`-je.
  'serviceName',
  'lead',
  'summary',
  'text',
  'body',
  'paragraphs',
  'caption',
  'alt',
  // An image slot (`studio-images` D1): one field, edited whole by the image tools, never as text (mezo-fa.ts).
  'kep',
  'note',
  'closing',
  'emphasis',
  'basis',
  'situation',
  'value',
  'q',
  'a',
  'who',
  'statusLabel',
  'statusLabels',
  'statusNote',
  'delivered',
  'quoted',
  'backToIndex',
  'path',

  // — gyűjtemények és csoportok —
  'items',
  'cards',
  'cases',
  'figures',
  'rows',
  'nodes',
  'links',
  'def',
  'block',
  'figure',
  'crossLink',
  // `content-page-blocks` 1.3
  'steps',
  'columns',
  // the block kit's card grid: how many cards the design draws side by side
  'perRow',
  // `design-hero-and-photo-fidelity` D1: the kit's layout words, read from the design (read-only, `mezo-fa.ts`)
  'pictureLayout',
  'pictureSpan',
  'pictureCaption',
  'what',

  // `landing-page-blocks` 1.3 — a főoldal szakaszainak mezői
  'h1',
  'tagline1',
  'tagline2',
  'subtitle',
  'beliefs',
  'cta',
  'tagline',
  'suffix',
  'circled',
  'k',
  'u',
  'to',
  'from',
  'systems',
  'ops',
  'intro',
  'weeklyLabel',
  'weekly',
  'weeklyNote',
  'accuracy',
  'before',
  'after',
  'highlight',
  'errors',
  'price',
  'industry',
  'rate',
  'claim',
  'line',
  'keyMessage',
  'description',
  'photo',
  'now',
  'spec',
  'build',
  'bottleneck',
  'paradigmShift',
  'moreLink',
  'options',
  'secondaryLinks',
  'bypass',
  'lede',
  'detail',
  'dormant',
  'source',
  'setMention',
  'setLinkLabel',
  'setLinkHref',
  'partners',
  'timelineHeading',
  'timeline',

  // `content-pages-wave2`
  'subheading',
  'lede2',
  'inboundLinkText',
  'outputLabel',
  'output',
  'instead',
  'labels',
  'phase',
  'live',
  'exit',
  'supplier',
  'client',
  'cut',
  'bullets',
  'modelLabel',
  'dimensions',
  'old',
  'new',
  'ladder',
  'levels',
  'ai',
  'human',
  'tooltip',
  'humanLabel',
  'sajatJelveny',
  'aheadBadge',
  'current',
  'ahead',
  'gap',
  'emphasisStyle',
  'meta',
  'side',
  'inbound',

  // `content-pages-wave3`
  'anchor',
  'table',
  'cells',
  'endpoint',
  'slash',
  'setup',
  'cliTitle',
  'codeLabel',
  'tools',
  'readOnly',
  'limits',
  'load',
  'otherSurface',
  'link',
  'headingAccent',
  'gridHeading',
  'filters',
  'tagLabels',
  'langLabel',
  'audienceLabels',
  'audienceDefaults',
  'soonLabel',
  'upcoming',
  'date',
  'audience',
  'thumbnail',
  'duration',
  'tag',
  'presentation',
  'video',
  'videos',
  'src',
  'youtube',
  'embed',
  'poster',
  'width',
  'height',
  'article',
  'all',
  'heroPad',
  'definition',
  'leader',
  'architect',
  'dev',

  // — technikai (kiírva, nem szerkeszthető) —
  'id',
  'key',
  'href',
  'glyph',
  'by',
  'status',
  'strong',
  'struck',
  'manual',
  'none',
  'withGeo',
  // `content-page-blocks` 1.3 — zárt értékkészlet vagy azonosító, l. `mezo-fa.ts`
  'kind',
  'tone',
  'accent',
  'slug',
  'npmPackage',
  'repoBase',
  // `tema-karcsu` D8 — the block kit's shared fields (`services/design/src/tema/lean/kit/kitBlocks.tsx`)
  'kicker',
  'buttons',
  'button',
  'noteLink',
  // `first-tenant-fixes` — a kapcsolat-blokk űrlapja és kapcsolattartói (`src/lib/urlap/mezok.ts`)
  'urlap',
  'mezok',
  'fajta',
  'cimke',
  'kotelezo',
  'opciok',
  // `form-field-types` D1: the hint inside a text-like input.
  'placeholder',
  'gomb',
  'adatkezeles',
  'kapcsolattartok',
  'nev',
  'szerep',
  'telefon',
  'email',
  // `studio-newsletter` D1 — the contact block's newsletter signup (`src/lib/newsletter/block.ts`)
  'newsletter',
  'nameField',
  'privacy',
  'notice',
  'subject',
  'thanks',
  'showWhen',
  'step',
  'anyOf',
  'optionsWhen',
  'field',
]);

// Every type of `KNOWN_TYPES` has a label in the catalogue (`studio.blockType.<type>`); the test pins it.

/**
 * `studio-i18n-en`: the editor's-language label of a known key, from the catalogue (`studio.fieldLabel.*`,
 * `studio.blockType.*`), or `undefined` where the catalogue has none. The catalogue is the only source of the label
 * text (5.3); without a lookup a field shows its split key and a type its id. A custom tenant type keeps its own label.
 */
export type CimkeKereso = (
  fajta: 'field' | 'type',
  kulcs: string,
  vars?: Readonly<Record<string, string>>,
) => string | undefined;

/** Ismert-e a kulcs a térképen — a kapu (`H4`) ezt kérdezi, nem a fallbacket. */
export function vanCimke(kulcs: string): boolean {
  return CIMKEK.has(kulcs);
}

/** A catalogue's label branch, as much of it as this module reads. */
export type LabelCatalogue = { studio?: { fieldLabel?: Readonly<Record<string, unknown>> } };

/**
 * The Studio languages in which a props key has NO label (`tenant-extension-gaps` D7). A key the core lists
 * has its labels in the core's catalogue (pinned by `mezo-cimkek.test.ts`); any other key, a tenant block's field, is
 * labelled when the MERGED catalogue (`messages/mag` + `messages/tenant`, `scripts/katalogus.mjs`) carries
 * `studio.fieldLabel.<key>` as a non-empty string. `check:lap-szerkezet` H4 reports a key with any language missing.
 */
export function missingLabelLocales(kulcs: string, catalogues: Readonly<Record<string, LabelCatalogue>>): string[] {
  if (vanCimke(kulcs)) return [];
  return Object.entries(catalogues)
    .filter(([, c]) => {
      const label = c.studio?.fieldLabel?.[kulcs];
      return typeof label !== 'string' || label.trim() === '';
    })
    .map(([lang]) => lang);
}

/** Ismert-e a típus — a kapu (`H5`). */
export function vanTipusCimke(tipus: string): boolean {
  return (KNOWN_TYPES as readonly string[]).includes(tipus);
}

/**
 * A prop-kulcs felirata. Ismeretlen kulcsra a camelCase bomlik és nagybetűvel kezdődik.
 * Sosem dob, és nem-üres kulcsra sosem ad üres sztringet.
 */
export function mezoCimke(kulcs: string, kereso?: CimkeKereso): string {
  // the label is the catalogue's; without a lookup (or a key it lacks) the split key is the fallback
  // `{nev}` is the site owner's legal name (the `sajatJelveny` label)
  // `tenant-extension-gaps` D7: EVERY key is looked up, not only the core's listed ones, so a tenant's own block fields
  // take their labels from the tenant catalogue (`messages/tenant/<lang>.json` `studio.fieldLabel.<key>`).
  const cimke = kulcs ? kereso?.('field', kulcs, { nev: azonossag.legalName }) : undefined;
  if (cimke !== undefined) return cimke;
  if (!kulcs) return kulcs;
  const bontott = kulcs.replace(/([a-zà-ÿ0-9])([A-ZÀ-Ý])/g, '$1 $2').toLocaleLowerCase('hu');
  return bontott.charAt(0).toLocaleUpperCase('hu') + bontott.slice(1);
}

/** A blokktípus felirata. Ismeretlen típusra maga a típus — a kapu (`H5`) ezt méri. */
export function tipusCimke(tipus: string, berloCimkek?: Readonly<Record<string, string>>, kereso?: CimkeKereso): string {
  if (vanTipusCimke(tipus)) return kereso?.('type', tipus) ?? tipus;
  // A bérlő-saját típus (`hosted-tenants` 5.4a) címkéje a szervertől jön propként — ez a modul a
  // kliensben is fut, a bérlő-belépőt nem importálhatja (l. `blocks/berlo-tipusok.ts`).
  return berloCimkek && Object.hasOwn(berloCimkek, tipus) ? berloCimkek[tipus] : tipus;
}

/** A blokk elsődleges címkéje: az ember-adta `name`, különben a típus felirata. */
export function blokkCimke(
  blokk: { nev?: string; tipus: string },
  berloCimkek?: Readonly<Record<string, string>>,
  kereso?: CimkeKereso,
): string {
  const nev = blokk.nev?.trim();
  return nev ? nev : tipusCimke(blokk.tipus, berloCimkek, kereso);
}

/**
 * PRÓZA-kulcsok — ezek mindig `textarea`-t kapnak (D3). Mérve: ezek a mezők viselik a
 * több mondatos szövegeket; a `paragraphs` elemei is ide tartoznak (a lista-sor a
 * tömb kulcsát kapja).
 *
 * ⚠ Eltérés a referenciától: ott MINDEN szöveg `input` — egy több bekezdéses GYIK-válasz is.
 */
export const PROZA_KULCSOK: ReadonlySet<string> = new Set([
  'a',
  'body',
  'text',
  'summary',
  'situation',
  'closing',
  'lead',
  'caption',
  'statusNote',
  'basis',
  'emphasis',
  'note',
  'paragraphs',
  'instead',
  'tooltip',
  // `landing-page-blocks` 1.3
  'subtitle',
  'intro',
  'errors',
  'claim',
  'description',
  'detail',
  'lede',
  'source',
  'keyMessage',
  'bypass',
  'partners',
  'setMention',
  'u',
  'paradigmShift',
  'tagline',
]);

/** `input` vagy `textarea` — a kulcs ÉS az érték dönt (sortörés mindig `textarea`). */
export function szovegMezoFajta(kulcs: string, ertek: string): 'input' | 'textarea' {
  if (ertek.includes('\n')) return 'textarea';
  return PROZA_KULCSOK.has(kulcs) ? 'textarea' : 'input';
}
