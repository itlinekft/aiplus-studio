/**
 * A MENÜ ÍRÁSA MŰVELETLISTÁVAL — `site-structure-and-menu` 1.3.
 *
 * A referencia-Studio `menuSzerkeszt`-jének KÜLSŐ szerződése (a referencia-repó `src/lib/studio/menu-muvelet.ts`:
 * `beszur` · `atnevez` · `mozgat` · `torol`, címzés, terv-sorok, hibakódok), a helyi MAGON: a
 * műveleteket a `menu-ops.ts` hajtja végre, a mentést a `mentNavot` (a Menü panel mentő útja), a két
 * fázist a `ketFazisu`. Az ajtó `menuSzerkeszt`-je és az MCP `edit_menu` toolja EZT hívja (D5).
 *
 * ⚠ ELTÉRÉSEK A REFERENCIA-STUDIÓTÓL, szándékosan (design D2, D4):
 * - nincs `nyelvek`: itt a menü SZERKEZETE a két nyelven kötelezően azonos (`navElteres`),
 *   tehát a művelet mindig mindkét nyelvre hat — csak a FELIRAT adható nyelvenként;
 * - nincs `{ id }` címzés: itt a nav-bejegyzésnek nincs id-ja;
 * - a képesség a panelé (`content.write`), nem a referencia-Studio `content.publish`-e: ugyanaz a fal, amin a
 *   Menü panel átmegy — a gép-alanyt a terv-azonosító különbözteti meg (`mentNavot`).
 */
import type { ContentStore } from '../content-store/contract.ts';
import { isPublished, type PageDocument } from '../blocks/block-model.ts';
import { PAGES_PREFIX, documentKey } from '../blocks/document-key.ts';
import {
  KANONIKUS,
  LOCALES,
  MenuOpError,
  insertEntry,
  keyOf,
  liftChildrenAndRemove,
  moveEntry,
  navDoc,
  removeEntry,
  renameEntry,
  resolve,
  setAllLabel,
  type Locale,
  type MenuOpKod,
  type NavDocs,
  type Target,
} from '../nav/menu-ops.ts';
import { menuFor } from '../nav/nav-model.ts';
import { validateNavDocument, type NavDocument } from '../nav/nav-document.ts';
import { navDocumentKey } from '../nav/nav-read.ts';
import { NAV_SEAT_LIMIT, siteMap } from '../site-map.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { can } from './authz.ts';
import { hianyzoHorgonyok, mentNavot, type NavMentesFuggosegek } from './nav-mentes.ts';
import { ketFazisu } from './terv.ts';
import { contactEntriesOnTop } from '../oldal/kapcsolat-cel.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';

// ── A SZERZŐDÉS (a referencia-Studio alakja) ────────────────────────────────────────────────────────

/**
 * Egy menüpont címe: href (`/megoldasok`), teljes felirat-út (`Megoldások > Gyártószoftver`), vagy
 * nyelvenkénti felirat-út-térkép (`{ hu: 'Megoldások', en: 'Solutions' }`). Az `{ id }` alak a
 * referencia-Studióé — itt elutasítás, megnevezett okkal.
 */
export type MenuCel = string | { id: string } | Readonly<Record<string, string>>;

/** Egy felirat a bérlő minden nyelvére, vagy nyelvenként (`{ hu, en }`, F29: csak a bérlő nyelvei). */
export type MenuFelirat = string | Readonly<Record<string, string>>;

export type MenuMuvelet =
  | {
      fajta: 'beszur';
      /** `null` = a gyökér (a fejléc-sáv). */
      szulo: MenuCel | null;
      pozicio?: number;
      label: MenuFelirat;
      href?: string;
      planned?: boolean;
    }
  /** At least one of `label` and `allLabel`; `allLabel: null` deletes the drop-down's first row (the header uses the label). */
  | { fajta: 'atnevez'; cel: MenuCel; label?: MenuFelirat; allLabel?: MenuFelirat | null }
  | { fajta: 'mozgat'; cel: MenuCel; szulo: MenuCel | null; pozicio?: number }
  /** `liftChildren: true` moves a parent's children up into its place first; any other value keeps the bare delete (refused for a parent). */
  | { fajta: 'torol'; cel: MenuCel; liftChildren?: boolean };

export type MenuTervSor = {
  nyelv: string;
  /** A művelet sorszáma a `muveletek` listában (0-tól). */
  index: number;
  fajta: MenuMuvelet['fajta'];
  /** A feloldott menüpont teljes felirat-útja; beszúrásnál `null`. */
  cel: string | null;
  /** Beszúrásnál és mozgatásnál a szülő felirat-útja; `null` = a gyökér. */
  szulo?: string | null;
  pozicio?: number;
  regiFelirat?: string;
  ujFelirat?: string;
  href?: string;
  /** An `atnevez` row about the drop-down's first row (`allLabel`), not the label. */
  firstRow?: true;
};

