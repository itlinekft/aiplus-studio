// TÖMBELEM-KULCS — egy objektum-tömb elemének stabil, NYELVFÜGGETLEN azonosítója.
//
// Tézis: `openspec/changes/block-model-foundation/design.md` D5.
// Referencia: `a referencia `src/lib/studio/elem-kulcs.ts` (504 sor).
//
// ⚠ A HANDOFF EGY NEM LÉTEZŐ FÁJLRA HIVATKOZOTT. A D5 `[DEC: a referencia-implementáció
// item-key.ts]`-t írt; ilyen nevű fájl EGYIK forrás-repóban sincs. A valódi
// hivatkozás a `src/lib/studio/elem-kulcs.ts` — amit a design SAJÁT Context
// szakasza már helyesen nevez meg. Az angol név a fordítás melléktermése volt.
//
// ═════════════════════════════════════════════════════════════════════════════
// A SZABÁLY, négy lépésben
// ═════════════════════════════════════════════════════════════════════════════
// 1. FORRÁS — az elem első olyan mezője a `TITLE_FIELDS` sorrendjében, ami
//    stringet (vagy `Localized`-ot) visel, és a slugja nem üres. Ha egyik sem
//    ilyen, a generáló NEM TALÁL KI kulcsot: megáll, és felsorolja, milyen
//    mezőket LÁTOTT az elemen.
// 2. ALAK — `slugFrom`: NFD → diakritika el → kisbetű → `[^a-z0-9]+` → `-` →
//    a vezető/záró `-` le → 48 karakter → a vágás után újra a záró `-` le.
// 3. ÜTKÖZÉS — a tömbön belül `-2`, `-3`, … a tömb-beli sorrendben. A MÁR
//    meglévő kulcsok FOGLALNAK, tehát új elem sosem kapja meg egy fagyott
//    elem kulcsát.
// 4. FAGY — a generáló KIZÁRÓLAG kulcs nélküli elemre ír. A meglévő kulcsot a
//    cím változása NEM MOZDÍTJA.
//
// ═════════════════════════════════════════════════════════════════════════════
// ⚠ AMIT EZ A MODUL NEM BIZONYÍT
// ═════════════════════════════════════════════════════════════════════════════
//   · Hogy a kulcs az IDŐBEN állandó. A fagy a GENERÁLÓRA igaz. Egy KÉZI
//     JSON-szerkesztés átírhatja a `key` mezőt, és arra nincs gépi kapu.
//   · Hogy a kulcs EMBER-OLVASHATÓ. Szerződés szerint nem az: egy
//     placeholder-címből („Esettanulmány") értelmetlen, de stabil kulcs lesz.
//     A kulcs ÁTLÁTSZATLAN AZONOSÍTÓ, nem felirat. Aki feliratként olvassa,
//     rosszul fogja használni.
//   · Hogy a nyelvek közti párosítás HELYES elemet talál. A `pairByKey` a
//     KULCSOT követi, és ez pontosan azért jobb az indexnél, mert a fordító
//     felcserélhet két elemet. DE: ha egy nyelvben az elem kulcs NÉLKÜL áll,
//     a párosítás nem tud mit kezdeni vele, és a hívónak kell döntenie —
//     ez a modul NEM esik vissza némán indexre.
//   · Hogy MINDEN tömb kulcsot érdemel. A hatókört a hívó dönti el.

import type { Localized } from '@/lib/blocks/types';

/** Az elem-azonosító mezőneve a dokumentumban. */
export const KEY_FIELD = 'key';

/**
 * A slug hossz-korlátja. Az ütközés-utótag (`-2`) ezen FELÜL jön.
 *
 * 48, mert a kulcs azonosító, nem cím: hosszabb slug nem azonosít jobban, a
 * dokumentum-diffeket viszont olvashatatlanná teszi.
 */
export const KEY_MAX_LENGTH = 48;

/**
 * A cím-szerű mezők, PRIORITÁSI sorrendben.
 *
 * ⚠ EZ MÉRVE VAN, nem a referenciából másolva. A `src/data/megoldasok/*.ts` és a
 * `solutionsIndex.ts` tömb-elemeinek mezőnevei, előfordulás szerint
 * (2026-09-23):
 *
 *     q 42 · body 17 · id 17 · heading 15 · who 7 · client 6 · name 6 ·
 *     serviceName 6 · summary 6 · text 6 · title 5 · caption 5 · description 5 ·
 *     org 4 · label 3
 *
 * A sorrend ebből következik, két szabállyal:
 *
 *   · az `id` ELÖL VAN, és ez ELTÉRÉS a referenciától. Ahol az elem már visel
 *     szerzett azonosítót (a `cases` tömbök mind: 17 előfordulás), ott a slug
 *     származtatása LEBUTÍTÁS volna — a meglévő id stabilabb, mint bármi, amit
 *     egy címből fejtünk. A referencia azért nem ismeri ezt az ágat, mert ott
 *     az elemeknek nem volt id-jük.
 *   · a TÖRZS-mezők (`body`, `text`, `summary`, `description`) HÁTUL vannak,
 *     hiába gyakoriak. Egy bekezdés első 48 karakteréből képzett kulcs
 *     ránézésre működik, és az első átfogalmazásnál derül ki, hogy a kulcs egy
 *     MONDAT eleje volt — de a fagy miatt már nem mozdul. Törzsből csak akkor
 *     képzünk, ha semmi más nincs.
 */
