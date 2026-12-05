/**
 * A CIKK BLOKK-MODELLJE — `studio-native-articles` 1.2–1.7.
 *
 * A cikk törzse markdown. Ez a modul bontja BLOKKOKRA, hogy legyen mit megcímezni:
 * bekezdés-szintű javítás enélkül nem létezik, mert nincs azonosító, amire hivatkozni
 * lehetne. A mai modell (pandoc HTML) ezt szerkezetileg zárja ki.
 *
 * ## ⚠⚠ MIÉRT NEM A `src/lib/blocks/` ALÁ KERÜLT
 *
 * Az egy MÁSIK blokk-modell, és a kettő összekeverése drága volna. A `lib/blocks/` a LAP
 * modellje: TÁROLT, tipizált blokk-PÉLDÁNYOK (`{ id, type, props }`) egy JSON-dokumentumban,
 * sablonnal és `allow` listával. Itt a blokk SZÁRMAZTATOTT: a markdown törzsből olvassuk ki
 * minden híváskor, és sehol nincs tárolva. Egy közös könyvtár arra csábítana, hogy valaki
 * `validatePage()`-et hívjon egy cikk-blokkra — a két alak névrokon, de nem rokon.
 *
 * ## ⚠⚠ A BONTÁS KERÍTÉS-TUDATOS, ÉS EZ MÉRÉS EREDMÉNYE (0.3, D2)
 *
 * Mérve 2026-09-24 a hat migrálandó forráson (a korábbi cikk-forrás `docs/articles/<slug>.md` fájljai):
 * **14 kerítés-jel** (7 kód-kerítés, `claude-4-7-vs-4-6-orchestration` 10 + `spec-to-merged-anatomy` 4),
 * **190 táblázat-sor**, **0 pandoc-kiterjesztés**.
 *
 * ⚠ ÉS EGY MÁSODIK MÉRÉS, AMI A KAPU ÉRTÉKÉT MEGHATÁROZZA: a mai hét kerítés egyikében
 * SINCS üres sor. Vagyis egy naiv, üres sor mentén vágó bontó MA, EZEN a hat fájlon
 * ZÖLDET adna — a hiba az ELSŐ olyan kódrészletnél jelenne meg, amiben van üres sor, és
 * onnantól MINDEN későbbi pozicionális azonosító elcsúszna, némán. Ez nem gyengíti az
 * érvet, hanem élesíti: a hiba nem a bevezetéskor bukna ki, hanem hónapokkal később, egy
 * olyan írásnál, ami rossz blokkot ír felül. A kerítés-tudat tehát nem a mai adatról szól.
 *
 * A táblázat más okból marad egyben: üres sor nem lehet benne (CommonMark), tehát az üres
 * sor menti vágás nem hasítja el. A `190` mért sor attól számít, hogy a blokk SZÖVEGE
 * nyersen marad — aki „normalizálna" rajta, az a táblázatot törné el.
 *
 * ## ⚠ A CSERE BÁJTAZONOS, MERT OFFSETTEL DOLGOZIK (1.5)
 *
 * Minden blokk hordozza a `start`/`end` karakter-offsetjét a törzsben, és az írás
 * `törzs.slice(0, start) + új + törzs.slice(end)`. Így a „minden más blokk bájtazonos
 * marad" nem igyekezet, hanem szerkezet: a többi bájthoz hozzá sem nyúlunk. Egy
 * blokkonkénti újraszerelés (`blokkok.map(...).join('\n\n')`) ugyanezt ÍGÉRNÉ, és az első
 * szokatlan elválasztón — három üres sor, `\r\n`, záró whitespace — csendben átírná a
 * törzs többi részét.
 *
 * ## ⚠ AZ AZONOSÍTÓ SZÁRMAZTATOTT, TEHÁT MOZOG (D4)
 *
 * A címsoré a szövegének slugja, minden másé a POZÍCIÓJA. Egy címsor átírása megváltoztatja
 * a saját azonosítóját; egy beszúrás elmozdítja az utána következő pozicionálisakat. Ezért
 * minden írás a frissen származtatott TELJES listát adja vissza (1.4), és a hívó nem
 * használhat szerkesztés előtti listát.
 */
