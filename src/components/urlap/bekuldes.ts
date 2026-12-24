/**
 * THE FORM'S SUBMIT AND ITS HONEST RESULT — `first-tenant-fixes` 2.1, spec `site-contact`
 * („The visitor is told the truth").
 *
 * Pure, so it is tested without a browser: success ONLY on `200 {ok:true}`; every other answer, and a request
 * that never arrives, gives a fixed catalogue sentence that names the way out (the phone, else the email).
 * The client component keeps the visitor's input whenever this returns `hiba`.
 */

// relative with the extension: Node tests load it
import type { Condition } from '../../lib/urlap/conditions.ts';
import { sendLeadEvent, type LeadEvent } from '../../lib/suti-hozzajarulas.ts';

/** Everything the client form needs, serialisable: built on the server (`adat.ts`), used in the browser. */
export type UrlapAdat = {
  readonly oldal: string;
  readonly nyelv: string;
  readonly blokk: string;
  readonly mezok: readonly {
    readonly kulcs: string;
    readonly fajta: 'nev' | 'ceg' | 'telefon' | 'email' | 'valasztas' | 'uzenet' | 'szoveg' | 'radio' | 'jelolo' | 'datum' | 'multiselect';
    readonly cimke: string;
    readonly kotelezo: boolean;
    readonly opciok?: readonly string[];
    /** `form-field-types` D1: the hint inside an empty text-like input; never sent. */
    readonly placeholder?: string;
    /** Shown only while the named field (its submission key) holds one of the options. */
    readonly showWhen?: Condition;
    /** The first rule whose condition holds narrows the offered options. */
    readonly optionsWhen?: readonly { readonly showWhen: Condition; readonly opciok: readonly string[] }[];
    /** The step it is asked in, from 1. */
    readonly step?: number;
  }[];
  /** The sentence above the send button. */
  readonly notice?: string;
  readonly adatkezeles: { readonly href: string; readonly cimke: string } | null;
  readonly szovegek: UrlapSzovegek;
};

/** The resolved catalogue sentences. `hibasMezo` / `tulHosszu` keep their `{mezo}` slot. */
export type UrlapSzovegek = {
  readonly siker: string;
  /** Already carries the phone or the email (or neither): the way out. */
  readonly nemKuldheto: string;
  readonly tulSok: string;
  readonly hibasMezo: string;
  readonly tulHosszu: string;
  readonly ismeretlen: string;
  readonly kuldes: string;
  readonly kuldesFolyamatban: string;
  readonly kotelezo: string;
  readonly next?: string;
  readonly back?: string;
  /** Keeps its `{step}` and `{total}` slots. */
  readonly progress?: string;
};

export const URLAP_VEGPONT = '/api/urlap/';

export type Eredmeny = { readonly fajta: 'siker' | 'hiba'; readonly szoveg: string };

/**
 * The page path the send names. `form-field-types` proof 5.1 (2026-11-28): an l1-landing SUBPAGE rendered its form with
 * the front page's path '/', because the tenant-owned `LandingPage.tsx` hard-coded it; the route then judged the send
 * against the front page's block and refused it. The fix in the renderer reaches only new trees (the layout is
 * tenant-owned, a rollout keeps it), so the core send corrects it: when the form says '/' but the browser is on a
 * subpage, the browser's path (without the language prefix) is the page. The server still checks the block on that
 * page, so nothing is trusted that was not already sent by the browser.
 */
export function sentPagePath(formPath: string, pathname: string | undefined, locale: string): string {
  if (formPath !== '/' || !pathname) return formPath;
  const segments = pathname.split('/').filter((s) => s !== '');
  if (segments[0] === locale) segments.shift();
  return segments.length === 0 ? '/' : `/${segments.join('/')}`;
}

export async function bekuld(
  adat: UrlapAdat,
  ertekek: Readonly<Record<string, string | readonly string[]>>,
  csapda: string,
  fetchFn: typeof fetch = fetch,
  pathname: string | undefined = typeof window === 'undefined' ? undefined : window.location.pathname,
  countLead: (e: LeadEvent) => void = sendLeadEvent,
  search: string = typeof window === 'undefined' ? '' : window.location.search,
): Promise<Eredmeny> {
  const source = new URLSearchParams(search).get('f') ?? '';
  const sz = adat.szovegek;
  const pagePath = sentPagePath(adat.oldal, pathname, adat.nyelv);
  let status: number;
  let torzs: { ok?: unknown; kod?: unknown; mezo?: unknown; thanks?: unknown } = {};
  try {
    const v = await fetchFn(URLAP_VEGPONT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ oldal: pagePath, nyelv: adat.nyelv, blokk: adat.blokk, mezok: ertekek, _csapda: csapda, ...(source ? { source } : {}) }),
    });
    status = v.status;
    torzs = (await v.json().catch(() => ({}))) as typeof torzs;
  } catch {
    return { fajta: 'hiba', szoveg: sz.nemKuldheto };
  }
  if (status === 200 && torzs.ok === true) {
    try {
      countLead({ name: 'generate_lead', formId: adat.blokk, pagePath });
    } catch {
      // measurement only: the visitor is told the truth about the send
    }
    return { fajta: 'siker', szoveg: typeof torzs.thanks === 'string' && torzs.thanks ? torzs.thanks : sz.siker };
  }
  const cimke = adat.mezok.find((m) => m.kulcs === torzs.mezo)?.cimke;
  switch (torzs.kod) {
    case 'tul_sok':
      return { fajta: 'hiba', szoveg: sz.tulSok };
    case 'hibas_mezo':
      return { fajta: 'hiba', szoveg: cimke ? sz.hibasMezo.replace('{mezo}', cimke) : sz.ismeretlen };
    case 'tul_hosszu':
      return { fajta: 'hiba', szoveg: cimke ? sz.tulHosszu.replace('{mezo}', cimke) : sz.ismeretlen };
    case 'ismeretlen_urlap':
      return { fajta: 'hiba', szoveg: sz.ismeretlen };
    default:
      return { fajta: 'hiba', szoveg: sz.nemKuldheto };
  }
}
