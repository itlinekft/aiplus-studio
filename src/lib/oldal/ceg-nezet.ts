/**
 * THE COMPANY DETAILS A PAGE SHOWS — `first-run-in-desktop` 3.1, design D4a.
 *
 * The descriptor's `org`/`geo` values and the catalogue's `llms` lines are fixed at build time; `ceg.json` is what the
 * person's Claude writes at run time. `cegNezet()` lays the file over the build-time values, field by field: a field
 * the file has wins, a field it lacks falls back. The area sentences are then the core's own (`TERULET`), built from
 * the file's list, so a sample sentence of the descriptor never shows next to a real list.
 *
 * Pure and synchronous: the server wrapper (`src/lib/ceg-adatok.ts`) reads the store once per request, and the go-live
 * checks run the same function on the store they check, so the tab and the live site cannot disagree.
 *
 * ⚠ Imports are RELATIVE with extensions: Node `--experimental-strip-types` loads it.
 */
import { szukit, type FaqEntry, type Localized, type MagSzoveg } from '../blocks/types.ts';
import type { GeoAdat, OrgAdat } from '../tenant-szerzodes.ts';
import { mintaErtek, valodiErtek } from '../valodi-ertek.ts';

import type { CegAdat, Nyitvatartas } from './ceg.ts';

/** The build-time values: the descriptor's `org` and `geo`, and the catalogue's `llms` lines. */
export type CegAlap = OrgAdat &
  GeoAdat & {
    readonly llmsIntro: Localized;
    readonly llmsServices: readonly Localized[];
    /** The catalogue's `meta.description`: the site's default description and the footer's sentence. */
    readonly metaDescription: Localized;
  };

export type CegNezet = {
  readonly LEGAL_NAME: string;
  readonly REGISTERED_DETAILS: OrgAdat['REGISTERED_DETAILS'];
  /** The seat as one line, or `null` while none is registered (the same rule as `seatLine()`). */
  readonly seatLine: string | null;
  readonly FOUNDING_YEAR: number | null;
  /** The descriptor's `SAME_AS` united with `ceg.json` `profilok`, in that order, no duplicates (`kereshetoseg-mag` D2). */
  readonly SAME_AS: readonly string[];
  /** `ceg.json` `nyitvatartas`; empty when not given. The descriptor has no opening hours. */
  readonly NYITVATARTAS: readonly Nyitvatartas[];
  readonly PRIMARY_CITIES: readonly string[];
  readonly SERVICE_AREA_CITIES: readonly string[];
  readonly geoSentence: Localized;
  readonly geoFooterLine: Localized;
  readonly geoBlock: GeoAdat['geoBlock'];
  readonly geoFaq: FaqEntry;
  readonly AREA_SERVED: GeoAdat['AREA_SERVED'];
  readonly llmsIntro: Localized;
  readonly llmsServices: readonly Localized[];
  readonly metaDescription: Localized;
};

/** The core's area texts, used only when `ceg.json` gives the list. */
const TERULET = {
  mondat: (lista: string): MagSzoveg => ({ hu: `Ügyfeleinket itt szolgáljuk ki: ${lista}.`, en: `We serve clients in ${lista}.` }),
  cim: { hu: 'Hol dolgozunk', en: 'Where we work' } satisfies MagSzoveg,
  cimke: { hu: 'Terület', en: 'Area' } satisfies MagSzoveg,
  kerdes: { hu: 'Hol vállalnak munkát?', en: 'Where do you work?' } satisfies MagSzoveg,
  // a company that works nationwide: the towns it names are examples, not the limit
  orszagos: (lista: string): MagSzoveg =>
    lista
      ? { hu: `Az ország egész területén dolgozunk, többek között itt: ${lista}.`, en: `We work across the whole country, including ${lista}.` }
      : { hu: 'Az ország egész területén dolgozunk.', en: 'We work across the whole country.' },
  orszagosSor: (lista: string): MagSzoveg => ({ hu: lista ? `Országosan · ${lista}` : 'Országosan', en: lista ? `Nationwide · ${lista}` : 'Nationwide' }),
};

