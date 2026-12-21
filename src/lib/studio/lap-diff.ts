/**
 * A VÁLTOZÁSLISTA — `page-draft-layer` D7. A draft és a publikált dokumentum különbsége,
 * lapra, nyelvre, blokkra és mezőre bontva: ez a Közzététel review-artefaktja.
 *
 * ⚠ TISZTA FÜGGVÉNY: a szerver számolja a Közzététel dialógusának, a selftest ugyanezt méri.
 *
 * A párosítás a STABIL AZONOSÍTÓK mentén megy, nem index szerint: a blokk `id`-ja és a
 * kulcsos tömb-elemek `key`-e (`studio-editor-fields`). Index szerinti párosítás mellett egy
 * törölt első kártya után MINDEN további kártya „megváltozottnak" látszana, a törlés pedig
 * elveszne a zajban.
 *
 * ⚠ AMIT SZÁNDÉKOSAN NEM MUTAT: a `publishAt` (az a lap-állapot tengelye, a Közzététel nem
 * viszi — D5) és a szerző-nyom (`createdBy`, `updatedBy`: minden mentés írja, tartalmi
 * változást nem jelent).
 */
import type { PageDocument } from '../blocks/block-model.ts';
import { KEY_FIELD, isValidKey } from '../blocks/item-key.ts';
import { vanCimke } from './mezo-cimkek.ts';

export type DiffSor = {
  lap: string;
  nyelv: string;
  /** A blokk `id`-ja; dokumentum-szintű mezőnél (`seo`, `header`) hiányzik. */
  blokk?: string;
  /** A mező útja a blokkon (vagy a dokumentumon) belül, pl. `items[k2].a`. */
  mezo?: string;
  fajta: 'uj-lap' | 'blokk-uj' | 'blokk-torolt' | 'sorrend' | 'elem-uj' | 'elem-torolt' | 'mezo';
  regi?: unknown;
  uj?: unknown;
  /**
   * `studio-copy-tail` 2.3 (PL-6). Absent: not a table row field. A string: the table column's header the field sits
   * under. `null`: a table row field whose header is empty or missing.
   */
  tableColumn?: string | null;
};

const NEM_MUTATOTT = new Set(['publishAt', 'createdBy', 'updatedBy', 'blocks']);

type Rekord = Record<string, unknown>;
const objektum = (v: unknown): v is Rekord => typeof v === 'object' && v !== null && !Array.isArray(v);
const kulcsa = (e: unknown): string | null => (objektum(e) && isValidKey(e[KEY_FIELD]) ? (e[KEY_FIELD] as string) : null);
const kulcsos = (t: unknown[]): boolean => t.length > 0 && t.every((e) => kulcsa(e) !== null);

/** Két érték levél-szintű különbsége, `ut` alatt. */
function mezok(regi: unknown, uj: unknown, ut: string, ki: Omit<DiffSor, 'fajta' | 'mezo'>, sorok: DiffSor[]): void {
  if (JSON.stringify(regi) === JSON.stringify(uj)) return;

  if (Array.isArray(regi) && Array.isArray(uj) && kulcsos(regi) && kulcsos(uj)) {
    const regiK = new Map(regi.map((e) => [kulcsa(e)!, e]));
    const ujK = new Map(uj.map((e) => [kulcsa(e)!, e]));
    for (const [k, e] of regiK) {
      if (!ujK.has(k)) sorok.push({ ...ki, mezo: `${ut}[${k}]`, fajta: 'elem-torolt', regi: e });
    }
    for (const [k, e] of ujK) {
      const r = regiK.get(k);
      if (r === undefined) sorok.push({ ...ki, mezo: `${ut}[${k}]`, fajta: 'elem-uj', uj: e });
      else mezok(r, e, `${ut}[${k}]`, ki, sorok);
    }
    const kozos = (t: unknown[], m: Map<string, unknown>) => t.map((e) => kulcsa(e)!).filter((k) => m.has(k));
    if (kozos(regi, ujK).join('\u0000') !== kozos(uj, regiK).join('\u0000')) {
      sorok.push({ ...ki, mezo: ut, fajta: 'sorrend', regi: kozos(regi, ujK), uj: kozos(uj, regiK) });
    }
    return;
  }

  // Kulcs NÉLKÜLI, azonos hosszú tömb (string-lista, régi dokumentum): index szerint — itt nincs
  // törlés, amit az index-párosítás elcsúsztatna. Eltérő hossznál a mező EGÉSZE a sor.
  if (Array.isArray(regi) && Array.isArray(uj) && regi.length === uj.length) {
    regi.forEach((r, i) => mezok(r, uj[i], `${ut}[${i}]`, ki, sorok));
    return;
  }

  if (objektum(regi) && objektum(uj)) {
    for (const k of new Set([...Object.keys(regi), ...Object.keys(uj)])) {
      mezok(regi[k], uj[k], ut === '' ? k : `${ut}.${k}`, ki, sorok);
    }
    return;
  }

  sorok.push({ ...ki, mezo: ut, fajta: 'mezo', regi, uj });
}

