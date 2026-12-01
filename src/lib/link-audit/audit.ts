/**
 * A BELSŐ LINK-AUDIT — TISZTA (`port-audits` 1.1, 1.4).
 *
 * A referencia-Studio `src/lib/link-audit/audit.ts`-ének LOGIKÁJA, ennek a magnak az adatmodelljére
 * írva. Bemenet: a nyers link-források (`linkekLapbol`, `linkekMenubol`, `linkekCikkbol`) és a
 * környezet (mi létezik, melyik nyelven, látható-e). Kimenet: link-enként egy megállapítás, ha a
 * látogató NEM ér célba — forrással, hellyel, a tárolt értékkel, okkóddal és JAVÍTÁSI VÁZLATTAL.
 * Semmit nem olvas és semmit nem ír: a tár-oldal a `futtat.ts`.
 *
 * ## ⚠⚠ A LINKET ÚGY ÍTÉLJÜK, AHOGY RENDERELŐDIK
 *
 * Mérve a renderelőkön (2026-10-17): a menü és a lábléc `urlFor(href, nyelv)`-vel renderel, tehát a
 * FORRÁS nyelvét MINDIG elé teszi — angolul a `/x` → `/en/x/`, a `/en/x` → `/en/en/x/` (404). Ez az
 * `i18n` csatorna. A cikk-törzs sima Markdown/`<a>`: az érték MAGA az URL (`literal`).
 *
 * ⚠⚠ A LAP-BLOKK A KETTŐ KÖZÖTT ÁLL, és ez MÉRT eltérés a referenciától. A blokk-renderelők a bérlő
 * rétegében élnek, és nem egyformák: a legtöbb `urlFor`-ral renderel, de van, amelyik nyersen
 * (`setLinkHref` — az angol főoldal `/en/materials` értéke ott HELYES, és a referencia szabálya
 * `dupla-nyelvi-elotag`-ot jelentene rá; egy erre adott „javítás" az angol látogatót a magyar lapra
 * vinné). A mag nem tudja mezőnként, melyik renderelő melyik. Ezért a lap-blokk (`lap` csatorna):
 * előtag NÉLKÜL a forrás nyelvén ítélve, előtaggal ÚGY, AHOGY ÍRVA VAN — és az előtagos érték
 * darabszáma a `nemItelt.elotagosBlokkLink`-ben kimondva, nem elhallgatva.
 *
 * ⚠ ELTÉRÉSEK A REFERENCIÁTÓL, és miért:
 *   · nincs `lapos-regi-ut` — az a referencia-oldal régi URL-táblája, itt nincs ilyen;
 *   · nincs `nincs-ilyen-horgony` — ennek a magnak nincs horgony-leltára a blokkokhoz; a `#…` rész
 *     NEM ellenőrzött, és a tool leírása ezt kimondja;
 *   · ÚJ `nincs-ilyen-nyelven` (a lap van, csak nem ezen a nyelven), `archivalt-lap`
 *     (`pages-archive/`), `atiranyitott-ut` (a `siteMap` `redirectTo` csomópontja: 308-cal működik,
 *     de a célra kell mutatni).
 */
import { deriveBlocks } from '../cms/blocks.ts';
import { ASSET_NAME_RE, ASSET_URL_ELOTAG } from '../content-store/asset-nev.ts';

export const LINK_OKOK = [
  'nincs-ilyen-lap',
  'nincs-ilyen-nyelven',
  'rejtett-lap',
  'archivalt-lap',
  'nincs-ilyen-cikk',
  'nincs-ilyen-fajl',
  'nem-ellenorizheto',
  'rossz-alak',
  'dupla-nyelvi-elotag',
  'atiranyitott-ut',
  'sajat-domain-abszolut',
] as const;

export type LinkOk = (typeof LINK_OKOK)[number];

/**
 * Honnan jön a link. `menu`: a nav-dokumentum · `lap`: tár-lap · `cikk`: cikk-törzs · `keret`: a publikált
 * oldalkeret (`savbar.link`, `lablec.linkek`) · `kod`: a renderelő kódban rögzített cél (a fejléc gombja;
 * golive-dead-links D3).
 */
