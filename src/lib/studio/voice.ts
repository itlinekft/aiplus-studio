import { deriveBlocks, type ArticleBlock } from '../cms/blocks.ts';

/**
 * A HANGNEM-KAPU MOTORJA — `studio-native-articles` 4.1–4.3.
 *
 * ## ⚠⚠ EBBEN A FÁJLBAN EGYETLEN TILTOTT SZÓ SINCS — ÉS EZ A LÉNYEG
 *
 * A motor GENERIKUS: kap egy szólistát, és megmondja, hol illeszkedik. Amit tilt, azt a
 * `voice/` könyvtár mondja meg, futásidőben (`voice-lista.ts`).
 *
 * Az indok MÉRT, nem elvi: a referencia-plugin auditján egy SKILLBE ÍRT SZÁM egy
 * adat-frissítést kiadássá tett. Aki egy fordulatot akart felvenni, kódot szerkesztett —
 * vagy, sokkal gyakrabban, nem vette fel. Egy szólista, ami kódfájlban él, pontosan olyan
 * friss, amilyen gyakran valaki deployol.
 *
 * ⚠ Ezt nem a fejléc tartja: a `voice.test.ts` egy KITALÁLT kategóriával és kitalált
 * szavakkal méri a motort. Ha bármelyik bérlő-specifikus fordulat ide szivárogna, az a teszt
 * ettől még zöld maradna — ezért van MELLETTE egy állítás, ami a fájl forrását nézi meg.
 *
 * ## Amit a motor kihagy, és miért
 *
 *   · **kódkerítés** — a kerítés tartalma nem próza. Egy `TODO` egy kódrészletben a példa
 *     része, nem a cikk hiánya. A kerítést nem itt ismerjük fel újra: a `deriveBlocks`
 *     bontója adja, ugyanaz, amit a 0.3 és az 1.3 mért (14 kerítés a hat cikkben).
 *   · **sorközi kód** (`` `így` ``) — ugyanaz az indok, kisebb léptékben. 291 sorközi kód
 *     van a hat cikkben, tehát ez nem elméleti eset.
 *   · **link-cél** — a `](…)` zárójelben CÍM áll, nem mondat. Enélkül egy
 *     `example.com`-ra mutató legitim hivatkozás helykitöltőként akadna fenn.
 *
 * ⚠ A kihagyás INDEX-HŰ: a kihagyott részt AZONOS HOSSZÚSÁGÚ szóközre cseréljük, nem
 * törlésre. Törléssel minden utána következő találat sora elcsúszna — és a `where` pont
 * azért van, hogy a szerző odataláljon.
 *
 * ## ⚠ AMIT EZ A KAPU NEM TUD
 *
 * A FORDULATOT ismeri fel, nem a rossz írást. Egy „guarantee" egy MÉRT rendelkezésre-állás
 * mellett helyénvaló; a „seamless" egy idézetben a szerző szava. A kapu dolga az, hogy a
 * szerző ODANÉZZEN — nem az, hogy helyette döntsön. Ezért nem blokkol (4.5).
 */

/** Egy kategória: a fájlnév adja a nevét, a sorok a tartalmát. */
export type VoiceLista = {
  /** A KATEGÓRIA a fájlnév — nincs beégetett kategória-felsorolás sehol. */
  readonly kategoria: string;
  readonly kifejezesek: readonly string[];
};

export type VoiceFinding = {
  readonly kategoria: string;
  /** A kifejezés ÚGY, ahogy a listában áll — ezen lehet visszakeresni a `voice/`-ban. */
  readonly kifejezes: string;
  /**
   * Hányszor fordul elő a törzsben.
   *
   * ⚠ Egy fordulatról EGY megállapítás születik, az ELSŐ helyével. Előfordulásonként egy
   * sor olvashatatlanná tenné az eredményt egy olyan cikknél, ami tízszer írja le
   * ugyanazt — és épp az a cikk szorulna leginkább arra, hogy a szerző elolvassa a
   * jelentést.
   */
  readonly elofordulas: number;
  readonly where: { readonly blockId?: string; readonly line: number };
};

/** Regex-metakarakterek semlegesítése — a lista ADAT, nem minta. */
const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const BETU = /[\p{L}\p{N}]/u;

/**
 * Egy kifejezés mintája.
 *
 * ⚠ SZÓKÖZ → `\s+`: a markdown TÖRDEL. Egy sor végére eső „in this\narticle" ugyanaz a
 * fordulat; egy szóközre pontosan illeszkedő minta a hosszabb bekezdésekben némán
 * elvétené. (A hat cikk törzse 70–90 karakter körül tördel.)
 *
 * ⚠ SZÓHATÁR lookarounddal, nem `\b`-vel: a `\b` ASCII-alapú, tehát a „piacvezető" után
 * álló `ő` nem számít szó-karakternek, és a minta a „piacvezetők"-re is illeszkedne. A
 * lookaround `\p{L}\p{N}`-t néz, tehát magyarul is helyesen határol.
 *
 * ⚠ A határ csak ott áll, ahol a kifejezés SZÉLE betű vagy szám. Egy „100% uptime"
 * elején nincs mit határolni — egy vak `\b` ott sosem illeszkedne.
 */