/**
 * A draft különbsége a publikálthoz képest. `published === null`: a lapnak még nincs publikált
 * változata — ezt EGY sor mondja ki, nem a teljes tartalom mezőnként.
 */
export function diffPage(published: PageDocument | null, draft: PageDocument, locale: string): DiffSor[] {
  const ki = { lap: draft.path, nyelv: locale };
  if (published === null) return [{ ...ki, fajta: 'uj-lap' }];

  const sorok: DiffSor[] = [];

  // Dokumentum-szint: `seo`, `header`, `template`, `allow` — a blokkok és a tengelyen kívüliek nélkül.
  const szuk = (d: PageDocument) =>
    Object.fromEntries(Object.entries(d).filter(([k]) => !NEM_MUTATOTT.has(k))) as Rekord;
  mezok(szuk(published), szuk(draft), '', ki, sorok);

  const regiB = new Map(published.blocks.map((b) => [b.id, b]));
  const ujB = new Map(draft.blocks.map((b) => [b.id, b]));
  for (const b of published.blocks) {
    if (!ujB.has(b.id)) sorok.push({ ...ki, blokk: b.id, fajta: 'blokk-torolt', regi: b.type });
  }
  for (const b of draft.blocks) {
    const r = regiB.get(b.id);
    if (r === undefined) {
      sorok.push({ ...ki, blokk: b.id, fajta: 'blokk-uj', uj: b.type });
      continue;
    }
    const { id: _ri, ...rTobbi } = r;
    const { id: _ui, ...uTobbi } = b;
    const from = sorok.length;
    mezok(rTobbi, uTobbi, '', { ...ki, blokk: b.id }, sorok);
    for (let i = from; i < sorok.length; i++) {
      const row = sorok[i];
      if (row.fajta !== 'mezo' || row.mezo === undefined) continue;
      const column = tableColumnLabel(b, row.mezo);
      if (column !== undefined) row.tableColumn = column;
    }
  }
  const kozos = (t: PageDocument['blocks'], m: Map<string, unknown>) => t.map((b) => b.id).filter((id) => m.has(id));
  if (kozos(published.blocks, ujB).join('\u0000') !== kozos(draft.blocks, regiB).join('\u0000')) {
    sorok.push({ ...ki, fajta: 'sorrend', mezo: 'blocks', regi: kozos(published.blocks, ujB), uj: kozos(draft.blocks, regiB) });
  }
  return sorok;
}

/** Egy érték szövegként — a sztring maga, minden más JSON. */
/** Keys of an item or block that are identifiers, not anything the person wrote: left out of the readable value. */
const ID_KEYS = new Set(['key', 'id']);

/**
 * A value as the person reads it in the publish dialog: the texts and numbers it holds, an object's joined with „ · ”,
 * a list's with „, ”. Raw JSON (`{"key":"datum","fajta":"datum",…}`) is the store's form, not the person's; identifiers
 * and flags are left out. Claude's own diff text (`diffSorSzoveg`) keeps the exact JSON.
 */
export function readableValue(v: unknown, nested = false): string {
  if (v === undefined || v === null) return '';
  // a changed flag is a field of its own and shows; inside an item it is noise
  if (typeof v === 'boolean') return nested ? '' : String(v);
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map((x) => readableValue(x, true)).filter((x) => x !== '').join(', ');
  if (typeof v === 'object') {
    return Object.entries(v as Record<string, unknown>)
      .filter(([k]) => !ID_KEYS.has(k))
      .map(([, x]) => readableValue(x, true))
      .filter((x) => x !== '')
      .join(' · ');
  }
  return '';
}

