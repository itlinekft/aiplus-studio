/**
 * LAP LÉTREHOZÁSA FORRÁSBÓL — `page-read-create` D3–D4, a referencia `create_page` / `lapLetrehoz`
 * alakjában, a helyi meglévő létrehozó úton (`keszletTerv` / `keszletVegrehajt`: út-őr,
 * `content.publish`, audit `lap.letrehozas`, CAS-horgony). Második commit-út NINCS.
 *
 * ⚠ ELTÉRÉS A REFERENCIÁTÓL, KÉNYSZERBŐL: a referencia EGY nyelvet ír, a helyi klón a forrás
 * MINDEN nyelvét egy commitban (szerkezeti paritás). Ezért az előtöltés NYELVENKÉNTI: a mező értéke
 * string (minden nyelvre) vagy `{ hu, en }`.
 *
 * ⚠ ALAPBÓL ÜRES SZÖVEG (a referencia alapértéke) — a fejléc szövegei is: egy másolt H1 két lapot
 * tenne azonos cíművé. Mérve 2026-09-29: mind a 25 tár-lap üresített klónja validál.
 *
 * ⚠ A MENÜPONT NEM ÍRÓDIK ITT (D4). A lap rejtett, a létrehozás egyfázisú; a menü viszont azonnal a
 * látogatóé, az írása kétfázisú. A válasz a menü TERVÉT adja (`menuSzerkeszt` 1. fázis), a
 * szerkesztő igene után az `edit_menu` / `menuSzerkeszt` alkalmazza. Részleges siker nincs.
 */
import { LINK_MEZOK } from './mezo-fa.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { MENU_DEPTH_LIMIT, validateNavDocument, type NavDocument, type NavEntry } from '../nav/nav-document.ts';
import { navDocumentKey } from '../nav/nav-read.ts';
import { routing, type Locale } from '../../i18n/routing.ts';
import { utNormal } from '../pages/ut-or.ts';
import { FEJ_SZOVEG_MEZOK, utFeloldas, type AjtoHiba, type AjtoLapLetrehozOpciok } from './ajto.ts';
import { mezoketGyujt } from './ajto-allapot.ts';
import { keszletTerv, keszletVegrehajt } from './lap-keszlet.ts';
import type { MentesFuggosegek } from './lap-mentes.ts';
import { lapUrl } from './lap-olvasas.ts';
import { mcpNext } from './mcp-copy.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { csereljUt, uritSzovegeket } from './mezo-fa.ts';
import { menuKovetkezoLepes } from './menu-mcp.ts';
import { menuTervUrl } from './studio-tab.ts';
import { menuSzerkeszt, type MenuEredmeny, type MenuFelirat, type MenuMuvelet } from './menu-muvelet.ts';

/** Egy mező előtöltése: string minden nyelvre, vagy nyelvenként. */
export type MezoErtek = string | Readonly<Record<string, string>>;

export type LapLetrehozasKeres = {
  forras: string;
  ujUt: string;
  /** Alapból `true` — a referencia alapértéke. `false`: a forrás szövegét viszi (a `lapKlonoz` viselkedése). */
  uresSzovegekkel?: boolean;
  /** `"<blockId>/<mező-út>"` vagy `"header/<mező>"` → érték. A kulcsot a `get_page_layout` adja (`path`). */
  mezok?: Readonly<Record<string, MezoErtek>>;
  /** Menüpont kérése. `szulo`: href / felirat-út; `null` = a fejléc-sáv; hiányzik = becsült szülő. */
  menu?: { szulo?: string | null; felirat?: MenuFelirat; pozicio?: number };
};

export type SzuloForras = 'megadott' | 'becsult' | 'gyoker';

export type MenuResz = MenuEredmeny & {
  /** Az alkalmazáskor VÁLTOZATLANUL visszaküldendő lista. */
  muveletek: MenuMuvelet[];
  parentSource: SzuloForras;
  kovetkezoLepes: string;
};

export type LapLetrehozasEredmeny =
  | {
      ok: true;
      ut: string;
      url: string;
      nyelvek: string[];
      szovegUritve: boolean;
      irtMezok: string[];
      elutasitottMezok: { mezo: string; ok: string }[];
      /** A klón `seo` nélkül születik; a láthatóvá tétel minden nyelven SEO-t kér. */
      seoHianyzik: true;
      uzenet: string;
      verzio?: string;
      menu?: MenuResz;
    }
  | AjtoHiba;

