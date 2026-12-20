import { isArticlePublished, isArticleScheduled, type ArticleDocument } from '../cms/article-document.ts';
import { articleViewUrl } from './studio-url.ts';
import { deriveBlocks } from '../cms/blocks.ts';
import type { ContentStore } from '../content-store/contract.ts';

import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { readGateLists } from './article-gate.ts';
import { auditArticle } from './cikk-audit.ts';
import { uiLabelVars } from './tool-katalogus.ts';
import type { VoiceLista } from './voice.ts';

/**
 * A BELÉPŐ SZERKEZETI KONTEXTUSA AZ ÍRÓ VÁLASZOKON — `studio-native-articles` 5b.1.
 *
 * ## ⚠⚠ MIÉRT A VÁLASZON, ÉS NEM EGY BELÉPŐ TOOLBAN
 *
 * A protokoll NEM hordoz munkamenetet. A szerver tehát nem tudhatja, lefutott-e a hívónál
 * egy „kezdd ezzel" tool — és ha nem futott le, a hívó vakon ír. Egy szerkezeti kép, amit
 * kérni kell, pontosan azoknál marad el, akiknek a legnagyobb szükségük volna rá.
 *
 * Ezért a kontextus oda kerül, ahol nem hagyható ki: minden ÍRÓ tool SAJÁT válaszára.
 *
 * ## ⚠ ÖSSZEFOGLALÓ, NEM MÁSOLAT
 *
 * Darabszámok, a most írt cikk állapota, és a TELJES képet adó tool MEGNEVEZÉSE — nem a
 * cikk-lista, nem a menü-fa, és főleg nem a törzs. Egy teljes kép minden írás-válaszon épp
 * az agent kontextusát égetné el, tehát a következő írása lenne rosszabb tőle.
 *
 * ## ⚠ A MÁSODIK RÉTEG ITT A TÍPUS
 *
 * A szólista-olvasó FÜGGVÉNYKÉNT érkezik (`hangnemOlvaso`), nem kész listáként — hogy a
 * dobása ITT érjen véget, ne a hívó láncban. ⚠ Egy kész listát átadó hívás (ami a
 * kivételt a tár-írás UTÁN ejtené el) nem a selfteszten bukik el, hanem a
 * TÍPUSELLENŐRZÉSEN: a `hangnem` mező nem létezik ebben az opció-típusban. Mérve
 * mutációval: `npx tsc --noEmit` → TS2353.
 *
 * ## ⚠ ÉS OLCSÓ IS: két `list()`, nulla extra olvasás
 *
 * A darabszámok `list()`-ből jönnek (útvonalak, nem tartalom). A cikk állapota és az
 * audit abból a dokumentumból, ami az írás után ÚGYIS a kezünkben van — a hívó nem fizet
 * érte egy tár-kört. ⚠ A `git` backenden minden olvasás egy API-hívás; egy „olvassuk be
 * az összes cikket a statisztikához" itt havi kvótát égetne.
 */

export type EzACikk = {
  readonly szlug: string;
  /** `draft` · `utemezett` · `publikalt` — a `publishAt` a MAI naphoz mérve. */
  readonly allapot: 'draft' | 'utemezett' | 'publikalt';
  readonly blokkok: number;
  /** ⚠ TÁJÉKOZTAT (4.5). Nem kapu, és a mentést nem akadályozta meg. */
  readonly auditPontszam: number;
  readonly auditMegallapitasok: number;
  /** The article's Studio view, whole address, when the caller knows the Studio's origin. */
  readonly studioUrl?: string;
};

export type IroKontextus = {
  readonly cikkek: number;
  readonly lapok: number;
  readonly ezACikk?: EzACikk;
  /**
   * ⚠ KIMONDOTT CSONKASÁG. Ha a kísérő mérés egy része nem állt elő, azt a válasz
   * MEGMONDJA — nem hallgatja el, és nem is dob miatta. Egy néma csonka összefoglaló
   * pontosan az a „zöldnek látszó nem-mérés", ami ellen a szólista-olvasó dob.
   */
  readonly figyelmeztetes?: string;
  /** ⚠ A TELJES képet adó tool MEGNEVEZÉSE — enélkül a számok zsákutcák. Absent with the `'site'` scope. */
  readonly teljesKep?: string;
  /** ⚠ Az emberi lépés, minden íráson: a publikálás nem a hívó dolga. Absent with the `'site'` scope. */
  readonly emberiLepes?: string;
};

export function cikkAllapot(doc: ArticleDocument, most: Date = new Date()): EzACikk['allapot'] {
  if (isArticlePublished(doc, most)) return 'publikalt';
  if (isArticleScheduled(doc, most)) return 'utemezett';
  return 'draft';
}