export type MenuTerv = {
  nyelvek: string[];
  sorok: MenuTervSor[];
  /** ⚠ A SZERVER szövege (az ajtó szokása): VÁLTOZATLANUL kell megmutatni. */
  figyelmeztetes: string;
};

/** A referencia-Studio `MenuHibaKod`-jai (a `melyseg` a szintkorlát, `MENU_DEPTH_LIMIT`) + a helyi `nincs-lap`. */
export type MenuHibaKod = MenuOpKod | 'hianyzo-felirat';

export type MenuElutasitasKod = MenuHibaKod | 'nincs-jog' | 'elavult-terv' | 'utkozes';

export type MenuEredmeny =
  | { ok: true; fazis: 'terv'; terv: MenuTerv; tervAzonosito: string }
  | {
      ok: true;
      fazis: 'alkalmazva';
      terv: MenuTerv;
      tervAzonosito: string;
      /** `null`: nothing was written. A request that changes nothing answers this on any call, the first one too. */
      verzio: string | null;
      uzenet: string;
    }
  | {
      ok: false;
      kod: MenuElutasitasKod;
      hiba: string;
      index?: number;
      terv?: MenuTerv;
      tervAzonosito?: string;
    };

export type MenuKeres = { muveletek: readonly MenuMuvelet[]; tervAzonosito?: string };

export const MENU_FAJTAK: ReadonlySet<string> = new Set(['beszur', 'atnevez', 'mozgat', 'torol']);

// ── segédek ──────────────────────────────────────────────────────────────────────────────────

/** Whether two menus are the same to write: the one comparison of the no-op answer and of the apply step. */
const sameMenu = (a: NavDocs, b: NavDocs): boolean => JSON.stringify(a) === JSON.stringify(b);

/** One sentence of the menu's catalogue (`studio.menuPlan.*`) in `lang`. */
const m = (key: string, lang: CopyLang, vars: Record<string, string | number> = {}) =>
  resolveCopy(`studio.menuPlan.${key}`, vars, lang);
const sorszam = (index: number, lang: CopyLang) => m('nth', lang, { n: index + 1 });
const levag = (s: string) => s.replace(/^\[[^\]]+\]\s*/, '');
/** A `menu-ops` refusal in `lang`: its catalogue key when it carries one, else its own (Hungarian) text. */
const opSzoveg = (err: MenuOpError, lang: CopyLang) => (err.copy ? resolveCopy(err.copy.key, err.copy.vars, lang) : levag(err.message));
/** `<n. operation>: <reason> <the whole list was refused>`, the shape every per-operation refusal takes. */
const muveletHiba = (index: number, ok: string, lang: CopyLang) => `${sorszam(index, lang)}: ${ok} ${m('rejected', lang)}`;

type Elutasitas = Extract<MenuEredmeny, { ok: false }>;
const elut = (kod: MenuElutasitasKod, uzenet: string, extra: Partial<Elutasitas> = {}): Elutasitas => ({
  ok: false,
  kod,
  // No internal `[menu]` tag, and none carried in by a save refusal, reaches the person (`studio-copy-tail` 2.4, PL-8).
  hiba: levag(uzenet),
  ...extra,
});
const elutE = (x: unknown): x is Elutasitas => typeof x === 'object' && x !== null && (x as Elutasitas).ok === false;

/** Egy bejegyzés teljes felirat-útja egy nyelv dokumentumában (`Megoldások > ADPS`). */
function feliratUt(doc: NavDocument, key: string): string {
  const reszek: string[] = [];
  let e = doc.entries.find((x) => keyOf(x) === key);
  while (e !== undefined) {
    reszek.unshift(e.label);
    const szulo = e.parent;
    e = szulo === undefined ? undefined : doc.entries.find((x) => keyOf(x) === szulo);
  }
  return reszek.join(' > ');
}

/** A kulcsból `Target` — a `menu-ops` műveletei ezt kérik. */
const celTarget = (docs: NavDocs, key: string): Target =>
  key.startsWith('/') ? { href: key } : { labelPath: feliratUt(navDoc(docs, KANONIKUS), key).split(' > '), locale: KANONIKUS };

