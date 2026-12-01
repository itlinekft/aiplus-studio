/**
 * JELSZÓ BEÁLLÍTÁSA — a TISZTA lépés — `studio-password-login` 2.4, 2.5, D6.
 *
 * A `scripts/studio-admin.mjs` hívja, a `EditorStore.mutate()` átalakító függvényeként.
 * Azért külön modul, és azért tiszta: a `mutate` ütközésnél újrafuttatja, és a selftest
 * így a SCRIPT nélkül méri a két állítást, amin a művelet értelme áll.
 *
 * ⚠⚠ NINCS HÁLÓZATI HÍVÓJA, és nem is lehet (`studio-password-login` 5.2). A jelszót
 * operátor állítja, sávon kívül. A `check:authz` méri, hogy `src/app` alól ezt a modult
 * senki nem importálja.
 */
import type { Editor } from '../types.ts';

export class JelszoAllitasError extends Error {
  constructor(message: string) {
    super(`[studio/editors] ${message}`);
    this.name = 'JelszoAllitasError';
  }
}

/** A cím egyezése — ugyanaz a normalizálás, mint a `login.ts`-ben. */
export function azonosCim(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Az új lista: a megnevezett szerkesztő új hash-sel, LÉPTETETT `tokenVersion`-nel.
 *
 * ⚠⚠ A LÉPTETÉS NEM ELHAGYHATÓ (D6). Jelszó-csere után a korábban kiadott munkamenetek nem
 * élhetnek tovább: enélkül egy ellopott süti túlélné épp azt a műveletet, amit a
 * védekezésre szántak. Ugyanabban a rekord-írásban történik, mint a hash cseréje, tehát
 * a kettő nem csúszhat szét.
 *
 * ⚠ Hiányzó szerkesztőre NEVESÍTETT hiba (2.5), nem néma „nem történt semmi". A
 * VISSZAVONT szerkesztőnek sem állítunk jelszót: a belépése úgyis bukna, és a művelet azt
 * a látszatot keltené, hogy visszakapta a hozzáférést.
 */
export function jelszotAllit(
  list: readonly Editor[],
  email: string,
  passwordHash: string,
  now: Date,
): readonly Editor[] {
  const target = list.find((e) => azonosCim(e.email, email));
  if (target === undefined) {
    throw new JelszoAllitasError(`nincs szerkesztő ezzel a címmel: ${email}`);
  }
  if (target.status === 'revoked') {
    throw new JelszoAllitasError(
      `a(z) ${target.id} szerkesztő VISSZAVONT — jelszót nem kap, mert a belépése úgyis bukna.`,
    );
  }
  return list.map((e) =>
    e.id !== target.id
      ? e
      : { ...e, passwordHash, passwordSetAt: now.toISOString(), tokenVersion: e.tokenVersion + 1 },
  );
}
