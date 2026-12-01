/**
 * PIXEL-MÉRET A BÁJTOKBÓL (`studio-images` D6 — a referencia `src/lib/cms/kep-meret.ts` portja,
 * viselkedés-változás nélkül; a helyi WebP- és AVIF-ágak VALÓDI mintán mérve, `__fixtures__/kepek`) — determinisztikus feloldó a `TartalomKep` két számához.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * MIÉRT KELL, ÉS MIÉRT NEM ELÉG A HÍVÓ SZAVA
 * ─────────────────────────────────────────────────────────────────────────────
 * A `TartalomKep` (`kep.ts`) KÖTELEZŐ mezőként viszi a `szelesseg`/`magassag`
 * párost: az `<img>` ebből kapja a `width`/`height`-ot, ami a layout-shift ellen
 * véd. Ha ezt a hívó agent adná meg, a szám a KÉPTŐL függetlenül is „helyes'
 * alakú volna — és egy elgépelt arány némán torzítja a lapot. A mérő tehát maga a
 * bájt, nem a bemondás.
 *
 * ⚠ Az `assets.ts` `sniffImageExt()`-je ugyanezeket a formátumokat ismeri fel, és
 * a KETTŐ SZÁNDÉKOSAN külön áll: az ott a tár whitelistje (mit fogadunk el), ez a
 * geometria. Ez a modul ezért IMPORT NÉLKÜLI — az önteszt közvetlenül, Node alól
 * futtatja (`@/` érték-import esetén az `assets.ts` a tár-homlokzatot és a
 * `@vercel/blob`-ot is behúzná).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ⚠ AMIT EZ A FELOLDÓ NEM MÉR — kimondva
 * ─────────────────────────────────────────────────────────────────────────────
 * - **EXIF-forgatás.** Egy telefon-fotó a fejlécben 4032×3024, az EXIF `Orientation`
 *   szerint viszont állóban jelenik meg. Ezt a modul NEM olvassa: a visszaadott pár
 *   a TÁROLT raszter mérete. A böngésző ugyanígy tesz `image-orientation: none`
 *   nélkül, tehát az arány a lapon egyezik — de aki a számot „ahogy látszik'
 *   értelemben olvassa, tévedhet.
 * - A referencia itt azt írta, hogy a WebP `VP8 ` és `VP8L` ága nincs valódi mintán mérve.
 *   ⚠ ITT MÁR MÉRVE (2026-09-29): mindhárom WebP-ág, a GIF, a JPEG és az AVIF `ispe`-ága valódi,
 *   PIL/ffmpeg által írt fájlon — `kep-meret.test.ts`. A `clap`-ág NEM: a libaom 4:2:0-ban is
 *   13×7-es `ispe`-t ír `clap` nélkül; az ág szintetikus dobozon mérve.
 * - **AVIF: több `ispe` doboz esetén a LEGNAGYOBB területűt vesszük.** Ez heurisztika
 *   (a helyes út a primary item feloldása a `pitm`/`iprp` láncon); egy bélyegképet
 *   is hordozó fájlnál a fő kép jellemzően a nagyobb — de nem a szabvány mondja ki.
 * - Semmit nem mond arról, hogy a kép TARTALMA rendben van-e.
 *
 * Bizonytalanságnál `null` a válasz, nem tipp: a hívó ilyenkor elutasít
 * (`meret_ismeretlen`), mert egy kitalált méret rosszabb a hibaüzenetnél.
 */

/** A `TartalomKep` két száma. */
export type KepMeret = { szelesseg: number; magassag: number };

/**
 * Épeszűségi határ. Nem a mi korlátunk, hanem a PARSE hibájának a szűrője: egy
 * félreolvasott bájtpár tipikusan abszurd számot ad, és a `0` vagy a milliós érték
 * a hívónál csendben rossz `width`/`height`-tá válna.
 */
const MAX_OLDAL_PX = 100_000;

function ervenyes(sz: number, m: number): KepMeret | null {
  if (!Number.isInteger(sz) || !Number.isInteger(m)) return null;
  if (sz < 1 || m < 1 || sz > MAX_OLDAL_PX || m > MAX_OLDAL_PX) return null;
  return { szelesseg: sz, magassag: m };
}

