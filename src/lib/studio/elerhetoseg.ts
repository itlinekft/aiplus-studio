/**
 * BEJÖVŐ HIVATKOZÁSOK — `reachability-notice` 1.1–1.2.
 *
 * Honnan érhető el egy lap vagy cikk a látogatónak: menü- vagy lábléc-bejegyzésből, egy élő
 * tár-lap hivatkozásából, vagy a kódbeli lap-tábla bekötéséből. Az élesítő terv ebből mondja ki,
 * ha a célra SEMMI nem mutat (mérve 2026-09-28: a `megoldasok/adps` élesítve 200 volt, és se menü,
 * se élő lap nem hivatkozott rá — a szerkesztő nem találta). ⚠ TÁJÉKOZTATÁS, nem kapu: a kampány-lap,
 * amit csak hirdetés visz, élesíthető marad (tulajdonosi döntés, 2026-09-28).
 *
 * ⚠ D1 — BEJÁRÁS, NEM KULCS-LISTA. A forrás-dokumentum MINDEN string-értékét nézzük, ami `/`-rel
 * kezdődik: a linkek ma `href`-ben, `path`-ban, törzs-elemben és `setLinkHref`-ben élnek, és a
 * következő blokk-típus egy kulcs-listából némán kiesne.
 *
 * ⚠ D4 — a számítás a TERVVEL AZONOS tárat olvassa (paraméter, nem a globális `contentStore()`),
 * hogy a figyelmeztetés ugyanahhoz a fejhez tartozzon, mint a terv horgonya.
 */
import type { ContentStore } from '../content-store/contract.ts';
import { isPublished, type MenuKivetel, type PageDocument } from '../blocks/block-model.ts';
import { PAGES_PREFIX, documentKey, draftDocumentKey, publicPathOf } from '../blocks/document-key.ts';
import { validateNavDocument } from '../nav/nav-document.ts';
import { nodeFor, type NodeRole } from '../site-map.ts';
import { routing } from '../../i18n/routing.ts';
import { keretKulcs } from '../oldal-keret/keret.ts';
import { resolveCopy, type CopyLang, type CopyCode } from '../copy-resolver.ts';
import { publicState, type PublicState } from './golive-message.ts';
import { MENU_JAVASLAT_KOD } from './elerhetoseg-szoveg.ts';
import { parsePageDocument } from '../blocks/parse-page.ts';

export type ElerhetosegCel = { readonly tipus: 'lap' | 'cikk'; readonly ut: string };

export type BejovoForras = {
  /** `menu`: fejléc-menüpont · `lablec`: lábléc · `lap`: élő tár-lap hivatkozása · `kod`: lap-tábla. */
  readonly fajta: 'menu' | 'lablec' | 'lap' | 'kod';
  /** Ember-olvasható hely: a menüpont felirata, a hivatkozó lap útja, vagy a csomópont szerepe. */
  readonly hol: string;
};

export type Elerhetoseg = {
  readonly forrasok: readonly BejovoForras[];
  /** Hová vehető fel — cikknél a meglévő gyűjtőlapok útja (D5); lapnál üres. */
  readonly javaslat: readonly string[];
};

const dec = new TextDecoder();
const LAP_KULCS = /^pages\/(.+)\.([a-z]{2})\.json$/;
const CIKK_UT = /^\/articles\/[^/]+\.html$/;
const MAS_NYELVEK: readonly string[] = routing.locales.filter((l) => l !== routing.defaultLocale);
// ⚠ A lap-tábla csomópontjának SZEREPE (`NodeRole`), nem a szerkesztőé — halmazon át vetjük össze,
// mert a `check:authz` minden literálra vetett `role`-hasonlítást jogosultság-döntésnek olvas.
const LABLEC_SZEREP: ReadonlySet<NodeRole> = new Set<NodeRole>(['footer']);
const BEKOTETLEN_SZEREP: ReadonlySet<NodeRole> = new Set<NodeRole>(['unlisted']);

/** A cél nyilvános, kanonikus útja — ugyanaz az alak, mint a nav `href`-je. */
export const celUtja = (cel: ElerhetosegCel): string =>
  cel.tipus === 'cikk' ? `/articles/${cel.ut}.html` : publicPathOf(cel.ut.replace(/^\/+|\/+$/g, ''));

/**
 * Egy hivatkozás kanonikus alakja, vagy `null`, ha nem belső út. `?`/`#` le, a nem-alapnyelvi
 * előtag le (`/en/x/` → `/x`), a záró perjel le; a gyökér `/`.
 */
