/**
 * A VÁZLAT-ÉRTESÍTŐ — `studio-preview-structure` 3.1–3.3.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * MIÉRT BURKOLÓ, ÉS MIÉRT NEM UJJLENYOMAT
 * ══════════════════════════════════════════════════════════════════════════
 * A kérdés: honnan tudja a keret, hogy SZERKEZET változott (blokk/elem), nem csak
 * MEZŐ-szöveg? Két út volt, és az egyik mérve rossz:
 *
 * ⛔ **Ujjlenyomat a dokumentumon** (a szöveg-leveleket kiürítve, a maradékot hasonlítva).
 *    Megbukik az ELEM-MOZGATÁSON: két azonos alakú kártya (`{q, a}`) kiürítve
 *    MEGKÜLÖNBÖZTETHETETLEN, tehát a cseréjük ugyanazt az ujjlenyomatot adja — a keret
 *    nem töltene újra, és pont az a művelet maradna láthatatlan, ami miatt ez a change van.
 *    A szöveg-HOSSZ bevétele sem jó: akkor a GÉPELÉS váltana újratöltést.
 *
 * ✅ **A MŰVELETET burkoljuk.** A hat szerkezeti művelet NEVESÍTVE van; ami nem az, az nem
 *    értesít. Nincs találgatás, és a mező-írás szerkezetileg nem tud átcsúszni rajta.
 *
 * ⚠ A burkoló azért a TÁRAT fogja meg, és nem az ajtót, mert KÉT író út van: az ajtó
 * (`window.itStudio`) és a felület gombjai — és mindkettő ugyanezeket a tár-metódusokat
 * hívja (mérve: `lap-szerkeszto.tsx` 356–705). Az ajtó burkolása a gombokat kihagyná.
 *
 * ⚠ EGY TICK = EGY ÉRTESÍTÉS. Az ajtón kiadott több művelet (a `lapKlonoz` vagy egy
 * agent-sorozat) egyetlen renderelést kapjon: a felesleges kör-idő a szerkesztő ideje.
 */
import type { PageDocument } from '../blocks/block-model.ts';

import type { SzerkesztoTar } from './ajto-allapot.ts';

/** A hat művelet, ami SZERKEZETET változtat. A mező-írás szándékosan nincs köztük. */
export const SZERKEZETI_MUVELETEK = [
  'blokkFelvesz',
  'blokkTorol',
  'blokkMozgat',
  'elemFelvesz',
  'elemTorol',
  'elemMozgat',
] as const;

/** Az ütemező kiemelve, hogy a selftest zárójel nélkül, szinkronban mérhessen. */
export type Utemezo = (fn: () => void) => void;

/**
 * A SZERKEZETI AUTO-MENTÉS FÉKE, milliszekundumban.
 *
 * ⚠ Ez a szám a D2 megfordításának AZ ÁRA, tehát nem hangulat. A szerkezeti művelet a
 * tárba ír; egy fék nélküli változat minden kattintásból egy írást csinálna, és épp azt a
 * commit-zajt adná, amiért a `draft.ts` a kliens-oldali draftot választotta.
 *
 * ⚠ Miért NEM nagyobb: a szerkesztő ennyit vár, amíg a változás megjelenik az előnézetben.
 * Mérve 2026-09-25 (`studio-sebesseg-2026-09-25.md`): egy mentés 2,0–3,0 s, tehát a
 * teljes kör ~3,5–4,5 s. Egy 3 s-os fék ezt 6 s fölé vinné, és a szerkesztő újra azt
 * gondolná, hogy nem történt semmi — vagyis a MÉRT panasz jönne vissza, csak lassabban.
 */
export const SZERKEZET_MENTES_KESLELTETES = 1200;

/**
 * Késleltető ütemező: az első jelzés `ms` múlva sül el, és az ABLAKON BELÜLI többi jelzést
 * a burkoló `fuggoben`-je nyeli el — vagyis egy sorozat EGY írást ad.
 *
 * ⚠ SZÁNDÉKOSAN nem „igazi" debounce (ami minden jelzésre újraindítja az órát). Egy igazi
 * debounce FOLYAMATOS műveletsor közben SOHA nem sülne el, és a szerkesztő addig semmit
 * nem látna. Így viszont garantált, hogy `ms`-en belül van renderelés.
 */
export function keslelteto(ms: number): Utemezo {
  return (fn) => {
    setTimeout(fn, ms);
  };
}

/**
 * A tár burkolása: a hat szerkezeti művelet SIKERE után egy (tickenként EGY) értesítés,
 * a friss dokumentummal. Minden más metódus változatlanul megy át.
 */
export function vazlatErtesito(
  tar: SzerkesztoTar,
  ertesit: (lap: PageDocument) => void,
  utemez: Utemezo = queueMicrotask,
): SzerkesztoTar {
  let fuggoben = false;

  const jelez = (ok: boolean) => {
    // ⚠ Csak SIKERES művelet után. Egy elutasított (`szerkezet_zarolva`, `ismeretlen_blokk`)
    // hívás nem változtatott semmit — az újratöltés ott csak villogás volna.
    if (!ok || fuggoben) return;
    fuggoben = true;
    utemez(() => {
      fuggoben = false;
      ertesit(tar.lapMost());
    });
  };

  return {
    ...tar,
    blokkFelvesz: (tipus) => {
      const v = tar.blokkFelvesz(tipus);
      jelez(v.ok);
      return v;
    },
    blokkTorol: (blokkId) => {
      const v = tar.blokkTorol(blokkId);
      jelez(v.ok);
      return v;
    },
    // ⚠ `sarokkartya` 4.2: nem szerkezeti, és a keret a lebegő kártyát nem is rajzolja (design D5) — de a választás
    // a spec szerint a DRAFTBA kerül, és a draft-írás útja ez. Egy mentetlen választás a lap elhagyásával elveszne.
    sarokkartyaBeallit: (kartya) => {
      const v = tar.sarokkartyaBeallit(kartya);
      jelez(v.ok);
      return v;
    },
    blokkMozgat: (blokkId, irany) => {
      const v = tar.blokkMozgat(blokkId, irany);
      jelez(v.ok);
      return v;
    },
    elemFelvesz: (blokkId, ut) => {
      const v = tar.elemFelvesz(blokkId, ut);
      jelez(v.ok);
      return v;
    },
    elemTorol: (blokkId, ut, index) => {
      const v = tar.elemTorol(blokkId, ut, index);
      jelez(v.ok);
      return v;
    },
    elemMozgat: (blokkId, ut, index, irany) => {
      const v = tar.elemMozgat(blokkId, ut, index, irany);
      jelez(v.ok);
      return v;
    },
  };
}