function u16be(d: Uint8Array, at: number): number {
  return (d[at] << 8) | d[at + 1];
}

function u16le(d: Uint8Array, at: number): number {
  return d[at] | (d[at + 1] << 8);
}

function u24le(d: Uint8Array, at: number): number {
  return d[at] | (d[at + 1] << 8) | (d[at + 2] << 16);
}

function u32be(d: Uint8Array, at: number): number {
  return d[at] * 0x1000000 + ((d[at + 1] << 16) | (d[at + 2] << 8) | d[at + 3]);
}

function ascii(d: Uint8Array, at: number, szoveg: string): boolean {
  if (d.length < at + szoveg.length) return false;
  for (let i = 0; i < szoveg.length; i++) {
    if (d[at + i] !== szoveg.charCodeAt(i)) return false;
  }
  return true;
}

/** PNG: az IHDR a szignatúra után áll, fix helyen. */
function png(d: Uint8Array): KepMeret | null {
  if (d.length < 24 || !ascii(d, 12, 'IHDR')) return null;
  return ervenyes(u32be(d, 16), u32be(d, 20));
}

/** GIF: a Logical Screen Descriptor a 6. bájttól, little-endian. */
function gif(d: Uint8Array): KepMeret | null {
  if (d.length < 10) return null;
  return ervenyes(u16le(d, 6), u16le(d, 8));
}

/**
 * JPEG: végig kell menni a szegmenseken az első SOF-ig. A méret NEM fix helyen áll —
 * az EXIF, az ICC-profil és a kommentek tetszőleges hosszan előzik meg.
 */
function jpeg(d: Uint8Array): KepMeret | null {
  let i = 2; // az SOI (FFD8) után
  while (i + 3 < d.length) {
    if (d[i] !== 0xff) {
      i++; // kitöltő bájt vagy elcsúszás — lépjünk tovább, ne találgassunk
      continue;
    }
    const jelolo = d[i + 1];
    // Önálló jelölők, hossz-mező NÉLKÜL: TEM, RSTn, SOI, EOI.
    if (jelolo === 0x01 || (jelolo >= 0xd0 && jelolo <= 0xd9)) {
      i += 2;
      continue;
    }
    const hossz = u16be(d, i + 2);
    if (hossz < 2) return null;
    /*
     * SOF0–SOF15, KIVÉVE a nem-kép szegmenseket: C4 = DHT (Huffman-tábla),
     * C8 = JPG (fenntartott), CC = DAC (aritmetikai tábla). Ezek ugyanabba a
     * tartományba esnek, de nincs bennük geometria.
     */
    const sof =
      jelolo >= 0xc0 &&
      jelolo <= 0xcf &&
      jelolo !== 0xc4 &&
      jelolo !== 0xc8 &&
      jelolo !== 0xcc;
    if (sof) {
      if (i + 9 >= d.length) return null;
      return ervenyes(u16be(d, i + 7), u16be(d, i + 5)); // szélesség, magasság
    }
    i += 2 + hossz;
  }
  return null;
}

/** WebP: a RIFF-konténer chunk-neve dönti el, hol áll a geometria. */
function webp(d: Uint8Array): KepMeret | null {
  if (d.length < 30) return null;
  if (ascii(d, 12, 'VP8X')) {
    // Kiterjesztett: 24 bites canvas-méret, MÍNUSZ EGY tárolva.
    return ervenyes(u24le(d, 24) + 1, u24le(d, 27) + 1);
  }
  if (ascii(d, 12, 'VP8L')) {
    // Veszteségmentes: 1 bájt szignatúra (0x2f), majd 14+14 bit, mínusz egy.
    if (d[20] !== 0x2f) return null;
    /* ⚠ SZORZÁSSAL, nem bit-shifttel: a negyedik bájt a 24. bit fölé esik, ahol a
       JS bitműveletei előjelesek — a `<< 24` negatívba fordulna. */
    const nyers = d[21] + d[22] * 256 + d[23] * 65536 + d[24] * 16777216;
    return ervenyes(
      (nyers % 16384) + 1,
      (Math.floor(nyers / 16384) % 16384) + 1,
    );
  }
  if (ascii(d, 12, 'VP8 ')) {
    // Veszteséges: a kulcskocka-fejléc szinkronjelére horgonyzunk.
    if (!(d[23] === 0x9d && d[24] === 0x01 && d[25] === 0x2a)) return null;
    return ervenyes(u16le(d, 26) & 0x3fff, u16le(d, 28) & 0x3fff);
  }
  return null;
}

