import { NAV_SEAT_LIMIT, siteMap } from '../site-map.ts';
import { defaultLocale, locales } from '../../tenant/nyelvek.ts';
import { MENU_DEPTH_LIMIT, horgonyBontas, menuFor, validateNavDocument, type NavDocument, type NavEntry } from './nav-model.ts';
import { PUBLIC_CODE_ROUTES } from './public-code-routes.ts';

// MENÜ-MŰVELETEK — `menu-and-page-lifecycle` 2. csoport.
//
// ─────────────────────────────────────────────────────────────────────────────
// ⚠⚠ AMIT EZ A MODUL SOHA NEM CSINÁL: LAPOT NEM TÖRÖL
// ─────────────────────────────────────────────────────────────────────────────
// Egy menüpont törlése KIZÁRÓLAG a nav-dokumentumot érinti (D3). Ez a modul nem
// ismeri a `content/pages/` könyvtárat, nem importál a `blocks/`-ból, és nem ír
// fájlt — tiszta függvények, dokumentum be, dokumentum ki.
//
// Miért így: ha egy gesztus a menüpontot ÉS a lapot is törölné, a visszavonhatóság
// a szigorúbbhoz igazodna, és a szerkesztő nem merné átrendezni a menüt. A
// menü-átrendezésnek olcsónak kell lennie.
//
// ─────────────────────────────────────────────────────────────────────────────
// ⚠ MINDEN MŰVELET MINDEN NYELVRE EGYSZERRE MEGY
// ─────────────────────────────────────────────────────────────────────────────
// A dokumentum nyelvenként külön fájl (a nyelv a fájlnévben áll). Ebből következik,
// hogy a SZERKEZET elcsúszhat a nyelvek között — egy menüpont megvan `hu`-ban és
// hiányzik `en`-ből. A lap-dokumentumoknál ugyanez a kockázat, és ott is
// paritás-kapu válaszol rá. Itt a válasz az, hogy a művelet nem tud EGY nyelvet
// módosítani: a `NavDocs` a bérlő minden nyelvét viszi, és minden művelet mindet írja.
// A FELIRAT nyelvenként más — a szerkezet nem lehet az.
//
// ⚠ A NYELVEK A BÉRLŐÉI (`src/tenant/nyelvek.ts`, a `tenant:init` rendereli), nem beégetett `hu` + `en`
// (F29, 2026-10-24): egy csak magyar bérlő tárában nincs `nav.en.json`, és a Studio kezdőlapja a
// hiányzó angol menün dobott. A szerkezetet a bérlő alapnyelvén mérjük (`KANONIKUS`).

/** A támogatott nyelvek; a bérlőé ennek részhalmaza. */
export type Locale = 'hu' | 'en';
export const LOCALES: readonly Locale[] = locales;
export const KANONIKUS: Locale = defaultLocale;

export type NavDocs = Partial<Record<Locale, NavDocument>>;

/** Egy nyelv dokumentuma; a bérlő nyelvén a hiány hiba, nem üres menü (l. `nav-read.ts`). */
export function navDoc(docs: NavDocs, loc: Locale): NavDocument {
  const d = docs[loc];
  if (d === undefined) throw new MenuOpError(`[menu] nincs ${loc} nyelvű menü-dokumentum.`, 'ervenytelen-keres', copy('noDocument', { locale: loc }));
  return d;
}

/**
 * Egy menüpont AZONOSÍTÓJA a nyelvek között.
 *
 * A `href` a természetes kulcs. A tervezett menüpontnak viszont NINCS href-je (D2),
 * ezért annak a szülő + a sorszám adja az identitást. Ugyanez a kulcs-alak méri a
 * nyelvi paritást a `nav-document.test.ts`-ben — szándékosan ugyanaz.
 */
export const keyOf = (e: NavEntry): string =>
  e.href ?? `planned:${e.parent ?? ''}#${e.order}`;

/** Ahogyan a hívó megcímez egy menüpontot (2.1). */
export type Target =
  /** Útvonal szerint — a gépi út, egyértelmű. */
  | { href: string }
  /** Teljes felirat-útvonal EGY nyelven: ['Megoldások', 'Gyártó- és ipari szoftver']. */
  | { labelPath: string[]; locale: Locale }
  /** Nyelvenkénti felirat-térkép: { hu: 'Megoldások', en: 'Solutions' }. */
  | { labels: Partial<Record<Locale, string>> }
  /** The entry's own key (`keyOf`): exact even for a planned entry, whose label may repeat. */
  | { key: string };

