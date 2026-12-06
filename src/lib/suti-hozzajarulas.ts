/**
 * PRIOR CONSENT FOR MEASUREMENT COOKIES — Eht. 155. § (4) (the `consent-analytics` spec).
 *
 * The measurement script (GA4) loads ONLY after an explicit „Elfogadom”; never without a choice and
 * never after „Elutasítom” — not even a Consent Mode cookieless ping, because the script itself is
 * not on the page. The choice lives in a first-party cookie (`suti_hozzajarulas`, 180 days), so it
 * is the same on every path of the site (locale pages and articles alike), and the footer's
 * „Süti-beállítások” button withdraws it at any time.
 *
 * Per tenant (`src/tenant/integraciok.ts`): `gaMeasurementId` (no id → no bar, no GA) and
 * `meresKore` — what the bar asks for and, in the same breath, which Consent Mode signals are
 * granted on accept: `statisztika` (default) or `statisztika-hirdetes` (Google Ads too).
 *
 * Pure functions: the client component (`src/components/SutiHozzajarulas.tsx`) calls them, the test
 * (`suti-hozzajarulas.test.ts`) measures them. Ported from the reference site (its commits
 * f5491d7, e9e7f3c), made tenant-neutral.
 */
import type { Integraciok, MeresKore } from './tenant-szerzodes.ts';

export type { MeresKore };

export const HOZZAJARULAS_SUTI = 'suti_hozzajarulas';
/** 180 days: then we ask again (reasonable under the Hungarian DPA's practice; never over a year). */
export const HOZZAJARULAS_MAX_AGE = 180 * 24 * 60 * 60;
/** The footer's „Süti-beállítások” button reopens the bar with this window event. */
export const BEALLITASOK_ESEMENY = 'suti-beallitasok';

export type Valasz = 'elfogad' | 'elutasit';

/** A GA4 measurement id. Anything else is refused: the id is interpolated into an inline script. */
/**
 * `port-integrations` (merge review): the bar announces itself on `<html data-suti-sav>`, and the footer's reopen button
 * renders only while it is there. Without it a tenant footer keyed to its file would show a dead button after the
 * Studio turned GA off.
 */
export const BAR_PRESENT_EVENT = 'suti-sav-jelen';

export const GA_ID = /^G-[A-Z0-9]+$/;

/** The stored choice from `document.cookie`; an unknown or missing value is `null` (no choice). */
export function olvasValasz(cookies: string): Valasz | null {
  for (const part of cookies.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k !== HOZZAJARULAS_SUTI) continue;
    const val = v.join('=');
    return val === 'elfogad' || val === 'elutasit' ? val : null;
  }
  return null;
}

/** The `Set-Cookie`-like line that stores the choice, for `document.cookie`. */
export function valaszSor(v: Valasz, secure: boolean): string {
  return `${HOZZAJARULAS_SUTI}=${v}; Path=/; Max-Age=${HOZZAJARULAS_MAX_AGE}; SameSite=Lax${secure ? '; Secure' : ''}`;
}

/** May the page load the measurement script: only after an explicit accept, and only with an id. */
export function meresBetoltheto(v: Valasz | null, measurementId: string | null): boolean {
  return v === 'elfogad' && measurementId !== null;
}

/** Does the tenant show the bar at all: only when it measures. A tenant without a GA id has no bar. */
export function sutiSavKell(integraciok: Pick<Integraciok, 'gaMeasurementId'>): boolean {
  return integraciok.gaMeasurementId !== null;
}

/** The tenant's measurement scope; an older `integraciok.ts` without the field reads as statistics only. */
export function meresKore(integraciok: Pick<Integraciok, 'meresKore'>): MeresKore {
  return integraciok.meresKore ?? 'statisztika';
}

/** The catalogue key (`consent.*`) of the bar's sentence for a scope: the wording names what is asked. */
export function sutiSzovegKulcs(kor: MeresKore): 'text' | 'textAds' {
  return kor === 'statisztika-hirdetes' ? 'textAds' : 'text';
}

