/**
 * THE SITE FRAME — `design-import-complete` 2.1, design D3.
 *
 * The site-wide presentation texts and links no page owns, one document per locale:
 *
 *   { v: 1,
 *     savbar?:    { szoveg, link?: { cimke, href } },          — the announcement bar
 *     lablec?:    { szoveg?, linkek?: [{ key, cimke, href }] }, — the footer's text and links (external allowed)
 *     kapcsolat?: { bevezeto? },                                — the contact section's paragraph
 *     fejlec?:    { gomb? } }                                   — the header's call-to-action label (the design's
 *                                                                 „Kérj ingyenes felmérést" in place of the kit's „Kapcsolat")
 *
 * Closed fields (principle 12). No company FACT lives here: the phone, e-mail, tax number, address, area and description
 * are `ceg.json` (design D3a), so one fact never has two sources.
 *
 * Two layers, as pages have: the draft (`oldal-keret-draft.<locale>.json`) that the Studio and the MCP write, and the
 * published version (`oldal-keret.<locale>.json`) that only a person's publish writes and the site reads.
 *
 * A fault names the FIELD and the fix, never the value.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */

export type KeretReteg = 'draft' | 'publikalt';

/** The store key of one locale's frame in one layer (relative to the content root, like `ceg.json`). */
export function keretKulcs(locale: string, reteg: KeretReteg): string {
  if (!/^[a-z]{2}$/.test(locale)) throw new Error(`[oldal-keret] ismeretlen nyelvkód: kétbetűs kód kell (pl. hu)`);
  return reteg === 'draft' ? `oldal-keret-draft.${locale}.json` : `oldal-keret.${locale}.json`;
}

export type KeretLink = { readonly cimke: string; readonly href: string };
export type LablecLink = KeretLink & { readonly key: string };

export type OldalKeret = {
  readonly v: 1;
  readonly savbar?: { readonly szoveg: string; readonly link?: KeretLink };
  readonly lablec?: { readonly szoveg?: string; readonly linkek?: readonly LablecLink[] };
  readonly kapcsolat?: { readonly bevezeto?: string };
  readonly fejlec?: { readonly gomb?: string };
  /** The 404 page's words and links (`editable-404` D1). New data, so English field names. */
  readonly notFound?: { readonly title?: string; readonly text?: string; readonly links?: readonly LablecLink[] };
  /** Permanent redirects from old paths of this locale (`page-redirects` D1). New data, so English field names. */
  readonly redirects?: { readonly list: readonly Redirect[] };
};

/** One redirect row: `from` is a path of this locale without its prefix, `to` a site path of the same site. */
export type Redirect = { readonly from: string; readonly to: string };

/** The limits, one place: the Studio view shows them, the validator enforces them. */
export const KERET_KORLAT = {
  savbarSzoveg: 240,
  lablecSzoveg: 400,
  bevezeto: 600,
  gomb: 40,
  cimke: 60,
  linkek: 12,
  href: 500,
  notFoundTitle: 80,
  notFoundText: 400,
  notFoundLinks: 4,
  redirects: 200,
  redirectFrom: 300,
} as const;

/**
 * The fields a caller may set one at a time (the MCP's `set_site_frame_field`, the Studio view's save). A `null` value
 * removes the field; removing a group's last field removes the group.
 */
export const KERET_UTAK = ['savbar.szoveg', 'savbar.link', 'lablec.szoveg', 'lablec.linkek', 'kapcsolat.bevezeto', 'fejlec.gomb', 'notFound.title', 'notFound.text', 'notFound.links', 'redirects.list'] as const;
export type KeretUt = (typeof KERET_UTAK)[number];

/** A sample line from a template: never a real value, and never public (the same rule as `ceg.json`). */
const MINTA_RE = /\b(?:MINTA|SAMPLE)\s*:/i;
const KULCS_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
/** A block id after `#`, as the page model writes it. */
export const HORGONY_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export type KeretHiba = { readonly mezo: string; readonly uzenet: string };

const szoveg = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.trim() !== '' && v.length <= max && !/[\u0000-\u0008\u000b-\u001f]/.test(v);

