/**
 * A KÉTFÁZISÚ TERV — `studio-mcp-surface` 3.1–3.6, D3.
 *
 * Minden destruktív és széles hatókörű művelet kétfázisú: terv-azonosító NÉLKÜL tervet ad
 * és semmit nem ír; a terv-azonosítóval pontosan azt alkalmazza.
 *
 * ## ⚠⚠ A TERV-AZONOSÍTÓ NEM HORDOZZA A TÁR-VERZIÓT — a referencia KÓDJÁVAL azonosan
 *
 * A referencia SPEC-SZÖVEGE (`mcp-content-editor` spec:428) azt mondja, hogy a terv-azonosító a
 * tár verzióját is hordozza; a referencia KÓDJA viszont a tár-fejet NEM hasheli (javítva
 * 2026-09-29, `batch-lifecycle-mezomutat` — ez a lap korábban a spec-szöveget vette a kód
 * helyett, és eltérést állított ott, ahol nincs). A két telepítés tehát azonos elven működik.
 * A spec-szöveg szerinti alak **livelock volna**. A tár-verzió TÁR-SZINTŰ (l. `content-store/contract.ts` D3:
 * git-backenden a branch-fej commit-oidja), tehát BÁRMELY független írás elmozdítja — egy
 * másik lap mentése, egy audit-sor, egy párhuzamosan dolgozó agent. Egy terv, ami emberi
 * megerősítésre vár, mellettük egyetlen percet sem él túl, és a hívó örökre újratervez.
 *
 * Ennek a telepítésnek az azonosítója ezért: **a terv tartalom-hashe + az ÉRINTETT dokumentumok
 * ujjlenyomata**. Pontosan a releváns változásra érzékeny: ha az érintett dokumentumok
 * változtak, a terv elavul; ha valaki MÁSIK lapot írt, nem.
 *
 * ## ⚠⚠ DE A TÁR-VERZIÓ ETTŐL MÉG KELL — csak MÁSIK MUNKÁRA
 *
 * Ez a két dolog könnyen összemosódik (a referencia spec-szövege össze is mossa, a kódja nem):
 *
 *   • A terv-AZONOSÍTÓ arra felel: *ez még mindig az, amit a hívó megerősített?*
 *     Emberi léptékű kérdés, másodpercek–percek, és a választ az ujjlenyomat adja.
 *   • A CAS-HORGONY arra felel: *mozdult-e bármi az ellenőrzés és az írás között?*
 *     Gépi léptékű kérdés, ezredmásodpercek, és a választ a tár `expectedVersion`-je adja.
 *
 * Ezért a `Terv` HORDOZZA a horgonyt (`horgony`), de az **kívül van a hashen**. A
 * végrehajtó adja tovább a `commit()`-nak `expectedVersion`-ként, az érintett utakat pedig
 * `dependentPaths`-ként. Az ujjlenyomat-ellenőrzés önmagában TOCTOU-s; a horgony zárja be.
 *
 * ## ⚠ Az `idempotentHint: false` INDOKA ITT A MIÉNK (3.5)
 *
 * A referencia spec-szövege azzal indokolja, hogy „a terv-azonosító a tár verzióját is hordozza".
 * **Nem hordozza** (sem nálunk, sem a referencia kódjában) — az annotáció értéke MÉGIS `false`, de más okból: az első
 * alkalmazás elmozdítja az érintett dokumentumok ujjlenyomatát, tehát a második, azonos
 * hívás elutasításba fut (3.6). Az érték ugyanaz, az indoklás nem — és egy átvett indoklás
 * itt hamis lenne, mert a következő olvasó rossz modellt építene rá.
 *
 * ## ⚠⚠ AMIT EZ NEM AD: EGYSZERI FELHASZNÁLÁST
 *
 * A 3.6 nem külön könyvelésből jön, hanem UGYANABBÓL az ujjlenyomatból — és épp ezért
 * megbízható: nincs „már alkalmazva" halmaz, amit egy hideg indítás elvihetne, vagy ami
 * serverlessen példányonként külön élne (ugyanaz a gyengeség, mint a `memory` ráta-féké).
 *
 * ⚠ Cserébe KIMONDOTT a határa: **ha a művelet nem mozdítja el az ujjlenyomatot, a terv
 * újra alkalmazható.** Azonos bájtok visszaírása ilyen. Ez nem elméleti — selftest méri.
 * A valódi egyszeri felhasználás OSZTOTT állapotot kívánna, ami architektúra-döntés, nem
 * implementációs részlet. Ugyanaz a kimondott eltérés-műfaj, mint az `oauth.ts` újra
 * beváltható kódja: le van írva, meg van mérve, és itt az indok.
 */