/**
 * A menü-művelet hibakódja — `site-structure-and-menu` D3. A referencia-Studio `MenuHibaKod`-jai (a
 * `menuSzerkeszt` szerződése), plusz két helyi szabály: `sav-plafon` (a fejléc-sáv ülésszáma,
 * brief §13.2) és `nincs-lap` (a menü nem hirdethet nem létező lapot).
 */
export type MenuOpKod =
  | 'ervenytelen-keres'
  | 'nincs-cel'
  | 'ketertelmu-cel'
  | 'gyerekes-torles'
  | 'ciklus'
  | 'melyseg'
  | 'sav-plafon'
  | 'nincs-lap'
  | 'nincs-blokk'
  // The Menü tab's level moves and the first-row field (`studio-ui-gaps` D6–D8).
  | 'no-entry-above'
  | 'planned-parent'
  | 'no-children';

export type MenuOpCopy = { readonly key: string; readonly vars: Readonly<Record<string, string | number>> };

const copy = (key: string, vars: Record<string, string | number> = {}): MenuOpCopy => ({ key: `studio.menuOps.${key}`, vars });

/**
 * The structural write-path check (labels, hrefs, parents exist). Depth and cycles are NOT checked on the whole document:
 * each writer checks only the entry it writes (and the subtree it carries), so a menu stored deeper or cyclic earlier
 * stays editable for unrelated changes (menu-third-level 6.2).
 */
function validateWritten(doc: unknown, where: string): NavDocument {
  return validateNavDocument(doc, where, { tolerant: true });
}

/** A parent with no children yet and no `allLabel` gets its own label as the drop-down's first row (6.3). */
function seedAllLabel(doc: NavDocument, parentKey: string): void {
  const parent = entryByKey(doc, parentKey);
  if (parent === undefined || parent.allLabel !== undefined) return;
  if (childrenOf(doc, parentKey).length > 0) return;
  parent.allLabel = parent.label;
}

export class MenuOpError extends Error {
  /** ⚠ KÜLÖN mező, nem parameter property: a `--experimental-strip-types` azt nem ismeri (l. `authz.ts`). */
  readonly kod: MenuOpKod;
  /**
   * The same sentence as a catalogue key (`studio.menuOps.*`) and its values, so the pane (`t()`) and the server
   * (`resolveCopy`) show it in the reader's language; `message` stays the Hungarian text for logs and older callers.
   */
  readonly copy?: MenuOpCopy;

  constructor(message: string, kod: MenuOpKod = 'ervenytelen-keres', copy?: MenuOpCopy) {
    super(message);
    this.kod = kod;
    if (copy !== undefined) this.copy = copy;
  }
}

const byOrder = (a: NavEntry, b: NavEntry) => a.order - b.order;
const childrenOf = (doc: NavDocument, key: string) =>
  doc.entries.filter((e) => e.parent === key).sort(byOrder);

/** A felirat-útvonal feloldása EGY nyelven; a jelölteket is visszaadja. */
function matchByLabelPath(doc: NavDocument, path: string[]): NavEntry[] {
  if (path.length === 0) return [];
  let level = doc.entries.filter((e) => e.parent === undefined);
  let matches: NavEntry[] = [];

  for (const [depth, label] of path.entries()) {
    matches = level.filter((e) => e.label === label);
    if (matches.length !== 1) {
      // A 2.2 miatt a kétértelműséget a hívó látja — itt csak visszaadjuk, amink van.
      return depth === path.length - 1 ? matches : [];
    }
    level = childrenOf(doc, keyOf(matches[0]));
  }
  return matches;
}

/**
 * Feloldás (2.1) — és HIBA, ha kétértelmű (2.2).
 *
 * ⚠ A KÉTÉRTELMŰSÉGNEK MA NINCS ÉLŐ PÉLDÁNYA, és ez mérve van: 0 duplikált magyar
 * felirat a 21 menüpont között. Ezért a szabálynak nincs „természetes" tesztesete —
 * a selftestnek KONSTRUÁLNIA kell egyet. Ez nem a szabály feleslegességét jelenti,
 * hanem azt, hogy a mai állapot véletlenül jó: két „Áttekintés" feliratú menüpont
 * bármikor születhet, és akkor a tippelés némán rossz menüpontot mozdítana el.
 */