/**
 * A link target: a site path (`/…`, an optional `#<block id>` after it) or an `https://` address. Nothing else: no
 * `http:`, no `javascript:`, no protocol-relative `//host`, no relative path.
 */
export function celHiba(href: unknown): string | null {
  if (typeof href !== 'string' || href.trim() === '' || href.length > KERET_KORLAT.href || /\s/.test(href)) {
    return `nem üres, szóköz nélküli cél kell (legfeljebb ${KERET_KORLAT.href} karakter)`;
  }
  if (href.startsWith('/')) {
    if (href.startsWith('//')) return 'oldalon belüli út („/…”) vagy https-cím kell, nem „//”-rel kezdődő cím';
    // a browser reads `\` as `/` in an https URL, so `/\host` would leave the site (`page-redirects` review C1)
    if (/[\\\u0000-\u001f\u007f]/.test(href)) return 'az útban nem lehet „\\” jel és vezérlőkarakter';
    const hash = href.indexOf('#');
    if (hash !== -1 && !HORGONY_RE.test(href.slice(hash + 1))) return 'a „#” után egy blokk azonosítója kell (betű, szám, - és _)';
    return null;
  }
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return 'oldalon belüli út („/…”) vagy teljes https-cím kell';
  }
  if (u.protocol !== 'https:') return 'csak https-cím lehet külső cél';
  if (u.username !== '' || u.password !== '') return 'a címben nem lehet felhasználónév vagy jelszó';
  return null;
}