import { createHash } from 'node:crypto';

import type { ContentStore, ContentVersion } from '../content-store/contract.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import type { StudioHiba } from './api-valasz.ts';

/**
 * A HIÁNYZÓ dokumentum ujjlenyomata.
 *
 * ⚠ NEM az üres bájtsor hashe, és ez nem szőrszálhasogatás: a tár-szerződés (D2) külön
 * `put` és `delete` műveletet ad, mert „írj üres fájlt" és „töröld" két KÜLÖNBÖZŐ dolog.
 * Ha a nemlétező és az üres dokumentum ugyanazt az ujjlenyomatot kapná, egy törlést
 * követő üres-írás (és fordítva) nem avítaná el a tervet.
 *
 * A prefix önleíró, és nem ütközhet: a sha256 hex 64 karakter `[0-9a-f]`-ből.
 */
export const HIANYZO = 'nincs' as const;

/** Egy érintett dokumentum és az ujjlenyomata a terv kiadásának pillanatában. */
export type ErintettDokumentum = {
  readonly path: string;
  readonly ujjlenyomat: string;
};

/**
 * EGY TERV.
 *
 * `M` a művelet leírása — szándékosan generikus: ez a modul nem tud arról, hogy lapot,
 * cikket vagy menüt terveznek. Ugyanaz az elv, mint a tár-szerződésé (D1): útvonal és
 * bájtok, a séma-tudás a hívó oldalán marad.
 */
export type Terv<M> = {
  /** A terv-azonosító. ⚠ A művelet ÉS az ujjlenyomatok együtt — l. `tervAzonosito`. */
  readonly id: string;
  /** Mi fog történni. A hívó ezt erősíti meg, és ez BENNE van az azonosítóban. */
  readonly muvelet: M;
  /** ⚠ Rendezett és duplikátum-mentes — különben a sorrend változtatná az azonosítót. */
  readonly erintett: readonly ErintettDokumentum[];
  /**
   * A tár feje a terv KÉSZÍTÉSEKOR — CAS-horgony a végrehajtónak.
   *
   * ⚠⚠ **KÍVÜL VAN A HASHEN, SZÁNDÉKOSAN.** Bent a livelockot hozná vissza (D3). Kint
   * viszont pontosan azt a munkát végzi, amire a `commit()` való. L. a fejlécet.
   */
  readonly horgony: ContentVersion;
};

/** A kétfázisú hívás három kimenete. Diszkriminált unió: a hívó nem felejtheti el egyiket sem. */
export type KetFazisuEredmeny<M, T> =
  /** Terv-azonosító nélkül hívták: ez a TERV, és a tár változatlan (3.3). */
  | { readonly fazis: 'terv'; readonly terv: Terv<M>; readonly valasz: StudioHiba }
  /** Az azonosító nem az aktuális állapotra mutat: elutasítva, és itt az ÚJ terv (3.4, 3.6). */
  | { readonly fazis: 'elavult'; readonly ujTerv: Terv<M>; readonly valasz: StudioHiba }
  /** Az azonosító egyezett: a művelet lefutott. */
  | { readonly fazis: 'alkalmazva'; readonly terv: Terv<M>; readonly eredmeny: T };

function sha256(input: string | Uint8Array): string {
  return `sha256:${createHash('sha256').update(input).digest('hex')}`;
}

/**
 * EGY dokumentum ujjlenyomata a bájtjaiból.
 *
 * ⚠ A `null` a NEMLÉTEZŐ dokumentum — l. `HIANYZO`. A tár-szerződés kimondja, hogy a
 * `read` `null`-ja KIZÁRÓLAG ezt jelenti; minden más baj DOB, és ide nem is ér el.
 */
export function ujjlenyomat(bytes: Uint8Array | null): string {
  return bytes === null ? HIANYZO : sha256(bytes);
}

/**
 * KANONIKUS sorosítás — rendezett kulcsokkal, és minden kétes értékre DOBÁSSAL.
 *
 * ⚠⚠ Miért nem `JSON.stringify`. Egy azonosító, aminek a dolga az AZONOSSÁG, nem
 * engedheti meg, hogy két különböző művelet ugyanazt a sort adja. A `JSON.stringify`
 * pedig pontosan ezt teszi, némán:
 *
 *   • a kulcsok BESZÚRÁSI sorrendben mennek ki — `{a:1,b:2}` és `{b:2,a:1}` két külön
 *     azonosító UGYANARRA a műveletre, tehát a második alkalmazás hamisan utasítana el;
 *   • az `undefined` értékű kulcs ELTŰNIK;
 *   • a `NaN` és az `Infinity` `null`-lá válik;
 *   • egy `Map` `{}`-lé, egy `Set` szintén, egy `Date` pedig stringgé — vagyis két
 *     KÜLÖNBÖZŐ terv ugyanazt a sort adná, és az egyik azonosítója a másikra is illene.
 *
 * Ezért itt minden nem egyszerű érték DOB, és a hibaüzenet MEGNEVEZI a mező útját. A
 * fail-closed itt nem szigor, hanem a modul értelme.
 */