export type ForrasFajta = 'menu' | 'lap' | 'cikk' | 'keret' | 'kod';

export type LinkHely = {
  /** Lap-blokk vagy cikk-blokk azonosítója. */
  readonly blockId?: string;
  /** A mező útja a blokk `props`-án belül (`items/0/href`), vagy a fejlécben (`fej/…`). */
  readonly mezo?: string;
  /** Menüpontnál a felirat. */
  readonly felirat?: string;
};

export type LinkForras = {
  readonly fajta: ForrasFajta;
  /** Lapnál a nyilvános út (`/x`), cikknél a szlug, menünél `menu`. */
  readonly forras: string;
  /** A forrás nyelve — `i18n` csatornán EZ kerül a link elé. */
  readonly nyelv: string;
  readonly reteg: 'publikalt' | 'draft';
  readonly hely: LinkHely;
  readonly ertek: string;
  /**
   * `i18n`: a renderelő a forrás nyelvét MINDIG elé teszi (menü — `urlFor`, mérve a fejlécen és a
   * láblécen). `lap`: lap-blokk — az előtag NÉLKÜLI értéket a forrás nyelvén ítéljük, az előtagosat
   * úgy, ahogy írva van (l. a fejlécet). `literal`: az érték maga az URL (cikk-törzs).
   */
  readonly csatorna: 'i18n' | 'lap' | 'literal';
};

/** Egy kódbeli lap (a `siteMap` nem-dinamikus csomópontja) — csak amit az audit olvas. */
export type KodLap = { readonly huOnly?: boolean; readonly redirectTo?: string };

export type LinkKornyezet = {
  readonly nyelvek: readonly string[];
  readonly alapNyelv: string;
  /** Nyelvenként: nyilvános út → a PUBLIKÁLT réteg dokumentuma látható-e most. */
  readonly lapok: Readonly<Record<string, ReadonlyMap<string, 'lathato' | 'rejtett'>>>;
  /** Csak draftként létező lapok nyilvános útja (publikált dokumentum nélkül). */
  readonly csakDraft: ReadonlySet<string>;
  readonly archivalt: ReadonlySet<string>;
  /** Kódbeli lapok: nyilvános út → csomópont. ⚠ Csak ott számít, ahol a tárban NINCS dokumentum. */
  readonly kodLapok: ReadonlyMap<string, KodLap>;
  /** A PUBLIKÁLT cikkek szlugjai. */
  readonly cikkek: ReadonlySet<string>;
  /** A tárban létező, de nem publikált cikkek szlugjai. */
  readonly rejtettCikkek: ReadonlySet<string>;
  readonly sajatHostok: readonly string[];
  /** Asset-név → van-e; `'hiba'` = a tár nem válaszolt. `null` = az assetek NEM ellenőrzöttek. */
  readonly assetek: ReadonlyMap<string, boolean | 'hiba'> | null;
};

/** A javítási vázlat — SZÖVEG, nem írás. A szerkesztő dönt. */
export type Javitas = {
  /** A tool vagy ajtó-hívás, ami javítaná. */
  readonly muvelet: string;
  /** Az új érték, ha a tárból levezethető; különben `null`. */
  readonly uj: string | null;
};

export type LinkLelet = {
  readonly fajta: ForrasFajta;
  readonly forras: string;
  readonly nyelv: string;
  readonly reteg: 'publikalt' | 'draft';
  readonly hely: LinkHely;
  readonly ertek: string;
  readonly kod: LinkOk;
  /** A nyelv, amelyiken a célt ítéltük. */
  readonly celNyelv: string;
  /** Amit a böngésző ténylegesen kér, ha eltér a tárolt értéktől. */
  readonly megjelenik?: string;
  /** Szerkesztőnek szóló mondat, a javítással. */
  readonly javaslat: string;
  readonly javitas: Javitas;
};

/** A nem-lap gépi utak: elfogadottak, nem ítéljük őket. */
const RENDSZER_UTAK: ReadonlySet<string> = new Set(['/llms.txt', '/sitemap.xml', '/robots.txt']);
const FAJL_VEGZODES = /\.[a-z0-9]{2,5}$/i;
const CIKK_UT = /^\/articles\/([^/]+?)(?:\.html)?$/;

