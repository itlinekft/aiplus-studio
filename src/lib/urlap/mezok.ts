/**
 * THE CONTACT FORM'S FIELD SCHEMA — `first-tenant-fixes` 1.1, design D1, spec `site-contact`.
 *
 * A contact block (`contact-section`, `landing-contact`) has a form only when it carries `urlap`. Its fields
 * come from a closed list of kinds (principle 12); a block that names any other kind or key is invalid, so it
 * cannot be saved or published. `urlap` without `mezok` gets the default set: name, email, message, all required.
 *
 * ⚠ PURE MODULE: the client form component and `block-model.ts` import it, so no server dependency goes here.
 */
import { LANDING_PATH } from '../blocks/document-key.ts';
import { KEY_FIELD, isValidKey } from '../blocks/item-key.ts';
import type { NewsletterSignup } from '../newsletter/block.ts';

/** The closed list of field kinds. The order is the order of the error sentence. */
export const MEZO_FAJTAK = ['nev', 'ceg', 'telefon', 'email', 'valasztas', 'uzenet', 'szoveg', 'radio', 'jelolo', 'datum'] as const;
export type MezoFajta = (typeof MEZO_FAJTAK)[number];

/** The longest accepted value per kind, in characters (after trimming). */
export const ERTEK_HATAR: Readonly<Record<MezoFajta, number>> = {
  nev: 120,
  ceg: 160,
  telefon: 40,
  email: 254,
  valasztas: 120,
  uzenet: 4000,
  // `form-field-types` D1: a short free text, one of the radio options, the checkbox's „igen”, a `YYYY-MM-DD` date.
  szoveg: 200,
  radio: 120,
  jelolo: 4,
  datum: 10,
};

/** `form-field-types` D1: the kinds that list options, and the text-like kinds that may carry a placeholder. */
export const OPCIOS_FAJTAK: readonly MezoFajta[] = ['valasztas', 'radio'];
export const SZOVEGES_FAJTAK: readonly MezoFajta[] = ['nev', 'ceg', 'telefon', 'email', 'szoveg', 'uzenet'];
export const PLACEHOLDER_MAX = 80;
/** The value a ticked checkbox sends. */
export const JELOLO_ERTEK = 'igen';

export const CIMKE_MAX = 80;
/** The submit button's own text (`urlap.gomb`), e.g. „Visszahívást kérek"; without it the catalogue's „Küldés". */
export const GOMB_MAX = 40;
export const MEZO_MAX = 10;
export const OPCIO_MAX = 20;
export const KAPCSOLATTARTO_MAX = 6;

export type UrlapMezo = {
  /** The stable item key (`item-key.ts`); the Studio writes it. */
  readonly key?: string;
  readonly fajta: MezoFajta;
  /** The label shown to the visitor and in the mail. Empty: the catalogue's label for the kind. */
  readonly cimke?: string;
  readonly kotelezo?: boolean;
  /** Only for `valasztas` and `radio`: the options, in order. */
  readonly opciok?: readonly string[];
  /** Only for the text-like kinds (`SZOVEGES_FAJTAK`): the hint shown inside the empty input, never sent. */
  readonly placeholder?: string;
};

/** The privacy notice the form links to beside its button (D4). */
export type Adatkezeles = { readonly href: string; readonly cimke: string };

export type Urlap = {
  readonly mezok?: readonly UrlapMezo[];
  readonly adatkezeles?: Adatkezeles;
  /** The submit button's text from the design; at most `GOMB_MAX` characters. */
  readonly gomb?: string;
};

/** A named contact person on the contact block (D6). */
export type Kapcsolattarto = {
  /** The stable item key (`item-key.ts`); the Studio writes it. */
  readonly key?: string;
  readonly nev: string;
  readonly szerep?: string;
  readonly telefon?: string;
  readonly email?: string;
};

/** What both contact block types may carry beside their own props. */
export type KapcsolatBovites = {
  readonly urlap?: Urlap;
  readonly kapcsolattartok?: readonly Kapcsolattarto[];
  /** `studio-newsletter` D1: the newsletter signup, checked by `newsletterErrors` in the block model. */
  readonly newsletter?: NewsletterSignup;
};

/** The block types whose props carry `urlap` and `kapcsolattartok`. */
export const KAPCSOLAT_TIPUSOK: readonly string[] = ['contact-section', 'landing-contact'];

/** The default field set of a form that names none. */
export const ALAP_MEZOK: readonly UrlapMezo[] = [
  { fajta: 'nev', kotelezo: true },
  { fajta: 'email', kotelezo: true },
  { fajta: 'uzenet', kotelezo: true },
];

export function urlapMezoi(urlap: Urlap): readonly UrlapMezo[] {
  return urlap.mezok && urlap.mezok.length > 0 ? urlap.mezok : ALAP_MEZOK;
}