export function kanonikus(ertek: unknown, ut = '$', latott: Set<object> = new Set()): string {
  if (ertek === null) return 'null';

  const tipus = typeof ertek;
  if (tipus === 'boolean') return ertek ? 'true' : 'false';
  if (tipus === 'string') return JSON.stringify(ertek);
  if (tipus === 'number') {
    if (!Number.isFinite(ertek)) {
      throw new TypeError(
        `[studio/terv] the value of ${ut} is ${String(ertek)} — JSON would silently turn it into null, ` +
          'and two different plans would get the same identifier.',
      );
    }
    return JSON.stringify(ertek);
  }
  if (tipus !== 'object') {
    throw new TypeError(
      `[studio/terv] the type of ${ut} is ${tipus} — it cannot be serialized into a plan. ` +
        'Only string, number, boolean, null, array and plain objects go in.',
    );
  }

  const obj = ertek as object;
  if (latott.has(obj)) {
    throw new TypeError(`[studio/terv] ${ut} is a circular reference — not serializable.`);
  }
  latott.add(obj);

  try {
    if (Array.isArray(obj)) {
      return `[${obj.map((e, i) => kanonikus(e, `${ut}[${i}]`, latott)).join(',')}]`;
    }

    // ⚠ CSAK egyszerű objektum. Egy `Map`, `Set`, `Date` vagy osztály-példány `{}`-lé vagy
    // stringgé csúszna, és pont az azonosságot vinné el. Inkább DOB.
    const proto: unknown = Object.getPrototypeOf(obj);
    if (proto !== Object.prototype && proto !== null) {
      throw new TypeError(
        `[studio/terv] ${ut} is an instance of ${obj.constructor?.name ?? 'unknown'} — ` +
          'JSON would lose it. Turn it into a plain object before it goes into a plan.',
      );
    }

    const parok: string[] = [];
    for (const kulcs of Object.keys(obj).sort()) {
      const ertekE = (obj as Record<string, unknown>)[kulcs];
      if (ertekE === undefined) {
        throw new TypeError(
          `[studio/terv] the value of ${ut}.${kulcs} is undefined — JSON would DROP the key, ` +
            'so the field\'s presence would not show in the identifier. Leave it out, or give it null.',
        );
      }
      parok.push(`${JSON.stringify(kulcs)}:${kanonikus(ertekE, `${ut}.${kulcs}`, latott)}`);
    }
    return `{${parok.join(',')}}`;
  } finally {
    latott.delete(obj);
  }
}

/**
 * A TERV-AZONOSÍTÓ (3.1).
 *
 * ⚠⚠ MINDKÉT fél benne van, és mindkettő KÜLÖN okból:
 *
 *   • a MŰVELET — enélkül két különböző művelet, ami ugyanazokat a dokumentumokat érinti,
 *     FELCSERÉLHETŐ azonosítót kapna. Egy törlésre adott megerősítés egy átírást is
 *     alkalmazna. Ez nem elméleti kockázat, hanem a kétfázisú megerősítés kijátszása;
 *   • az UJJLENYOMATOK — ettől avul el a terv, ha közben az érintett dokumentumok mozdultak.
 *
 * ⚠ A tár-verzió NINCS benne. L. a modul fejlécét.
 */
export function tervAzonosito<M>(muvelet: M, erintett: readonly ErintettDokumentum[]): string {
  return sha256(kanonikus({ muvelet, erintett }));
}

/** Rendezett, duplikátum-mentes útlista. ⚠ A sorrend nem változtathatja az azonosítót. */
function utak(erintettUtak: readonly string[]): readonly string[] {
  return [...new Set(erintettUtak)].sort();
}