/** A címzés feloldása kulcsra (D2) — vagy elutasítás, kóddal. */
function feloldCel(docs: NavDocs, cel: MenuCel, index: number, lang: CopyLang): string | Elutasitas {
  try {
    if (typeof cel === 'string') {
      if (cel.startsWith('/')) return resolve(docs, { href: cel.replace(/(.)\/+$/, '$1') });
      const ut = cel.split('>').map((s) => s.trim());
      // A látott feliratot adja a szerkesztő: előbb az alapnyelv fáján, aztán a bérlő többi nyelvén (F29).
      const sorrend = [KANONIKUS, ...LOCALES.filter((l) => l !== KANONIKUS)];
      for (const [i, l] of sorrend.entries()) {
        try {
          return resolve(docs, { labelPath: ut, locale: l });
        } catch (err) {
          if (!(err instanceof MenuOpError) || err.kod !== 'nincs-cel' || i === sorrend.length - 1) throw err;
        }
      }
      throw new MenuOpError('[menu] a felirat-útvonal nem oldható fel.', 'nincs-cel', { key: 'studio.menuOps.labelPathNotFound', vars: {} });
    }
    if ('id' in cel) {
      return elut('ervenytelen-keres', muveletHiba(index, m('noId', lang), lang), { index });
    }
    const idegen = Object.keys(cel).filter((k) => !(LOCALES as readonly string[]).includes(k));
    if (idegen.length > 0) {
      return elut('ervenytelen-keres', muveletHiba(index, m('unknownTargetLocale', lang, { unknown: idegen.join(', '), allowed: LOCALES.join(', ') }), lang), { index });
    }
    const kulcsok = new Set<string>();
    for (const l of LOCALES) {
      const ut = cel[l];
      if (ut === undefined) continue;
      kulcsok.add(resolve(docs, { labelPath: ut.split('>').map((s) => s.trim()), locale: l }));
    }
    if (kulcsok.size === 0) return elut('ervenytelen-keres', muveletHiba(index, m('emptyTargetMap', lang), lang), { index });
    if (kulcsok.size > 1) {
      return elut('ketertelmu-cel', muveletHiba(index, m('targetSplit', lang, { keys: [...kulcsok].join(', ') }), lang), { index });
    }
    return [...kulcsok][0];
  } catch (err) {
    if (err instanceof MenuOpError) return elut(err.kod, muveletHiba(index, opSzoveg(err, lang), lang), { index });
    throw err;
  }
}

/** A felirat a bérlő minden nyelvére — vagy `hianyzo-felirat`. */
function feliratok(label: MenuFelirat, index: number, lang: CopyLang): Partial<Record<Locale, string>> | Elutasitas {
  if (typeof label === 'string') {
    if (label.trim() === '') return elut('hianyzo-felirat', muveletHiba(index, m('emptyLabel', lang), lang), { index });
    return Object.fromEntries(LOCALES.map((l) => [l, label]));
  }
  const idegen = Object.keys(label).filter((k) => !(LOCALES as readonly string[]).includes(k));
  if (idegen.length > 0) {
    return elut('ervenytelen-keres', muveletHiba(index, m('unknownLabelLocale', lang, { unknown: idegen.join(', '), allowed: LOCALES.join(', ') }), lang), { index });
  }
  const hiany = LOCALES.filter((l) => typeof label[l] !== 'string' || label[l].trim() === '');
  if (hiany.length > 0) {
    // ⚠ A hiányzó nyelvet NEM találjuk ki (a referencia-Studio szabálya): a menü szerkezete közös, a felirata nem.
    return elut('hianyzo-felirat', muveletHiba(index, m('missingLabels', lang, { missing: hiany.join(', ') }), lang), { index });
  }
  return Object.fromEntries(LOCALES.map((l) => [l, label[l]]));
}

/** What a plan moved up out of a deleted entry, for the plan text only (never sent to Claude in `sorok`). */
export type MenuLift = {
  /** The `torol` operation's index in the list. */
  index: number;
  kind: 'liftChildren' | 'moved';
  /** The deleted entry's own plain label, per language. */
  label: Record<Locale, string>;
  /** The children's labels per language, in their order. */
  labels: Record<Locale, string[]>;
};

/** `[{hu, en}, …]` → `{hu: […], en: […]}`. */
const perLocale = (rows: readonly Record<Locale, string>[]): Record<Locale, string[]> =>
  Object.fromEntries(LOCALES.map((l) => [l, rows.map((r) => r[l])])) as Record<Locale, string[]>;

// ── A TISZTA TERVEZŐ ─────────────────────────────────────────────────────────────────────────

/**
 * A lista alkalmazása egy MÁSOLATON, sorban. Bármely művelet hibája az egészet elveti (D5), a
 * sorszámával. A tár-lapok halmaza a `nincs-lap` szabályhoz kell (`insertEntry`, `studio-page-create` D4).
 */