import { slugFrom } from '../blocks/item-key.ts';
// ⚠ CSAK TÍPUS, szándékosan. A D6-alak (`error` + `message` + `nextStep`) EGY forrásból
// jöjjön — de az `api-valasz.ts` futásidőben a Studio kapuit is behúzza, és ez a modul
// `node --test` alatt fut. A típus-import lefordításkor eltűnik, tehát a szerződést
// megosztjuk, a futásidejű függőséget nem.
import type { StudioHiba } from '../studio/api-valasz.ts';

/**
 * A négy blokk-típus. ⚠ A lista ZÁRT, és a kód-kerítés meg a táblázat SZÁNDÉKOSAN
 * `paragraph`: a spec ezt a négyet mondja ki, és egy ötödik típus ma egyetlen
 * viselkedést sem változtatna meg — az írás mindkettőt ugyanúgy, nyers szövegként cseréli.
 */
export type ArticleBlockType = 'heading' | 'paragraph' | 'quote' | 'image';

export type ArticleBlock = {
  /** A címzéshez. ⚠ SZÁRMAZTATOTT — l. a fejlécet: írás után újra kell olvasni. */
  readonly id: string;
  readonly type: ArticleBlockType;
  /**
   * A blokk SZERKESZTHETŐ szövege.
   *
   * ⚠ Címsornál a `#` jelölő NÉLKÜL (1.7: a hívónak nem kell `###`-et adnia). Minden
   * másnál NYERSEN, ahogy a törzsben áll — idézetnél a `>` jelölőkkel együtt, mert azok
   * a szöveg részei, és egy jelölő-mentesítés a többsoros idézet visszaírását
   * találgatássá tenné.
   */
  readonly text: string;
  /** Címsor-szint (1–6). Csak `heading` blokkon van. */
  readonly level?: number;
  /**
   * A `text` helye a törzsben. ⚠ Címsornál CSAK a szöveg-span, a `### ` prefix nélkül —
   * ettől marad meg a szint írás után is, anélkül hogy újra kellene építeni a sort.
   */
  readonly start: number;
  readonly end: number;
};

/** Nyitott kerítés állapota — a záráshoz a jel KARAKTERE és HOSSZA is kell. */
type Fence = { readonly char: string; readonly length: number };

const FENCE_NYIT = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const CIMSOR = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/;
const IDEZET = /^ {0,3}>/;
/**
 * Egyetlen kép — markdown, nyers `<img>`, vagy BUILD-IDEJŰ JELÖLŐ.
 *
 * ⚠⚠ A JELÖLŐK KÉP-BLOKKOK, ÉS EZ MÉRÉSBŐL JÖN. A cikk-források nem önhordók: a
 * `<!-- HERO -->` és a `<!-- FIGURE: N -->` jelölőt az upstream `build.sh` oldja fel
 * képre, illetve beágyazott SVG-ábrára (mérve 2026-09-24: két cikkben 2-2 ábra). Ha ezek
 * `paragraph`-ként sorolódnának be, egy agent SZÖVEGKÉNT írhatná felül őket — és a
 * jelölő eltűnésével a kép vagy az ábra NÉMÁN kiesne a cikkből: a szöveg megvan, az URL
 * jó, egyetlen kapu sem szól. Kép-blokként viszont az írás `image_block` kóddal
 * elutasítja (1.6).
 */
const KEP = /^(?:!\[[^\]]*\]\([^)]*\)|<img\b[^>]*>|<!--\s*HERO\s*-->|<!--\s*FIGURE:\s*\d+\s*-->)$/i;

/** An image line: a markdown image, a raw `<img>` or a HERO / FIGURE marker, alone on its line. */
export function isImageLine(line: string): boolean {
  return KEP.test(line.trim());
}