// ── az előtöltés — tiszta ─────────────────────────────────────────────────────────────────────

const ertekNyelven = (e: MezoErtek, l: string): string | undefined => (typeof e === 'string' ? e : e[l]);

/**
 * A mezők alkalmazása egy nyelvi dokumentumra. Csak LÉTEZŐ, szerkeszthető mezőre ír — ugyanazzal
 * a szabállyal, mint az ajtó `mezoIr`-ja (a `mezoketGyujt` útjai); a többi visszautasítva, okkal.
 */
export function alkalmazMezok(
  doc: PageDocument,
  locale: string,
  mezok: Readonly<Record<string, MezoErtek>>,
  lang?: CopyLang,
): { doc: PageDocument; irt: string[]; elutasitott: { mezo: string; ok: string }[] } {
  const t = (key: string, vars: Record<string, string | number> = {}) => resolveCopy(`mcp.pageCreate.${key}`, vars, lang);
  let ki = doc;
  const irt: string[] = [];
  const elutasitott: { mezo: string; ok: string }[] = [];
  for (const [kulcs, ertek] of Object.entries(mezok)) {
    if (typeof ertek !== 'string') {
      const idegen = Object.keys(ertek).filter((l) => !(routing.locales as readonly string[]).includes(l));
      if (idegen.length > 0) {
        elutasitott.push({ mezo: kulcs, ok: t('unknownLang', { langs: idegen.join(', ') }) });
        continue;
      }
    }
    const v = ertekNyelven(ertek, locale);
    if (v === undefined) continue; // erre a nyelvre nincs érték — a mező üres / a forrásé marad
    if (typeof v !== 'string') {
      elutasitott.push({ mezo: kulcs, ok: t('notString') });
      continue;
    }
    const [fej, ...farok] = kulcs.split('/');
    if (fej === 'header') {
      const mezo = farok.join('/');
      const fejlec = (ki.header ?? {}) as Record<string, unknown>;
      if (!(FEJ_SZOVEG_MEZOK as readonly string[]).includes(mezo) || typeof fejlec[mezo] !== 'string') {
        elutasitott.push({ mezo: kulcs, ok: t('noSuchHeaderField') });
        continue;
      }
      ki = { ...ki, header: { ...fejlec, [mezo]: v } };
      irt.push(`${kulcs} (${locale})`);
      continue;
    }
    const i = ki.blocks.findIndex((b) => b.id === fej);
    if (i < 0 || farok.length === 0) {
      elutasitott.push({ mezo: kulcs, ok: i < 0 ? t('noSuchBlock', { id: fej }) : t('missingFieldPath') });
      continue;
    }
    const ut = farok.join('/');
    const blokk = ki.blocks[i];
    const mezo = mezoketGyujt(blokk.props, blokk.type).find((m) => m.ut === ut);
    if (mezo === undefined) {
      elutasitott.push({ mezo: kulcs, ok: t('noSuchEditableField') });
      continue;
    }
    // `link-target-edit` (plan re-check): page creation does not go through the page save's link check, so a link
    // field is not prefilled here; it keeps the source's link and is changed afterwards with the field write.
    if (LINK_MEZOK.has(ut.split('/').at(-1) ?? '')) {
      elutasitott.push({ mezo: kulcs, ok: t('linkFieldLater') });
      continue;
    }
    if (mezo.ertekek && !mezo.ertekek.includes(v)) {
      elutasitott.push({ mezo: kulcs, ok: t('enumField', { values: mezo.ertekek.join(' | ') }) });
      continue;
    }
    const blokkok = [...ki.blocks];
    blokkok[i] = { ...blokk, props: csereljUt(blokk.props, utFeloldas(ut), () => v) as Record<string, unknown> };
    ki = { ...ki, blocks: blokkok };
    irt.push(`${kulcs} (${locale})`);
  }
  return { doc: ki, irt, elutasitott };
}

/**
 * Header fields that hold texts in a list or an object (`/rolunk`'s subtitle is `intro`). No door writes them, so a
 * copy drops them: an emptied one could never be filled, a kept one goes live as the source page's text.
 */
