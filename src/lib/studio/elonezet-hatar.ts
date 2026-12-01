/**
 * AZ ELŐNÉZET HATÁRAI — `studio-ui` 5.1, 5.2, 5.3 · D8.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ A TÉVES, MEGNYUGTATÓ FELIRAT ROSSZABB A HIÁNYZÓNÁL
 * ══════════════════════════════════════════════════════════════════════════
 * Azt állítani, hogy „a közzétett állapotot látod", miközben a szerkesztő saját
 * mentetlen szövege ott van a képernyőn, rosszabb a felirat hiányánál: a hiányzót a
 * szerkesztő ÉSZREVESZI, a hamisat ELHISZI.
 *
 * Ezért ez a modul nem szöveget választ, hanem MEGMÉRI, mi tér el a mentett és az
 * aktuális dokumentum között, és a felület ebből mondja ki a határt. Egy állandó
 * felirat előbb-utóbb hazudik; egy mért nem tud.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ AMIT A JELENLEGI MECHANIZMUS TUD, ÉS AMIT NEM
 * ══════════════════════════════════════════════════════════════════════════
 * Az előnézet `iframe`, ami a MENTETT lapot tölti be. Mérve 2026-09-24: a `SolutionPage`
 * renderelő `Header`-t és `Footer`-t importál, és mindkettő `async` szerver-komponens —
 * a renderelő tehát kliens-fában nem futtatható, élő újrarajzolás nincs.
 *
 * Következmény: MA a mentetlen mező-érték SEM látszik az előnézetben, nem csak a
 * szerkezet-változás. A felület ezt így is mondja ki — nem azt, amit a referencia
 * mechanizmusa tudott.
 */
import type { PageDocument } from '../blocks/block-model.ts';

export type MezoElteres = {
  readonly blokkId: string;
  readonly ut: string;
};

export type ElonezetHatar = {
  /** Mentetlen mező-értékek: ugyanaz a blokk, ugyanaz az út, más érték. */
  readonly mezok: readonly MezoElteres[];
  /** Változott-e a blokk-halmaz vagy a sorrendjük. */
  readonly szerkezetValtozott: boolean;
  /** Van-e egyáltalán eltérés. */
  readonly mentetlen: boolean;
};

/** Egy blokk props-fájának string-levelei, úttal. Sorrend-független összehasonlításhoz. */
function levelek(ertek: unknown, ut: readonly (string | number)[] = []): Map<string, string> {
  const ki = new Map<string, string>();
  const bejar = (e: unknown, u: readonly (string | number)[]): void => {
    if (typeof e === 'string') {
      ki.set(u.join('/'), e);
      return;
    }
    if (Array.isArray(e)) {
      e.forEach((x, i) => bejar(x, [...u, i]));
      return;
    }
    if (e !== null && typeof e === 'object') {
      for (const [k, v] of Object.entries(e as Record<string, unknown>)) bejar(v, [...u, k]);
    }
  };
  bejar(ertek, ut);
  return ki;
}

/**
 * A két dokumentum eltérése az előnézet szempontjából.
 *
 * ⚠ A SZERKEZET és a MEZŐ külön mérés, mert a szerkesztő következő lépése más. Egy új
 * blokk mentés nélkül sehol nem látszik; egy átírt mező a mentés után azonnal. A kettő
 * összemosása („van mentetlen munkád") pont azt az információt veszi el, amiért a
 * szerkesztő az előnézetre néz.
 */
export function elonezetHatar(mentett: PageDocument, aktualis: PageDocument): ElonezetHatar {
  const mentettBlokkok = new Map(mentett.blocks.map((b) => [b.id, b]));
  const aktualisIdk = aktualis.blocks.map((b) => b.id);
  const mentettIdk = mentett.blocks.map((b) => b.id);

  // ⚠ A SORREND is szerkezet: egy lejjebb húzott blokk az előnézetben nem mozdul,
  // amíg nincs mentés — és ez ugyanúgy meglepetés, mint egy hiányzó új blokk.
  const szerkezetValtozott =
    aktualisIdk.length !== mentettIdk.length || aktualisIdk.some((id, i) => mentettIdk[i] !== id);

  const mezok: MezoElteres[] = [];
  for (const blokk of aktualis.blocks) {
    const regi = mentettBlokkok.get(blokk.id);
    if (regi === undefined) continue; // ÚJ blokk — az szerkezet, nem mező-eltérés
    const regiLevelek = levelek(regi.props);
    for (const [ut, ertek] of levelek(blokk.props)) {
      if (regiLevelek.has(ut) && regiLevelek.get(ut) !== ertek) {
        mezok.push({ blokkId: blokk.id, ut });
      }
    }
  }

  return { mezok, szerkezetValtozott, mentetlen: mezok.length > 0 || szerkezetValtozott };
}

/**
 * A felület mondatai. ⚠ Mindig a MÉRT állapotból — l. a fejlécet.
 *
 * ⚠ ÉS NEM TEREL A MENTÉSRE olyasmiért, amin a mentés nem változtat. A mentés az
 * előnézetbe viszi a munkát; azt NEM ígéri, hogy MINDEN mező meg is JELENIK ott. Egy
 * mező azért is hiányozhat az előnézetből, mert a sablon nem rendereli — azt a mentés
 * nem hozza elő, és aki oda terel, hazugsággal küldi a szerkesztőt egy körbe.
 */
export type HatarUzenetKod = 'saved' | 'unsavedFields' | 'structureChanged' | 'notRendered';

/**
 * `translate` (`studio-i18n-en`): the catalogue lookup of the caller's language, `studio.preview.limit.<kod>`; without
 * it the messages are the Hungarian sentences below, which the tests and the library callers keep.
 */
export function hatarUzenetek(hatar: ElonezetHatar, translate?: (kod: HatarUzenetKod, count?: number) => string): readonly string[] {
  const m = (kod: HatarUzenetKod, hu: string, count?: number) => translate?.(kod, count) ?? hu;
  const ki: string[] = [m('saved', 'Az előnézet a MENTETT lapot mutatja.')];
  if (hatar.mezok.length > 0) {
    ki.push(
      m('unsavedFields', `${hatar.mezok.length} mentetlen mező-érték — ezek a mentésig NEM látszanak itt.`, hatar.mezok.length),
    );
  }
  if (hatar.szerkezetValtozott) {
    ki.push(m('structureChanged', 'A blokk-szerkezet is változott (felvétel, törlés vagy sorrend) — az szintén csak mentés után látszik.'));
  }
  if (hatar.mentetlen) {
    ki.push(
      m('notRendered', 'Ha egy mező a mentés UTÁN sem jelenik meg, azon a mentés nem változtat: a sablon nem rendereli. A mező-fában akkor is szerkesztheted.'),
    );
  }
  return ki;
}
