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
  | { labels: Partial<Record<Locale, string>> };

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
  | 'nincs-blokk';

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
      `[menu] a sáv tele van: ${seatsUsed(navDoc(next, KANONIKUS))} ülés a ${NAV_SEAT_LIMIT}-os plafonnál ` +
        `(brief §13.2). Hetedik tétel a döntésnapló írásos módosításával jöhet.`, 'sav-plafon',
      copy('barFull', { used: seatsUsed(navDoc(next, KANONIKUS)), limit: NAV_SEAT_LIMIT }),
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
    if (!entry) throw new MenuOpError(`[menu] a(z) ${key} nincs meg a(z) ${loc} dokumentumban.`, 'nincs-cel', copy('entryMissing', { key, locale: loc }));
    entry.label = label;
    validateWritten(navDoc(next, loc), `rename/${loc}`);
  }
  return next;
}

/** Mozgatás: új szülő és/vagy új pozíció (2.3). */
export function moveEntry(
  docs: NavDocs,
  target: Target,
  to: { parent?: string | null; position?: number },
): NavDocs {
  const key = resolve(docs, target);
  const next = clone(docs);

  for (const loc of LOCALES) {
    const doc = navDoc(next, loc);
    const entry = entryByKey(doc, key);
    if (!entry) throw new MenuOpError(`[menu] a(z) ${key} nincs meg a(z) ${loc} dokumentumban.`, 'nincs-cel', copy('entryMissing', { key, locale: loc }));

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

  if (seatsUsed(navDoc(next, KANONIKUS)) > NAV_SEAT_LIMIT) {
    throw new MenuOpError(
      `[menu] a mozgatás túllépné a sáv ${NAV_SEAT_LIMIT}-os plafonját (brief §13.2).`, 'sav-plafon',
      copy('moveOverLimit', { limit: NAV_SEAT_LIMIT }),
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
    throw new MenuOpError(
      `[menu] a(z) ${key} menüpontnak ${kids.length} gyereke van (${kids
        .map((k) => keyOf(k))
        .join(', ')}). Előbb mozgasd vagy töröld őket — a néma kaszkád tiltott.`, 'gyerekes-torles',
      copy('hasChildren', { key, count: kids.length, keys: kids.map((k) => keyOf(k)).join(', ') }),
    );
  }

  const next = clone(docs);
  for (const loc of LOCALES) {
    const doc = navDoc(next, loc);
    const entry = entryByKey(doc, key);
    if (!entry) throw new MenuOpError(`[menu] a(z) ${key} nincs meg a(z) ${loc} dokumentumban.`, 'nincs-cel', copy('entryMissing', { key, locale: loc }));
    const parent = entry.parent;
    doc.entries = doc.entries.filter((e) => e !== entry);
    renumber(doc, parent);
    validateWritten(doc, `remove/${loc}`);
  }
  return next;
}