const HEADER_TEXT_GROUPS: ReadonlySet<string> = new Set(['intro', 'definition']);

/** A szövegek ürítése: a blokkok (`uritSzovegeket`) és a fejléc szöveg-mezői. */
export function uritLapot(doc: PageDocument): PageDocument {
  const fejlec = doc.header as Record<string, unknown> | undefined;
  return {
    ...doc,
    blocks: doc.blocks.map((b) => ({ ...b, props: uritSzovegeket(b.props) as Record<string, unknown> })),
    ...(fejlec === undefined
      ? {}
      : {
          header: Object.fromEntries(
            Object.entries(fejlec)
              .filter(([k]) => !HEADER_TEXT_GROUPS.has(k))
              .map(([k, v]) => ((FEJ_SZOVEG_MEZOK as readonly string[]).includes(k) && typeof v === 'string' ? [k, ''] : [k, v])),
          ),
        }),
  };
}

// ── a menü-rész — tiszta segédek ─────────────────────────────────────────────────────────────

/**
 * A szülő becslése: a szülő-útra PONTOSAN egy menüpont mutat → az; különben a gyökér.
 * A referencia `szuloBecsles`-e; a válasz a `parentSource`-ban kimondja, melyik történt.
 *
 * The menu has at most `MENU_DEPTH_LIMIT` levels: when the guessed parent already sits on the last one, the page goes
 * under the nearest ancestor with room (a second-level entry, in the three-level menu), so it still gets a menu entry
 * instead of a refused insert. A parent chain that does not end (a stored cycle) falls back to the top level.
 */
export function szuloBecsles(ut: string, nav: NavDocument): { szulo: string | null; forras: SzuloForras } {
  const szegmensek = utNormal(ut).split('/');
  if (szegmensek.length < 2) return { szulo: null, forras: 'gyoker' };
  const href = `/${szegmensek.slice(0, -1).join('/')}`;
  const talalat = nav.entries.filter((e) => e.href === href);
  if (talalat.length !== 1) return { szulo: null, forras: 'gyoker' };

  // The guessed parent and its ancestors, nearest first; the last one is a top entry.
  const lanc: NavEntry[] = [];
  const latott = new Set<string>();
  for (let cur: NavEntry | undefined = talalat[0]; cur !== undefined; cur = cur.parent === undefined ? undefined : nav.entries.find((e) => e.href === cur!.parent)) {
    if (cur.href === undefined || latott.has(cur.href)) return { szulo: null, forras: 'gyoker' };
    latott.add(cur.href);
    lanc.push(cur);
  }
  // `lanc[i]` sits at level `lanc.length - i`; it can take a child while that level is below the limit.
  const hely = lanc.find((_, i) => lanc.length - i < MENU_DEPTH_LIMIT);
  return hely?.href === undefined ? { szulo: null, forras: 'gyoker' } : { szulo: hely.href, forras: 'becsult' };
}

/** `ejszakai-demo` → `Ejszakai demo` — a végső tartalék-felirat. */
export function emberiSzegmens(ut: string): string {
  const utolso = utNormal(ut).split('/').pop() ?? '';
  const szo = utolso.replaceAll('-', ' ');
  return szo.charAt(0).toUpperCase() + szo.slice(1);
}

const dec = new TextDecoder();

// ── a mag ───────────────────────────────────────────────────────────────────────────────────