export function tervezMenuMuveleteket(
  docs: NavDocs,
  muveletek: readonly MenuMuvelet[],
  tarLapok: ReadonlySet<string>,
  lang: CopyLang = 'hu',
): { ok: true; ujDocs: NavDocs; sorok: MenuTervSor[]; lifts: MenuLift[]; followingRenames: ReadonlySet<number> } | Elutasitas {
  let most = docs;
  const sorok: MenuTervSor[] = [];
  const lifts: MenuLift[] = [];
  /** The label renames, by operation index: the plan text says where the drop-down's first row follows one. */
  const renames: { index: number; key: string }[] = [];
  // Children an explicit `mozgat` put on their parent's own level, by the parent's key, with their labels read BEFORE the
  // move (a planned child's key changes with it): the `torol` of that parent names them (`childrenMovedUp`).
  const movedUp = new Map<string, Record<Locale, string>[]>();
  const labelsOf = (d: NavDocs, key: string): Record<Locale, string> =>
    Object.fromEntries(LOCALES.map((l) => [l, navDoc(d, l).entries.find((e) => keyOf(e) === key)?.label ?? navDoc(d, KANONIKUS).entries.find((e) => keyOf(e) === key)?.label ?? ''])) as Record<Locale, string>;
  for (const [index, op] of muveletek.entries()) {
    try {
      if (op.fajta === 'beszur') {
        const szulo = op.szulo === null ? undefined : feloldCel(most, op.szulo, index, lang);
        if (elutE(szulo)) return szulo;
        const labels = feliratok(op.label, index, lang);
        if (elutE(labels)) return labels;
        const href = op.href?.replace(/(.)\/+$/, '$1');
        let kov = insertEntry(most, { parent: szulo, labels, ...(href !== undefined ? { href } : {}), ...(op.planned ? { planned: true as const } : {}) }, tarLapok);
        if (op.pozicio !== undefined) {
          const kan = navDoc(kov, KANONIKUS).entries;
          const uj = href ?? keyOf(kan[kan.length - 1]);
          kov = moveEntry(kov, celTarget(kov, uj), { parent: szulo ?? null, position: op.pozicio });
        }
        for (const l of LOCALES) {
          sorok.push({
            nyelv: l,
            index,
            fajta: 'beszur',
            cel: null,
            szulo: szulo === undefined ? null : feliratUt(navDoc(kov, l), szulo),
            ...(op.pozicio !== undefined ? { pozicio: op.pozicio } : {}),
            ujFelirat: labels[l],
            ...(href !== undefined ? { href } : {}),
          });
        }
        most = kov;
      } else if (op.fajta === 'atnevez') {
        const key = feloldCel(most, op.cel, index, lang);
        if (elutE(key)) return key;
        // `label` and/or `allLabel`: an operation with neither names nothing to change.
        if (op.label === undefined && op.allLabel === undefined) {
          return elut('hianyzo-felirat', muveletHiba(index, m('emptyLabel', lang), lang), { index });
        }
        const labels = op.label === undefined ? undefined : feliratok(op.label, index, lang);
        if (labels !== undefined && elutE(labels)) return labels;
        // `null` deletes the first row in every language of the site; a string or a record follows the label's rule.
        const firstRows =
          op.allLabel === undefined
            ? undefined
            : op.allLabel === null
              ? (Object.fromEntries(LOCALES.map((l) => [l, null])) as Partial<Record<Locale, string | null>>)
              : feliratok(op.allLabel, index, lang);
        if (firstRows !== undefined && elutE(firstRows)) return firstRows;
        const renamed = labels === undefined ? most : renameEntry(most, celTarget(most, key), labels);
        const kov = firstRows === undefined ? renamed : setAllLabel(renamed, { key }, firstRows);
        if (labels !== undefined) {
          renames.push({ index, key });
          for (const l of LOCALES) {
            sorok.push({ nyelv: l, index, fajta: 'atnevez', cel: feliratUt(navDoc(most, l), key), regiFelirat: navDoc(most, l).entries.find((e) => keyOf(e) === key)?.label, ujFelirat: labels[l] });
          }
        }
        if (firstRows !== undefined) {
          for (const l of LOCALES) {
            const after = navDoc(kov, l).entries.find((e) => keyOf(e) === key);
            sorok.push({ nyelv: l, index, fajta: 'atnevez', cel: feliratUt(navDoc(renamed, l), key), ujFelirat: after === undefined ? undefined : (after.allLabel ?? after.label), firstRow: true });
          }
        }
        most = kov;
      } else if (op.fajta === 'mozgat') {
        const key = feloldCel(most, op.cel, index, lang);
        if (elutE(key)) return key;
        const szulo = op.szulo === null ? null : feloldCel(most, op.szulo, index, lang);
        if (elutE(szulo)) return szulo;
        const kan = navDoc(most, KANONIKUS).entries;
        const fromParent = kan.find((e) => keyOf(e) === key)?.parent;
        const movedLabels = labelsOf(most, key);
        const fromParentLevel = fromParent === undefined ? undefined : (kan.find((e) => keyOf(e) === fromParent)?.parent ?? null);
        const kov = moveEntry(most, celTarget(most, key), { parent: szulo, ...(op.pozicio !== undefined ? { position: op.pozicio } : {}) });
        if (fromParent !== undefined && fromParentLevel !== undefined && szulo === fromParentLevel) {
          movedUp.set(fromParent, [...(movedUp.get(fromParent) ?? []), movedLabels]);
        }
        for (const l of LOCALES) {
          sorok.push({ nyelv: l, index, fajta: 'mozgat', cel: feliratUt(navDoc(most, l), key), szulo: szulo === null ? null : feliratUt(navDoc(kov, l), szulo), ...(op.pozicio !== undefined ? { pozicio: op.pozicio } : {}) });
        }
        most = kov;
      } else if (op.fajta === 'torol') {
        const key = feloldCel(most, op.cel, index, lang);
        if (elutE(key)) return key;
        const kids =
          op.liftChildren === true
            ? navDoc(most, KANONIKUS).entries.filter((e) => e.parent === key).sort((a, b) => a.order - b.order)
            : [];
        const ownLabel = labelsOf(most, key);
        const childLabels = kids.map((c) => labelsOf(most, keyOf(c)));
        // Only a literal `true` lifts; anything else (the door runs no schema) keeps the bare delete, which refuses a parent.
        const kov = kids.length > 0 ? liftChildrenAndRemove(most, celTarget(most, key)) : removeEntry(most, celTarget(most, key));
        for (const l of LOCALES) sorok.push({ nyelv: l, index, fajta: 'torol', cel: feliratUt(navDoc(most, l), key) });
        if (kids.length > 0) {
          lifts.push({ index, kind: 'liftChildren', label: ownLabel, labels: perLocale(childLabels) });
        } else if ((movedUp.get(key)?.length ?? 0) > 0) {
          lifts.push({ index, kind: 'moved', label: ownLabel, labels: perLocale(movedUp.get(key) ?? []) });
        }
        most = kov;
      } else {
        return elut('ervenytelen-keres', muveletHiba(index, m('unknownKind', lang, { kind: JSON.stringify((op as { fajta?: unknown }).fajta) }), lang), { index });
      }
    } catch (err) {
      if (err instanceof MenuOpError) return elut(err.kod, muveletHiba(index, opSzoveg(err, lang), lang), { index });
      throw err;
    }
  }
  // Read off the finished menu: a later operation may give the entry its first child, or a text of its own.
  const { entries } = navDoc(most, KANONIKUS);
  const followingRenames = new Set(
    renames
      .filter(({ key }) => entries.some((e) => e.parent === key) && entries.find((e) => keyOf(e) === key)?.allLabel === undefined)
      .map(({ index }) => index),
  );
  return { ok: true, ujDocs: most, sorok, lifts, followingRenames };
}