export function resolve(docs: NavDocs, target: Target): string {
  if ('key' in target) {
    if (!navDoc(docs, KANONIKUS).entries.some((e) => keyOf(e) === target.key)) {
      throw new MenuOpError(`[menu] nincs ilyen menüpont: ${target.key}`, 'nincs-cel', copy('noEntry', { href: target.key }));
    }
    return target.key;
  }
  if ('href' in target) {
    const hit = navDoc(docs, KANONIKUS).entries.find((e) => e.href === target.href);
    if (!hit) throw new MenuOpError(`[menu] nincs ilyen menüpont: ${target.href}`, 'nincs-cel', copy('noEntry', { href: target.href }));
    return keyOf(hit);
  }

  if ('labelPath' in target) {
    const doc = navDoc(docs, target.locale);
    const hits = matchByLabelPath(doc, target.labelPath);
    if (hits.length === 0) {
      throw new MenuOpError(
        `[menu] a felirat-útvonal nem oldható fel (${target.locale}): ` +
          target.labelPath.join(' › '), 'nincs-cel',
        copy('labelPathUnresolved', { locale: target.locale, path: target.labelPath.join(' › ') }),
      );
    }
    if (hits.length > 1) {
      throw new MenuOpError(
        `[menu] KÉTÉRTELMŰ célzás (${target.locale}): „${target.labelPath.join(' › ')}" ` +
          `${hits.length} menüpontra illeszkedik — ${hits.map((h) => keyOf(h)).join(' és ')}. ` +
          `Adj meg href-et, vagy pontosítsd a felirat-útvonalat.`, 'ketertelmu-cel',
        copy('labelPathAmbiguous', {
          locale: target.locale,
          path: target.labelPath.join(' › '),
          count: hits.length,
          keys: hits.map((h) => keyOf(h)).join(', '),
        }),
      );
    }
    return keyOf(hits[0]);
  }

  // Nyelvenkénti felirat-térkép: minden megadott nyelvnek UGYANARRA kell mutatnia.
  const keysPerLocale = new Map<Locale, string[]>();
  for (const loc of LOCALES) {
    const wanted = target.labels[loc];
    if (wanted === undefined) continue;
    const hits = navDoc(docs, loc).entries.filter((e) => e.label === wanted);
    if (hits.length > 1) {
      throw new MenuOpError(
        `[menu] KÉTÉRTELMŰ célzás (${loc}): „${wanted}" ${hits.length} menüpontra illeszkedik — ` +
          `${hits.map((h) => keyOf(h)).join(' és ')}. Adj meg href-et.`, 'ketertelmu-cel',
        copy('labelAmbiguous', { locale: loc, label: wanted, count: hits.length, keys: hits.map((h) => keyOf(h)).join(', ') }),
      );
    }
    keysPerLocale.set(loc, hits.map(keyOf));
  }
  const found = [...keysPerLocale.values()].filter((v) => v.length === 1).map((v) => v[0]);
  if (found.length === 0) throw new MenuOpError('[menu] a felirat-térkép nem oldható fel.', 'nincs-cel', copy('labelMapUnresolved'));

  const distinct = [...new Set(found)];
  if (distinct.length > 1) {
    throw new MenuOpError(
      `[menu] a felirat-térkép nyelvei KÜLÖNBÖZŐ menüpontra mutatnak: ${distinct.join(' és ')}.`, 'ketertelmu-cel',
      copy('labelMapSplit', { keys: distinct.join(', ') }),
    );
  }
  return distinct[0];
}

/** Egy entry a kulcsa alapján, egy nyelvben. */
const entryByKey = (doc: NavDocument, key: string): NavEntry | undefined =>
  doc.entries.find((e) => keyOf(e) === key);

const clone = (docs: NavDocs): NavDocs =>
  Object.fromEntries(LOCALES.map((l) => [l, { entries: navDoc(docs, l).entries.map((e) => ({ ...e })) }]));

/** Testvérek újraszámozása 1..n-ig, a jelenlegi sorrend megtartásával. */
function renumber(doc: NavDocument, parent: string | undefined): void {
  doc.entries
    .filter((e) => e.parent === parent)
    .sort(byOrder)
    .forEach((e, i) => {
      e.order = i + 1;
    });
}

/** The level of an entry: 1 for a top entry, 2 for its child, 3 for a grandchild. */
function levelOf(doc: NavDocument, key: string): number {
  let level = 1;
  const seen = new Set<string>();
  for (let cur = entryByKey(doc, key); cur?.parent !== undefined && !seen.has(cur.parent); cur = entryByKey(doc, cur.parent)) {
    seen.add(cur.parent);
    level += 1;
  }
  return level;
}

