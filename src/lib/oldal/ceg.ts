/**
 * COMPANY DETAILS in the content store — `first-run-in-desktop` 3.1, design D4.
 *
 * One root file, `ceg.json`: `{ v: 1, telefon?, email?, adoszam?, szekhely? {iranyitoszam, telepules, utca},
 * terulet?: string[], leiras? {hu?, en?} (at least one), szolgaltatasok?: {hu, en?}[], profilok?: string[],
 * nyitvatartas?: {napok, nyit, zar}[], registrationNumber? }`, closed fields (`profilok`, `nyitvatartas`: `kereshetoseg-mag`
 * D2; `registrationNumber`: `legal-pages-and-registration-number` D1). The person's
 * Claude writes it (`set_company_details`)
 * during the first conversation. A fault names the FIELD and the fix, never the value (it may be personal data).
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */

import { checkRegistrationNumber } from '../legal-pages/registration-number.ts';

export const CEG_KULCS = 'ceg.json';

export type Szekhely = { readonly iranyitoszam: string; readonly telepules: string; readonly utca: string };

/** The days of an opening-hours entry, Monday first (`kereshetoseg-mag` D2). */
export const NAPOK = ['hetfo', 'kedd', 'szerda', 'csutortok', 'pentek', 'szombat', 'vasarnap'] as const;
export type Nap = (typeof NAPOK)[number];

/** One opening-hours entry: these days, from `nyit` to `zar` (`HH:MM`, 24-hour; `zar` may be `24:00`). A split day is two entries. */
export type Nyitvatartas = { readonly napok: readonly Nap[]; readonly nyit: string; readonly zar: string };

export type CegAdat = {
  readonly v: 1;
  readonly telefon?: string;
  readonly email?: string;
  readonly adoszam?: string;
  readonly szekhely?: Szekhely;
  readonly terulet?: readonly string[];
  readonly leiras?: { readonly hu?: string; readonly en?: string };
  /** One sentence per service, for the machine surfaces (`llms.txt`, the public MCP); design D4a. */
  readonly szolgaltatasok?: readonly { readonly hu: string; readonly en?: string }[];
  /** The company's own profiles elsewhere (Google Business Profile, Facebook, LinkedIn, …): https URLs, the JSON-LD `sameAs`. */
  readonly profilok?: readonly string[];
  /** Opening hours; the JSON-LD `openingHoursSpecification` of a `LocalBusiness` (`kereshetoseg-mag` D1). */
  readonly nyitvatartas?: readonly Nyitvatartas[];
  /** Cégjegyzékszám (`01-09-123456`) or egyéni vállalkozó nyilvántartási szám (8 digits); Ekertv. § 4 (d). */
  readonly registrationNumber?: string;
};

/** The fields a caller may set (everything but the version). */
export const CEG_MEZOK = ['telefon', 'email', 'adoszam', 'szekhely', 'terulet', 'leiras', 'szolgaltatasok', 'profilok', 'nyitvatartas', 'registrationNumber'] as const;
export type CegMezo = (typeof CEG_MEZOK)[number];

/** A sample line from a template or a descriptor: never a real value, and never public. */
export const MINTA_RE = /\b(?:MINTA|SAMPLE)\s*:/i;

const EMAIL = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const TELEFON = /^\+?[0-9 ()/-]{6,24}$/;
const ADOSZAM = /^[0-9A-Z][0-9A-Z -]{5,19}$/;
const IRSZ = /^[0-9A-Z][0-9A-Z -]{2,9}$/;
const IDO = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;

/**
 * The share-tracking parameters a copied profile link often carries. They are not part of the profile's address, so a
 * link with one is refused with the fix named; a parameter that is (`?cid=…` on a Maps link) stays.
 */
const KOVETO_PARAM = /^(?:utm_.*|fbclid|gclid|igsh|igshid|mibextid|si)$/i;

/** A profile link's fault, or `null`. Never echoes the value. */
function profilHiba(v: unknown): string | null {
  if (typeof v !== 'string' || v.trim() === '' || v.length > 300 || /\s/.test(v)) return 'https:// kezdetű link kell, legfeljebb 300 karakter, szóköz nélkül';
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return 'https:// kezdetű, teljes link kell';
  }
  if (u.protocol !== 'https:') return 'https:// kezdetű link kell';
  if (u.username || u.password) return 'a link nem tartalmazhat felhasználónevet vagy jelszót';
  if (!u.hostname.includes('.')) return 'teljes domain kell (pl. https://www.facebook.com/…)';
  if ([...u.searchParams.keys()].some((k) => KOVETO_PARAM.test(k))) return 'vedd le a link végéről a követő részt (pl. ?utm_…, ?fbclid=…, ?si=…)';
  return null;
}

const percben = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export type CegHiba = { readonly mezo: string; readonly uzenet: string };