// ── A TÁR-OLDAL ──────────────────────────────────────────────────────────────────────────────

const dec = new TextDecoder();

async function olvasMenut(store: ContentStore): Promise<NavDocs> {
  const egy = async (l: Locale): Promise<NavDocument> => {
    const raw = await store.read(navDocumentKey(l));
    if (raw === null) return { entries: [] };
    return validateNavDocument(JSON.parse(dec.decode(raw.bytes)), `nav.${l}.json`, { tolerant: true });
  };
  return Object.fromEntries(await Promise.all(LOCALES.map(async (l) => [l, await egy(l)] as const)));
}

async function tarLapjai(store: ContentStore): Promise<Set<string>> {
  const ki = new Set<string>();
  for (const k of await store.list(PAGES_PREFIX)) {
    const m = /^pages\/(.+)\.[a-z]{2}\.json$/.exec(k);
    if (m) ki.add(`/${m[1].replaceAll('__', '/')}`);
  }
  return ki;
}

/** A menübe kerülő, de NEM látható tár-lapok (D6) — ezek a nyilvános menüben link nélkül jelennek meg. */
async function rejtettCelok(store: ContentStore, docs: NavDocs, tarLapok: ReadonlySet<string>, most: Date): Promise<string[]> {
  const kodban = new Set(siteMap.map((n) => n.path));
  const ki: string[] = [];
  for (const e of navDoc(docs, KANONIKUS).entries) {
    if (e.href === undefined || kodban.has(e.href) || !tarLapok.has(e.href)) continue;
    const ut = e.href.slice(1);
    let latszik = false;
    for (const l of LOCALES) {
      const raw = await store.read(documentKey(ut, l));
      if (raw === null) continue;
      try {
        if (isPublished(parsePageDocument(raw.bytes), most)) latszik = true;
      } catch (err) {
        console.warn(`[menu-muvelet] WARNING: ${documentKey(ut, l)} nem olvasható: ${String(err)}`);
      }
    }
    if (!latszik) ki.push(e.href);
  }
  return ki;
}

/** A top-level label longer than this many characters is named in the plan: it may wrap the desktop header (MN-7). */
export const TOP_LABEL_WARN = 28;