/** How many levels lie below an entry: 0 for a leaf. Bounded, so an unvalidated cyclic document cannot loop it. */
function heightBelow(doc: NavDocument, key: string, guard = MENU_DEPTH_LIMIT + 1): number {
  if (guard <= 0) return 0;
  const kids = childrenOf(doc, key);
  return kids.length === 0 ? 0 : 1 + Math.max(...kids.map((k) => heightBelow(doc, keyOf(k), guard - 1)));
}

/** Whether `key` is `ancestor` or sits anywhere below it. */
function isSelfOrBelow(doc: NavDocument, key: string, ancestor: string): boolean {
  const seen = new Set<string>();
  for (let cur: string | undefined = key; cur !== undefined && !seen.has(cur); cur = entryByKey(doc, cur)?.parent) {
    if (cur === ancestor) return true;
    seen.add(cur);
  }
  return false;
}

/**
 * A fejléc-sáv jelenlegi ülésszáma + a Kapcsolat horgony.
 *
 * ⚠ A PLAFON A `siteMap.ts`-ből jön (`NAV_SEAT_LIMIT`), NEM egy itteni számból (2.5).
 * Ugyanazt olvassa a `check:sitemap` R7 — különben a szerkesztő beszúrhatna valamit,
 * amit a build utána visszadob.
 */
function seatsUsed(doc: NavDocument): number {
  return menuFor(doc, 'nav').length + 1;
}

/**
 * The seat limit as the refusal sentences say it. `limit` is the bar's seat count; one seat is the contact anchor's
 * (`seatsUsed`), so the person can place `entries` menu entries in the top row, and the sentence names that number.
 */
const seatVars = (): { limit: number; entries: number } => ({ limit: NAV_SEAT_LIMIT, entries: NAV_SEAT_LIMIT - 1 });

export type InsertSpec = {
  /** A szülő kulcsa; `undefined` = legfelső szint. */
  parent?: string;
  /** A bérlő minden nyelvén kell (`LOCALES`); más nyelvű felirat nem kerül sehova. */
  labels: Partial<Record<Locale, string>>;
  /** Meglévő laphoz kötve. Tervezett menüpontnál hagyd el. */
  href?: string;
  planned?: true;
};

/**
 * Beszúrás — a testvérek végére (2.3).
 *
 * `tarLapok`: a tárban létező lapok útjai (`/megoldasok/x`) — `studio-page-create` D4. A lap-
 * táblán kívül ezekre is mutathat menüpont; a nem létező útra továbbra is hiba.
 */
export function insertEntry(docs: NavDocs, spec: InsertSpec, tarLapok: ReadonlySet<string> = new Set()): NavDocs {
  if (spec.planned && spec.href !== undefined) {
    throw new MenuOpError('[menu] tervezett menüpontnak nem lehet href-je (D2).', 'ervenytelen-keres', copy('plannedWithHref'));
  }
  if (!spec.planned && spec.href === undefined) {
    throw new MenuOpError('[menu] nem tervezett menüpontnak KELL href.', 'ervenytelen-keres', copy('linkNeedsHref'));
  }
  // design-import-complete 3.1: a section target (`/<path>#<block>`) is checked on its page here; the block itself at
  // the plan and the save (`hianyzoHorgonyok`), where the store is at hand.
  const lapUt = spec.href === undefined ? undefined : horgonyBontas(spec.href).ut;
  if (lapUt !== undefined && !siteMap.some((n) => n.path === lapUt) && !tarLapok.has(lapUt) && !PUBLIC_CODE_ROUTES.has(lapUt)) {
    // R1/R2 párja: a menü nem hirdethet nem létező lapot.
    throw new MenuOpError(
      `[menu] a(z) ${spec.href} sem a lap-táblában, sem a tárban nem lap — a menü nem hirdethet nem létező lapot.`, 'nincs-lap',
      copy('notAPage', { href: spec.href ?? '' }),
    );
  }

  const next = clone(docs);
  for (const loc of LOCALES) {
    const doc = navDoc(next, loc);
    const label = spec.labels[loc];
    if (label === undefined) throw new MenuOpError(`[menu] hiányzik a(z) ${loc} felirat.`, 'ervenytelen-keres', copy('missingLabel', { locale: loc }));
    if (spec.parent !== undefined && entryByKey(doc, spec.parent) === undefined) {
      throw new MenuOpError(`[menu] nincs ilyen szülő: ${spec.parent}`, 'nincs-cel', copy('noParent', { parent: spec.parent }));
    }
    // The menu has at most `MENU_DEPTH_LIMIT` levels: a new entry goes one level below its parent.
    if (spec.parent !== undefined && levelOf(doc, spec.parent) + 1 > MENU_DEPTH_LIMIT) {
      throw new MenuOpError(
        `[menu] '${spec.labels[KANONIKUS] ?? label}' would be at a fourth level; the menu has at most ${MENU_DEPTH_LIMIT} levels.`,
        'melyseg',
        copy('tooDeep', { label: spec.labels[KANONIKUS] ?? label, limit: MENU_DEPTH_LIMIT }),
      );
    }
    if (spec.parent !== undefined) seedAllLabel(doc, spec.parent);
    const siblings = doc.entries.filter((e) => e.parent === spec.parent);
    doc.entries.push({
      ...(spec.href !== undefined ? { href: spec.href } : {}),
      label,
      ...(spec.parent !== undefined ? { parent: spec.parent } : {}),
      order: siblings.length + 1,
      ...(spec.planned ? { planned: true as const } : {}),
    });
    renumber(doc, spec.parent);
    validateWritten(doc, `insert/${loc}`);
  }

  // A plafont a beszúrás UTÁN mérjük, és csak a legfelső szintre: a lenyíló nem ül a sávban.
  if (spec.parent === undefined && seatsUsed(navDoc(next, KANONIKUS)) > NAV_SEAT_LIMIT) {
    throw new MenuOpError(
      `[menu] a sáv tele van: ${seatsUsed(navDoc(next, KANONIKUS))} ülés a ${NAV_SEAT_LIMIT}-os plafonnál.`, 'sav-plafon',
      copy('barFull', { used: seatsUsed(navDoc(next, KANONIKUS)), ...seatVars() }),
    );
  }
  return next;
}