/**
 * The `terulet` entries that mean „the whole country", compared lower-case and trimmed. Such an entry is not a town:
 * it turns the area sentence into the nationwide one and is the `Country` in `areaServed`, never a `City`. A closed
 * list, so a town's name is never read as one.
 */
const ORSZAGOS_TERULET: ReadonlySet<string> = new Set(['az ország egész területén', 'egész magyarország', 'magyarország', 'országosan', 'országos']);
export const orszagosTerulet = (t: string): boolean => ORSZAGOS_TERULET.has(t.trim().toLocaleLowerCase('hu'));

/** A `{hu, en?}` from the file over a build-time `Localized`: a language the file lacks keeps the build-time text. */
function nyelvenkent(alap: Localized, f: { readonly hu?: string; readonly en?: string }): Localized {
  return Object.fromEntries(Object.keys(alap).map((l) => [l, (f as Record<string, string | undefined>)[l] ?? (alap as Record<string, string>)[l]])) as Localized;
}

export function cegNezet(a: CegAlap, c: CegAdat | null): CegNezet {
  const r = a.REGISTERED_DETAILS;
  const seat = c?.szekhely ? { postalCode: c.szekhely.iranyitoszam, locality: c.szekhely.telepules, street: c.szekhely.utca } : r.seat;
  const REGISTERED_DETAILS = {
    ...r,
    phone: c?.telefon ?? r.phone,
    email: c?.email ?? r.email,
    taxNumber: c?.adoszam ?? r.taxNumber,
    seat,
    // `legal-pages-and-registration-number` D2: the file's number wins over the descriptor's (today always `null`)
    registrationNumber: c?.registrationNumber ?? r.registrationNumber,
  };
  const kozos = {
    LEGAL_NAME: a.LEGAL_NAME,
    REGISTERED_DETAILS,
    seatLine: seat ? `${seat.postalCode} ${seat.locality}, ${seat.street}` : null,
    FOUNDING_YEAR: a.FOUNDING_YEAR,
    SAME_AS: [...new Set([...a.SAME_AS, ...(c?.profilok ?? [])])],
    NYITVATARTAS: c?.nyitvatartas ?? [],
    llmsIntro: c?.leiras ? nyelvenkent(a.llmsIntro, c.leiras) : a.llmsIntro,
    // the same one or two sentences: `leiras` is what the company does, for search engines and AI assistants alike
    metaDescription: c?.leiras ? nyelvenkent(a.metaDescription, c.leiras) : a.metaDescription,
    // A service without its English sentence keeps the build-time one at the same place (a sample there blocks the
    // go-live and names the field), or the Hungarian one past the end of the build-time list.
    llmsServices: c?.szolgaltatasok
      ? c.szolgaltatasok.map((s, i) => nyelvenkent(a.llmsServices[i] ?? szukit({ hu: s.hu, en: s.hu }), s))
      : a.llmsServices,
  };
  if (!c?.terulet) {
    return {
      ...kozos,
      PRIMARY_CITIES: a.PRIMARY_CITIES,
      SERVICE_AREA_CITIES: a.SERVICE_AREA_CITIES,
      geoSentence: a.geoSentence,
      geoFooterLine: a.geoFooterLine,
      geoBlock: a.geoBlock,
      geoFaq: a.geoFaq,
      AREA_SERVED: a.AREA_SERVED,
    };
  }
  const orszagos = c.terulet.some(orszagosTerulet);
  const varosok = c.terulet.filter((t) => !orszagosTerulet(t));
  const lista = varosok.join(', ');
  const geoSentence = szukit(orszagos ? TERULET.orszagos(lista) : TERULET.mondat(lista));
  return {
    ...kozos,
    PRIMARY_CITIES: varosok,
    SERVICE_AREA_CITIES: varosok,
    geoSentence,
    geoFooterLine: szukit(orszagos ? TERULET.orszagosSor(lista) : { hu: lista, en: lista }),
    geoBlock: { heading: szukit(TERULET.cim), body: [geoSentence], areaLabel: szukit(TERULET.cimke) },
    geoFaq: { q: szukit(TERULET.kerdes), a: geoSentence },
    AREA_SERVED: [...varosok.map((name) => ({ '@type': 'City' as const, name })), { '@type': 'Country' as const, name: 'Hungary' }],
  };
}