/** The pane's value text: a string as it is, anything else readable (`readableValue`). */
export const ertekSzoveg = (v: unknown): string => (v === undefined ? '' : typeof v === 'string' ? v : readableValue(v));

export type Kiemeles = {
  /** A közös eleje — `…`-tal vágva, ha hosszabb a kontextusnál. */
  elotag: string;
  /** Ami a RÉGIBEN más (törölve). */
  regi: string;
  /** Ami az ÚJBAN más (beírva). */
  uj: string;
  /** A közös vége — `…`-tal vágva. */
  utotag: string;
};

/**
 * SZÓ-SZINTŰ KIEMELÉS — mi változott egy mezőn belül, `git diff --word-diff` módjára.
 *
 * ⚠ Mérve 2026-09-25 (tulajdonosi képernyőkép): egy 80 karakterre VÁGOTT „régi → új" sorban két
 * hosszú, azonos elejű szöveg egyformának látszott — a változás a vágás MÖGÖTT volt. Ezért a közös
 * elejét és végét levágjuk (kontextust hagyva), és a KÜLÖNBSÉG maga mindig látszik, vágás nélkül.
 * A határ szóhatárra igazodik, hogy ne szó közepén kezdődjön a kiemelés.
 */
export function kiemeles(regiErtek: unknown, ujErtek: unknown, kontextus = 40): Kiemeles {
  const a = ertekSzoveg(regiErtek);
  const b = ertekSzoveg(ujErtek);
  let e = 0;
  while (e < a.length && e < b.length && a[e] === b[e]) e++;
  let v = 0;
  while (v < a.length - e && v < b.length - e && a[a.length - 1 - v] === b[b.length - 1 - v]) v++;
  // Szóhatárra: az eleje a szó ELEJÉIG hátrál, a vége a szó VÉGÉIG előre.
  while (e > 0 && !/\s/.test(a[e - 1])) e--;
  while (v > 0 && !/\s/.test(a[a.length - v])) v--;
  const kozosEleje = a.slice(0, e);
  const kozosVege = a.slice(a.length - v);
  // A kontextus vágása is szóhatáron: „…unkalap-" helyett „…ütemezés-".
  const eleje = kozosEleje.length > kontextus ? `…${kozosEleje.slice(-kontextus).replace(/^\S*\s/, '')}` : kozosEleje;
  const vege = kozosVege.length > kontextus ? `${kozosVege.slice(0, kontextus).replace(/\s\S*$/, '')} …` : kozosVege;
  return { elotag: eleje, regi: a.slice(e, a.length - v), uj: b.slice(e, b.length - v), utotag: vege };
}

/** A bare list-item address (`items[uj-elem]`, `faq.items[k2]`) is an internal key, not a place the person knows. */
const BARE_ITEM_ADDRESS = /^[\w.]+\[[^\]]+\]$/;

/** The document-level fields of a page that have their own word (`studio.actionBar.diffField.*`). */
const DOCUMENT_FIELD_KEYS: Readonly<Record<string, string>> = {
  'header.title': 'title',
  'header.lede': 'lede',
  seo: 'seo',
  'seo.title': 'seoTitle',
  'seo.description': 'seoDescription',
};

/**
 * A changed field's name in words, as a catalogue code with its values (`studio-pane-leftovers` 3.4, SM-9), or `null`
 * when the path is empty. A document field (`header.title`, `seo`) has an exact word. A field under a block
 * (`props.title`, `rows[row-1].name`, `items[k2].a`) is named by its LEAF, the item key stripped, with the block
 * editor's own label (`studio.fieldLabel.<leaf>`) where it has one: `labelKey` is that label's code, and for a list item
 * the sentence is `diffField.itemField` with the label as `{field}`. A leaf without a label is „egy mező”; the raw
 * segment is never printed.
 */
