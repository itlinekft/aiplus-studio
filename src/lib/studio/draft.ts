/**
 * A KLIENS-OLDALI DRAFT — `studio-ui` 4.3, 4.4, 4.5 · D6.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * MIÉRT VAN
 * ══════════════════════════════════════════════════════════════════════════
 * A szerkesztés a böngészőben él a KIMONDOTT mentésig. Ez tartja emberi szinten a
 * commit-rátát: minden billentyűleütés commitja a tartalom-tárban elviselhetetlen zajt
 * adna, és a lap történetét olvashatatlanná tenné.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ MINDEN HOZZÁFÉRÉS HIBATŰRŐ — ÉS EZ NEM ELŐVIGYÁZATOSSÁG
 * ══════════════════════════════════════════════════════════════════════════
 * A `localStorage` privát ablakban és letiltott sütiknél DOBHAT a puszta olvasásra is,
 * és üresen is visszatérhet. A felület e nélkül is renderel.
 *
 * ⚠ De a csendes elnyelés itt KEVÉS lenne: ha a draft nem őrizhető meg, a szerkesztő
 * abban a hiszemben dolgozna tovább, hogy a munkája túléli az újratöltést. Ezért a
 * modul MEGMONDJA, hogy működik-e a tárolás (`tarolasElerheto`), és a felület ezt
 * kimondja. A hibát elnyeljük, a KÖVETKEZMÉNYÉT nem.
 *
 * ⚠ A draft CSAK ezen a gépen, ebben a böngészőben létezik. Nem szinkronizál, nem
 * jut el más szerkesztőhöz, és a tár nem tud róla. A felület ezt is kimondja.
 */
import type { PageDocument } from '../blocks/block-model.ts';

/** A `localStorage` minimális felülete. INJEKTÁLT, hogy a selftest böngésző nélkül mérjen. */
export type DraftTarolo = {
  getItem: (kulcs: string) => string | null;
  setItem: (kulcs: string, ertek: string) => void;
  removeItem: (kulcs: string) => void;
};

/** A draft alakja a tárolóban. A `lap` és a `nyelv` a draft SAJÁT azonossága. */
type DraftBurok = {
  readonly alak: 1;
  readonly lap: string;
  readonly nyelv: string;
  readonly mentve: string;
  readonly dokumentum: PageDocument;
};

export const draftKulcs = (lap: string, nyelv: string): string => `itstudio.draft.${lap}.${nyelv}`;

/**
 * Működik-e egyáltalán a tárolás.
 *
 * ⚠ ÍRÁSSAL mér, nem olvasással. Privát ablakban a `localStorage` LÉTEZIK és olvasható,
 * csak az írás dob (vagy a kvóta 0) — egy olvasás-alapú próba tehát működőnek mondaná,
 * és a szerkesztő a mentetlen munkáját veszítené el emiatt.
 */
export function tarolasElerheto(tarolo: DraftTarolo | null | undefined): boolean {
  if (!tarolo) return false;
  const proba = 'itstudio.proba';
  try {
    tarolo.setItem(proba, '1');
    tarolo.removeItem(proba);
    return true;
  } catch {
    return false;
  }
}

/**
 * A draft eltétele. A visszatérés megmondja, SIKERÜLT-e — a felület ebből tudja, hogy
 * mondhatja-e a szerkesztőnek, hogy a munkája túléli az újratöltést.
 */
export function irjDraftot(
  tarolo: DraftTarolo | null | undefined,
  lap: PageDocument,
  nyelv: string,
  most: Date = new Date(),
): boolean {
  if (!tarolo) return false;
  const burok: DraftBurok = {
    alak: 1,
    lap: lap.path,
    nyelv,
    mentve: most.toISOString(),
    dokumentum: lap,
  };
  try {
    tarolo.setItem(draftKulcs(lap.path, nyelv), JSON.stringify(burok));
    return true;
  } catch {
    // Privát ablak vagy tele a kvóta. A felület e nélkül is működik — de a hívó
    // megtudja, hogy a draft nem őrizhető meg.
    return false;
  }
}