export const TITLE_FIELDS = [
  'id',
  'q',
  'heading',
  'title',
  'who',
  'client',
  'name',
  'serviceName',
  'label',
  'caption',
  'org',
  'summary',
  'text',
  'body',
  'description',
] as const;

const LABEL = '[blocks.item-key]';

type Row = Record<string, unknown>;

/**
 * A slug-lánc. ÜRES stringet is adhat (pl. csupa írásjelből) — a hívó dönt,
 * nem ez a függvény.
 */
export function slugFrom(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, KEY_MAX_LENGTH)
    .replace(/-+$/, '');
}

/** Érvényes kulcs-e. A csak-whitespace érték HIÁNYZÓNAK számít, nem üresnek. */
export function isValidKey(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * Egy mező szöveggé oldása. A `Localized` a HU értékét adja — a kulcs
 * nyelvfüggetlen, tehát EGY nyelvből kell származnia, különben két nyelvben két
 * különböző kulcs születne ugyanarra az elemre.
 */
function textOf(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const hu = (value as Partial<Localized>).hu;
    if (typeof hu === 'string') return hu;
  }
  return undefined;
}

export type KeySource =
  | { ok: true; field: string; slug: string }
  | { ok: false; seenFields: string[] };

/**
 * Az elem kulcs-FORRÁSA — melyik mezőből, és milyen slug.
 *
 * Nem dob: a „nem találtam" a visszatérési érték egyik ága, mert a hívó
 * (migráció vs. új elem felvétele) másként kezeli.
 */
export function keySource(
  row: Row,
  order: readonly string[] = TITLE_FIELDS,
): KeySource {
  for (const field of order) {
    const text = textOf(row[field]);
    if (text === undefined) continue;
    const slug = slugFrom(text);
    if (slug) return { ok: true, field, slug };
  }
  return { ok: false, seenFields: Object.keys(row) };
}

/** Ütközés-kerülés: az `base`, vagy az első szabad `base-2`, `base-3`, … */
export function freeKey(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

export type KeyedRow = Row & { key: string };

/**
 * Egy tömb kulcsozása. A MEGLÉVŐ kulcsokat nem bántja (FAGY), a hiányzókat
 * pótolja, az ütközéseket feloldja.
 *
 * ⚠ DOB, ha egy kulcs nélküli elemhez nem talál forrást. Nem talál ki kulcsot,
 * és nem esik vissza az indexre: az index-alapú kulcs (`item-3`) az első
 * átrendezésnél NÉMÁN másik elemre mutatna — vagyis pontosan azt a hibát adná,
 * ami ellen ez a modul készült.
 */
export function keyArray(rows: readonly Row[], where = 'array'): KeyedRow[] {
  const taken = new Set<string>();
  for (const row of rows) {
    const existing = row[KEY_FIELD];
    if (isValidKey(existing)) taken.add(existing);
  }

  return rows.map((row, index) => {
    const existing = row[KEY_FIELD];
    if (isValidKey(existing)) return { ...row, key: existing };

    const source = keySource(row);
    if (!source.ok) {
      throw new Error(
        `${LABEL} Nem találtam kulcs-FORRÁST: ${where}[${index}]. ` +
          `A látott mezők: [${source.seenFields.join(', ')}]. ` +
          `A keresett cím-mezők, sorrendben: [${TITLE_FIELDS.join(', ')}]. ` +
          `Adj az elemnek "${KEY_FIELD}" mezőt kézzel, vagy egy cím-szerű mezőt — ` +
          `indexből NEM képezünk kulcsot (az átrendezéskor némán elcsúszna).`,
      );
    }
    const key = freeKey(source.slug, taken);
    taken.add(key);
    return { ...row, key };
  });
}

/**
 * Két nyelv tömbjeinek párosítása KULCS szerint (nem index szerint).
 *
 * A `missing` ág az, ami miatt ez a függvény létezik: ha a célnyelvben nincs
 * meg egy kulcs, azt KI KELL MONDANI. A néma index-visszaesés adná azt a hibát,
 * amit a D5 korlátai közt kimondtunk — felcserélt fordítás, egyező hosszak, rossz párosítás.
 */
export function pairByKey(
  base: readonly KeyedRow[],
  target: readonly KeyedRow[],
): { pairs: { key: string; base: KeyedRow; target: KeyedRow }[]; missing: string[]; extra: string[] } {
  const byKey = new Map(target.map((r) => [r.key, r]));
  const pairs: { key: string; base: KeyedRow; target: KeyedRow }[] = [];
  const missing: string[] = [];

  for (const row of base) {
    const match = byKey.get(row.key);
    if (!match) {
      missing.push(row.key);
      continue;
    }
    pairs.push({ key: row.key, base: row, target: match });
    byKey.delete(row.key);
  }
  return { pairs, missing, extra: [...byKey.keys()] };
}

/** A hibaüzenetek közös előtagja — a selftest ebből ismeri fel a saját ágait. */
export const ERROR_LABEL = LABEL;
