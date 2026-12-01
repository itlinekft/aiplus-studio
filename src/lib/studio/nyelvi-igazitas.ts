/**
 * NYELVI SZERKEZET-IGAZÍTÁS — a többi nyelv dokumentuma az alapnyelvi szerkezethez.
 *
 * `studio-editor-fields` 3.1 · D7. Referencia: `a referencia `src/lib/studio/lap-iro.ts`
 * `igazitsNyelviSzerkezetet` (956) és `igazitsNyelviTomboket` (1010).
 *
 * ══════════════════════════════════════════════════════════════════════════
 * MIÉRT KELL
 * ══════════════════════════════════════════════════════════════════════════
 * A nem-alapnyelvű lapon a szerkezet ZÁRVA (D6). Ha az alapnyelvi mentés csak a saját
 * dokumentumát írná, egy `hu`-n felvett kártya az `en`-ből HIÁNYOZNA — és a fordító a zár
 * miatt a felületről nem tudná pótolni. A referencián ez MÉRT eset volt (2026-09-13): a
 * drift csendes és a felületről javíthatatlan.
 *
 * A szabály:
 *   • BLOKK — azonos `id:type` a másik nyelven → az ő props-fája marad (a fordítás nem
 *     vész el); új blokk → az alapnyelvi props üresített klónja; eltűnt → eltűnik; a
 *     sorrend az alapnyelvé.
 *   • TÖMB — a KULCSOS objektum-tömbökben azonos `key` → a másik nyelv eleme marad (és a
 *     bejárás a páron belül folytatódik); új kulcs → üresített klón; csak a másikban lévő
 *     kulcs → elmarad.
 *
 * ⚠ AMIT NEM IGAZÍT, kimondva: a string-listákat (a sorok száma fordításonként legitimen
 * eltér — ezért a zár sem vonatkozik rájuk), és a kulcs NÉLKÜLI objektum-elemeket (ott csak
 * index szerint lehetne párosítani, ami pont a hibás eset; a `check:lap-szerkezet` `H2`
 * ága pirosra vált rájuk).
 *
 * ⚠ TISZTA MODUL: a mentés (szerver), a kapu (`scripts/check-lap-szerkezet.mjs`) és a
 * selftest ugyanezt használja — egy szabály, egy hely.
 */
import type { PageDocument } from '../blocks/block-model.ts';
import { KEY_FIELD, isValidKey } from '../blocks/item-key.ts';
import { ROGZITETT_AGAK, objektum, uritSzovegeket } from './mezo-fa.ts';

type Rekord = Record<string, unknown>;

/** A blokk-szerkezet alakja: `id:type` sorrendben. */
export function blokkAlak(lap: PageDocument): string[] {
  return lap.blocks.map((b) => `${b.id}:${b.type}`);
}

/** Kulcs-hordozó tömb: legalább egy eleme objektum. */
const hordozo = (v: unknown): v is unknown[] => Array.isArray(v) && v.some(objektum);

const kulcsa = (e: unknown): string | null =>
  objektum(e) && isValidKey(e[KEY_FIELD]) ? (e[KEY_FIELD] as string) : null;

/** A blokk-szintű igazítás. Az `allow` és a `template` is az alapnyelvé. */
export function igazitBlokkokat(alap: PageDocument, masik: PageDocument): PageDocument {
  const meglevo = new Map(masik.blocks.map((b) => [`${b.id}:${b.type}`, b]));
  return {
    ...masik,
    template: alap.template,
    allow: alap.allow,
    blocks: alap.blocks.map((b) => {
      const par = meglevo.get(`${b.id}:${b.type}`);
      if (par) return par;
      return {
        id: b.id,
        type: b.type,
        ...(b.name ? { name: b.name } : {}),
        props: uritSzovegeket(b.props) as Rekord,
      };
    }),
  };
}