/**
 * The submission key of each field: its kind, and `<kind>-2`, `<kind>-3` … for repeats. Derived from the
 * declared order, so the browser and the route agree without a stored name an editor could mistype.
 */
export function mezoKulcsok(mezok: readonly UrlapMezo[]): string[] {
  const latott = new Map<string, number>();
  return mezok.map((m) => {
    const n = (latott.get(m.fajta) ?? 0) + 1;
    latott.set(m.fajta, n);
    return n === 1 ? m.fajta : `${m.fajta}-${n}`;
  });
}

// `key`: the stable item key every object list in a page carries (`item-key.ts`, check:lap-szerkezet H2);
// the submission keys come from the kinds (`mezoKulcsok`), never from it
const MEZO_KULCSOK = new Set([KEY_FIELD, 'fajta', 'cimke', 'kotelezo', 'opciok', 'placeholder']);
const URLAP_KULCSOK = new Set(['mezok', 'adatkezeles', 'gomb']);
const ADATKEZELES_KULCSOK = new Set(['href', 'cimke']);
const SZEMELY_KULCSOK = new Set([KEY_FIELD, 'nev', 'szerep', 'telefon', 'email']);

const objektum = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const szoveg = (v: unknown): v is string => typeof v === 'string';

/** A privacy link is a site path or an https address — never `javascript:` or a bare word. */
export function adatkezelesHivatkozas(href: string): boolean {
  return /^\/(?!\/)\S*$/.test(href) || /^https:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/.test(href);
}

/**
 * The shape check of a block's `urlap`. Returns the problems as sentences (empty: valid). Each sentence names
 * the field by its position and, for an unknown kind, the allowed kinds — never the offending value at length.
 */
export function urlapHibak(urlap: unknown): string[] {
  if (!objektum(urlap)) return ['az „urlap" objektum kell legyen.'];
  const hibak: string[] = [];
  for (const k of Object.keys(urlap)) if (!URLAP_KULCSOK.has(k)) hibak.push(`ismeretlen kulcs az „urlap"-ban: „${k.slice(0, 40)}".`);
  if (urlap.mezok !== undefined) {
    if (!Array.isArray(urlap.mezok)) hibak.push('az „urlap.mezok" lista kell legyen.');
    else {
      if (urlap.mezok.length > MEZO_MAX) hibak.push(`legfeljebb ${MEZO_MAX} mező lehet, ez ${urlap.mezok.length}.`);
      urlap.mezok.forEach((m, i) => hibak.push(...mezoHibak(m, i + 1)));
    }
  }
  if (urlap.gomb !== undefined && (!szoveg(urlap.gomb) || !urlap.gomb.trim() || urlap.gomb.length > GOMB_MAX)) {
    hibak.push(`az „urlap.gomb" 1–${GOMB_MAX} karakteres szöveg.`);
  }
  if (urlap.adatkezeles !== undefined) {
    const a = urlap.adatkezeles;
    if (!objektum(a)) hibak.push('az „urlap.adatkezeles" objektum kell legyen ({ href, cimke }).');
    else {
      for (const k of Object.keys(a)) if (!ADATKEZELES_KULCSOK.has(k)) hibak.push(`ismeretlen kulcs az „adatkezeles"-ben: „${k.slice(0, 40)}".`);
      if (!szoveg(a.href) || !adatkezelesHivatkozas(a.href)) hibak.push('az „adatkezeles.href" egy lap útja (/…) vagy https-cím kell legyen.');
      if (!szoveg(a.cimke) || !a.cimke.trim() || a.cimke.length > CIMKE_MAX) hibak.push(`az „adatkezeles.cimke" 1–${CIMKE_MAX} karakter.`);
    }
  }
  return hibak;
}