/** The other languages' label line of the warning, by language. */
const FELIRAT_KULCS: Record<Locale, string> = { hu: 'labelsHu', en: 'labelsEn' };

/**
 * One lift line of the plan text. The labels follow the reader's language when the site has it; a site without that
 * language (a Hungarian-only site read in the English UI, MD-9, win-test 2026-12-21) names them in the site's canonical
 * language, the same labels the plan's operation lines use, instead of dropping the line.
 */
export function liftLine(x: MenuLift, lang: CopyLang, q: (s: string) => string = (s) => (lang === 'en' ? `"${s}"` : `„${s}"`)): string[] {
  const own = (x.labels[lang as Locale]?.length ?? 0) > 0 ? (lang as Locale) : KANONIKUS;
  const children = x.labels[own] ?? [];
  if (children.length === 0) return [];
  return [m(x.kind === 'liftChildren' ? 'childrenLifted' : 'childrenMovedUp', lang, { label: q(x.label[own] ?? ''), children: children.join(', ') })];
}

function figyelmeztetes(
  sorok: readonly MenuTervSor[],
  rejtett: readonly string[],
  ujDocs: NavDocs,
  gyokerErintett: boolean,
  lang: CopyLang,
  /** The menu before the plan: MN-7 names only the top-level labels the plan changes. */
  oldDocs: NavDocs,
  /** What the plan moved up out of a deleted entry: one line each, right under the header. */
  lifts: readonly MenuLift[],
  /** The `atnevez` operations whose parent has no first-row text of its own: its rename line says the row follows. */
  followingRenames: ReadonlySet<number>,
  /** The menu after the plan is the stored one: the whole text is the one no-change sentence. */
  changesNothing: boolean,
): string {
  if (changesNothing) return m('noChange', lang);
  const hova = (szulo: string | null | undefined) => szulo ?? m('barRoot', lang);
  // The quote marks around a label follow the reader's language (Hungarian low-high, English straight).
  const q = (x: string | null | undefined) => (lang === 'en' ? `"${x}"` : `„${x}"`);
  const leiras = sorok
    .filter((s) => s.nyelv === KANONIKUS)
    .map((s) => {
      switch (s.fajta) {
        case 'beszur':
          return `+ ${q(s.ujFelirat)}${s.href ? ` (${s.href})` : ` ${m('plannedNoLink', lang)}`} → ${hova(s.szulo)}${s.pozicio !== undefined ? m('atPosition', lang, { n: s.pozicio + 1 }) : m('atEnd', lang)}`;
        case 'atnevez':
          if (s.firstRow) return `~ ${q(s.cel)} ${m('firstRow', lang)} → ${q(s.ujFelirat)}`;
          return `~ ${q(s.cel)} → ${q(s.ujFelirat)}${followingRenames.has(s.index) ? `. ${resolveCopy('studio.menuOps.renameFirstRowFollows', {}, lang)}` : ''}`;
        case 'mozgat':
          return `↦ ${q(s.cel)} → ${hova(s.szulo)}${s.pozicio !== undefined ? m('atPosition', lang, { n: s.pozicio + 1 }) : ''}`;
        case 'torol':
          return `− ${q(s.cel)} ${m('pageKept', lang)}`;
      }
    });
  // Release-demo finding 2 (2026-12-01) and its follow-up: the header's contact button already leads to the contact page or
  // section; a top-level entry on the same target shows „Kapcsolat" twice in every tenant header that carries the
  // button. Judged on the menu AFTER the plan, so an insert, a move to the top, a rename and a duplicate the menu
  // already has are all named (the first fix looked only at an inserted exact `/kapcsolat`).
  const contactTwice = contactEntriesOnTop(navDoc(ujDocs, KANONIKUS).entries).map((e) => `${q(e.label)} (${e.href})`);
  // MN-7 (2026-12-18, win-test): a 79-character top-level label wrapped the desktop header's contact button to a second
  // row with no word in the plan. The bar's links are `text-sm whitespace-nowrap` (HeaderClient.tsx), about 7.5 px a
  // character, beside the logo and the contact button in six seats at the `lg` width; past TOP_LABEL_WARN characters one
  // label takes more than its share, so the plan names it. A warning, not a refusal: the person may still want it.
  // Only a label this plan puts on the top level (insert, rename, move up) is named, compared by entry key in every
  // language, so an old long label is not repeated on every plan.
  const longLabels = LOCALES.flatMap((l) => {
    const before = new Map(navDoc(oldDocs, l).entries.filter((e) => e.parent === undefined).map((e) => [keyOf(e), e.label]));
    return navDoc(ujDocs, l)
      .entries.filter((e) => e.parent === undefined && before.get(keyOf(e)) !== e.label && [...e.label].length > TOP_LABEL_WARN)
      .map((e) => q(e.label));
  });
  const tobbi = LOCALES.filter((l) => l !== KANONIKUS).map((l) => ({ l, f: sorok.filter((s) => s.nyelv === l && s.ujFelirat !== undefined).map((s) => q(s.ujFelirat)) }));
  const liftLines = lifts.flatMap((x) => liftLine(x, lang, q));
  return [
    m(LOCALES.length > 1 ? 'headerAllLocales' : 'headerOneLocale', lang, { count: leiras.length }),
    ...liftLines,
    ...leiras.map((l) => `  ${l}`),
    ...tobbi.filter((x) => x.f.length > 0).map((x) => m(FELIRAT_KULCS[x.l], lang, { labels: x.f.join(', ') })),
    ...(rejtett.length > 0 ? [m('hiddenPages', lang, { pages: rejtett.join(', ') })] : []),
    ...(contactTwice.length > 0 ? [m('contactTwice', lang, { entries: contactTwice.join(', ') })] : []),
    ...(longLabels.length > 0 ? [m('longTopLabel', lang, { labels: longLabels.join(', '), max: TOP_LABEL_WARN })] : []),
    ...(gyokerErintett
      ? [m('barAfter', lang, { used: menuFor(navDoc(ujDocs, KANONIKUS), 'nav').length + 1, limit: NAV_SEAT_LIMIT })]
      : []),
    m('noDraftLayer', lang),
  ].join('\n');
}