/**
 * A kontextus előállítása.
 *
 * ⚠ SOSEM DOB. A kontextus KÍSÉRŐ információ: ha a darabszám nem állítható elő (a tár
 * pillanatnyi hibája), attól az írás még sikeres volt, és a hívónak azt kell megtudnia.
 * Egy felszálló kivétel itt egy SIKERES írást tenne bukott hívássá — a legrosszabb
 * lehetséges kimenet, mert a hívó megismételné.
 */
export async function iroKontextus(
  store: ContentStore,
  opts: {
    readonly doc?: ArticleDocument;
    /**
     * ⚠⚠ FÜGGVÉNY, NEM KÉSZ LISTA — és ez a különbség VALÓDI HIBÁT előz meg.
     *
     * A szólisták olvasója DOB, ha nincs mit olvasnia (`voice-lista.ts`), és ez a
     * `cikk_audit`-on HELYES: ott a mérés MAGA a termék. Itt viszont kísérő adat, a
     * hívási lánc VÉGÉN — a tár-írás ekkor MÁR MEGTÖRTÉNT. Egy felszálló kivétel tehát
     * egy SIKERES írást tenne bukott tool-hívássá, a hívó pedig megismételné: második
     * blokk-írás, vagy `article_exists`.
     *
     * Ezért a hívó a FÜGGVÉNYT adja át, és a hibát ez a modul fogja el — kimondva
     * (`figyelmeztetes`), nem elnyelve.
     */
    readonly hangnemOlvaso?: () => readonly VoiceLista[];
    readonly most?: () => Date;
    /** The language of the result's sentences: the AI surface's result language (`studio-i18n-en` D6). */
    readonly lang?: CopyLang;
    /** The Studio's origin, for `ezACikk.studioUrl`. */
    readonly studioOrigin?: string;
    /**
     * `'article'` (default): the article writer's result, with `teljesKep` and `emberiLepes`. `'site'`: a write of the
     * site itself (a menu): the counts and the voice warning only, the two article sentences (`cikk_audit`, the
     * article's publish step) mean nothing there.
     */
    readonly scope?: 'article' | 'site';
  } = {},
): Promise<IroKontextus> {
  const most = (opts.most ?? (() => new Date()))();
  const lang = opts.lang ?? 'hu';

  const szamol = async (prefix: string): Promise<number> => {
    try {
      return (await store.list(prefix)).filter((n) => n.endsWith('.json')).length;
    } catch {
      // ⚠ -1, nem 0. A nulla azt ÁLLÍTANÁ, hogy megnéztük és üres volt; a -1 kimondja,
      // hogy nem tudjuk. Egy „0 cikk" válasz egy hét cikkes tárban félrevezetne.
      return -1;
    }
  };

  const [cikkek, lapok] = await Promise.all([szamol('articles/'), szamol('pages/')]);

  let hangnem: readonly VoiceLista[] = [];
  let figyelmeztetes: string | undefined;
  try {
    hangnem = opts.hangnemOlvaso?.() ?? [];
  } catch (err) {
    figyelmeztetes = resolveCopy(
      'mcp.next.writerContext.voiceUnreadable',
      { error: err instanceof Error ? err.message : String(err) },
      lang,
    );
  }

  let ezACikk: EzACikk | undefined;
  if (opts.doc !== undefined) {
    const eredmeny = auditArticle({
      // The same rule lists `cikk_audit` reads, so the score here equals the audit's. Never throws.
      gate: await readGateLists(store),
      tags: opts.doc.tags,
      body: opts.doc.body,
      title: opts.doc.title,
      summary: opts.doc.summary,
      hangnem,
      lang,
    });
    ezACikk = {
      szlug: opts.doc.slug,
      allapot: cikkAllapot(opts.doc, most),
      blokkok: deriveBlocks(opts.doc.body).length,
      auditPontszam: eredmeny.pontszam,
      auditMegallapitasok: eredmeny.findings.length,
      ...(opts.studioOrigin === undefined ? {} : { studioUrl: articleViewUrl(opts.studioOrigin, opts.doc.slug) }),
    };
  }

  return {
    cikkek,
    lapok,
    ezACikk,
    ...(figyelmeztetes === undefined ? {} : { figyelmeztetes }),
    ...(opts.scope === 'site'
      ? {}
      : {
          teljesKep: resolveCopy('mcp.next.writerContext.fullPicture', null, lang),
          // The Studio buttons it names come from the `studio.*` keys the pane shows (`uiLabelVars`).
          emberiLepes: resolveCopy('mcp.next.writerContext.humanStep', uiLabelVars(lang), lang),
        }),
  };
}