/**
 * A draft visszaolvasása.
 *
 * `null`, ha nincs, ha nem értelmezhető, vagy ha MÁS lapé. Az utolsó eset a fontos: egy
 * elrontott kulcs vagy egy régi alak nem tehet idegen tartalmat egy lapra. Az ilyen
 * draft nem hiba, csak nem használható — csendben kimarad.
 */
export function olvasDraftot(
  tarolo: DraftTarolo | null | undefined,
  lap: string,
  nyelv: string,
): { dokumentum: PageDocument; mentve: string } | null {
  if (!tarolo) return null;
  let nyers: string | null;
  try {
    nyers = tarolo.getItem(draftKulcs(lap, nyelv));
  } catch {
    return null;
  }
  if (nyers === null || nyers === '') return null;

  try {
    const burok = JSON.parse(nyers) as Partial<DraftBurok>;
    if (burok.alak !== 1) return null;
    // ⚠ A draft SAJÁT azonossága dönt, nem a kulcs. Egy kézzel átírt kulcs így sem
    // visz idegen dokumentumot a lapra.
    if (burok.lap !== lap || burok.nyelv !== nyelv) return null;
    const doc = burok.dokumentum;
    if (doc === undefined || doc === null || typeof doc !== 'object') return null;
    if (doc.path !== lap || !Array.isArray(doc.blocks)) return null;
    return { dokumentum: doc, mentve: typeof burok.mentve === 'string' ? burok.mentve : '' };
  } catch {
    return null;
  }
}

/** A draft eldobása — a KIMONDOTT mentés után, vagy ha a szerkesztő elveti. */
export function torolDraftot(tarolo: DraftTarolo | null | undefined, lap: string, nyelv: string): void {
  if (!tarolo) return;
  try {
    tarolo.removeItem(draftKulcs(lap, nyelv));
  } catch {
    /* a felület ettől még működik */
  }
}

/**
 * A draft eldobása egy SIKERES mentés után — de csak ha a helyi draft PONTOSAN azt tartja, amit elmentettünk.
 *
 * ⚠ Miért kell (mérve 2026-09-30): a szerkezeti művelet a vázlat-úton a tár `ment` hookjával ment, nem a
 * Mentés gombbal, és a helyi draftot SENKI nem dobta el. A frissítés után a mentett lap és a helyi másolat
 * formailag eltért, és a felület „mentetlen munkát" ajánlott fel, ami már a szerveren volt.
 *
 * ⚠ Miért csak egyezésre: ha a mentés alatt a szerkesztő tovább írt, a helyi draft már az ÚJABB munka —
 * azt eldobni pont azt semmisítené meg, ami még nincs elmentve.
 */
export function torolDraftotHaMentett(
  tarolo: DraftTarolo | null | undefined,
  mentett: PageDocument,
  nyelv: string,
): boolean {
  const helyi = olvasDraftot(tarolo, mentett.path, nyelv);
  if (helyi === null || JSON.stringify(helyi.dokumentum) !== JSON.stringify(mentett)) return false;
  torolDraftot(tarolo, mentett.path, nyelv);
  return true;
}

/**
 * A felület mondata a mentetlen munkáról (4.5).
 *
 * ⚠ KÉT külön mondat, mert két külön helyzet, és a szerkesztő következő lépése más.
 * A „nem őrizhető meg" NEM enyhébb változata a „csak ezen a gépen"-nek: ott az
 * újratöltés is elviszi a munkát.
 */
export function mentetlenUzenet(tarolasMukodik: boolean): string {
  return tarolasMukodik
    ? 'A mentetlen munka CSAK ezen a gépen, ebben a böngészőben létezik. A tárba a Mentés viszi.'
    : 'A böngésző nem engedi a helyi tárolást, ezért a mentetlen munka az OLDAL ÚJRATÖLTÉSÉT SEM éli túl. Ments gyakran.';
}