/**
 * Kerítés-nyitás? ⚠ A CommonMark szerint a nyitó jel után az info-stringben nem állhat
 * backtick — enélkül egy sorközi `` `kód` `` nyitó kerítésnek látszana.
 */
function fenceNyit(sor: string): Fence | null {
  const m = FENCE_NYIT.exec(sor);
  if (m === null) return null;
  const jel = m[1];
  if (jel.startsWith('`') && m[2].includes('`')) return null;
  return { char: jel[0], length: jel.length };
}

/** Zárja-e ez a sor a nyitott kerítést? Azonos jel, legalább olyan hosszan, semmi más. */
function fenceZar(sor: string, nyitott: Fence): boolean {
  const m = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(sor);
  if (m === null) return false;
  return m[1][0] === nyitott.char && m[1].length >= nyitott.length;
}

type NyersBlokk = { readonly start: number; readonly end: number; readonly lines: string[] };

/**
 * A törzs nyers blokkokra bontása — üres sorok mentén, KERÍTÉSEN KÍVÜL.
 *
 * ⚠ A címsor ÖNÁLLÓ blokk akkor is, ha nincs körülötte üres sor: a markdown így is
 * rendereli, és egy címsorhoz tapadt bekezdés a címsort megcímezhetetlenné tenné.
 */
function nyersBlokkok(body: string): NyersBlokk[] {
  const out: NyersBlokk[] = [];
  let fence: Fence | null = null;
  let kezdet = -1;
  let sorok: string[] = [];
  let offset = 0;
  let vege = 0;

  const zar = () => {
    if (sorok.length > 0) out.push({ start: kezdet, end: vege, lines: sorok });
    sorok = [];
    kezdet = -1;
  };

  // ⚠ A `split('\n')` megőrzi az offset-számolhatóságot: minden sor hossza + 1.
  // `\r\n` esetén a `\r` a sor VÉGÉN marad, tehát a szeletelés akkor is bájtazonos.
  for (const sor of body.split('\n')) {
    const sorKezdet = offset;
    const sorVege = offset + sor.length;
    offset = sorVege + 1;

    if (fence !== null) {
      // ⚠⚠ KERÍTÉSEN BELÜL SEMMI NEM BONT: sem az üres sor, sem a `#` kezdetű sor.
      sorok.push(sor);
      vege = sorVege;
      if (fenceZar(sor, fence)) fence = null;
      continue;
    }

    if (sor.trim() === '') {
      zar();
      continue;
    }

    const nyito = fenceNyit(sor);
    if (nyito !== null) {
      // A kerítés ÚJ blokkot kezd, ha épp bekezdés közepén állnánk.
      zar();
      fence = nyito;
      kezdet = sorKezdet;
      sorok.push(sor);
      vege = sorVege;
      continue;
    }

    if (CIMSOR.test(sor)) {
      zar();
      out.push({ start: sorKezdet, end: sorVege, lines: [sor] });
      continue;
    }

    if (sorok.length === 0) kezdet = sorKezdet;
    sorok.push(sor);
    vege = sorVege;
  }
  zar();
  return out;
}

/** Típus és a szerkeszthető span egy nyers blokkból. */
function besorol(b: NyersBlokk): { type: ArticleBlockType; level?: number; start: number; end: number } {
  const elso = b.lines[0];
  const cim = b.lines.length === 1 ? CIMSOR.exec(elso) : null;
  if (cim !== null) {
    // ⚠ A span a SZÖVEGRE szűkül: a `### ` prefix kimarad a cseréből, ezért marad meg a
    // szint (1.7) anélkül, hogy a sort újra kellene építeni.
    const szoveg = cim[2] ?? '';
    const start = b.start + elso.length - szoveg.length;
    return { type: 'heading', level: cim[1].length, start, end: b.end };
  }
  if (IDEZET.test(elso)) return { type: 'quote', start: b.start, end: b.end };
  if (b.lines.length === 1 && KEP.test(elso.trim())) {
    return { type: 'image', start: b.start, end: b.end };
  }
  return { type: 'paragraph', start: b.start, end: b.end };
}