/** Átnevezés — nyelvenként, a szerkezet érintetlenül (2.3). */
export function renameEntry(
  docs: NavDocs,
  target: Target,
  labels: Partial<Record<Locale, string>>,
): NavDocs {
  const key = resolve(docs, target);
  const next = clone(docs);
  for (const loc of LOCALES) {
    const label = labels[loc];
    if (label === undefined) continue;
    const entry = entryByKey(navDoc(next, loc), key);
    if (!entry) throw entryMissing(docs, key, loc);
    entry.label = label;
    validateWritten(navDoc(next, loc), `rename/${loc}`);
  }
  return next;
}

/** Mozgatás: új szülő és/vagy új pozíció (2.3). The seat limit is always checked here. */
export function moveEntry(
  docs: NavDocs,
  target: Target,
  to: { parent?: string | null; position?: number },
): NavDocs {
  return moveEntryCore(docs, target, to, { checkSeats: true });
}

/**
 * The body of `moveEntry`. `checkSeats: false` is for a caller that checks the top-level count itself on its own final
 * state (`liftChildrenAndRemove`); the public `moveEntry` never passes it.
 */
function moveEntryCore(
  docs: NavDocs,
  target: Target,
  to: { parent?: string | null; position?: number },
  opts: { checkSeats: boolean },
): NavDocs {
  const key = resolve(docs, target);
  const next = clone(docs);

  for (const loc of LOCALES) {
    const doc = navDoc(next, loc);
    const entry = entryByKey(doc, key);
    if (!entry) throw entryMissing(docs, key, loc);

    const oldParent = entry.parent;
    if (to.parent !== undefined) {
      if (to.parent === key) throw new MenuOpError('[menu] egy menüpont nem lehet a saját szülője.', 'ciklus', copy('ownParent'));
      const newParent = to.parent === null ? undefined : to.parent;
      if (newParent !== undefined && entryByKey(doc, newParent) === undefined) {
        throw new MenuOpError(`[menu] nincs ilyen szülő: ${newParent}`, 'nincs-cel', copy('noParent', { parent: newParent }));
      }
      if (newParent !== undefined) {
        const name = entryByKey(navDoc(next, KANONIKUS), key)?.label ?? entry.label;
        // The stored document already has this entry under its own descendant: the levels cannot be measured.
        if (entry.parent !== undefined && isSelfOrBelow(doc, entry.parent, key)) {
          throw new MenuOpError(
            `[menu] '${name}' sits under its own child in the stored menu.`, 'melyseg',
            copy('savedTooDeep', { label: name, limit: MENU_DEPTH_LIMIT }),
          );
        }
        // Under itself or under its own descendant would cut the entry and its subtree loose from the menu.
        if (isSelfOrBelow(doc, newParent, key)) {
          throw new MenuOpError(`[menu] '${name}' cannot be moved under its own descendant.`, 'ciklus', copy('underDescendant', { label: name }));
        }
        // The entry's whole subtree moves with it, so its depth below counts as well.
        if (levelOf(doc, newParent) + 1 + heightBelow(doc, key) > MENU_DEPTH_LIMIT) {
          throw new MenuOpError(
            `[menu] '${name}' would reach a fourth level; the menu has at most ${MENU_DEPTH_LIMIT} levels.`,
            'melyseg',
            copy('tooDeep', { label: name, limit: MENU_DEPTH_LIMIT }),
          );
        }
        seedAllLabel(doc, newParent);
        entry.parent = newParent;
      } else delete entry.parent;
    }

    const siblings = doc.entries.filter((e) => e.parent === entry.parent && e !== entry).sort(byOrder);
    const at = to.position === undefined ? siblings.length : Math.max(0, Math.min(to.position, siblings.length));
    siblings.splice(at, 0, entry);
    siblings.forEach((e, i) => {
      e.order = i + 1;
    });
    if (oldParent !== entry.parent) renumber(doc, oldParent);
    validateWritten(doc, `move/${loc}`);
  }

  if (opts.checkSeats && seatsUsed(navDoc(next, KANONIKUS)) > NAV_SEAT_LIMIT) {
    throw new MenuOpError(
      `[menu] a mozgatás túllépné a sáv ${NAV_SEAT_LIMIT}-os plafonját.`, 'sav-plafon',
      copy('moveOverLimit', seatVars()),
    );
  }
  return next;
}