/**
 * AVIF (ISO-BMFF): az `ispe` doboz hordozza a KÓDOLT geometriát, a `clap` (clean
 * aperture) pedig a MEGJELENÍTENDŐ kivágást. A dobozfát nem járjuk be a
 * `pitm`/`iprp` láncon — a fejléc-blokkban keressük őket.
 *
 * ⚠⚠ A `clap` NEM elhagyható, és ezt mérés mondja ki. A 13×7-es próbaképünket a
 * `sips` AVIF-be mentve az `ispe` **14×8**-at ír (a 4:2:0 kromacsatorna páros
 * méretre kerekít), a `clap` viszont 13/1 × 7/1-et — és a `sips` visszaolvasva is
 * **13×7**-et mond. Csak az `ispe`-re hagyatkozva minden páratlan oldalú AVIF-nél
 * egy pixellel hamis `width`/`height` menne a lapra.
 */
function avif(d: Uint8Array): KepMeret | null {
  const hatar = Math.min(d.length, 64 * 1024);
  let legjobb: KepMeret | null = null;
  let clap: KepMeret | null = null;
  for (let i = 0; i + 16 <= hatar; i++) {
    if (ascii(d, i, 'ispe')) {
      const m = ervenyes(u32be(d, i + 8), u32be(d, i + 12));
      if (
        m &&
        (legjobb === null ||
          m.szelesseg * m.magassag > legjobb.szelesseg * legjobb.magassag)
      ) {
        legjobb = m;
      }
      continue;
    }
    /*
     * `clap`: négy racionális szám (számláló/nevező párok), a doboz-típus után
     * közvetlenül — verzió-mező NÉLKÜL, a `ispe`-vel ellentétben.
     */
    if (ascii(d, i, 'clap') && i + 20 <= hatar) {
      const szN = u32be(d, i + 4);
      const szD = u32be(d, i + 8);
      const mN = u32be(d, i + 12);
      const mD = u32be(d, i + 16);
      if (szD > 0 && mD > 0 && szN % szD === 0 && mN % mD === 0) {
        const m = ervenyes(szN / szD, mN / mD);
        if (
          m &&
          (clap === null ||
            m.szelesseg * m.magassag > clap.szelesseg * clap.magassag)
        ) {
          clap = m;
        }
      }
    }
  }
  /*
   * ⚠ A `clap` CSAK akkor üt, ha nem nagyobb a kódolt méretnél: a kivágás
   * fogalmilag nem lehet nagyobb a képnél, és egy másik itemhez (bélyegkép)
   * tartozó `clap` így nem tudja felülírni a fő kép méretét egy nagyobb számmal.
   */
  if (
    clap &&
    legjobb &&
    clap.szelesseg <= legjobb.szelesseg &&
    clap.magassag <= legjobb.magassag
  ) {
    return clap;
  }
  return legjobb;
}

/**
 * A kép pixel-mérete a bájtjaiból. `null`, ha a formátum ismeretlen, vagy a fejléc
 * nem ad épeszű számot — a hívó ilyenkor UTASÍTSON EL, ne tippeljen.
 */
export function kepMeret(data: Uint8Array): KepMeret | null {
  if (data.length < 16) return null;
  if (
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47
  ) {
    return png(data);
  }
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff)
    return jpeg(data);
  if (ascii(data, 0, 'GIF8')) return gif(data);
  if (ascii(data, 0, 'RIFF') && ascii(data, 8, 'WEBP')) return webp(data);
  if (
    ascii(data, 4, 'ftyp') &&
    (ascii(data, 8, 'avif') || ascii(data, 8, 'avis'))
  )
    return avif(data);
  return null;
}