/** The document's faults; empty = valid. Each names the field and what it must look like. */
export function keretHibai(raw: unknown): KeretHiba[] {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return [{ mezo: '(dokumentum)', uzenet: 'objektum kell legyen' }];
  const d = raw as Record<string, unknown>;
  const h: KeretHiba[] = [];
  const hiba = (mezo: string, uzenet: string) => h.push({ mezo, uzenet });
  const minta = (mezo: string, v: unknown) => {
    if (typeof v === 'string' && MINTA_RE.test(v)) hiba(mezo, 'mintaszöveg („MINTA:”), írd be a valódi szöveget');
  };
  const objektum = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
  const csakEzek = (mezo: string, o: Record<string, unknown>, engedett: readonly string[]) => {
    for (const k of Object.keys(o)) if (!engedett.includes(k)) hiba(`${mezo}.${k}`, 'ismeretlen mező');
  };
  const link = (mezo: string, v: unknown, kulccsal: boolean) => {
    if (!objektum(v)) return hiba(mezo, kulccsal ? '{key, cimke, href} kell' : '{cimke, href} kell');
    csakEzek(mezo, v, kulccsal ? ['key', 'cimke', 'href'] : ['cimke', 'href']);
    if (kulccsal && (typeof v.key !== 'string' || !KULCS_RE.test(v.key))) hiba(`${mezo}.key`, 'kisbetűs azonosító kell (a–z, 0–9, -; legfeljebb 40 karakter)');
    if (!szoveg(v.cimke, KERET_KORLAT.cimke)) hiba(`${mezo}.cimke`, `felirat kell, legfeljebb ${KERET_KORLAT.cimke} karakter`);
    else minta(`${mezo}.cimke`, v.cimke);
    const c = celHiba(v.href);
    if (c) hiba(`${mezo}.href`, c);
  };

  const linkLista = (mezo: string, t: unknown, max: number) => {
    if (!Array.isArray(t) || t.length === 0 || t.length > max) return hiba(mezo, `1–${max} link listája kell`);
    t.forEach((x, i) => link(`${mezo}[${i}]`, x, true));
    const kulcsok = t.map((x) => (objektum(x) ? x.key : undefined)).filter((k): k is string => typeof k === 'string');
    if (new Set(kulcsok).size !== kulcsok.length) hiba(mezo, 'két linknek ugyanaz a kulcsa (key)');
  };

  for (const k of Object.keys(d)) if (!['v', 'savbar', 'lablec', 'kapcsolat', 'fejlec', 'notFound', 'redirects'].includes(k)) hiba(k, 'ismeretlen mező');
  if (d.v !== 1) hiba('v', '1 kell legyen');

  if ('savbar' in d) {
    const s = d.savbar;
    if (!objektum(s)) hiba('savbar', '{szoveg, link?} kell');
    else {
      csakEzek('savbar', s, ['szoveg', 'link']);
      if (!szoveg(s.szoveg, KERET_KORLAT.savbarSzoveg)) hiba('savbar.szoveg', `szöveg kell, legfeljebb ${KERET_KORLAT.savbarSzoveg} karakter`);
      else minta('savbar.szoveg', s.szoveg);
      if ('link' in s) link('savbar.link', s.link, false);
    }
  }

  if ('lablec' in d) {
    const l = d.lablec;
    if (!objektum(l)) hiba('lablec', '{szoveg?, linkek?} kell');
    else {
      csakEzek('lablec', l, ['szoveg', 'linkek']);
      if (!('szoveg' in l) && !('linkek' in l)) hiba('lablec', 'üres: legalább a szöveg vagy egy link kell, különben hagyd el');
      if ('szoveg' in l) {
        if (!szoveg(l.szoveg, KERET_KORLAT.lablecSzoveg)) hiba('lablec.szoveg', `szöveg kell, legfeljebb ${KERET_KORLAT.lablecSzoveg} karakter`);
        else minta('lablec.szoveg', l.szoveg);
      }
      if ('linkek' in l) linkLista('lablec.linkek', l.linkek, KERET_KORLAT.linkek);
    }
  }

  if ('kapcsolat' in d) {
    const k = d.kapcsolat;
    if (!objektum(k)) hiba('kapcsolat', '{bevezeto?} kell');
    else {
      csakEzek('kapcsolat', k, ['bevezeto']);
      if (!('bevezeto' in k)) hiba('kapcsolat', 'üres: a bevezető kell, különben hagyd el');
      else if (!szoveg(k.bevezeto, KERET_KORLAT.bevezeto)) hiba('kapcsolat.bevezeto', `szöveg kell, legfeljebb ${KERET_KORLAT.bevezeto} karakter`);
      else minta('kapcsolat.bevezeto', k.bevezeto);
    }
  }

  if ('fejlec' in d) {
    const f = d.fejlec;
    if (!objektum(f)) hiba('fejlec', '{gomb?} kell');
    else {
      csakEzek('fejlec', f, ['gomb']);
      if (!('gomb' in f)) hiba('fejlec', 'üres: a gomb felirata kell, különben hagyd el');
      else if (!szoveg(f.gomb, KERET_KORLAT.gomb)) hiba('fejlec.gomb', `szöveg kell, legfeljebb ${KERET_KORLAT.gomb} karakter`);
      else minta('fejlec.gomb', f.gomb);
    }
  }

  if ('notFound' in d) {
    const n = d.notFound;
    if (!objektum(n)) hiba('notFound', '{title?, text?, links?} kell');
    else {
      csakEzek('notFound', n, ['title', 'text', 'links']);
      if (!('title' in n) && !('text' in n) && !('links' in n)) hiba('notFound', 'üres: legalább a cím, a szöveg vagy egy link kell, különben hagyd el');
      if ('title' in n) {
        if (!szoveg(n.title, KERET_KORLAT.notFoundTitle)) hiba('notFound.title', `szöveg kell, legfeljebb ${KERET_KORLAT.notFoundTitle} karakter`);
        else minta('notFound.title', n.title);
      }
      if ('text' in n) {
        if (!szoveg(n.text, KERET_KORLAT.notFoundText)) hiba('notFound.text', `szöveg kell, legfeljebb ${KERET_KORLAT.notFoundText} karakter`);
        else minta('notFound.text', n.text);
      }
      if ('links' in n) linkLista('notFound.links', n.links, KERET_KORLAT.notFoundLinks);
    }
  }

  if ('redirects' in d) {
    const r = d.redirects;
    if (!objektum(r)) hiba('redirects', '{list} kell');
    else {
      csakEzek('redirects', r, ['list']);
      for (const f of redirectListFaults(r.list)) hiba(f.mezo, f.uzenet);
    }
  }
  return h;
}