/**
 * Törlés — KIZÁRÓLAG a nav-dokumentumból (2.3, 2.6, D3).
 *
 * ⚠ GYEREKES MENÜPONTOT NEM TÖRÖL NÉMÁN: hibát ad, és megnevezi a gyerekeket. A
 * néma kaszkád pont az a fajta művelet, ami után a szerkesztő nem meri használni a
 * felületet.
 */
export function removeEntry(docs: NavDocs, target: Target): NavDocs {
  const key = resolve(docs, target);
  const kids = childrenOf(navDoc(docs, KANONIKUS), key);
  if (kids.length > 0) {
    // The person's sentence names the entry and its children by their labels; the keys stay in the log message.
    const label = nameOf(docs, key);
    const labels = kids.map((k) => k.label).join(', ');
    throw new MenuOpError(
      `[menu] a(z) ${key} menüpontnak ${kids.length} gyereke van (${kids
        .map((k) => keyOf(k))
        .join(', ')}). Előbb mozgasd vagy töröld őket — a néma kaszkád tiltott.`, 'gyerekes-torles',
      label === null ? copy('hasChildrenUnnamed', { count: kids.length, labels }) : copy('hasChildren', { label, count: kids.length, labels }),
    );
  }

  const next = clone(docs);
  for (const loc of LOCALES) {
    const doc = navDoc(next, loc);
    const entry = entryByKey(doc, key);
    if (!entry) throw entryMissing(docs, key, loc);
    const parent = entry.parent;
    doc.entries = doc.entries.filter((e) => e !== entry);
    renumber(doc, parent);
    validateWritten(doc, `remove/${loc}`);
  }
  return next;
}

// ── Level moves, lifting children and the first row (`studio-ui-gaps` D6–D8) ────────────────────────────────────────

/** The top-level entries of one document, in order. */
const topsOf = (doc: NavDocument): NavEntry[] => doc.entries.filter((e) => e.parent === undefined).sort(byOrder);

/**
 * An entry's label for a refusal sentence: the canonical language's, else another language's. `null` when no document
 * has the entry. Never the key: a planned entry's key (`planned:#4`) is not a name the person knows, so a caller
 * without a label shows its `…Unnamed` sentence instead.
 */
function nameOf(docs: NavDocs, key: string): string | null {
  for (const loc of [KANONIKUS, ...LOCALES]) {
    const label = docs[loc]?.entries.find((e) => keyOf(e) === key)?.label;
    if (label !== undefined) return label;
  }
  return null;
}

/**
 * The refusal for an entry that one language's menu lacks. The sentence names the entry by its label and the language
 * by its name (the catalogue maps `locale`), and tells the next step; the key stays in the log message.
 */
function entryMissing(docs: NavDocs, key: string, loc: Locale, message = `[menu] a(z) ${key} nincs meg a(z) ${loc} dokumentumban.`): MenuOpError {
  const label = nameOf(docs, key);
  return new MenuOpError(message, 'nincs-cel', label === null ? copy('entryMissingUnnamed', { locale: loc }) : copy('entryMissing', { label, locale: loc }));
}