/**
 * CLAUDE'S MENU PLAN, PRE-FILLED FOR THE PERSON — `agent-view-person-steps`. The operations from the Studio link
 * (`?tab=menu&mod=agent&menuTerv=…`) planned on the live menu with the same core and warning as `edit_menu`. It writes
 * nothing: the person saves the shown menu with „Menü mentése". A bad list answers a fixed sentence (principle 6).
 */
/** A link reopened after its plan was saved — every operation is an insert whose page is already in the menu. */
function marMentve(docs: NavDocs, muveletek: readonly MenuMuvelet[]): boolean {
  const elo = new Set(navDoc(docs, KANONIKUS).entries.map((e) => e.href));
  return muveletek.every((m) => m.fajta === 'beszur' && typeof m.href === 'string' && elo.has(m.href));
}

/** The Hungarian sentence for a reopened, already saved plan (`studio.menuPlan.alreadySaved`), kept for the tests. */
export const MAR_MENTVE = resolveCopy('studio.menuPlan.alreadySaved', {}, 'hu');

export async function menuElokeszites(
  store: ContentStore,
  muveletek: readonly unknown[],
  most: Date = new Date(),
  /** The editor's Studio UI language: the pane shows every sentence of this answer. */
  lang: CopyLang = 'hu',
): Promise<{ ok: true; ujDocs: NavDocs; figyelmeztetes: string } | { ok: false; hiba: string }> {
  const ROSSZ = m('broken', lang);
  const MENTVE = m('alreadySaved', lang);
  if (muveletek.length === 0 || muveletek.some((m) => !m || typeof m !== 'object' || !MENU_FAJTAK.has(String((m as { fajta?: unknown }).fajta)))) {
    return { ok: false, hiba: ROSSZ };
  }
  let docs: NavDocs | null = null;
  try {
    docs = await olvasMenut(store);
    const tarLapok = await tarLapjai(store);
    const t = tervezMenuMuveleteket(docs, muveletek as readonly MenuMuvelet[], tarLapok, lang);
    if (!t.ok) {
      if (marMentve(docs, muveletek as readonly MenuMuvelet[])) return { ok: false, hiba: MENTVE };
      return { ok: false, hiba: m('notApplicable', lang, { reason: t.hiba }) };
    }
    const gyokerErintett = (muveletek as readonly MenuMuvelet[]).some(
      (m) => (m.fajta === 'beszur' || m.fajta === 'mozgat') && m.szulo === null,
    ) || t.sorok.some((s) => s.fajta === 'torol' && s.cel !== null && !s.cel.includes(' > '));
    return {
      ok: true,
      ujDocs: t.ujDocs,
      figyelmeztetes: figyelmeztetes(t.sorok, await rejtettCelok(store, t.ujDocs, tarLapok, most), t.ujDocs, gyokerErintett, lang, docs, t.lifts, t.followingRenames, false),
    };
  } catch (err) {
    if (docs !== null && marMentve(docs, muveletek as readonly MenuMuvelet[])) return { ok: false, hiba: MENTVE };
    console.warn(`[studio:menu-elokeszites] plan failed: ${err instanceof Error ? err.name : 'unknown'}`);
    return { ok: false, hiba: ROSSZ };
  }
}