/** A tömb-szintű igazítás. Feltétel: a blokk-szerkezet már azonos (előbb `igazitBlokkokat`). */
export function igazitTomboket(alap: PageDocument, masik: PageDocument): PageDocument {
  const igazit = (a: unknown, c: unknown): unknown => {
    if (Array.isArray(a) && Array.isArray(c)) {
      if (!hordozo(a) && !hordozo(c)) return c;
      const celKulcs = new Map<string, unknown>();
      for (const ce of c) {
        const k = kulcsa(ce);
        if (k !== null) celKulcs.set(k, ce);
      }
      return a.map((ae) => {
        const k = kulcsa(ae);
        if (k === null) return ae;
        const par = celKulcs.get(k);
        return par === undefined ? uritSzovegeket(ae) : igazit(ae, par);
      });
    }
    if (objektum(a) && objektum(c)) {
      // ⚠ A rögzített ágat nem igazítjuk: ott a tömb pozicionális (`ROGZITETT_AGAK`).
      return Object.fromEntries(
        Object.entries(c).map(([k, v]) => [k, k in a && !ROGZITETT_AGAK.has(k) ? igazit(a[k], v) : v]),
      );
    }
    return c;
  };

  return {
    ...masik,
    blocks: masik.blocks.map((b, i) => {
      const ab = alap.blocks[i];
      if (!ab || ab.id !== b.id || ab.type !== b.type) return b;
      return { ...b, props: igazit(ab.props, b.props) as Rekord };
    }),
  };
}

/** A két szint együtt, a helyes sorrendben. */
export function igazitNyelvet(alap: PageDocument, masik: PageDocument): PageDocument {
  return igazitTomboket(alap, igazitBlokkokat(alap, masik));
}

export type SzerkezetiElteres = {
  /** `blokk` = `id:type` sorrend · `tomb` = kulcsos tömb kulcs-sorrendje. */
  szint: 'blokk' | 'tomb';
  /** `<blokkId>/<út>` a tömbig; blokk-szinten üres. */
  ut: string;
  alap: string[];
  masik: string[];
};

/**
 * A szerkezeti ELTÉRÉSEK listája — a kapu (`H1`, `H3`) és a szerveroldali zár ezt kérdezi.
 * Üres lista = azonos szerkezet.
 */
export function szerkezetiElteresek(alap: PageDocument, masik: PageDocument): SzerkezetiElteres[] {
  const ki: SzerkezetiElteres[] = [];
  const ab = blokkAlak(alap);
  const mb = blokkAlak(masik);
  if (JSON.stringify(ab) !== JSON.stringify(mb)) {
    ki.push({ szint: 'blokk', ut: '', alap: ab, masik: mb });
    return ki; // tömb-szinten csak azonos blokk-szerkezet mellett van értelme mérni
  }
  const bejar = (a: unknown, c: unknown, ut: string): void => {
    if (Array.isArray(a) && Array.isArray(c)) {
      if (hordozo(a) || hordozo(c)) {
        const ak = a.map(kulcsa).filter((k): k is string => k !== null);
        const ck = c.map(kulcsa).filter((k): k is string => k !== null);
        if (JSON.stringify(ak) !== JSON.stringify(ck)) {
          ki.push({ szint: 'tomb', ut, alap: ak, masik: ck });
          return;
        }
        const cByKey = new Map(c.map((e) => [kulcsa(e), e]));
        a.forEach((e, i) => {
          const k = kulcsa(e);
          if (k !== null) bejar(e, cByKey.get(k), `${ut}/${i}`);
        });
      }
      return;
    }
    if (objektum(a) && objektum(c)) {
      for (const [k, v] of Object.entries(a)) {
        if (k in c && !ROGZITETT_AGAK.has(k)) bejar(v, c[k], ut ? `${ut}/${k}` : k);
      }
    }
  };
  alap.blocks.forEach((b, i) => bejar(b.props, masik.blocks[i].props, b.id));
  return ki;
}