/** A pozicionális azonosító alakja. ⚠ A sorszám a TELJES listában értendő. */
const pozicios = (sorszam: number): string => `p${sorszam}`;

/**
 * A törzs blokkjai, sorrendben.
 *
 * ⚠ Tiszta függvény, nincs mellékhatása és nem tárol: UGYANAZ a törzs UGYANAZT a listát
 * adja. A konvergencia (3.5) ezen áll.
 */
export function deriveBlocks(body: string): ArticleBlock[] {
  const nyers = nyersBlokkok(body);
  const hasznalt = new Set<string>();
  const out: ArticleBlock[] = [];

  nyers.forEach((b, i) => {
    const { type, level, start, end } = besorol(b);
    const szoveg = body.slice(start, end);

    /*
     * ⚠ AZ ÜTKÖZÉS-FELOLDÁS MINDKÉT AZONOSÍTÓ-FAJTÁRA ÁLL, és ez nem elméleti: egy
     * „P3" szövegű címsor slugja `p3`, ami egy pozicionális azonosítóval ütközne. Két
     * blokk azonos azonosítóval pedig azt jelenti, hogy az írás a MÁSIKAT találja el.
     */
    const alap = type === 'heading' ? slugFrom(szoveg) || 'cimsor' : pozicios(i + 1);
    let id = alap;
    for (let n = 2; hasznalt.has(id); n += 1) id = `${alap}-${n}`;
    hasznalt.add(id);

    out.push(level === undefined ? { id, type, text: szoveg, start, end } : { id, type, level, text: szoveg, start, end });
  });

  return out;
}

/**
 * How many images the body shows: an image block, or a paragraph whose FIRST line is an image line. The renderer
 * (`markdown.ts` `blokkok`) reads a block's first line, so `<img src="…">` with a caption line under it is a
 * `paragraph` here and still an image on the page (measured 2026-12-05). The text writers count with this.
 */
export function imageCount(body: string): number {
  return deriveBlocks(body).filter((b) => b.type === 'image' || (b.type === 'paragraph' && isImageLine(body.slice(b.start, b.end).split('\n')[0]))).length;
}

/** Az írás eredménye. ⚠ Siker esetén a FRISSEN származtatott teljes lista utazik (1.4). */
export type BlockWriteResult =
  | { readonly ok: true; readonly body: string; readonly blocks: ArticleBlock[] }
  | ({ readonly ok: false } & StudioHiba);

const hiba = (error: StudioHiba['error'], message: string, nextStep: string): BlockWriteResult => ({
  ok: false,
  error,
  message,
  nextStep,
});

/**
 * EGY blokk szövegének cseréje, azonosítóval címezve (1.5).
 *
 * ⚠ Minden más blokk BÁJTAZONOS marad — l. a fejléc offset-érvelését.
 *
 * Az elutasítások MIND külön hibakóddal és kilábalással jönnek (1.6). A kód gépi, az
 * üzenet emberi, a `nextStep` pedig megmondja, mit tegyen helyette a hívó — egy puszta
 * hibakód mellett a hívó TALÁLGAT, és ugyanazt a bukó hívást ismétli.
 */