/**
 * A redirect source as stored and as matched (`page-redirects` D1): each segment URL-decoded, NFC, lower case; no
 * trailing slash. `null` when it is not a path this list can hold (no leading `/`, an empty segment, a dot, a query,
 * a fragment, whitespace, a control character, or the home page itself).
 */
export function redirectPath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || /[?#\s\u0000-\u001f\\]/.test(trimmed)) return null;
  const segments = trimmed.slice(1).split('/');
  const out: string[] = [];
  for (const seg of segments) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(seg);
    } catch {
      return null;
    }
    // a dot: the proxy hands a file-like path to no page route, so such a row could never fire (`page-redirects` D1)
    if (decoded === '' || decoded.includes('.') || /[\/?#\s\u0000-\u001f]/.test(decoded)) return null;
    out.push(decoded.normalize('NFC').toLowerCase());
  }
  if (out.length === 0) return null;
  const path = `/${out.join('/')}`;
  return path.length <= KERET_KORLAT.redirectFrom ? path : null;
}

/** A `to` the serving can use as it is: the home page, or a path `redirectPath` accepts, each with an optional `#block`. */
function isRedirectTarget(to: string): boolean {
  const i = to.indexOf('#');
  const path = i < 0 ? to : to.slice(0, i);
  return path === '/' || redirectPath(path) !== null;
}

/** The site path a redirect's `to` names (without `#…`, normalised like a `from`), or `null` for an https target. */
function redirectTargetPath(to: string): string | null {
  if (!to.startsWith('/')) return null;
  const i = to.indexOf('#');
  return redirectPath(i < 0 ? to : to.slice(0, i));
}

/** The faults of a redirect list: shape, stored form, uniqueness, loops and chains, the cap. */
export function redirectListFaults(t: unknown): KeretHiba[] {
  const h: KeretHiba[] = [];
  const mezo = 'redirects.list';
  if (!Array.isArray(t) || t.length === 0 || t.length > KERET_KORLAT.redirects) return [{ mezo, uzenet: `1–${KERET_KORLAT.redirects} átirányítás listája kell` }];
  const froms = new Map<string, number>();
  t.forEach((x, i) => {
    const m = `${mezo}[${i}]`;
    if (x === null || typeof x !== 'object' || Array.isArray(x)) return void h.push({ mezo: m, uzenet: '{from, to} kell' });
    const row = x as Record<string, unknown>;
    for (const k of Object.keys(row)) if (k !== 'from' && k !== 'to') h.push({ mezo: `${m}.${k}`, uzenet: 'ismeretlen mező' });
    const from = redirectPath(row.from);
    if (from === null || from !== row.from) {
      h.push({ mezo: `${m}.from`, uzenet: 'a régi cím az oldalon belüli út kell, „/”-rel kezdve, kisbetűvel, záró „/”, pont, „?” és „#” nélkül; a kezdőlap nem lehet' });
    } else if (froms.has(from)) {
      h.push({ mezo: `${m}.from`, uzenet: `ugyanez a régi cím már szerepel a(z) ${froms.get(from)! + 1}. sorban` });
    } else froms.set(from, i);
    const c = celHiba(row.to);
    if (c) h.push({ mezo: `${m}.to`, uzenet: c });
    // internal targets only (`page-redirects` D1): a planted row must not send the site's visitors elsewhere
    else if (typeof row.to === 'string' && !row.to.startsWith('/')) h.push({ mezo: `${m}.to`, uzenet: 'az új cím az oldalon belüli út kell („/…”), külső címre nem lehet átirányítani' });
    // a target the loop and chain checks cannot normalise is refused, never skipped (review C2: `?`, `..`, empty segments)
    else if (typeof row.to === 'string' && !isRedirectTarget(row.to)) h.push({ mezo: `${m}.to`, uzenet: 'az új cím egy lap útja kell, „?”, pont és üres szakasz nélkül (például „/arak” vagy „/arak#csomagok”)' });
  });
  if (h.length > 0) return h;
  t.forEach((x, i) => {
    const row = x as Redirect;
    const target = redirectTargetPath(row.to);
    if (target === null) return;
    if (target === row.from) h.push({ mezo: `${mezo}[${i}].to`, uzenet: 'a sor önmagára mutat: az új cím más legyen, mint a régi' });
    else if (froms.has(target)) h.push({ mezo: `${mezo}[${i}].to`, uzenet: `az új cím egy másik sor régi címe (${froms.get(target)! + 1}. sor): írd be egyenesen a végső címet, láncot ne` });
  });
  return h;
}