const szoveg = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= max && !/[\u0000-\u001f]/.test(v);

/** The document's faults; empty = valid. Each names the field and what it must look like. */
export function cegHibai(raw: unknown): CegHiba[] {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return [{ mezo: '(dokumentum)', uzenet: 'objektum kell legyen' }];
  const d = raw as Record<string, unknown>;
  const h: CegHiba[] = [];
  const hiba = (mezo: string, uzenet: string) => h.push({ mezo, uzenet });
  for (const k of Object.keys(d)) if (k !== 'v' && !(CEG_MEZOK as readonly string[]).includes(k)) hiba(k, 'ismeretlen mező');
  if (d.v !== 1) hiba('v', '1 kell legyen');
  const minta = (mezo: string, v: unknown) => {
    if (typeof v === 'string' && MINTA_RE.test(v)) hiba(mezo, 'mintaszöveg („MINTA:”), írd be a valódi adatot');
  };
  // `""` is an explicit „no public phone": it wins over a build-time sample (an own-line site cannot clear `org.ts`
  // from the Studio), and the site shows no phone line. The tax number takes the same `""`, „this site has none” (a
  // private person, or a site with no tax number); a business site gives its number.
  if ('telefon' in d && d.telefon !== '') {
    if (!szoveg(d.telefon, 24) || !TELEFON.test(d.telefon) || d.telefon.replace(/\D/g, '').length < 6) hiba('telefon', 'telefonszám kell, legalább 6 számjeggyel (pl. +36 1 234 5678)');
    minta('telefon', d.telefon);
  }
  if ('email' in d) {
    if (!szoveg(d.email, 254) || !EMAIL.test(d.email)) hiba('email', 'e-mail cím kell (nev@domain.hu alakban)');
    minta('email', d.email);
  }
  if ('adoszam' in d && d.adoszam !== '') {
    if (!szoveg(d.adoszam, 20) || !ADOSZAM.test(d.adoszam)) hiba('adoszam', 'adószám kell (pl. 12345678-1-42)');
    minta('adoszam', d.adoszam);
  }
  if ('registrationNumber' in d) {
    const r = checkRegistrationNumber(d.registrationNumber);
    if (!r.valid || d.registrationNumber !== r.normalized) hiba('registrationNumber', 'cégjegyzékszám (pl. 01-09-123456) vagy egyéni vállalkozói nyilvántartási szám (8 számjegy) kell');
  }
  if ('szekhely' in d) {
    const s = d.szekhely as Record<string, unknown> | null;
    if (s === null || typeof s !== 'object' || Array.isArray(s) || Object.keys(s).sort().join() !== 'iranyitoszam,telepules,utca') {
      hiba('szekhely', 'pontosan {iranyitoszam, telepules, utca} kell');
    } else {
      if (!szoveg(s.iranyitoszam, 10) || !IRSZ.test(s.iranyitoszam)) hiba('szekhely.iranyitoszam', 'irányítószám kell');
      if (!szoveg(s.telepules, 80)) hiba('szekhely.telepules', 'település neve kell (legfeljebb 80 karakter)');
      if (!szoveg(s.utca, 120)) hiba('szekhely.utca', 'utca és házszám kell (legfeljebb 120 karakter)');
      for (const k of ['iranyitoszam', 'telepules', 'utca']) minta(`szekhely.${k}`, s[k]);
    }
  }
  if ('terulet' in d) {
    const t = d.terulet;
    if (!Array.isArray(t) || t.length === 0 || t.length > 30 || !t.every((x) => szoveg(x, 80))) hiba('terulet', '1–30 településnév vagy terület listája kell');
    else t.forEach((x, i) => minta(`terulet[${i}]`, x));
  }
  if ('leiras' in d) {
    const l = d.leiras as Record<string, unknown> | null;
    if (l === null || typeof l !== 'object' || Array.isArray(l) || Object.keys(l).length === 0 || Object.keys(l).some((k) => k !== 'hu' && k !== 'en') || ('hu' in l && !szoveg(l.hu, 600)) || ('en' in l && !szoveg(l.en, 600))) {
      hiba('leiras', '{hu?, en?} kell, legalább az egyik, nyelvenként legfeljebb 600 karakter');
    } else {
      minta('leiras.hu', l.hu);
      minta('leiras.en', l.en);
    }
  }
  if ('szolgaltatasok' in d) {
    const t = d.szolgaltatasok;
    const jo = (x: unknown) => {
      const l = x as Record<string, unknown> | null;
      return l !== null && typeof l === 'object' && !Array.isArray(l) && szoveg(l.hu, 200) && Object.keys(l).every((k) => k === 'hu' || k === 'en') && (!('en' in l) || szoveg(l.en, 200));
    };
    if (!Array.isArray(t) || t.length === 0 || t.length > 12 || !t.every(jo)) hiba('szolgaltatasok', '1–12 elemű lista kell, elemenként {hu, en?}, nyelvenként legfeljebb 200 karakter');
    else
      t.forEach((x: { hu: string; en?: string }, i) => {
        minta(`szolgaltatasok[${i}].hu`, x.hu);
        minta(`szolgaltatasok[${i}].en`, x.en);
      });
  }
  if ('profilok' in d) {
    const t = d.profilok;
    if (!Array.isArray(t) || t.length === 0 || t.length > 10) hiba('profilok', '1–10 link listája kell (a cég saját profiljai máshol)');
    else {
      t.forEach((x, i) => {
        const e = profilHiba(x);
        if (e) hiba(`profilok[${i}]`, e);
      });
      if (new Set(t).size !== t.length) hiba('profilok', 'egy link csak egyszer szerepelhet');
    }
  }
  if ('nyitvatartas' in d) {
    const t = d.nyitvatartas;
    if (!Array.isArray(t) || t.length === 0 || t.length > 14) hiba('nyitvatartas', '1–14 elemű lista kell, elemenként {napok, nyit, zar}');
    else
      t.forEach((x: unknown, i) => {
        const e = x as Record<string, unknown> | null;
        const hol = `nyitvatartas[${i}]`;
        if (e === null || typeof e !== 'object' || Array.isArray(e) || Object.keys(e).sort().join() !== 'napok,nyit,zar') {
          hiba(hol, 'pontosan {napok, nyit, zar} kell');
          return;
        }
        const napok = e.napok;
        if (!Array.isArray(napok) || napok.length === 0 || napok.length > 7 || !napok.every((n) => (NAPOK as readonly unknown[]).includes(n)) || new Set(napok).size !== napok.length) {
          hiba(`${hol}.napok`, `1–7 különböző nap kell ezekből: ${NAPOK.join(', ')}`);
        }
        const nyit = typeof e.nyit === 'string' && IDO.test(e.nyit) ? e.nyit : null;
        const zar = typeof e.zar === 'string' && (IDO.test(e.zar) || e.zar === '24:00') ? e.zar : null;
        if (nyit === null) hiba(`${hol}.nyit`, 'ÓÓ:PP alakú időpont kell (pl. 08:00)');
        if (zar === null) hiba(`${hol}.zar`, 'ÓÓ:PP alakú időpont kell (pl. 17:00; éjfélkor 24:00)');
        if (nyit !== null && zar !== null && percben(nyit) >= percben(zar)) hiba(hol, 'a zárás a nyitás után legyen ugyanazon a napon (éjfélig: 24:00)');
      });
  }
  return h;
}