/** Set by the start script when the site counts leads, so `sendLeadEvent` needs no prop from a theme. */
const LEAD_EVENTS_FLAG = 'studioLeadEvents';

/**
 * The gtag start script — on the page ONLY after „Elfogadom” (`meresBetoltheto`).
 *
 * Consent Mode v2, "basic": before consent the script is absent, so there is no cookieless ping.
 * Once it loads, the visitor has accepted what the bar named: statistics always
 * (`analytics_storage`), and ad measurement only when the tenant's wording names it
 * (`statisztika-hirdetes`: `ad_storage`, `ad_user_data`, `ad_personalization`). The
 * `consent default` stands BEFORE `config`: Google Ads uses EEA traffic for conversions and
 * audiences only when it arrives with `ad_user_data` / `ad_personalization`.
 */
export function gtagIndito(measurementId: string, kor: MeresKore = 'statisztika', leadEvents = false): string {
  if (!GA_ID.test(measurementId)) throw new Error(`[suti-hozzajarulas] not a GA4 measurement id: ${JSON.stringify(measurementId)}`);
  const hirdetes = kor === 'statisztika-hirdetes' ? 'granted' : 'denied';
  return `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('consent', 'default', {analytics_storage: 'granted', ad_storage: '${hirdetes}', ad_user_data: '${hirdetes}', ad_personalization: '${hirdetes}'});
gtag('js', new Date());
gtag('config', '${measurementId}');${leadEvents ? `\nwindow.${LEAD_EVENTS_FLAG} = true;` : ''}`;
}

/** The measurement cookies — GA4 (`_ga`, `_ga_<id>`) and the Google Ads conversion linker (`_gcl_*`). */
export function gaSutik(cookies: string): string[] {
  return cookies
    .split(';')
    .map((p) => p.trim().split('=')[0])
    .filter((k) => k === '_ga' || k.startsWith('_ga_') || k.startsWith('_gcl_'));
}

/**
 * The delete lines for the measurement cookies on withdrawal. GA writes them on the registrable
 * domain (`.pelda.hu`), so they go out for every parent domain of the host and without a domain
 * too — the browser drops the ones that do not match.
 */
export function gaTorloSorok(cookies: string, hostname: string): string[] {
  const parts = hostname.split('.');
  const domains: (string | null)[] = [null];
  for (let i = 0; i < parts.length - 1; i++) domains.push(`.${parts.slice(i).join('.')}`);
  return gaSutik(cookies).flatMap((name) =>
    domains.map((d) => `${name}=; Path=/; Max-Age=0${d ? `; Domain=${d}` : ''}`),
  );
}

export type LeadEvent = {
  /** GA4's recommended event: an enquiry is a lead, a newsletter signup is a sign-up. */
  readonly name: 'generate_lead' | 'sign_up';
  /** The block id of the form. */
  readonly formId: string;
  /** The page path the send named (`sentPagePath`): no query string, no language prefix. */
  readonly pagePath: string;
};

/**
 * One GA4 event after a successful submit (`consent-analytics`). Only where the start script ran with lead events on
 * (so: GA4 configured, accepted, switched on) AND the stored choice still reads „Elfogadom”. Nothing is pushed to
 * `dataLayer` for a later accept. It carries no submitted value, and it never throws (a measurement must not change
 * what the visitor is told).
 */
export function sendLeadEvent(e: LeadEvent): void {
  try {
    if (typeof window === 'undefined') return;
    const w = window as unknown as Record<string, unknown>;
    const gtag = w.gtag;
    if (w[LEAD_EVENTS_FLAG] !== true || typeof gtag !== 'function' || olvasValasz(document.cookie) !== 'elfogad') return;
    gtag('event', e.name, { form_id: e.formId, page_path: e.pagePath, ...(e.name === 'sign_up' ? { method: 'newsletter' } : {}) });
  } catch {
    // measurement only
  }
}