/** The redirect row for a visited path of this locale (`page-redirects` D2), or `null`. */
export function findRedirect(k: OldalKeret | null, visited: string): Redirect | null {
  const list = k?.redirects?.list;
  if (!list || list.length === 0) return null;
  const path = redirectPath(visited);
  if (path === null) return null;
  return list.find((r) => r.from === path) ?? null;
}

/**
 * Where the catch-all sends a visitor of an unknown path (`page-redirects` D2): the row's `to` with the locale prefix,
 * built like a menu link (`keretHref` + `pathUrl`), or `null` when no row matches. `rest` is the catch-all's segments.
 */
export function redirectTarget(k: OldalKeret | null, rest: readonly string[], pathUrl: (path: string) => string): string | null {
  const row = findRedirect(k, `/${rest.join('/')}`);
  return row === null ? null : keretHref(row.to, pathUrl);
}

/** Runtime validation: a valid document, or THROWS naming the faulty fields (never the values). */
export function validateKeret(raw: unknown, forras: string): OldalKeret {
  const h = keretHibai(raw);
  if (h.length > 0) throw new Error(`[oldal-keret] érvénytelen keret — ${forras}: ${h.map((x) => `${x.mezo}: ${x.uzenet}`).join('; ')}`);
  return raw as OldalKeret;
}

/**
 * The next document after setting ONE field (`KERET_UTAK`). `null` removes the field, and a group left empty goes
 * with it. Trims strings. Does NOT validate; the caller validates the result, so a refusal names the field as sent.
 */
export function keretValtozas(regi: OldalKeret | null, ut: KeretUt, ertek: unknown): Record<string, unknown> {
  const trim = (v: unknown): unknown =>
    typeof v === 'string' ? v.trim() : Array.isArray(v) ? v.map(trim) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trim(x)])) : v;
  const ki = JSON.parse(JSON.stringify(regi ?? { v: 1 })) as Record<string, Record<string, unknown> | number>;
  ki.v = 1;
  const [csoport, mezo] = ut.split('.') as [string, string];
  const cs = { ...((ki[csoport] as Record<string, unknown> | undefined) ?? {}) };
  if (ertek === null) delete cs[mezo];
  else if (ut === 'redirects.list') cs[mezo] = normaliseRedirects(trim(ertek));
  else cs[mezo] = trim(ertek);
  if (Object.keys(cs).length === 0) delete ki[csoport];
  else ki[csoport] = cs;
  return ki;
}

/** A sent redirect list with each well-formed `from` in its stored form; anything else is left for the validator. */
function normaliseRedirects(v: unknown): unknown {
  if (!Array.isArray(v)) return v;
  return v.map((row) => {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) return row;
    const from = redirectPath((row as Record<string, unknown>).from);
    return from === null ? row : { ...row, from };
  });
}

