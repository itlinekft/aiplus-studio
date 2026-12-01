/**
 * KÉP-SLOTOK EGY LAPON — a referencia `lap-kep.ts` feloldója (`studio-images` D1), és a `kep`
 * mező beírása.
 *
 * Egy `<blokkId>.<props-út>` akkor kép-slot, ha
 *   (a) MA `kep` kulcs áll ott (érvényes képpel vagy anélkül), VAGY
 *   (b) egy TÖMB-ELEM alatt hiányzik a `kep`, miközben a tömb egy MÁSIK eleme visel `kep`-et, VAGY
 *   (c) a blokk-típus KÓDBAN deklarált mintája (`DEKLARALT_KEP_MINTAK`) ide mutat.
 *
 * ⚠ A referencia (c) ága a KORPUSZBÓL is tanul (más lapok azonos típusú blokkjai). Itt a
 * deklarált minta elég: a tárban ma egyetlen `kep` sincs, a korpusz-ág tehát semmit nem adna; a
 * `mintak` paraméter nyitva marad, ha egyszer lesz mit tanulni.
 *
 * ⚠ CSAK FELISMERT SLOTBA ír (`irKepAtLapba`). A „létezik-e az út" próba nem volna elég: egy
 * formailag feloldható út technikai mezőbe is vihetné az értéket.
 */
import type { PageDocument } from '../blocks/block-model.ts';
import type { PropUt } from './ajto.ts';
import { KEP_MEZO, isTartalomKep, type TartalomKep } from '../blocks/kep.ts';
import { csereljUt, olvassUt } from './mezo-fa.ts';

const CIMKE = '[studio/lap-kep]';

/**
 * A DEKLARÁLT minták: blokk-típus → kép-utak (`*` = tömb-index). ⚠ Egy sor ide CSAK a
 * komponenssel EGYÜTT kerülhet — a sor azt állítja, hogy a TSX kirajzolja a képet
 * (`kep-komponens.test.ts` méri).
 */
export const DEKLARALT_KEP_MINTAK: Readonly<Record<string, readonly string[]>> = {
  'content-section': [KEP_MEZO],
  'solution-prose': [KEP_MEZO],
  'explainer-section': [KEP_MEZO],
};

/** Block type → slot patterns beyond the core's; the tenant's (`berloKepMintak`). A plain record: it travels to the browser. */
export type KepMintak = Readonly<Record<string, readonly string[]>>;

export type KepSlot = {
  /** `<blokkId>.<props-út>` — a `set_block_image` `field`-je. */
  ut: string;
  blokkId: string;
  blokkTipus: string;
  /** A blokkon belüli út (`kep`, `items/0/kep`) — az ajtó `kepBeallit` második argumentuma. */
  mezoUt: string;
  /** Áll-e ma ÉRVÉNYES kép ezen a helyen. */
  van: boolean;
  mai?: TartalomKep;
};

const objektum = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const utBol = (s: string): PropUt => s.split('/').filter((r) => r !== '').map((r) => (/^\d+$/.test(r) ? Number(r) : r));
const utSz = (ut: readonly (string | number)[]) => ut.join('/');

/** (a) + (b): hol áll `kep`, és hol ÁLLHATNA a testvér-elem alapján. */
function slotokPropsban(props: unknown): string[][] {
  const talalt: string[][] = [];
  const bejar = (ertek: unknown, ut: string[]): void => {
    if (Array.isArray(ertek)) {
      const kepes = ertek.some((e) => objektum(e) && KEP_MEZO in e);
      ertek.forEach((e, i) => {
        bejar(e, [...ut, String(i)]);
        if (kepes && objektum(e) && !(KEP_MEZO in e)) talalt.push([...ut, String(i), KEP_MEZO]);
      });
      return;
    }
    if (!objektum(ertek)) return;
    for (const [kulcs, v] of Object.entries(ertek)) {
      if (kulcs === KEP_MEZO) {
        talalt.push([...ut, KEP_MEZO]);
        continue; // a kép BELSEJE nem slot
      }
      bejar(v, [...ut, kulcs]);
    }
  };
  bejar(props, []);
  return talalt;
}