/**
 * „Beljebb": the entry goes under the top-level entry above it, at the end of that entry's children. The move itself is
 * `moveEntry`, so the depth (an entry with children cannot go under another), cycle and seat checks stay one code path.
 *
 * Refused with `no-entry-above` for the first top-level entry and for an entry that already has a parent, and with
 * `planned-parent` when the entry above has no `href`: a child written under a planned entry would get
 * `parent: 'planned:…'`, and the header builds children only for an entry with an `href` (it would vanish).
 */
export function indentEntry(docs: NavDocs, target: Target): NavDocs {
  const key = resolve(docs, target);
  const doc = navDoc(docs, KANONIKUS);
  const entry = entryByKey(doc, key)!;
  const tops = topsOf(doc);
  const at = tops.findIndex((e) => keyOf(e) === key);
  if (entry.parent !== undefined || at <= 0) {
    throw new MenuOpError(`[menu] '${entry.label}' has no top-level entry above it to go under.`, 'no-entry-above', copy('noEntryAbove', { label: entry.label }));
  }
  const above = tops[at - 1];
  if (above.href === undefined) {
    throw new MenuOpError(
      `[menu] '${entry.label}' cannot go under the planned entry '${above.label}'.`,
      'planned-parent',
      copy('plannedParent', { label: entry.label, parent: above.label }),
    );
  }
  return moveEntry(docs, { key }, { parent: keyOf(above) });
}

/**
 * „Feljebb": the entry goes one level up, right after its former parent. A child of a top entry lands on the top level;
 * the third level of an older menu stored with three levels lands under its grandparent, so the result is always within two levels.
 */
export function outdentEntry(docs: NavDocs, target: Target): NavDocs {
  const key = resolve(docs, target);
  const doc = navDoc(docs, KANONIKUS);
  const entry = entryByKey(doc, key)!;
  if (entry.parent === undefined) {
    throw new MenuOpError(`[menu] '${entry.label}' is already on the top level.`, 'ervenytelen-keres', copy('alreadyTop', { label: entry.label }));
  }
  const parent = entryByKey(doc, entry.parent);
  if (parent === undefined) {
    throw new MenuOpError(`[menu] nincs ilyen szülő: ${entry.parent}`, 'nincs-cel', copy('noParent', { parent: entry.parent }));
  }
  const level = doc.entries.filter((e) => e.parent === parent.parent).sort(byOrder);
  return moveEntry(docs, { key }, { parent: parent.parent ?? null, position: level.indexOf(parent) + 1 });
}

/**
 * Lifts every child of an entry to the parent's own level, in order, right after the parent (D7). The parent stays: the
 * caller removes it with `removeEntry` afterwards, in the same local step.
 *
 * The children's order is read once. A planned child's key is `planned:<parent>#<order>` and changes as its siblings
 * leave, so each child is found again in the CURRENT documents before its move: the children that are still there keep
 * their relative order, so the next one to lift is always the first of them. Nothing is changed if one move is refused
 * (each `moveEntry` works on a copy; the input is never touched).
 */
export function liftChildren(docs: NavDocs, target: Target): NavDocs {
  const key = resolve(docs, target);
  const read = childrenOf(navDoc(docs, KANONIKUS), key).map((c) => c.href);
  let next = docs;
  for (const [i, href] of read.entries()) {
    const doc = navDoc(next, KANONIKUS);
    const parent = entryByKey(doc, key);
    const child = childrenOf(doc, key)[0];
    if (parent === undefined || child === undefined || child.href !== href) {
      throw entryMissing(docs, key, KANONIKUS, `[menu] a(z) ${key} gyerekei közben megváltoztak.`);
    }
    const level = doc.entries.filter((e) => e.parent === parent.parent).sort(byOrder);
    next = moveEntry(next, { key: keyOf(child) }, { parent: parent.parent ?? null, position: level.indexOf(parent) + 1 + i });
  }
  return next;
}

/**
 * Lifts every child of an entry to the parent's level and removes the parent, as one step. The lifts skip the seat check
 * (the parent still holds its seat in the interim state, so a full bar would refuse a lift that fits once the parent is
 * gone); the top-level count is checked once, on the final state. Nothing is changed if anything is refused.
 */