/**
 * A KÉTFÁZISÚ MENÜ-ÍRÁS — az ajtó és az MCP közös belépője.
 *
 * ⚠ Az alkalmazás a `mentNavot`-on megy (D5): ugyanaz a validálás (két nyelv szerkezete, létező cél),
 * CAS, audit, és gép-alanynál a terv-azonosító — egy második mentő út csak elcsúszhatna a paneltől.
 */
export async function menuSzerkeszt(
  f: NavMentesFuggosegek,
  keres: MenuKeres,
  most: Date = new Date(),
  /** Every caller is the agent's (the door, the MCP, the page create): its answer speaks the AI-surface language. */
  lang: CopyLang = resultLang(aiSurfaceLanguage()),
): Promise<MenuEredmeny> {
  if (!can(f.subject, 'content.write')) {
    return elut('nincs-jog', m('needWrite', lang));
  }
  if (!Array.isArray(keres.muveletek) || keres.muveletek.length === 0) {
    return elut('ervenytelen-keres', m('badList', lang, { shape: "[{ fajta: 'beszur' | 'atnevez' | 'mozgat' | 'torol', … }]" }));
  }
  for (const [i, m] of keres.muveletek.entries()) {
    const fajta = m && typeof m === 'object' ? (m as { fajta?: unknown }).fajta : undefined;
    if (typeof fajta !== 'string' || !MENU_FAJTAK.has(fajta)) {
      return elut('ervenytelen-keres', m('badKind', lang, { n: i + 1, kind: JSON.stringify(fajta) }), { index: i });
    }
  }

  const { store } = f;
  const docs = await olvasMenut(store);
  const tarLapok = await tarLapjai(store);
  const t = tervezMenuMuveleteket(docs, keres.muveletek, tarLapok, lang);
  if (!t.ok) return t;
  // design-import-complete 3.1: a section target must name a block of its page — refused at the plan, not at the yes.
  const nincsBlokk = await hianyzoHorgonyok(store, navDoc(t.ujDocs, KANONIKUS));
  if (nincsBlokk.length > 0) {
    return elut('nincs-blokk', `${m('noSection', lang, { sections: nincsBlokk.join(', ') })} ${m('rejected', lang)}`);
  }

  const gyokerErintett = keres.muveletek.some(
    (m) => (m.fajta === 'beszur' || m.fajta === 'mozgat') && m.szulo === null,
  ) || t.sorok.some((s) => s.fajta === 'torol' && s.cel !== null && !s.cel.includes(' > '));
  // A request that changes nothing has nothing to approve: it is answered at once, whatever plan id came with it.
  const changesNothing = sameMenu(t.ujDocs, docs);
  const rejtett = changesNothing ? [] : await rejtettCelok(store, t.ujDocs, tarLapok, most);
  const terv: MenuTerv = {
    nyelvek: [...LOCALES],
    sorok: t.sorok,
    figyelmeztetes: figyelmeztetes(t.sorok, rejtett, t.ujDocs, gyokerErintett, lang, docs, t.lifts, t.followingRenames, changesNothing),
  };

  const eredmeny = await ketFazisu(
    store,
    {
      muvelet: { fajta: 'menuSzerkeszt', muveletek: keres.muveletek },
      erintettUtak: LOCALES.map((l) => navDocumentKey(l)),
      // Without an id only the plan phase runs: neither a stale nor a matching id reaches `elavult` or the write.
      tervAzonosito: changesNothing ? undefined : keres.tervAzonosito,
    },
    async (kesz) => {
      if (sameMenu(t.ujDocs, docs)) return { ok: true as const, uzenet: m('unchanged', lang), verzio: undefined, ures: true };
      return { ...(await mentNavot(f, { docs: t.ujDocs, expectedVersion: kesz.horgony, tervAzonosito: kesz.id })), ures: false };
    },
  );

  if (eredmeny.fazis === 'terv') {
    if (changesNothing) return { ok: true, fazis: 'alkalmazva', terv, tervAzonosito: eredmeny.terv.id, verzio: null, uzenet: m('noChange', lang) };
    return { ok: true, fazis: 'terv', terv, tervAzonosito: eredmeny.terv.id };
  }
  if (eredmeny.fazis === 'elavult') {
    return elut(
      'elavult-terv',
      m('stale', lang),
      { terv, tervAzonosito: eredmeny.ujTerv.id },
    );
  }
  const v = eredmeny.eredmeny;
  if (!v.ok) {
    const kod: MenuElutasitasKod = v.hiba === 'konfliktus' ? 'utkozes' : v.hiba === 'nincs_jogosultsag' ? 'nincs-jog' : 'ervenytelen-keres';
    return elut(kod, v.uzenet);
  }
  return {
    ok: true,
    fazis: 'alkalmazva',
    terv,
    tervAzonosito: eredmeny.terv.id,
    verzio: v.ures ? null : (v.verzio ?? null),
    uzenet: v.ures ? m('unchanged', lang) : m('saved', lang),
  };
}