/** The file's bytes: stable key order, trailing newline. Validates first. */
export function keretJson(k: OldalKeret): string {
  validateKeret(k, 'írás');
  const ki: Record<string, unknown> = { v: 1 };
  if (k.savbar) ki.savbar = { szoveg: k.savbar.szoveg, ...(k.savbar.link ? { link: { cimke: k.savbar.link.cimke, href: k.savbar.link.href } } : {}) };
  if (k.lablec)
    ki.lablec = {
      ...(k.lablec.szoveg !== undefined ? { szoveg: k.lablec.szoveg } : {}),
      ...(k.lablec.linkek ? { linkek: k.lablec.linkek.map((l) => ({ key: l.key, cimke: l.cimke, href: l.href })) } : {}),
    };
  if (k.kapcsolat) ki.kapcsolat = { ...(k.kapcsolat.bevezeto !== undefined ? { bevezeto: k.kapcsolat.bevezeto } : {}) };
  if (k.fejlec) ki.fejlec = { ...(k.fejlec.gomb !== undefined ? { gomb: k.fejlec.gomb } : {}) };
  if (k.notFound)
    ki.notFound = {
      ...(k.notFound.title !== undefined ? { title: k.notFound.title } : {}),
      ...(k.notFound.text !== undefined ? { text: k.notFound.text } : {}),
      ...(k.notFound.links ? { links: k.notFound.links.map((l) => ({ key: l.key, cimke: l.cimke, href: l.href })) } : {}),
    };
  if (k.redirects) ki.redirects = { list: k.redirects.list.map((r) => ({ from: r.from, to: r.to })) };
  return `${JSON.stringify(ki, null, 2)}\n`;
}

/** Every text and link target of a frame, for the import's coverage gate (T9, design D2). */
export function keretSzovegek(k: OldalKeret): { readonly szovegek: readonly string[]; readonly celok: readonly string[] } {
  const szovegek: string[] = [];
  const celok: string[] = [];
  if (k.savbar) {
    szovegek.push(k.savbar.szoveg);
    if (k.savbar.link) (szovegek.push(k.savbar.link.cimke), celok.push(k.savbar.link.href));
  }
  if (k.lablec?.szoveg) szovegek.push(k.lablec.szoveg);
  for (const l of k.lablec?.linkek ?? []) (szovegek.push(l.cimke), celok.push(l.href));
  if (k.kapcsolat?.bevezeto) szovegek.push(k.kapcsolat.bevezeto);
  if (k.fejlec?.gomb) szovegek.push(k.fejlec.gomb);
  if (k.notFound?.title) szovegek.push(k.notFound.title);
  if (k.notFound?.text) szovegek.push(k.notFound.text);
  for (const l of k.notFound?.links ?? []) (szovegek.push(l.cimke), celok.push(l.href));
  for (const r of k.redirects?.list ?? []) celok.push(r.to);
  return { szovegek, celok };
}

/** The value one field path holds in a frame, or `null` when the frame (or the field) is absent. */
export type KeretErtek = {
  readonly 'savbar.szoveg': string;
  readonly 'savbar.link': KeretLink;
  readonly 'lablec.szoveg': string;
  readonly 'lablec.linkek': readonly LablecLink[];
  readonly 'kapcsolat.bevezeto': string;
  readonly 'fejlec.gomb': string;
  readonly 'notFound.title': string;
  readonly 'notFound.text': string;
  readonly 'notFound.links': readonly LablecLink[];
  readonly 'redirects.list': readonly Redirect[];
};

export function keretErtek<U extends KeretUt>(k: OldalKeret | null, ut: U): KeretErtek[U] | null {
  if (k === null) return null;
  const [csoport, mezo] = ut.split('.') as [keyof Omit<OldalKeret, 'v'>, string];
  const cs = k[csoport] as Record<string, unknown> | undefined;
  const v = cs?.[mezo];
  return v === undefined ? null : (v as KeretErtek[U]);
}

/**
 * A frame link's `href` as the page writes it: https stays as it is; a site path goes through the site's own URL
 * builder (`urlFor`: locale prefix, trailing slash), and its `#block` anchor is kept after it.
 */
export function keretHref(href: string, utUrl: (ut: string) => string): string {
  if (href.startsWith('https://')) return href;
  const i = href.indexOf('#');
  const ut = (i < 0 ? href : href.slice(0, i)).replace(/\/+$/, '') || '/';
  return utUrl(ut) + (i < 0 ? '' : href.slice(i));
}

/** A footer link's key from its label: lower case, a–z 0–9 and dashes, unique in the list (the Studio and the MCP). */
export function linkKulcs(cimke: string, foglalt: ReadonlySet<string>): string {
  const alap =
    cimke
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'link';
  let k = alap;
  for (let i = 2; foglalt.has(k); i++) k = `${alap}-${i}`;
  return k;
}
