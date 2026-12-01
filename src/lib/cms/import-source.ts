import { ARTICLE_TYPE, type ArticleDocument } from './article-document.ts';

/**
 * A FORRÁS → DOKUMENTUM LEKÉPEZÉS — `studio-native-articles` 2.1–2.3.
 *
 * ## ⚠⚠ A „VESZTESÉGMENTES MÁSOLÁS" NEM BÁJTMÁSOLÁS — ÉS EZ MÉRÉS
 *
 * A 0.2 azt mérte, hogy a markdown FORRÁS megvan mind a hat szlughoz
 * (a korábbi cikk-forrás `docs/articles/<slug>.md` fájljai) — ez áll. De a forrás és a ma KISZOLGÁLT cikk
 * között a pandoc-lánc HÁROM dolgot csinál, amit a migrációnak ki kell mondania.
 * Kimondatlanul mindhárom NÉMA romlás: a szöveg megvan, az URL jó, a kapu zöld.
 *
 * Ezért minden átalakítás NEVESÍTETT javítás (`Javitas`), a migráció pedig
 * FÁJLONKÉNT jelenti őket (2.3). Egy néma `replace` ugyanezt a munkát végezné, és
 * senki nem tudná ellenőrizni, mi történt.
 *
 * ### 1. `kep-ut` — a relatív ábra-útvonal abszolúttá válik
 *
 * A forrás a pandoc standalone HTML könyvtárához képest hivatkozik
 * (`src="figures/<slug>/hero.png"`), a Next-route viszont a `/articles/` URL-térben
 * szolgál ki. Változatlanul hagyva a hero-kép 404 lenne — négy cikkben.
 *
 * ### 2. `link-abszolut` — a szomszéd cikkre mutató link abszolúttá válik
 *
 * Ugyanaz az ok: `[Part 1](under-the-hood-frontier-agents.html)` a lap saját
 * könyvtárához képest értendő. Mérve: **11 ilyen link** a hat forrásban, ebből 9
 * migrált cikkre mutat.
 *
 * ### 3. ⚠⚠ `halott-link` — és EZT AZ ORÁKULUM TALÁLTA MEG
 *
 * Az `ai-slop-and-the-amplifier-paradox` KÉTSZER hivatkozik a
 * `local-models-hybrid-strategy.html`-re. Az a cikk a korábbi cikk-forrásban LÉTEZIK, az
 * ezen a telepítésen SOHA nem jelent meg — és a ma kiszolgált HTML-ben a link NINCS OTT: a
 * helyén sima szöveg áll („In Part 3, we turn to…").
 *
 * Vagyis a forrás hűséges renderelése KÉT ÚJ 404-es linket tenne egy élő cikkbe. A
 * migráció ezért a nem migrált cikkre mutató linket SZÖVEGGÉ fokozza le — pontosan azt
 * az állapotot állítva elő, amit a látogató ma lát.
 *
 * ⚠ A lefokozás KIMONDOTT veszteség, és ezért jelentjük: a link szándéka (egy készülő
 * folytatás) elvész. A másik irány viszont rosszabb lenne — egy 404 a cikk törzsében.
 *
 * ## ⚠ AMI SZÁNDÉKOSAN NEM TÖRTÉNIK ITT
 *
 * A `<!-- HERO -->` és a `<!-- FIGURE: N -->` JELÖLŐ MARAD a törzsben. Nem oldjuk fel
 * beégetett HTML-re, mert (a) a blokk-modell kép-blokként védi őket az átírástól, és
 * (b) a feloldás renderelési kérdés: az ábra `currentColor`-ral rajzol, tehát
 * BEÁGYAZOTT SVG-ként kell a lapra kerülnie, nem a törzsbe fagyasztva.
 */

/** Egy nevesített javítás, amit a migráció a forráson végzett. */
export type Javitas = {
  readonly fajta: 'kep-ut' | 'link-abszolut' | 'halott-link';
  /** Mi volt. */
  readonly elotte: string;
  /** Mi lett. */
  readonly utana: string;
};

export type FrontmatterAdat = Readonly<Record<string, unknown>>;

/**
 * A frontmatter és a törzs szétválasztása.
 *
 * ⚠ SAJÁT, SZŰK YAML-OLVASÓ, és ennek mért oka van: a `gray-matter` (a mai olvasó) a
 * `js-yaml`-t húzza be, és ez a modul `node --test` alatt fut a `check:articles`-ben. A
 * frontmatter alakja ITT ISMERT és szűk — skalár, idézőjeles szöveg, és egysoros
 * tömb —, mérve mind a hat forráson. ⚠ Aki MÁS alakot vesz fel a forrásba (többsoros
 * tömb, beágyazott térkép), annak ezt bővítenie kell: az olvasó NEM TALÁL KI értéket,
 * hanem dob.
 */