/**
 * THE PUBLIC VIEW — `kereshetoseg-skill` D3. A template sample line (`MINTA:`/`SAMPLE:`, `tenant:init`) is never a
 * fact, so on a tenant that is not a demo it is ABSENT on every surface a visitor, crawler or agent reads: an empty
 * string for a single text (its line is left out by the caller), and no entry in a list. The same rule the header and
 * the footer already apply one field at a time (`first-tenant-fixes` D6, `valodiErtek`), here for the whole view.
 *
 * ⚠ Only the pages and the machine surfaces read this. The go-live check and the audit read `cegNezet()` itself: they
 * must SEE the sample to name the field that still needs the company's own words.
 */
export function nyilvanosNezet(n: CegNezet, demo: boolean): CegNezet {
  // A demo company is invented: it has no tax number, so the template's sample one never shows on its pages.
  if (demo) return mintaErtek(n.REGISTERED_DETAILS.taxNumber) ? { ...n, REGISTERED_DETAILS: { ...n.REGISTERED_DETAILS, taxNumber: '' } } : n;
  const szoveg = (s: string): string => valodiErtek(s, false);
  const lok = (l: Localized): Localized => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, szoveg(v as string)])) as Localized;
  // a list entry stays while ANY language holds the company's own text; the sample languages in it become empty
  const lista = (ls: readonly Localized[]): Localized[] => ls.map(lok).filter((l) => Object.values(l).some((v) => v !== ''));
  const r = n.REGISTERED_DETAILS;
  return {
    ...n,
    REGISTERED_DETAILS: { ...r, phone: szoveg(r.phone), email: szoveg(r.email), taxNumber: szoveg(r.taxNumber) },
    llmsIntro: lok(n.llmsIntro),
    llmsServices: lista(n.llmsServices),
    metaDescription: lok(n.metaDescription),
    geoSentence: lok(n.geoSentence),
    geoFooterLine: lok(n.geoFooterLine),
    geoBlock: { ...n.geoBlock, heading: lok(n.geoBlock.heading), areaLabel: lok(n.geoBlock.areaLabel), body: lista(n.geoBlock.body) },
    geoFaq: { q: lok(n.geoFaq.q), a: lok(n.geoFaq.a) },
    PRIMARY_CITIES: n.PRIMARY_CITIES.filter((c) => !mintaErtek(c)),
    SERVICE_AREA_CITIES: n.SERVICE_AREA_CITIES.filter((c) => !mintaErtek(c)),
    AREA_SERVED: n.AREA_SERVED.filter((a) => !mintaErtek(a.name)),
  };
}

/**
 * The values a visitor or a machine reads, by the `ceg.json` field that sets each one (design D3/D4a). The go-live
 * check refuses a sample among them, and the field name tells the person what to give.
 */
export function cegNezetErtekek(n: CegNezet, demo = false): readonly { readonly hol: string; readonly ertek: string }[] {
  const ki: { hol: string; ertek: string }[] = [
    { hol: 'telefon', ertek: n.REGISTERED_DETAILS.phone },
    { hol: 'email', ertek: n.REGISTERED_DETAILS.email },
    // a demo company's sample tax number is not rendered (`nyilvanosNezet`), so it does not hold up the go-live
    ...(demo && mintaErtek(n.REGISTERED_DETAILS.taxNumber) ? [] : [{ hol: 'adoszam', ertek: n.REGISTERED_DETAILS.taxNumber }]),
    { hol: 'szekhely', ertek: n.seatLine ?? '' },
  ];
  for (const [l, v] of Object.entries(n.geoSentence)) ki.push({ hol: `terulet (${l})`, ertek: v });
  for (const [l, v] of Object.entries(n.geoFooterLine)) ki.push({ hol: `terulet (${l})`, ertek: v });
  for (const [l, v] of Object.entries(n.llmsIntro)) ki.push({ hol: `leiras.${l}`, ertek: v });
  for (const [l, v] of Object.entries(n.metaDescription)) ki.push({ hol: `leiras.${l}`, ertek: v });
  n.llmsServices.forEach((s) => {
    for (const [l, v] of Object.entries(s)) ki.push({ hol: `szolgaltatasok (${l})`, ertek: v });
  });
  return ki;
}