export async function letrehozLapot(
  f: MentesFuggosegek,
  keres: LapLetrehozasKeres,
  most: Date = new Date(),
): Promise<LapLetrehozasEredmeny> {
  const ures = keres.uresSzovegekkel ?? true;
  const mezok = keres.mezok ?? {};
  const irt = new Set<string>();
  const elutasitott = new Map<string, { mezo: string; ok: string }>();
  const alakit = (d: PageDocument, l: Locale): PageDocument => {
    const r = alkalmazMezok(ures ? uritLapot(d) : d, l, mezok, f.lang);
    for (const m of r.irt) irt.add(m);
    for (const e of r.elutasitott) elutasitott.set(`${e.mezo}\n${e.ok}`, e);
    return r.doc;
  };
  const bemenet = { muvelet: 'letrehozas' as const, forras: keres.forras, ut: keres.ujUt, alakit, szovegUritve: ures };

  const terv = await keszletTerv(f, bemenet);
  if (!terv.ok) return terv;
  const v = await keszletVegrehajt(f, bemenet, terv.terv);
  if (!v.ok) return v;

  const ut = utNormal(keres.ujUt);
  const nyelvek = v.nyelvek ?? terv.terv.nyelvek;
  const eredmeny: Extract<LapLetrehozasEredmeny, { ok: true }> = {
    ok: true,
    ut,
    url: lapUrl(ut, routing.defaultLocale),
    nyelvek,
    szovegUritve: ures,
    irtMezok: [...irt].sort(),
    elutasitottMezok: [...elutasitott.values()],
    seoHianyzik: true,
    uzenet: v.uzenet ?? '',
    ...(v.verzio === undefined ? {} : { verzio: v.verzio }),
  };
  if (keres.menu === undefined) return eredmeny;

  // ── a menü TERVE (D4) — a lap már létezik, tehát a `nincs-lap` szabály átengedi ──
  const nyers = await f.store.read(navDocumentKey(routing.defaultLocale));
  const nav: NavDocument = nyers === null ? { entries: [] } : validateNavDocument(JSON.parse(dec.decode(nyers.bytes)), 'nav', { tolerant: true });
  const becsult = szuloBecsles(ut, nav);
  const szulo = keres.menu.szulo !== undefined ? keres.menu.szulo : becsult.szulo;
  const parentSource: SzuloForras = keres.menu.szulo !== undefined ? 'megadott' : becsult.forras;
  const cim = mezok['header/title'];
  const felirat: MenuFelirat = keres.menu.felirat ?? (cim !== undefined ? cim : emberiSzegmens(ut));
  const muveletek: MenuMuvelet[] = [
    {
      fajta: 'beszur',
      szulo,
      href: `/${ut}`,
      label: felirat,
      ...(keres.menu.pozicio === undefined ? {} : { pozicio: keres.menu.pozicio }),
    },
  ];
  const menu = await menuSzerkeszt(f, { muveletek }, most);
  return { ...eredmeny, menu: { ...menu, muveletek, parentSource, kovetkezoLepes: menuKovetkezoLepes(menu, menuTervUrl('', muveletek)) } };
}

/** A létrehozás KÖVETKEZŐ LÉPÉSE — a válasz `nextStep`-je, a menü-rész nélkül. */
export function letrehozasKovetkezoLepes(e: Extract<LapLetrehozasEredmeny, { ok: true }>): string {
  const reszek = [
    mcpNext('page.createdHidden', { languages: e.nyelvek.join(', ') }),
    mcpNext(e.szovegUritve ? 'page.textsEmptied' : 'page.textsFromSource'),
    mcpNext('page.seoMissing'),
    mcpNext('page.publishByEditor'),
    mcpNext('page.scheduleOption'),
  ];
  if (e.elutasitottMezok.length > 0) reszek.push(mcpNext('page.rejectedFields', { count: e.elutasitottMezok.length }));
  return reszek.join(' ');
}

/**
 * Az AJTÓ opciói → a mag kérése (a referencia-ajtó szabálya: `menuponttal ?? menuSzulo !== undefined`).
 * Egy helyen, mert az MCP `createPageKeres`-e ugyanide képez — két leképezés szétcsúszna.
 */
export function ajtoOpciokbol(forras: string, ujUt: string, o: AjtoLapLetrehozOpciok): LapLetrehozasKeres {
  const menuvel = o.menuponttal ?? o.menuSzulo !== undefined;
  return {
    forras,
    ujUt,
    ...(o.uresSzovegekkel === undefined ? {} : { uresSzovegekkel: o.uresSzovegekkel }),
    ...(o.mezok ? { mezok: o.mezok } : {}),
    ...(menuvel
      ? {
          menu: {
            ...(o.menuSzulo !== undefined ? { szulo: o.menuSzulo } : {}),
            ...(o.menuFelirat !== undefined ? { felirat: o.menuFelirat } : {}),
            ...(o.menuPozicio !== undefined ? { pozicio: o.menuPozicio } : {}),
          },
        }
      : {}),
  };
}