export function parseFrontmatter(nyers: string): { data: FrontmatterAdat; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(nyers);
  if (m === null) {
    throw new Error(
      '[cms.import] A forrásban nincs YAML-frontmatter (`---` … `---`). ' +
        'A cikk-forrás alakja: frontmatter, majd a markdown törzs.',
    );
  }

  const data: Record<string, unknown> = {};
  for (const sor of m[1].split('\n')) {
    if (sor.trim() === '' || sor.trimStart().startsWith('#')) continue;
    const kettospont = sor.indexOf(':');
    if (kettospont === -1) {
      throw new Error(
        `[cms.import] Értelmezhetetlen frontmatter-sor: ${JSON.stringify(sor)}. ` +
          'A várt alak: `kulcs: érték`. Többsoros YAML-t ez az olvasó szándékosan nem ismer.',
      );
    }
    const kulcs = sor.slice(0, kettospont).trim();
    const ertek = sor.slice(kettospont + 1).trim();
    data[kulcs] = ertekOlvas(ertek);
  }

  return { data, body: m[2] };
}

function ertekOlvas(ertek: string): unknown {
  if (ertek === '') return '';
  if (ertek.startsWith('[') && ertek.endsWith(']')) {
    const belso = ertek.slice(1, -1).trim();
    if (belso === '') return [];
    return belso.split(',').map((e) => String(ertekOlvas(e.trim())));
  }
  if ((ertek.startsWith('"') && ertek.endsWith('"')) || (ertek.startsWith("'") && ertek.endsWith("'"))) {
    return ertek.slice(1, -1);
  }
  if (/^-?\d+$/.test(ertek)) return Number(ertek);
  return ertek;
}

const LINK_HTML = /\[([^\]]+)\]\(([a-z0-9-]+)\.html\)/g;

/**
 * A törzs normalizálása — a három nevesített javítással.
 *
 * @param migraltSzlugok azok a szlugok, amelyekre a link ÉLŐ lapot talál. ⚠ Ami nincs
 *   benne, arra mutató link SZÖVEGGÉ fokozódik — l. a fejléc 3. pontját.
 */
export function normalizeBody(
  body: string,
  migraltSzlugok: readonly string[],
): { body: string; javitasok: Javitas[] } {
  const javitasok: Javitas[] = [];
  const elo = new Set(migraltSzlugok);

  let out = body.replace(/(<img[^>]*\ssrc=")figures\//g, (_teljes, elotag: string) => {
    javitasok.push({ fajta: 'kep-ut', elotte: 'src="figures/', utana: 'src="/articles/figures/' });
    return `${elotag}/articles/figures/`;
  });

  out = out.replace(LINK_HTML, (teljes, szoveg: string, szlug: string) => {
    if (elo.has(szlug)) {
      const uj = `[${szoveg}](/articles/${szlug}.html)`;
      javitasok.push({ fajta: 'link-abszolut', elotte: teljes, utana: uj });
      return uj;
    }
    // ⚠⚠ A nem migrált cikkre mutató link SZÖVEGGÉ fokozódik — különben 404 kerülne egy
    // élő cikk törzsébe. A ma kiszolgált HTML is így áll.
    javitasok.push({ fajta: 'halott-link', elotte: teljes, utana: szoveg });
    return szoveg;
  });

  return { body: out, javitasok };
}

/** A frontmatter kötelező szöveg-mezője. ⚠ A hiány DOB, nem esik vissza üresre. */
function kotelezo(data: FrontmatterAdat, kulcs: string, szlug: string): string {
  const v = data[kulcs];
  if (typeof v !== 'string' || v.trim() === '') {
    throw new Error(
      `[cms.import] Hiányzó vagy üres "${kulcs}" a frontmatterben — szlug: ${szlug}. ` +
        'A cikk-dokumentum enélkül nem állítható elő.',
    );
  }
  return v;
}

const szovegLista = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? v.map(String) : undefined;

/**
 * Egy forrásfájl → cikk-dokumentum.
 *
 * ⚠ A `publishAt` a frontmatter `date`-jéből jön, és a MEGLÉVŐ cikkek PUBLIKÁLTAK — a
 * migráció nem tesz drafttá élő cikket. Az 5.1 (`publishAt: null`) az ÚJ, agent által
 * létrehozott cikkre vonatkozik, nem erre.
 *
 * ⚠ Az `updatedAt` `null`: a frontmatter nem hordoz ilyet, és egy kitalált dátum
 * rosszabb, mint a kimondott hiány — a sitemap `lastmod`-ja a fájl git-történetéből él.
 */
export function toArticleDocument(
  nyers: string,
  szlug: string,
  migraltSzlugok: readonly string[],
): { doc: ArticleDocument; javitasok: Javitas[] } {
  const { data, body } = parseFrontmatter(nyers);
  const { body: torzs, javitasok } = normalizeBody(body, migraltSzlugok);

  const datum = data.date;
  const publishAt =
    datum === undefined || datum === null ? null : new Date(String(datum)).toISOString();

  const doc: ArticleDocument = {
    slug: typeof data.slug === 'string' && data.slug !== '' ? data.slug : szlug,
    title: kotelezo(data, 'title', szlug),
    summary: kotelezo(data, 'description', szlug),
    body: torzs,
    publishAt,
    updatedAt: null,
    type: ARTICLE_TYPE,
    tags: szovegLista(data.tags),
    duration: typeof data.duration === 'string' ? data.duration : undefined,
    audience: szovegLista(data.audience),
    lang: typeof data.lang === 'string' ? data.lang : undefined,
    series: typeof data.series === 'string' ? data.series : undefined,
    seriesPart: typeof data.series_part === 'number' ? data.series_part : undefined,
  };

  return { doc, javitasok };
}