/** Runtime validation: a valid document, or THROWS naming the faulty fields (never the values). */
export function validateCeg(raw: unknown, forras: string): CegAdat {
  const h = cegHibai(raw);
  if (h.length > 0) throw new Error(`[ceg] érvénytelen ${CEG_KULCS} — ${forras}: ${h.map((x) => `${x.mezo}: ${x.uzenet}`).join('; ')}`);
  return raw as CegAdat;
}

/**
 * The next document after a change: the given fields replace the old ones, a `null` removes one, an absent one stays.
 * Trims strings. Does NOT validate; the caller validates the result, so a refusal names the field as sent.
 */
export function cegValtozas(regi: CegAdat | null, valtozas: Partial<Record<CegMezo, unknown>>): Record<string, unknown> {
  const ki: Record<string, unknown> = { ...(regi ?? {}), v: 1 };
  const trim = (v: unknown): unknown =>
    typeof v === 'string' ? v.trim() : Array.isArray(v) ? v.map(trim) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trim(x)])) : v;
  for (const [k, v] of Object.entries(valtozas)) {
    if (v === undefined) continue;
    if (v === null) delete ki[k];
    else ki[k] = trim(v);
    // the stored form is the bare number (`Cg. 01 09 123456` → `01-09-123456`); an invalid value stays as sent, so the
    // check names it
    if (k === 'registrationNumber') {
      const r = checkRegistrationNumber(ki[k]);
      if (r.valid) ki[k] = r.normalized;
    }
  }
  return ki;
}

/** The file's bytes: stable key order, trailing newline. */
export function cegJson(c: CegAdat): string {
  validateCeg(c, 'írás');
  const ki: Record<string, unknown> = { v: 1 };
  for (const k of CEG_MEZOK) if (c[k] !== undefined) ki[k] = c[k];
  return `${JSON.stringify(ki, null, 2)}\n`;
}

/** The public contact lines, from the file only (the construction page, D2): `null` when nothing usable is there. */
export function cegKapcsolat(c: CegAdat | null): { readonly telefon?: string; readonly email?: string } | null {
  if (!c) return null;
  const ki = { ...(c.telefon ? { telefon: c.telefon } : {}), ...(c.email ? { email: c.email } : {}) };
  return Object.keys(ki).length ? ki : null;
}