export function kifejezesMinta(kifejezes: string): RegExp {
  const mag = escape(kifejezes.trim()).replace(/\s+/g, '\\s+');
  const elol = BETU.test(kifejezes.trim()[0] ?? '') ? '(?<![\\p{L}\\p{N}])' : '';
  const hatul = BETU.test(kifejezes.trim().at(-1) ?? '') ? '(?![\\p{L}\\p{N}])' : '';
  return new RegExp(`${elol}${mag}${hatul}`, 'giu');
}

/** A kihagyandó részek szóközre cserélve — a hossz, és ezzel minden index, marad. */
function maszkol(text: string): string {
  const csere = (m: string) => ' '.repeat(m.length);
  return text
    // Sorközi kód. A hosszabb kerítés-jel előbb, különben a `` `a` `` belsejére illeszt.
    .replace(/(`+)[^`]*?\1/g, csere)
    // Link-cél: a `](` utáni zárójel-tartalom. A LINK SZÖVEGE marad — az mondat.
    .replace(/\]\([^)]*\)/g, (m) => `](${' '.repeat(m.length - 3)})`)
    // Nyers HTML-attribútumok (`<img src="…">`) — cím, nem próza.
    .replace(/<[^>]+>/g, csere);
}

/** A blokk PRÓZA-szövege, index-hűen. Kerítésnél csupa szóköz. */
function prozaSzoveg(b: ArticleBlock): string {
  if (/^ {0,3}(```|~~~)/.test(b.text)) return ' '.repeat(b.text.length);
  return maszkol(b.text);
}

const sorSzam = (body: string, index: number): number => body.slice(0, index).split('\n').length;

/**
 * A hangnem-mérés.
 *
 * ⚠ ÜRES LISTÁRA ÜRES EREDMÉNYT AD, és ez SZÁNDÉKOS: a motor nem tudja, mit KELLENE
 * mérnie. Az „üres halmaz nem zöld" itt az OLVASÓ dolga — a `readVoiceListak()` DOB, ha
 * nincs mit olvasnia. Ha ez a függvény találgatna egy alapértelmezett listát, azzal
 * pontosan azt a beégetést hozná vissza, ami miatt a lista adat lett.
 *
 * ⚠ DETERMINISZTIKUS: a kimenet a TÖRZSBELI HELY szerint rendezett, nem a listák
 * beolvasási sorrendje szerint. Egy könyvtár-bejárás sorrendjétől függő audit-eredmény a
 * „kétszer ugyanazt mondja" állítást a fájlrendszerre bízná.
 */
export function checkVoice(body: string, listak: readonly VoiceLista[]): readonly VoiceFinding[] {
  const blokkok = deriveBlocks(body);
  type Talalat = { finding: VoiceFinding; index: number };
  const talalatok: Talalat[] = [];

  for (const lista of listak) {
    for (const kifejezes of lista.kifejezesek) {
      const minta = kifejezesMinta(kifejezes);
      let elso: { index: number; blockId: string } | null = null;
      let darab = 0;

      for (const b of blokkok) {
        const szoveg = prozaSzoveg(b);
        minta.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = minta.exec(szoveg)) !== null) {
          darab += 1;
          if (elso === null) elso = { index: b.start + m.index, blockId: b.id };
          // ⚠ Nulla hosszú illeszkedés nincs (a minta mindig karaktert fogyaszt), de a
          // védelem olcsó, és egy üres lista-sor végtelen ciklust adna.
          if (m[0].length === 0) minta.lastIndex += 1;
        }
      }

      if (elso === null) continue;
      talalatok.push({
        index: elso.index,
        finding: {
          kategoria: lista.kategoria,
          kifejezes,
          elofordulas: darab,
          where: { blockId: elso.blockId, line: sorSzam(body, elso.index) },
        },
      });
    }
  }

  talalatok.sort(
    (a, b) =>
      a.index - b.index ||
      (a.finding.kategoria < b.finding.kategoria ? -1 : a.finding.kategoria > b.finding.kategoria ? 1 : 0) ||
      (a.finding.kifejezes < b.finding.kifejezes ? -1 : a.finding.kifejezes > b.finding.kifejezes ? 1 : 0),
  );
  return talalatok.map((t) => t.finding);
}