/**
 * TERVET KÉSZÍT — olvas, de nem ír.
 *
 * ⚠⚠ A HORGONY ELŐBB JÖN, MINT AZ OLVASÁSOK, és ez nem stíluskérdés. Ha a fejet az
 * olvasások UTÁN kérnénk le, és közben írás landol, a horgony FRISSEBB lenne, mint a
 * bájtok, amikből az ujjlenyomatot képeztük — a `commit()` CAS-a átmenne, miközben a
 * tervünk már elavult feltevésre épül. Így fordítva a horgony legfeljebb RÉGEBBI, tehát a
 * CAS konzervatívan bukik. A rossz irányba tévedni itt olcsó, a jó irányba drága.
 */
export async function keszitsTerv<M>(
  store: ContentStore,
  muvelet: M,
  erintettUtak: readonly string[],
): Promise<Terv<M>> {
  const rendezett = utak(erintettUtak);
  if (rendezett.length === 0) {
    // ⚠ FAIL-CLOSED. Egy üres érintett-lista tervet adna, ami SOHA nem avul el — a
    // kétfázisú megerősítés így puszta formasággá válna, és pont a destruktív műveletnél.
    throw new Error(
      '[studio/terv] the plan names not a single document as affected. ' +
        'Such a plan would never go stale, so the confirmation would protect nothing. ' +
        'Name the affected paths.',
    );
  }

  const horgony = await store.head();

  const erintett: ErintettDokumentum[] = [];
  for (const path of rendezett) {
    const doc = await store.read(path);
    erintett.push({ path, ujjlenyomat: ujjlenyomat(doc === null ? null : doc.bytes) });
  }

  return { id: tervAzonosito(muvelet, erintett), muvelet, erintett, horgony };
}

/**
 * A terv-válasz D6-alakban: `error` + `message` + `nextStep`.
 *
 * `studio-i18n-en` D3: the sentences come from the catalogue (`studio.plan.*`) in `lang`; absent, Hungarian (the AI-surface
 * language of these tool results is a declared stage-2 gap — today every caller is the agent path or the tests, both `hu`).
 */
function tervValasz<M>(terv: Terv<M>, lang?: CopyLang): StudioHiba {
  return {
    error: 'terv-megerositest-var',
    message: resolveCopy('studio.plan.needsConfirmation', { szam: terv.erintett.length }, lang),
    // ⚠ 5.4: ahol a szerver ismeri a sikerhez vezető értéket, az elutasítás VIGYE.
    nextStep: resolveCopy(
      'studio.plan.nextStepConfirm',
      { tervAzonosito: terv.id, erintett: terv.erintett.map((e) => e.path).join(', ') },
      lang,
    ),
  };
}

function elavultValasz<M>(terv: Terv<M>, kapott: string, lang?: CopyLang): StudioHiba {
  return {
    error: 'elavult-terv',
    message: resolveCopy('studio.plan.stalePlan', { kapott }, lang),
    nextStep: resolveCopy(
      'studio.plan.nextStepStale',
      { tervAzonosito: terv.id, erintett: terv.erintett.map((e) => e.path).join(', ') },
      lang,
    ),
  };
}

/**
 * A KÉTFÁZISÚ PROTOKOLL — egyetlen belépő (3.3, 3.4, 3.6).
 *
 * ⚠ A három ág UGYANABBÓL a frissen számolt tervből dolgozik, és ez szándékos: a
 * „mit írnánk" és a „szabad-e írni" kérdésre ugyanaz a számítás felel, tehát nem
 * csúszhatnak szét.
 *
 * ⚠⚠ A 3.6 (a második alkalmazás elutasít) NEM külön mechanizmus: az első alkalmazás
 * elmozdítja az ujjlenyomatot, tehát a második hívás az `elavult` ágra fut. L. a modul
 * fejlécét arról, hol van ennek a HATÁRA.
 */
export async function ketFazisu<M, T>(
  store: ContentStore,
  keres: {
    readonly muvelet: M;
    readonly erintettUtak: readonly string[];
    /** Hiányzik ⇒ TERV. Jelen van ⇒ alkalmazás, ha egyezik. */
    readonly tervAzonosito?: string;
  },
  vegrehajt: (terv: Terv<M>) => Promise<T>,
  lang?: CopyLang,
): Promise<KetFazisuEredmeny<M, T>> {
  const terv = await keszitsTerv(store, keres.muvelet, keres.erintettUtak);

  if (keres.tervAzonosito === undefined || keres.tervAzonosito === '') {
    return { fazis: 'terv', terv, valasz: tervValasz(terv, lang) };
  }

  if (keres.tervAzonosito !== terv.id) {
    return { fazis: 'elavult', ujTerv: terv, valasz: elavultValasz(terv, keres.tervAzonosito, lang) };
  }

  return { fazis: 'alkalmazva', terv, eredmeny: await vegrehajt(terv) };
}