export function writeBlock(body: string, id: string, text: string): BlockWriteResult {
  const blokkok = deriveBlocks(body);
  const cel = blokkok.find((b) => b.id === id);

  if (cel === undefined) {
    return hiba(
      'unknown_block',
      `Nincs ilyen blokk ebben a cikkben: ${JSON.stringify(id)}.`,
      // ⚠ A LÉTEZŐ azonosítók a válaszban utaznak: a szerver ismeri a sikerhez vezető
      // értékeket, tehát az elutasítás VIGYE őket — így nem kell egy második kör.
      `Olvasd újra a blokkokat, és válassz a létezők közül: ${blokkok.map((b) => b.id).join(', ')}.`,
    );
  }

  if (text.trim() === '') {
    return hiba(
      'empty_text',
      'Az üres szöveg nem törli a blokkot.',
      'A blokk törlése nem ezen a műveleten megy. Ha a blokk fölösleges, a Studióban vedd ki; ' +
        'ha átírnád, küldj nem üres szöveget.',
    );
  }

  /*
   * ⚠⚠ AZ ÜRES SOR AZÉRT TILOS, MERT NÉMÁN ROMBOL. Két blokká vágná ezt az egyet, és
   * onnantól MINDEN későbbi pozicionális azonosító elcsúszna — a hívó oldaláról
   * láthatatlanul, mert a következő írás sikerrel térne vissza, csak épp a szomszéd
   * bekezdést írná felül.
   */
  if (text.split('\n').some((sor) => sor.trim() === '')) {
    return hiba(
      'blank_line',
      'A szöveg üres sort tartalmaz, ami EGY blokkot kettévágna.',
      'Hívásonként egy blokk írható. Bontsd külön hívásokra, vagy vedd ki az üres sort.',
    );
  }

  if (cel.type === 'image') {
    return hiba(
      'image_block',
      'A kép-blokk nem írható át szövegesen.',
      'A cikk képét az add_article_image cseréli: add meg a feltöltött kép címét és ezt a blokkot a replace mezőben.',
    );
  }

  /*
   * ⚠⚠ SZÖVEG-ÍRÁSBÓL NEM LEHET KÉP (`studio-images` D11, mérve 2026-09-29). A kép-blokk felülírását
   * az `image_block` tiltja — a FORDÍTOTTJA eddig átment: egy bekezdésből `<img src="https://…">`,
   * `![…](…)` vagy `<!-- HERO -->` sor lett, kép-blokkként osztályozva, ELLENŐRIZETLEN `src`-vel, és
   * onnantól a javítását is az `image_block` tiltotta. Az ellenőrzés az EREDMÉNYEN áll, nem a
   * szöveg alakján: bármilyen megfogalmazás, ami a kép-blokkok számát növelné, elutasítva.
   */
  const kepetHozna = (uj: string) => imageCount(uj) > imageCount(body);
  const kepHiba = () =>
    hiba(
      'image_text',
      'Szöveg-írással nem kerülhet kép a cikkbe — sem `<img>`, sem `![…](…)`, sem HERO/FIGURE jelölő.',
      'Saját feltöltött képet az add_article_image tesz a cikkbe, önálló blokkba. Ha a kép említése kell, írd a sor KÖZEPÉRE, ne önálló sorba.',
    );

  /*
   * ⚠ CÍMSOR-SZINT: `##`–`######` előtaggal a szint VÁLTHATÓ. Éjszakai E2E, 2026-09-27: a
   * `cikk_audit` `h1_in_body`-t jelzett egy blokk-azonosítóval, de a szint nem volt írható —
   * a `## Szöveg` a H1 SZÖVEGÉBE került („## Szöveg" címmel), és a megállapítás megmaradt.
   * Az agent így egy javíthatatlan tanácsot kapott. A `#` (H1) elutasítás: a H1 a cikk címe.
   */
  if (cel.type === 'heading') {
    const m = /^(#{1,6})\s+(\S.*)$/.exec(text);
    if (m !== null) {
      if (m[1].length === 1) {
        return hiba(
          'h1_heading',
          'A törzsben nem lehet `#` (H1) címsor — a cikk címét a lap rendereli H1-ként.',
          'Adj `##` (vagy mélyebb) előtagot, pl. „## ' + m[2] + '".',
        );
      }
      const sorEleje = body.lastIndexOf('\n', cel.start - 1) + 1;
      const ujBody = body.slice(0, sorEleje) + `${m[1]} ${m[2]}` + body.slice(cel.end);
      if (kepetHozna(ujBody)) return kepHiba();
      return { ok: true, body: ujBody, blocks: deriveBlocks(ujBody) };
    }
  }

  const ujBody = body.slice(0, cel.start) + text + body.slice(cel.end);
  if (kepetHozna(ujBody)) return kepHiba();
  // ⚠ 1.4: a lista a MÓDOSÍTOTT törzsből származik. A `cel` azonosítója is mozdulhatott
  // (címsor-átírás), és pont ezért utazik vissza a teljes, friss lista.
  return { ok: true, body: ujBody, blocks: deriveBlocks(ujBody) };
}

/** Where an image line goes: after a named block, in place of a named image block, or (neither) before the first block. */
export type ImagePlacement = { readonly after?: string; readonly replace?: string };

/** Why an image line was not placed; the caller words it from the catalogue. */
export type ImagePlaceFault = 'unknown_block' | 'not_an_image' | 'not_placed';

/** The result of placing an image line: the new body, the fresh block list and the image block's id. */
export type ImagePlaceResult =
  | { readonly ok: true; readonly body: string; readonly blocks: ArticleBlock[]; readonly blockId: string; readonly replaced: boolean }
  | { readonly ok: false; readonly fault: ImagePlaceFault; readonly blockIds: readonly string[] };

/**
 * ONE IMAGE LINE INTO AN ARTICLE BODY (`add_article_image`, self-install image slot), as its own block.
 *
 * The line is built by the caller from an own asset (`<img src="/api/assets/…" …>`); this function only finds its place.
 * Every other block stays byte-identical. The check is on the RESULT, as in `writeBlock`: the new body must hold exactly
 * one more image block (as many, on a replace), and the block at the new place must be that line, otherwise nothing is
 * written.
 */
export function placeImageLine(body: string, line: string, where: ImagePlacement): ImagePlaceResult {
  const blocks = deriveBlocks(body);
  const fail = (fault: ImagePlaceFault): ImagePlaceResult => ({ ok: false, fault, blockIds: blocks.map((b) => b.id) });
  const lineStart = (pos: number): number => body.lastIndexOf('\n', pos - 1) + 1;
  let next: string;
  let index: number;
  if (where.replace !== undefined) {
    index = blocks.findIndex((b) => b.id === where.replace);
    if (index < 0) return fail('unknown_block');
    const target = blocks[index];
    // a HERO / FIGURE marker is an image block too, but replacing it would silently drop the marker
    if (target.type !== 'image' || target.text.trim().startsWith('<!--')) return fail('not_an_image');
    next = body.slice(0, lineStart(target.start)) + line + body.slice(target.end);
  } else if (where.after !== undefined) {
    index = blocks.findIndex((b) => b.id === where.after);
    if (index < 0) return fail('unknown_block');
    const target = blocks[index];
    const rest = body.slice(target.end);
    // a block followed by text with no blank line between (`## H\nText.`): a blank line after the image keeps the image
    // its own block instead of merging it into that text
    const tight = /^\r?\n[ \t]*\S/.test(rest);
    next = `${body.slice(0, target.end)}\n\n${line}${tight ? '\n' : ''}${rest}`;
    index += 1;
  } else if (blocks.length === 0) {
    index = 0;
    next = `${line}\n`;
  } else {
    index = 0;
    const at = lineStart(blocks[0].start);
    next = `${body.slice(0, at)}${line}\n\n${body.slice(at)}`;
  }
  const fresh = deriveBlocks(next);
  const images = (bs: readonly ArticleBlock[]) => bs.filter((b) => b.type === 'image').length;
  const expected = images(blocks) + (where.replace !== undefined ? 0 : 1);
  const placed = fresh[index];
  if (images(fresh) !== expected || placed === undefined || placed.type !== 'image' || placed.text.trim() !== line) return fail('not_placed');
  return { ok: true, body: next, blocks: fresh, blockId: placed.id, replaced: where.replace !== undefined };
}