// ── A BEGYŰJTÉS ────────────────────────────────────────────────────────────────────────────────

/** Egy szövegben ülő linkek: egész-érték link, vagy beágyazott Markdown / `href="…"`. */
export function linkekSzovegben(s: string): string[] {
  const t = s.trim();
  if (t !== '' && !/\s/.test(t) && /^(\/|https?:\/\/)/i.test(t)) return [t];
  const ki: string[] = [];
  for (const m of s.matchAll(/\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g)) ki.push(m[1]);
  for (const m of s.matchAll(/href\s*=\s*["']([^"']+)["']/gi)) ki.push(m[1]);
  return ki.filter((u) => /^(\/|https?:\/\/|#)/i.test(u));
}

function bejar(ertek: unknown, ut: string[], ki: (mezo: string, s: string) => void): void {
  if (typeof ertek === 'string') ki(ut.join('/'), ertek);
  else if (Array.isArray(ertek)) ertek.forEach((e, i) => bejar(e, [...ut, String(i)], ki));
  else if (ertek !== null && typeof ertek === 'object') {
    for (const [k, v] of Object.entries(ertek)) bejar(v, [...ut, k], ki);
  }
}

type LapDok = { header?: unknown; blocks?: readonly { id?: string; props?: unknown }[] };

/** Egy lap-dokumentum linkjei: a fejléc és minden blokk `props`-fája, mező-úttal. */
export function linkekLapbol(doc: LapDok, forras: string, nyelv: string, reteg: 'publikalt' | 'draft'): LinkForras[] {
  const ki: LinkForras[] = [];
  const felvesz = (hely: LinkHely, s: string) => {
    for (const ertek of linkekSzovegben(s)) ki.push({ fajta: 'lap', forras, nyelv, reteg, hely, ertek, csatorna: 'lap' });
  };
  if (doc.header !== undefined) bejar(doc.header, ['fej'], (mezo, s) => felvesz({ mezo }, s));
  for (const b of doc.blocks ?? []) {
    bejar(b.props, [], (mezo, s) => felvesz({ ...(b.id !== undefined ? { blockId: b.id } : {}), mezo }, s));
  }
  return ki;
}

type MenuDok = { entries: readonly { href?: string; label: string; planned?: true }[] };

/** A menü linkjei. ⚠ A tervezett pont nem link (nincs `href`-je) — sosem jelentjük. */
export function linkekMenubol(nav: MenuDok, nyelv: string): LinkForras[] {
  return nav.entries
    .filter((e) => e.href !== undefined && e.planned !== true)
    .map((e) => ({
      fajta: 'menu' as const,
      forras: 'menu',
      nyelv,
      reteg: 'publikalt' as const,
      hely: { felirat: e.label },
      ertek: e.href!,
      csatorna: 'i18n' as const,
    }));
}

type KeretDok = {
  savbar?: { link?: { href?: unknown } };
  lablec?: { linkek?: readonly { key?: unknown; href?: unknown }[] };
  notFound?: { links?: readonly { key?: unknown; href?: unknown }[] };
  redirects?: { list?: readonly { from?: unknown; to?: unknown }[] };
};

/**
 * A publikált oldalkeret linkjei (golive-dead-links D1). A renderelő `keretHref`-fel, azaz `urlFor`-ral rakja ki
 * őket: `i18n` csatorna. A külső (`https://`) cél a külső körhöz megy, mint a többi forrásnál.
 */
export function linkekKeretbol(keret: KeretDok, nyelv: string): LinkForras[] {
  const ki: LinkForras[] = [];
  const felvesz = (mezo: string, href: unknown) => {
    if (typeof href !== 'string' || href.trim() === '') return;
    ki.push({ fajta: 'keret', forras: 'keret', nyelv, reteg: 'publikalt', hely: { mezo }, ertek: href, csatorna: 'i18n' });
  };
  felvesz('savbar.link', keret.savbar?.link?.href);
  (keret.lablec?.linkek ?? []).forEach((l, i) => felvesz(`lablec.linkek/${typeof l.key === 'string' ? l.key : i}`, l.href));
  // `editable-404` D4: the 404 page's links, the same way as the footer's.
  (keret.notFound?.links ?? []).forEach((l, i) => felvesz(`notFound.links/${typeof l.key === 'string' ? l.key : i}`, l.href));
  // `page-redirects` D5: a redirect's target is a link too, so a removed target page is reported; keyed by its row.
  (keret.redirects?.list ?? []).forEach((r, i) => felvesz(`redirects.list/${i}`, r.to));
  return ki;
}

/** Egy cikk-törzs linkjei, a `deriveBlocks` blokk-azonosítójával (a `cikk_blokk_ir` címzése). */
export function linkekCikkbol(body: string, slug: string, nyelv: string, reteg: 'publikalt' | 'draft'): LinkForras[] {
  const ki: LinkForras[] = [];
  for (const b of deriveBlocks(body)) {
    for (const ertek of linkekSzovegben(b.text)) {
      ki.push({ fajta: 'cikk', forras: slug, nyelv, reteg, hely: { blockId: b.id }, ertek, csatorna: 'literal' });
    }
  }
  return ki;
}

// ── AZ ÍTÉLET ──────────────────────────────────────────────────────────────────────────────────

/** Az érték, ahogy a böngésző kéri: `i18n` csatornán a forrás nyelve elé kerül (az `urlFor` szabálya). */
export function megjelenoUt(
  ertek: string,
  csatorna: 'i18n' | 'lap' | 'literal',
  forrasNyelv: string,
  alapNyelv: string,
  nyelvek: readonly string[] = [],
): string {
  const [ut] = ertek.split(/[?#]/, 1);
  if (csatorna === 'literal') return ut;
  if (csatorna === 'lap' && elotagos(ut, nyelvek)) return ut;
  const elotag = forrasNyelv === alapNyelv ? '' : `/${forrasNyelv}`;
  if (ut === '/' || ut === '') return elotag === '' ? '/' : `${elotag}/`;
  return `${elotag}${ut.startsWith('/') ? ut : `/${ut}`}/`.replace(/\/+$/, '/');
}

/** Nyelvi szegmenssel kezdődik-e az út (`/en/x`, `/hu`). */
function elotagos(ut: string, nyelvek: readonly string[]): boolean {
  return nyelvek.includes(ut.split('/').filter(Boolean)[0] ?? '');
}

/** A megjelenő útból a cél nyelve és a kanonikus út (záró perjel nélkül). */
function celje(megjelenik: string, nyelvek: readonly string[], alapNyelv: string): { nyelv: string; ut: string; maradek: boolean } {
  const sz = megjelenik.split('/').filter(Boolean);
  let nyelv = alapNyelv;
  if (sz.length > 0 && nyelvek.includes(sz[0])) nyelv = sz.shift()!;
  // ⚠ Ha a levágás UTÁN is nyelvi szegmens áll elöl, a link két előtagot visz (`/en/en/x/`).
  const maradek = sz.length > 0 && nyelvek.includes(sz[0]);
  return { nyelv, ut: `/${sz.join('/')}`, maradek };
}

function utolsoSzegmens(ut: string): string {
  return ut.split('/').filter(Boolean).at(-1) ?? '';
}

/** Egy azonos utolsó szegmensű LÁTHATÓ lap a cél nyelvén — csak ha pontosan egy van. */
function hasonloLap(k: LinkKornyezet, ut: string, nyelv: string): string | null {
  const vege = utolsoSzegmens(ut);
  if (vege === '') return null;
  const jeloltek = [...(k.lapok[nyelv] ?? new Map())]
    .filter(([p, a]) => a === 'lathato' && p !== ut && utolsoSzegmens(p) === vege)
    .map(([p]) => p);
  for (const [p] of k.kodLapok) if (!jeloltek.includes(p) && p !== ut && utolsoSzegmens(p) === vege) jeloltek.push(p);
  return jeloltek.length === 1 ? jeloltek[0] : null;
}

function vanATarban(k: LinkKornyezet, ut: string): boolean {
  return k.nyelvek.some((n) => k.lapok[n]?.has(ut)) || k.csakDraft.has(ut);
}

/** A lap-szabály: `null` = a látogató célba ér. */
function lapSzabaly(k: LinkKornyezet, ut: string, nyelv: string): { ok: LinkOk; uj?: string | null } | null {
  const cikk = CIKK_UT.exec(ut);
  if (cikk) return k.cikkek.has(cikk[1]) ? null : { ok: 'nincs-ilyen-cikk' };
  const allas = k.lapok[nyelv]?.get(ut);
  if (allas === 'lathato') return null;
  if (allas === 'rejtett') return { ok: 'rejtett-lap' };
  if (vanATarban(k, ut)) return k.csakDraft.has(ut) && !k.nyelvek.some((n) => k.lapok[n]?.has(ut)) ? { ok: 'rejtett-lap' } : { ok: 'nincs-ilyen-nyelven' };
  const kod = k.kodLapok.get(ut);
  if (kod !== undefined && !k.archivalt.has(ut)) {
    if (kod.redirectTo !== undefined) return { ok: 'atiranyitott-ut', uj: kod.redirectTo };
    if (kod.huOnly === true && nyelv !== 'hu') return { ok: 'nincs-ilyen-nyelven' };
    return null;
  }
  if (k.archivalt.has(ut)) return { ok: 'archivalt-lap', uj: hasonloLap(k, ut, nyelv) };
  return { ok: 'nincs-ilyen-lap', uj: hasonloLap(k, ut, nyelv) };
}

/** A javító művelet a forrás fajtája szerint — a mag MAI eszközeivel. */
function muveletFor(f: LinkForras): string {
  if (f.fajta === 'menu') {
    return 'edit_menu: `torol` a régi pontra, majd `beszur` az új href-fel (href-csere művelet nincs); terv, a mentés a szerkesztőé a Studio Menü fülén';
  }
  if (f.fajta === 'keret') {
    return `set_site_frame_field: a "${(f.hely.mezo ?? '').split('/')[0]}" mező (${f.nyelv}), a draftba. A közzététel a szerkesztőé.`;
  }
  if (f.fajta === 'kod') {
    return 'a cél a kódban rögzített: tedd közzé a céllapot, vagy tegyél kapcsolat-szakaszt a lapra';
  }
  if (f.fajta === 'cikk') {
    return `cikk_blokk_ir: szlug "${f.forras}", blokk "${f.hely.blockId ?? '?'}" — a link címét cseréld a blokk szövegében (a draftba ír)`;
  }
  if (f.hely.mezo?.startsWith('fej/')) {
    return `az ajtó fejIr("${f.hely.mezo.slice(4)}", …)-ja a megnyitott ${f.forras} lapon (${f.nyelv}), a draftba`;
  }
  return `az ajtó mezoIr("${f.hely.blockId ?? '?'}", "${f.hely.mezo ?? '?'}", …)-ja a megnyitott ${f.forras} lapon (${f.nyelv}), a draftba`;
}

const SZOVEG: Record<LinkOk, (e: string, n: string, uj: string | null) => string> = {
  'nincs-ilyen-lap': (e, n, uj) =>
    `A link (${e}) olyan lapra mutat, ami ${n} nyelven nem létezik — a látogató 404-et kap.` +
    (uj ? ` Hasonló látható lap: ${uj}.` : ' Válassz létező célt (get_site_structure), vagy vedd ki a linket.'),
  'nincs-ilyen-nyelven': (e, n) =>
    `A link (${e}) célja létezik, de ${n} nyelven nincs változata — a látogató 404-et kap. Hozd létre a változatot (create_language_variant), vagy mutass ezen a nyelven létező lapra.`,
  'rejtett-lap': (e, n) =>
    `A link (${e}) célja ${n} nyelven nincs élesítve — a látogató 404-et kap. Az élesítés a szerkesztőé (Studio), vagy válassz látható célt.`,
  'archivalt-lap': (e, _n, uj) =>
    `A link (${e}) archivált lapra mutat — a látogató 404-et kap.` + (uj ? ` Hasonló látható lap: ${uj}.` : ' Mutass másik lapra, vagy a szerkesztő állítsa vissza a lapot.'),
  'nincs-ilyen-cikk': (e) =>
    `A link (${e}) olyan cikkre mutat, ami nincs publikálva — a látogató 404-et kap. A cikk élesítése a szerkesztőé (Studio cikk-nézet), vagy vedd ki a linket.`,
  'nincs-ilyen-fajl': (e) =>
    `A hivatkozott fájl (${e}) nincs a tárban — a kép nem töltődik be. Tölts fel újat (create_image_upload → set_block_image).`,
  'nem-ellenorizheto': (e) =>
    `A fájl (${e}) létezését nem sikerült ellenőrizni (a tár nem válaszolt) — ez NEM azt jelenti, hogy hiányzik. Futtasd újra később.`,
  'rossz-alak': (e) =>
    `Hibás alakú cím (${e}). Belső lapra a kanonikus utat add meg (\`/lap\`), képre a feltöltés \`/api/assets/<név>\` címét, külsőre teljes https:// címet.`,
  'dupla-nyelvi-elotag': (e, n, uj) =>
    `A link (${e}) nyelvi előtagot visel, de a lap maga is elé teszi a nyelvet (${n}) — a látogató 404-et kap. Írd előtag nélkül: ${uj ?? '/…'}.`,
  'atiranyitott-ut': (e, _n, uj) =>
    `A link (${e}) régi útra mutat, ami csak 308-as átirányítással működik. Mutass közvetlenül a célra: ${uj ?? '?'}.`,
  'sajat-domain-abszolut': (e, _n, uj) =>
    `Abszolút cím a saját domainre (${e}) — más hoszton (előnézet, új domain) a régi helyre visz. Írd relatív címre: ${uj ?? '/…'}.`,
};

function hostja(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function relativ(url: string): string {
  const u = new URL(url);
  return `${u.pathname}${u.search}${u.hash}`;
}

/** Mit NEM ítéltünk meg, darabra — hogy a válasz kimondja, ne hallgasson róla. */
export type NemItelt = {
  horgony: number;
  statikusFajl: number;
  rendszerUt: number;
  asset: number;
  /** Nyelvi előtagos lap-blokk link: ahogy írva van ítélve — egy `urlFor`-os blokk megduplázná. */
  elotagosBlokkLink: number;
};

export function linkAudit(forrasok: readonly LinkForras[], k: LinkKornyezet): { leletek: LinkLelet[]; nemItelt: NemItelt } {
  const leletek: LinkLelet[] = [];
  const nemItelt: NemItelt = { horgony: 0, statikusFajl: 0, rendszerUt: 0, asset: 0, elotagosBlokkLink: 0 };
  const sajat = new Set(k.sajatHostok.map((h) => h.toLowerCase()));

  for (const f of forrasok) {
    const lelet = (kod: LinkOk, celNyelv: string, uj: string | null, megjelenik?: string) =>
      leletek.push({
        fajta: f.fajta,
        forras: f.forras,
        nyelv: f.nyelv,
        reteg: f.reteg,
        hely: f.hely,
        ertek: f.ertek,
        kod,
        celNyelv,
        ...(megjelenik !== undefined && megjelenik !== f.ertek ? { megjelenik } : {}),
        javaslat: SZOVEG[kod](f.ertek, celNyelv, uj),
        javitas: { muvelet: muveletFor(f), uj },
      });
    const ertek = f.ertek.trim();

    if (ertek.startsWith('#')) {
      nemItelt.horgony++;
      continue;
    }

    if (/^https?:\/\//i.test(ertek) || ertek.startsWith('//')) {
      const teljes = ertek.startsWith('//') ? `https:${ertek}` : ertek;
      const h = hostja(teljes);
      if (h === null) lelet('rossz-alak', f.nyelv, null);
      else if (sajat.has(h)) lelet('sajat-domain-abszolut', f.nyelv, relativ(teljes));
      continue;
    }

    if (!ertek.startsWith('/')) {
      lelet('rossz-alak', f.nyelv, null);
      continue;
    }

    const [ut] = ertek.split(/[?#]/, 1);
    if (ut.startsWith(ASSET_URL_ELOTAG)) {
      const nev = ut.slice(ASSET_URL_ELOTAG.length);
      if (!ASSET_NAME_RE.test(nev)) {
        lelet('rossz-alak', f.nyelv, null);
        continue;
      }
      const van = k.assetek?.get(nev);
      if (k.assetek === null || van === undefined) nemItelt.asset++;
      else if (van === 'hiba') lelet('nem-ellenorizheto', f.nyelv, null);
      else if (!van) lelet('nincs-ilyen-fajl', f.nyelv, null);
      continue;
    }
    if (ut.startsWith('/api/') || RENDSZER_UTAK.has(ut.replace(/\/$/, ''))) {
      nemItelt.rendszerUt++;
      continue;
    }
    if (FAJL_VEGZODES.test(ut) && !CIKK_UT.test(ut)) {
      nemItelt.statikusFajl++;
      continue;
    }
    // A cikk a nyelvi szegmensen KÍVÜL él (`/articles/…`): a nyelv nem kerül elé, és nem is számít.
    const cikkCel = CIKK_UT.exec(ut.replace(/\/$/, ''));
    if (cikkCel) {
      const r = lapSzabaly(k, `/articles/${cikkCel[1]}`, f.nyelv);
      if (r) lelet(r.ok, f.nyelv, r.uj ?? null);
      continue;
    }

    if (f.csatorna === 'lap' && elotagos(ut, k.nyelvek)) nemItelt.elotagosBlokkLink++;
    const megjelenik = megjelenoUt(ertek, f.csatorna, f.nyelv, k.alapNyelv, k.nyelvek);
    const cel = celje(megjelenik, k.nyelvek, k.alapNyelv);
    if (cel.maradek) {
      lelet('dupla-nyelvi-elotag', cel.nyelv, celje(ut, k.nyelvek, k.alapNyelv).ut, megjelenik);
      continue;
    }
    const r = lapSzabaly(k, cel.ut, cel.nyelv);
    if (r) lelet(r.ok, cel.nyelv, r.uj ?? null, megjelenik);
  }
  return { leletek, nemItelt };
}

/**
 * A cap SORRENDJE — a referencia mért tanulsága: gyűjtési sorrendben vágva az első 200 lelet csupa
 * hiányzó kép volt, és elfedte a lap-linkeket. Ami a látogatót 404-be viszi, az előbb.
 */
const SORREND: readonly LinkOk[] = [
  'dupla-nyelvi-elotag',
  'nincs-ilyen-lap',
  'nincs-ilyen-nyelven',
  'rejtett-lap',
  'archivalt-lap',
  'nincs-ilyen-cikk',
  'atiranyitott-ut',
  'rossz-alak',
  'sajat-domain-abszolut',
  'nincs-ilyen-fajl',
  'nem-ellenorizheto',
];

export type LeletCsoport = {
  readonly fajta: ForrasFajta;
  readonly forras: string;
  readonly nyelv: string;
  readonly reteg: 'publikalt' | 'draft';
  readonly leletek: Omit<LinkLelet, 'fajta' | 'forras' | 'nyelv' | 'reteg'>[];
};

/** Legfeljebb `max` lelet, forrásonként és nyelvenként csoportosítva; a kódonkénti szám az ÖSSZESRE. */
export function csoportositLeleteket(leletek: readonly LinkLelet[], max = 200) {
  const kodonkent: Partial<Record<LinkOk, number>> = {};
  for (const l of leletek) kodonkent[l.kod] = (kodonkent[l.kod] ?? 0) + 1;
  const rendezett = [...leletek].sort((a, b) => SORREND.indexOf(a.kod) - SORREND.indexOf(b.kod));
  const csoportok = new Map<string, LeletCsoport>();
  for (const l of rendezett.slice(0, max)) {
    const kulcs = `${l.fajta}\u0000${l.forras}\u0000${l.nyelv}\u0000${l.reteg}`;
    let g = csoportok.get(kulcs);
    if (g === undefined) {
      g = { fajta: l.fajta, forras: l.forras, nyelv: l.nyelv, reteg: l.reteg, leletek: [] };
      csoportok.set(kulcs, g);
    }
    const { fajta: _f, forras: _s, nyelv: _n, reteg: _r, ...tobbi } = l;
    g.leletek.push(tobbi);
  }
  return { osszesen: leletek.length, levagva: leletek.length > max, kodonkent, forrasok: [...csoportok.values()] };
}