export function kanonikus(href: string): string | null {
  if (!href.startsWith('/') || href.startsWith('//')) return null;
  let ut = href.split(/[?#]/, 1)[0];
  for (const l of MAS_NYELVEK) {
    if (ut === `/${l}` || ut.startsWith(`/${l}/`)) {
      ut = ut.slice(l.length + 1) || '/';
      break;
    }
  }
  if (ut.length > 1) ut = ut.replace(/\/+$/, '');
  return ut;
}

/** A dokumentum minden belső hivatkozása, kanonikus alakban (D1). */
function hivatkozasok(ertek: unknown, ki: Set<string>): Set<string> {
  if (typeof ertek === 'string') {
    const k = kanonikus(ertek);
    if (k !== null) ki.add(k);
  } else if (Array.isArray(ertek)) {
    for (const e of ertek) hivatkozasok(e, ki);
  } else if (ertek !== null && typeof ertek === 'object') {
    for (const e of Object.values(ertek)) hivatkozasok(e, ki);
  }
  return ki;
}

/**
 * Az élő (publikált ÉS látható) tár-lapok, a hivatkozásaikkal — D2: a draft (`pages-draft/`) és az
 * archívum (`pages-archive/`) más előtag, a `pages/` listája nem sorolja; a `publishAt: null` és a
 * jövőbeli dátum kiesik. ⚠ A `site-structure.ts` sodródás-mérése is EZT hívja
 * (`site-structure-and-menu` D7), hogy a „semmi nem hivatkozik rá" a kettőben ugyanazt jelentse.
 */
export async function eloLapok(store: ContentStore, most: Date): Promise<{ ut: string; linkek: Set<string> }[]> {
  const lapok = new Map<string, Set<string>>();
  for (const kulcs of await store.list(PAGES_PREFIX)) {
    const m = LAP_KULCS.exec(kulcs);
    if (!m) continue;
    const raw = await store.read(kulcs);
    if (raw === null) continue;
    let doc: PageDocument;
    try {
      doc = parsePageDocument(raw.bytes);
      if (!isPublished(doc, most)) continue;
    } catch (err) {
      // ⚠ Nem némán: egy olvashatatlan lap a forrás-listából kiesik, és a figyelmeztetés hamisan
      // szólhat. A terv ettől nem bukik — ez tájékoztatás, nem kapu.
      console.warn(`[elerhetoseg] WARNING: ${kulcs} nem olvasható forrásként: ${String(err)}`);
      continue;
    }
    const ut = publicPathOf(m[1].replaceAll('__', '/'));
    const linkek = lapok.get(ut) ?? new Set<string>();
    hivatkozasok(doc, linkek);
    lapok.set(ut, linkek);
  }
  return [...lapok].map(([ut, linkek]) => ({ ut, linkek }));
}

/**
 * The internal links of the PUBLISHED page frame's footer (`lablec.linkek`), every language, canonical. The footer is
 * not a menu document, so without this an imprint linked only there was reported as reachable from nowhere
 *. An unreadable frame counts as no link, with a WARNING: this is information, never a gate.
 */
export async function footerLinks(store: ContentStore): Promise<{ href: string; label: string }[]> {
  const found: { href: string; label: string }[] = [];
  for (const l of routing.locales) {
    const key = keretKulcs(l, 'publikalt');
    const raw = await store.read(key);
    if (raw === null) continue;
    try {
      const frame = JSON.parse(dec.decode(raw.bytes)) as { lablec?: { linkek?: { href?: unknown; cimke?: unknown }[] } };
      for (const x of frame.lablec?.linkek ?? []) {
        const href = typeof x.href === 'string' ? kanonikus(x.href) : null;
        if (href !== null) found.push({ href, label: typeof x.cimke === 'string' ? x.cimke : href });
      }
    } catch (err) {
      console.warn(`[elerhetoseg] WARNING: ${key} is not readable as a link source: ${err instanceof Error ? err.name : 'error'}`);
    }
  }
  return found;
}

/** Honnan érhető el a cél — és cikknél hová vehető fel (D5). */
export async function elerhetoseg(
  store: ContentStore,
  cel: ElerhetosegCel,
  most: Date = new Date(),
  lang: CopyLang = 'hu',
): Promise<Elerhetoseg> {
  const cel_ = celUtja(cel);
  const forrasok: BejovoForras[] = [];
  const lattuk = new Set<string>();
  const felvesz = (f: BejovoForras) => {
    const k = `${f.fajta}\u0000${f.hol}`;
    if (!lattuk.has(k)) {
      lattuk.add(k);
      forrasok.push(f);
    }
  };

  // Menü és lábléc — minden nyelv nav-dokumentuma. A felület a csomópont `role`-jából jön, a
  // lap-táblán kívüli tár-lap a fejlécbe kerül (`menuFor`, ugyanez a szabály).
  for (const l of routing.locales) {
    const raw = await store.read(`nav.${l}.json`);
    if (raw === null) continue;
    const nav = validateNavDocument(JSON.parse(dec.decode(raw.bytes)), `nav.${l}.json`, { tolerant: true });
    for (const e of nav.entries) {
      if (e.href === undefined || kanonikus(e.href) !== cel_) continue;
      const szerep = nodeFor(e.href)?.role;
      felvesz({ fajta: szerep !== undefined && LABLEC_SZEREP.has(szerep) ? 'lablec' : 'menu', hol: e.label });
    }
  }

  for (const x of await footerLinks(store)) if (x.href === cel_) felvesz({ fajta: 'lablec', hol: x.label });

  // Kódbeli bekötés (D3): a lap-tábla nem-`unlisted` csomópontja. Cikkre nincs egyedi csomópont.
  if (cel.tipus === 'lap') {
    const node = nodeFor(cel_);
    if (node !== undefined && !BEKOTETLEN_SZEREP.has(node.role)) felvesz({ fajta: 'kod', hol: resolveCopy('studio.door.reachability.codeSource', { role: node.role }, lang) });
  }

  const lapok = await eloLapok(store, most);
  for (const lap of lapok) {
    if (lap.ut !== cel_ && lap.linkek.has(cel_)) felvesz({ fajta: 'lap', hol: lap.ut });
  }

  // D5 — gyűjtőlap: az az élő lap, ami MÁSIK cikkre hivatkozik. A mag nem nevez meg bérlő-lapot.
  const javaslat =
    cel.tipus === 'cikk'
      ? lapok
          .filter((lap) => [...lap.linkek].some((h) => h !== cel_ && CIKK_UT.test(h)))
          .map((lap) => lap.ut)
          .sort()
      : [];

  return { forrasok, javaslat };
}

/**
 * The warning's coded parts (`studio-i18n-en` D3), or none when something links to the target. ⚠ It names today's
 * Studio panel (Menü); for an article, the hub pages if there are any. The parts carry their own leading space and
 * join with nothing, as the sentence always did.
 */
export function elerhetosegReszek(cel: ElerhetosegCel, e: Elerhetoseg, site: PublicState = 'unknown'): CopyCode[] {
  if (e.forrasok.length > 0) return [];
  const alap: CopyCode = { kod: `studio.door.reachability.${site === 'live' ? 'none' : 'noneNotLive'}`, vars: { kind: cel.tipus === 'cikk' ? 'article' : 'page' } };
  if (cel.tipus === 'lap') return [alap, { kod: MENU_JAVASLAT_KOD }];
  return e.javaslat.length > 0 ? [alap, { kod: 'studio.door.reachability.hubs', vars: { hubs: e.javaslat.join(', ') } }] : [alap];
}

/** The warning sentence in `lang`, or an empty string when something links to the target. */
export function elerhetosegSzoveg(cel: ElerhetosegCel, e: Elerhetoseg, lang: CopyLang = 'hu', site: PublicState = 'unknown'): string {
  return elerhetosegReszek(cel, e, site)
    .map((r) => resolveCopy(r.kod, r.vars, lang))
    .join('');
}

/**
 * A HIBATŰRŐ változat — a terv és a sikerüzenet ezt hívja. ⚠ Az elérhetőség tájékoztatás: ha a
 * számítása elbukik (törött nav-dokumentum, tár-hiba), az élesítés NEM bukhat el miatta — a
 * figyelmeztetés marad el, WARNING-gal a naplóban, nem a művelet.
 */
export async function elerhetosegOvatos(
  store: ContentStore,
  cel: ElerhetosegCel,
  most: Date = new Date(),
  lang: CopyLang = 'hu',
): Promise<Elerhetoseg | null> {
  try {
    return await elerhetoseg(store, cel, most, lang);
  } catch (err) {
    console.warn(`[elerhetoseg] WARNING: a(z) ${celUtja(cel)} elérhetősége nem számolható: ${String(err)}`);
    return null;
  }
}

/** A sikerüzenet utóirata: a figyelmeztetés, ha semmi nem hivatkozik a célra; különben üres. */
export async function elerhetosegUtoirat(store: ContentStore, cel: ElerhetosegCel, lang: CopyLang = 'hu'): Promise<string> {
  const e = await elerhetosegOvatos(store, cel, new Date(), lang);
  return e === null ? '' : elerhetosegSzoveg(cel, e, lang, await publicState(store));
}

// ══════════════════════════════════════════════════════════════════════════
// A MENÜ-KAPU — `publish-menu-placement` (tulajdonosi döntés, 2026-10-04)
// ══════════════════════════════════════════════════════════════════════════
//
// ⚠ A fenti `elerhetoseg()` TÁJÉKOZTAT (cikkre ma is), ez KAPU (lapra). Ezért itt nincs
// hibatűrő változat: ha a menü nem olvasható, az élesítés NEM megy át — a kapu zárva bukik,
// nem nyitva. A tájékoztatásnál fordított a helyes irány (`elerhetosegOvatos`).

/**
 * Hol áll a lap: a fejléc-menüpontok felirata (bármely nyelv), a kódbeli lap-tábla szerepe, és a
 * kivétel, ha van.
 */
export type MenuHely = {
  readonly menupontok: readonly string[];
  /** A lap-tábla csomópontjának szerepe, ha van és nem `unlisted` — kódban rögzített elhelyezés. */
  readonly kodSzerep: NodeRole | null;
  readonly kivetel: MenuKivetel | null;
  /**
   * A PUBLIKÁLT oldal-keret láblécének linkje mutat a lapra (bármely nyelv) — a kódbeli `footer` szerep tartalmi
   * párja: minden lapon ott áll (`design-import-complete`, mérve 2026-10-31: a jogi tudnivalók lapja).
   */
  readonly keretLablec?: boolean;
};

/** A gyökér (főoldal) a logóról mindig elérhető — menüpont nélkül is elhelyezett. */
const GYOKER = '/';

/**
 * D1 — elhelyezés: fejléc-menüpont, VAGY a kódbeli lap-tábla nem-`unlisted` csomópontja (a `footer`
 * és a `fanout` szerep kódban, git-történettel rögzített döntés — tulajdonosi döntés, 2026-10-04),
 * VAGY a lap dokumentumain álló kivétel (publikált vagy draft, bármely nyelv: a kivétel-művelet
 * mindegyikre ír, `lap-mentes.ts` `menuKivetelRogzit`). A másik lap linkje NEM elhelyezés.
 */
export async function menuHelye(store: ContentStore, lap: string): Promise<MenuHely> {
  const cel_ = celUtja({ tipus: 'lap', ut: lap });
  const menupontok: string[] = [];
  for (const l of routing.locales) {
    const raw = await store.read(`nav.${l}.json`);
    if (raw === null) continue;
    const nav = validateNavDocument(JSON.parse(dec.decode(raw.bytes)), `nav.${l}.json`, { tolerant: true });
    for (const e of nav.entries) {
      if (e.href === undefined || kanonikus(e.href) !== cel_) continue;
      const szerep = nodeFor(e.href)?.role;
      if (szerep !== undefined && LABLEC_SZEREP.has(szerep)) continue;
      if (!menupontok.includes(e.label)) menupontok.push(e.label);
    }
  }
  let kivetel: MenuKivetel | null = null;
  const tiszta = lap.replace(/^\/+|\/+$/g, '');
  for (const l of routing.locales) {
    for (const kulcs of [documentKey(tiszta, l), draftDocumentKey(tiszta, l)]) {
      const raw = await store.read(kulcs);
      if (raw === null) continue;
      const doc = parsePageDocument(raw.bytes);
      if (doc.menuKivetel !== undefined) {
        kivetel = doc.menuKivetel;
        break;
      }
    }
    if (kivetel !== null) break;
  }
  const node = nodeFor(cel_);
  const kodSzerep = node !== undefined && !BEKOTETLEN_SZEREP.has(node.role) ? node.role : null;
  let keretLablec = false;
  // While the site is still being built nothing is visible yet, so the frame DRAFT's footer link places a page too: the
  // person may publish the pages before the frame (measured 2026-11-07: the design import's privacy notice, linked
  // only from the footer, was refused when the pages went first). A live site counts the published frame only.
  const allapot = await store.read('oldal.json').then((r) => (r === null ? null : (JSON.parse(dec.decode(r.bytes)) as { allapot?: string }).allapot));
  const keretUtak = routing.locales.flatMap((l) => [`oldal-keret.${l}.json`, ...(allapot === 'epul' ? [`oldal-keret-draft.${l}.json`] : [])]);
  for (const ut of keretUtak) {
    const raw = await store.read(ut);
    if (raw === null) continue;
    const keret = JSON.parse(dec.decode(raw.bytes)) as { lablec?: { linkek?: { href?: unknown }[] } };
    if ((keret.lablec?.linkek ?? []).some((x) => typeof x.href === 'string' && x.href.startsWith('/') && kanonikus(x.href.split('#')[0]!) === cel_)) {
      keretLablec = true;
      break;
    }
  }
  return { menupontok, kodSzerep, kivetel, ...(keretLablec ? { keretLablec } : {}) };
}

/** Elhelyezett-e a lap — a gyökér mindig; különben menüpont, kódbeli szerep, kivétel vagy a keret láblécének linkje. */
export function elhelyezett(lap: string, hely: MenuHely): boolean {
  return (
    celUtja({ tipus: 'lap', ut: lap }) === GYOKER ||
    hely.menupontok.length > 0 ||
    hely.kodSzerep !== null ||
    hely.kivetel !== null ||
    hely.keretLablec === true
  );
}

/** A kapu hibája — a `valaszHibabol` `menu_hely_kell` kóddá fordítja. */
export class MenuHelyKellHiba extends Error {
  readonly lapok: readonly string[];
  constructor(lapok: readonly string[], lang: CopyLang = 'hu') {
    const lista = lapok.map((l) => `/${l.replace(/^\/+|\/+$/g, '')}`).join(', ');
    super(resolveCopy('studio.door.placement.gate', { count: lapok.length, pages: lista }, lang));
    this.name = 'MenuHelyKellHiba';
    this.lapok = lapok;
  }
}

/** A KAPU (D3): dob, ha bármelyik lap elhelyezetlen — a köteg EGÉSZÉRE, egyetlen hibával. */
export async function assertElhelyezve(store: ContentStore, lapok: readonly string[], lang: CopyLang = 'hu'): Promise<void> {
  const hianyzik: string[] = [];
  for (const lap of lapok) {
    if (!elhelyezett(lap, await menuHelye(store, lap))) hianyzik.push(lap);
  }
  if (hianyzik.length > 0) throw new MenuHelyKellHiba(hianyzik, lang);
}

/**
 * A TERV elhelyezési lépése (D4) — `null`, ha a lap elhelyezett. A `szulok` a hu menü legfelső szintű
 * pontjai sorrendben (alájuk kerülhet új pont), plusz a „Fő menüsor" (`href` nélkül: maga a legfelső
 * szint). Ebből építi az agent az `AskUserQuestion` opcióit; a kivétel a kampány-lap.
 */
export type Elhelyezes = {
  readonly kotelezo: true;
  readonly szulok: readonly { readonly href?: string; readonly label: string }[];
  readonly kivetel: MenuKivetel['indok'];
};

/** The label of the top level in the parent list (`studio.door.placement.topLevel`, „Fő menüsor” in Hungarian). */
export const FO_MENUSOR_KOD = 'studio.door.placement.topLevel';

export async function elhelyezesTerv(store: ContentStore, lap: string, lang: CopyLang = 'hu'): Promise<Elhelyezes | null> {
  if (elhelyezett(lap, await menuHelye(store, lap))) return null;
  const raw = await store.read(`nav.${routing.defaultLocale}.json`);
  const nav = raw === null ? { entries: [] } : validateNavDocument(JSON.parse(dec.decode(raw.bytes)), `nav.${routing.defaultLocale}.json`, { tolerant: true });
  const felso = nav.entries
    .filter((e) => e.parent === undefined)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((e) => (e.href !== undefined ? { href: e.href, label: e.label } : { label: e.label }));
  return { kotelezo: true, szulok: [...felso, { label: resolveCopy(FO_MENUSOR_KOD, null, lang) }], kivetel: 'kampany' };
}

/**
 * The plan warning's postscript for an unplaced page — the server's text, the agent does not phrase it. ⚠ It is
 * addressed to the agent („kérj ÚJ tervet”), so it is part of the agent's string only, never of the pane's parts.
 */
export function elhelyezesSzoveg(e: Elhelyezes | null, lang: CopyLang = 'hu'): string {
  if (e === null) return '';
  return resolveCopy('studio.door.placement.required', { parents: e.szulok.map((s) => s.label).join(', ') }, lang);
}