function mezoHibak(m: unknown, sorszam: number): string[] {
  const hely = `a(z) ${sorszam}. mező`;
  if (!objektum(m)) return [`${hely} objektum kell legyen.`];
  const hibak: string[] = [];
  for (const k of Object.keys(m)) if (!MEZO_KULCSOK.has(k)) hibak.push(`${hely}: ismeretlen kulcs „${k.slice(0, 40)}".`);
  if (m[KEY_FIELD] !== undefined && !isValidKey(m[KEY_FIELD])) hibak.push(`${hely}: a „${KEY_FIELD}" nem üres szöveg.`);
  if (!szoveg(m.fajta) || !(MEZO_FAJTAK as readonly string[]).includes(m.fajta)) {
    hibak.push(`${hely}: ismeretlen fajta „${String(m.fajta).slice(0, 40)}". Választható: ${MEZO_FAJTAK.join(', ')}.`);
  }
  if (m.cimke !== undefined && (!szoveg(m.cimke) || m.cimke.length > CIMKE_MAX)) hibak.push(`${hely}: a címke legfeljebb ${CIMKE_MAX} karakteres szöveg.`);
  if (m.kotelezo !== undefined && typeof m.kotelezo !== 'boolean') hibak.push(`${hely}: a „kotelezo" igaz vagy hamis.`);
  if (m.placeholder !== undefined) {
    if (!(SZOVEGES_FAJTAK as readonly unknown[]).includes(m.fajta)) hibak.push(`${hely}: helyőrző szöveget csak a szöveges fajták viselnek.`);
    else if (!szoveg(m.placeholder) || m.placeholder.length > PLACEHOLDER_MAX || /[\r\n]/.test(m.placeholder)) hibak.push(`${hely}: a helyőrző legfeljebb ${PLACEHOLDER_MAX} karakteres, egysoros szöveg.`);
  }
  if ((OPCIOS_FAJTAK as readonly unknown[]).includes(m.fajta)) {
    const o = m.opciok;
    if (!Array.isArray(o) || o.length === 0 || o.length > OPCIO_MAX) hibak.push(`${hely}: a választólista 1–${OPCIO_MAX} opciót sorol fel.`);
    else if (o.some((x) => !szoveg(x) || !x.trim() || x.length > ERTEK_HATAR.valasztas)) {
      hibak.push(`${hely}: minden opció 1–${ERTEK_HATAR.valasztas} karakteres szöveg.`);
    } else if (new Set(o).size !== o.length) hibak.push(`${hely}: két azonos opció.`);
  } else if (m.opciok !== undefined) hibak.push(`${hely}: opciókat csak a „valasztas" és a „radio" fajta visel.`);
  return hibak;
}

/** The shape check of a block's `kapcsolattartok`. */
export function kapcsolattartoHibak(lista: unknown): string[] {
  if (!Array.isArray(lista)) return ['a „kapcsolattartok" lista kell legyen.'];
  const hibak: string[] = [];
  if (lista.length > KAPCSOLATTARTO_MAX) hibak.push(`legfeljebb ${KAPCSOLATTARTO_MAX} kapcsolattartó lehet, ez ${lista.length}.`);
  lista.forEach((sz, i) => {
    const hely = `a(z) ${i + 1}. kapcsolattartó`;
    if (!objektum(sz)) return void hibak.push(`${hely} objektum kell legyen.`);
    for (const k of Object.keys(sz)) if (!SZEMELY_KULCSOK.has(k)) hibak.push(`${hely}: ismeretlen kulcs „${k.slice(0, 40)}".`);
    if (sz[KEY_FIELD] !== undefined && !isValidKey(sz[KEY_FIELD])) hibak.push(`${hely}: a „${KEY_FIELD}" nem üres szöveg.`);
    if (!szoveg(sz.nev) || !sz.nev.trim() || sz.nev.length > ERTEK_HATAR.nev) hibak.push(`${hely}: a név 1–${ERTEK_HATAR.nev} karakter.`);
    for (const k of ['szerep', 'telefon', 'email'] as const) {
      if (sz[k] !== undefined && (!szoveg(sz[k]) || (sz[k] as string).length > ERTEK_HATAR.ceg)) hibak.push(`${hely}: a(z) „${k}" legfeljebb ${ERTEK_HATAR.ceg} karakteres szöveg.`);
    }
  });
  return hibak;
}

/** Both checks for one contact block's props; empty when the block is not a contact type. */
export function kapcsolatBlokkHibak(tipus: string, props: unknown): string[] {
  if (!KAPCSOLAT_TIPUSOK.includes(tipus) || !objektum(props)) return [];
  return [
    ...(props.urlap === undefined ? [] : urlapHibak(props.urlap)),
    ...(props.kapcsolattartok === undefined ? [] : kapcsolattartoHibak(props.kapcsolattartok)),
  ];
}

/** Does this contact block show a form without the privacy link it must carry (D4)? */
export function adatkezelesHianyzik(tipus: string, props: unknown): boolean {
  if (!KAPCSOLAT_TIPUSOK.includes(tipus) || !objektum(props) || !objektum(props.urlap)) return false;
  const a = props.urlap.adatkezeles;
  return !(objektum(a) && szoveg(a.href) && adatkezelesHivatkozas(a.href) && !kezdolapra(a.href) && szoveg(a.cimke) && a.cimke.trim() !== '');
}

/**
 * A privacy link to the home page is a placeholder, not a notice (measured 2026-10-31: the design import filled
 * `/` on all five client forms, and the publish guard let it through). Only the publish guard reads it so: the
 * shape check still accepts `/`, so a draft that carries the placeholder stays readable and fixable in the Studio.
 * A section of the home page (`/#adatkezeles`) is a real target and passes.
 */
const kezdolapra = (href: string) => /^\/#?$/.test(href.trim());

/** A visitor-facing page path (`/`, `/kapcsolat`) as the document path the store keys on. */
export function dokumentumUt(oldal: string): string {
  const ut = oldal.replace(/^\/+|\/+$/g, '');
  return ut === '' ? LANDING_PATH : ut;
}