export function liftChildrenAndRemove(docs: NavDocs, target: Target): NavDocs {
  const key = resolve(docs, target);
  const read = childrenOf(navDoc(docs, KANONIKUS), key).map((c) => c.href);
  let next = docs;
  for (const [i, href] of read.entries()) {
    const doc = navDoc(next, KANONIKUS);
    const parent = entryByKey(doc, key);
    const child = childrenOf(doc, key)[0];
    if (parent === undefined || child === undefined || child.href !== href) {
      throw entryMissing(docs, key, KANONIKUS, `[menu] a(z) ${key} gyerekei közben megváltoztak.`);
    }
    const level = doc.entries.filter((e) => e.parent === parent.parent).sort(byOrder);
    next = moveEntryCore(next, { key: keyOf(child) }, { parent: parent.parent ?? null, position: level.indexOf(parent) + 1 + i }, { checkSeats: false });
  }
  const removed = removeEntry(next, { key });
  if (seatsUsed(navDoc(removed, KANONIKUS)) > NAV_SEAT_LIMIT) {
    throw new MenuOpError(
      `[menu] a mozgatás túllépné a sáv ${NAV_SEAT_LIMIT}-os plafonját.`, 'sav-plafon',
      copy('moveOverLimit', seatVars()),
    );
  }
  return removed;
}

/**
 * Sets or deletes a parent's drop-down first row (`allLabel`), per language (D8). A non-empty string (trimmed) sets it;
 * `null` or an empty string deletes it, so the header falls back to the entry's label (`nav-model.ts`, `menuFor`). A
 * language the entry's site does not have is ignored, like in `renameEntry`. An entry without children is refused with
 * `no-children`: the first row exists only in a drop-down (`seedAllLabel` fills it when the first child arrives).
 */
export function setAllLabel(
  docs: NavDocs,
  target: Target,
  labels: Partial<Record<Locale, string | null>>,
): NavDocs {
  const key = resolve(docs, target);
  if (childrenOf(navDoc(docs, KANONIKUS), key).length === 0) {
    const name = nameOf(docs, key) ?? '';
    throw new MenuOpError(`[menu] '${name}' has no children, so it has no first row.`, 'no-children', copy('noChildren', { label: name }));
  }
  const next = clone(docs);
  for (const loc of LOCALES) {
    const value = labels[loc];
    if (value === undefined) continue;
    const entry = entryByKey(navDoc(next, loc), key);
    if (!entry) throw entryMissing(docs, key, loc);
    const text = value === null ? '' : value.trim();
    if (text === '') delete entry.allLabel;
    else entry.allLabel = text;
    validateWritten(navDoc(next, loc), `allLabel/${loc}`);
  }
  return next;
}

/** What the first-row field of one language shows: the entry's `allLabel`, else its label (what the header shows). */
export function firstRowValue(docs: NavDocs, entry: NavEntry, locale: Locale): string {
  const there = docs[locale]?.entries.find((e) => keyOf(e) === keyOf(entry));
  return there === undefined ? '' : (there.allLabel ?? there.label);
}

/** Which of the row's four moves apply: ↑ ↓ within the siblings, and „Beljebb" / „Feljebb" where the helper would not refuse. */
export type RowMoves = { readonly up: boolean; readonly down: boolean; readonly indent: boolean; readonly outdent: boolean };

export function rowMoves(docs: NavDocs, target: Target): RowMoves {
  const key = resolve(docs, target);
  const doc = navDoc(docs, KANONIKUS);
  const entry = entryByKey(doc, key)!;
  const siblings = doc.entries.filter((e) => e.parent === entry.parent).sort(byOrder);
  const at = siblings.findIndex((e) => keyOf(e) === key);
  const works = (fn: (d: NavDocs, t: Target) => NavDocs): boolean => {
    try {
      fn(docs, { key });
      return true;
    } catch (err) {
      if (err instanceof MenuOpError) return false;
      throw err;
    }
  };
  return { up: at > 0, down: at >= 0 && at < siblings.length - 1, indent: works(indentEntry), outdent: works(outdentEntry) };
}

/** Why „Beljebb" / „Feljebb" is disabled: the refusal's catalogue sentence, or `null` where the move works. */
export type RowMoveReasons = { readonly indent: MenuOpCopy | null; readonly outdent: MenuOpCopy | null };

export function rowMoveReasons(docs: NavDocs, target: Target): RowMoveReasons {
  const key = resolve(docs, target);
  const why = (fn: (d: NavDocs, t: Target) => NavDocs): MenuOpCopy | null => {
    try {
      fn(docs, { key });
      return null;
    } catch (err) {
      if (err instanceof MenuOpError) return err.copy ?? null;
      throw err;
    }
  };
  return { indent: why(indentEntry), outdent: why(outdentEntry) };
}