export function diffFieldWords(mezo: string): { key: string; vars: Record<string, string>; labelKey?: string } | null {
  const path = mezo.replace(/^props\./, '');
  if (path === '') return null;
  const exact = Object.hasOwn(DOCUMENT_FIELD_KEYS, mezo) ? DOCUMENT_FIELD_KEYS[mezo] : undefined;
  if (exact !== undefined) return { key: `studio.actionBar.diffField.${exact}`, vars: {} };
  const leaf = path.replace(/\[[^\]]*\]/g, '').split('.').pop() ?? '';
  if (leaf === '' || !vanCimke(leaf)) return { key: 'studio.actionBar.diffField.unknown', vars: {} };
  const labelKey = `studio.fieldLabel.${leaf}`;
  return path.includes('[')
    ? { key: 'studio.actionBar.diffField.itemField', vars: {}, labelKey }
    : { key: labelKey, vars: {} };
}

const TABLE_ROW_FIELD = /^rows\[[^\]]*\]\.(name|what)$/;

/**
 * The header of the column a `content-table` row field sits under (`studio-copy-tail` 2.3, PL-6): `name` is the first
 * column, `what` the second. `undefined` when the block is not a table or the path is no such row field; `null` when
 * that header is missing or empty (a stored block's props are not validated, so a missing or non-array `columns`
 * counts as a missing header, never a throw).
 */
export function tableColumnLabel(block: { type: string; props?: unknown }, mezo: string): string | null | undefined {
  if (block.type !== 'content-table') return undefined;
  const m = TABLE_ROW_FIELD.exec(mezo.replace(/^props\./, ''));
  if (m === null) return undefined;
  const props = block.props;
  const columns = objektum(props) ? props.columns : undefined;
  if (!Array.isArray(columns)) return null;
  const header = columns[m[1] === 'name' ? 0 : 1];
  const text = typeof header === 'string' ? header.trim() : '';
  return text === '' ? null : text;
}

/**
 * A sor HELYE emberi alakban: lap, nyelv, blokk, mező. With a translator the field is named in words
 * (`diffFieldWords`); without one it keeps the old text (`props.` stripped, a list-item address dropped).
 */
export function diffSorHely(s: DiffSor, tr?: (key: string, vars?: Record<string, string | number>) => string): string {
  const field = s.mezo?.replace(/^props\./, '');
  const mezo = field !== undefined && BARE_ITEM_ADDRESS.test(field) ? undefined : field;
  const blokk = (id: string) => tr?.('studio.actionBar.diffBlockAt', { id }) ?? `blokk „${id}"`;
  let word = mezo;
  if (tr !== undefined && s.mezo !== undefined && mezo !== undefined) {
    if (s.tableColumn !== undefined) {
      word = s.tableColumn === null
        ? tr('studio.actionBar.diffField.unknown')
        : tr('studio.actionBar.diffField.column', { column: s.tableColumn });
    } else {
      const w = diffFieldWords(s.mezo);
      if (w !== null) word = tr(w.key, w.labelKey === undefined ? w.vars : { ...w.vars, field: tr(w.labelKey) });
    }
  }
  return `/${s.lap} (${s.nyelv})${s.blokk ? ` · ${blokk(s.blokk)}` : ''}${word ? ` · ${word}` : ''}`;
}

/** Egy sor emberi mondata — a dialógus és az ajtó UGYANEZT mutatja. */
export function diffSorSzoveg(s: DiffSor): string {
  const hol = `/${s.lap} (${s.nyelv})${s.blokk ? ` · blokk „${s.blokk}"` : ''}${s.mezo ? ` · ${s.mezo}` : ''}`;
  const rov = (v: unknown) => {
    const t = typeof v === 'string' ? v : JSON.stringify(v);
    return t === undefined ? '—' : t.length > 80 ? `${t.slice(0, 77)}…` : t;
  };
  switch (s.fajta) {
    case 'uj-lap':
      return `${hol}: új lap — még nincs publikált változata`;
    case 'blokk-uj':
      return `${hol}: új blokk (${rov(s.uj)})`;
    case 'blokk-torolt':
      return `${hol}: TÖRÖLT blokk (${rov(s.regi)})`;
    case 'elem-uj':
      return `${hol}: új elem`;
    case 'elem-torolt':
      return `${hol}: TÖRÖLT elem`;
    case 'sorrend':
      return `${hol}: a sorrend változott`;
    case 'mezo': {
      // ⚠ A változás maga NEM vágható: a kiemelés a közös részt rövidíti, a különbséget nem.
      const k = kiemeles(s.regi, s.uj);
      return `${hol}: ${k.elotag}[-${k.regi}-]{+${k.uj}+}${k.utotag}`;
    }
  }
}