/** Egy minta kibontása a KONKRÉT props-fára. A `*` csak ott bomlik, ahol tömb áll; a köztes
 *  szegmensnek léteznie kell, csak a LEVÉL (`kep`) hiányozhat — épp azt jönnénk létrehozni. */
function mintaKibontas(props: Record<string, unknown>, minta: string): string[][] {
  let utak: string[][] = [[]];
  for (const resz of minta.split('/')) {
    const kov: string[][] = [];
    for (const ut of utak) {
      const ertek = ut.length === 0 ? props : olvassUt(props, utBol(utSz(ut)));
      if (resz === '*') {
        if (Array.isArray(ertek)) ertek.forEach((e, i) => objektum(e) && kov.push([...ut, String(i)]));
        continue;
      }
      if (resz === KEP_MEZO) {
        if (objektum(ertek)) kov.push([...ut, resz]);
        continue;
      }
      // a named segment may hold an array, which the next `*` expands (`items/*/kep`, design-import-complete 4.1)
      if (objektum(ertek) && (objektum(ertek[resz]) || Array.isArray(ertek[resz]))) kov.push([...ut, resz]);
    }
    utak = kov;
  }
  return utak;
}

/** A lap minden kép-slotja, blokk-sorrendben. */
export function kepSlotok(lap: PageDocument, mintak?: KepMintak): KepSlot[] {
  const ki: KepSlot[] = [];
  for (const blokk of lap.blocks) {
    const props = blokk.props as Record<string, unknown>;
    const utak = slotokPropsban(props);
    const latott = new Set(utak.map(utSz));
    const deklaralt = [...(DEKLARALT_KEP_MINTAK[blokk.type] ?? []), ...(mintak?.[blokk.type] ?? [])];
    for (const minta of deklaralt) {
      for (const ut of mintaKibontas(props, minta)) {
        if (!latott.has(utSz(ut))) {
          latott.add(utSz(ut));
          utak.push(ut);
        }
      }
    }
    for (const ut of utak) {
      const mai = olvassUt(props, utBol(utSz(ut)));
      ki.push({
        ut: `${blokk.id}.${utSz(ut)}`,
        blokkId: blokk.id,
        blokkTipus: blokk.type,
        mezoUt: utSz(ut),
        van: isTartalomKep(mai),
        ...(isTartalomKep(mai) ? { mai } : {}),
      });
    }
  }
  return ki;
}

export type KepIrasEredmeny =
  | { ok: true; lap: PageDocument; elozo: TartalomKep | null }
  | { ok: false; hiba: string; slotok: string[] };

/** A `kep` beírása egy FELISMERT slotba. A lapot NEM menti — az a hívóé (`mentLapot` / a szerkesztő tára). */
export function irKepAtLapba(lap: PageDocument, teljesUt: string, kep: TartalomKep, mintak?: KepMintak): KepIrasEredmeny {
  const slotok = kepSlotok(lap, mintak);
  const slot = slotok.find((s) => s.ut === teljesUt);
  if (slot === undefined) {
    return { ok: false, hiba: `${CIMKE} nincs "${teljesUt}" nevű kép-slot ezen a lapon.`, slotok: slotok.map((s) => s.ut) };
  }
  const propUt = utBol(slot.mezoUt);
  const blocks = lap.blocks.map((b) =>
    b.id === slot.blokkId ? { ...b, props: csereljUt(b.props, propUt, () => kep) as typeof b.props } : b,
  );
  return { ok: true, lap: { ...lap, blocks }, elozo: slot.mai ?? null };
}

/** A lap minden `kep` mezője (érvényes vagy nem) — a mentés-őr (D9) ezt járja be. */
export function kepMezok(lap: PageDocument): { ut: string; ertek: unknown }[] {
  const ki: { ut: string; ertek: unknown }[] = [];
  for (const b of lap.blocks) {
    for (const ut of slotokPropsban(b.props)) {
      const ertek = olvassUt(b.props, utBol(utSz(ut)));
      if (ertek !== undefined) ki.push({ ut: `${b.id}.${utSz(ut)}`, ertek });
    }
  }
  return ki;
}
