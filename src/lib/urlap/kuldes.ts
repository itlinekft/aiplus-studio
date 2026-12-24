/**
 * DELIVERY OF AN ACCEPTED ENQUIRY — `first-tenant-fixes` 1.5, design D3, spec `site-contact`
 * („An accepted enquiry is mailed to the tenant and stored nowhere").
 *
 * - The recipient is the operator's setting (`STUDIO_URLAP_CIMZETT`, from the tenant record's contact address),
 *   never a value from the page or the request: the form must not become a relay.
 * - The key (`STUDIO_URLAP_RESEND_KEY`) is a secret (principle 3): it reaches no log line and no answer.
 * - The sending address (`STUDIO_URLAP_FELADO`, an address on a domain verified with the provider) is the
 *   operator's setting too: the core carries no brand (`check:mag` M3). The display name is the site's.
 * - Nothing is stored. The caller logs the outcome code only.
 */
import { createHash } from 'node:crypto';

import { resendKuld, type ResendConfig, type ResendEredmeny } from '../studio/mail.ts';
import type { ElfogadottMezo } from './ellenoriz.ts';
import type { MezoFajta } from './mezok.ts';

export const URLAP_KULCS_ENV = 'STUDIO_URLAP_RESEND_KEY';
export const URLAP_CIMZETT_ENV = 'STUDIO_URLAP_CIMZETT';
export const URLAP_FELADO_ENV = 'STUDIO_URLAP_FELADO';

export type UrlapBeallitas = { readonly kulcs: string; readonly cimzett: string; readonly felado: string };

const cim = (v: string | undefined): v is string => typeof v === 'string' && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v);

/** The three settings, or the names of the missing ones (logged by name, never by value). */
export function urlapBeallitas(env: Readonly<Record<string, string | undefined>>): { ok: true; b: UrlapBeallitas } | { ok: false; hianyzik: string[] } {
  // literal names, so the env inventory (`check:env`) sees each read
  const kulcs = env.STUDIO_URLAP_RESEND_KEY?.trim();
  const cimzett = env.STUDIO_URLAP_CIMZETT?.trim();
  const felado = env.STUDIO_URLAP_FELADO?.trim();
  const hianyzik = [kulcs ? null : URLAP_KULCS_ENV, cim(cimzett) ? null : URLAP_CIMZETT_ENV, cim(felado) ? null : URLAP_FELADO_ENV].filter(
    (x): x is string => x !== null,
  );
  return hianyzik.length ? { ok: false, hianyzik } : { ok: true, b: { kulcs: kulcs!, cimzett: cimzett!, felado: felado! } };
}

/** The mail's label for a field the block left unlabelled. The mail goes to the tenant, in Hungarian. */
const FAJTA_CIMKE: Readonly<Record<MezoFajta, string>> = {
  nev: 'Név',
  ceg: 'Cég',
  telefon: 'Telefon',
  email: 'E-mail',
  valasztas: 'Választás',
  uzenet: 'Üzenet',
  szoveg: 'Szöveg',
  radio: 'Választás',
  jelolo: 'Jelölés',
  datum: 'Dátum',
  multiselect: 'Választás',
};

export type Erdeklodes = {
  /** The site's display name and host: who the visitor wrote to. */
  readonly oldalNev: string;
  readonly host: string;
  /** The visitor-facing page path (`/`, `/kapcsolat`). */
  readonly oldal: string;
  readonly blokk: string;
  readonly mezok: readonly ElfogadottMezo[];
  /** The page address's `f` parameter (`form-steps-and-conditions` D5), already checked. */
  readonly source?: string;
  /** The block's `urlap.subject`. */
  readonly subjectSuffix?: string;
};

/** The enquiry mail's subject: fixed text plus the site's display name (an owner's mail filters key on it). */
export function erdeklodesTargy(oldalNev: string): string {
  return `Új érdeklődés: ${oldalNev}`;
}

/**
 * The mailbox search that finds exactly the enquiry mails of a site (`form-enquiries` D3), built from the subject's own
 * function so the two cannot drift. Gmail and Outlook both take `subject:"…"`; a `"` in the name would end the phrase,
 * so it is dropped from the search.
 */
export function erdeklodesKereses(oldalNev: string): string {
  return `subject:"${erdeklodesTargy(oldalNev).replaceAll('"', '').trim()}"`;
}

/** A field's effective label: the block's own, else the kind's catalogue label (the mail and `studio_list_forms`). */
export function mezoCimke(m: { readonly fajta: MezoFajta; readonly cimke?: string }): string {
  return m.cimke?.trim() || FAJTA_CIMKE[m.fajta];
}

/** The enquiry mail. Exported for the tests and the AI-tone check. */
export function erdeklodesLevel(e: Erdeklodes): { targy: string; szoveg: string; replyTo?: string } {
  const sorok = e.mezok.map((m) => {
    const cimke = mezoCimke(m);
    return m.fajta === 'uzenet' ? `${cimke}:\n${m.ertek}` : `${cimke}: ${m.ertek}`;
  });
  const email = e.mezok.find((m) => m.fajta === 'email')?.ertek;
  const szoveg =
    `Új érdeklődés érkezett a weboldal kapcsolati űrlapján: ${e.host}${e.oldal}\n\n` +
    `${sorok.join('\n\n')}\n\n` +
    (e.source ? `Forrás: ${e.source}\n\n` : '') +
    (email ? 'Erre a levélre válaszolva az érdeklődőnek írsz.\n' : 'Az érdeklődő nem adott meg e-mail-címet.\n') +
    '\nA weboldal erről a levélről nem őriz másolatot.\n';
  // the suffix follows the fixed subject, so the mailbox search (`erdeklodesKereses`) still finds the mail
  const suffix = e.subjectSuffix?.trim();
  return { targy: erdeklodesTargy(e.oldalNev) + (suffix ? ` – ${suffix}` : ''), szoveg, ...(email ? { replyTo: email } : {}) };
}

/** A double click sends one mail: the key is a hash of page, block and the normalised values. */
export function erdeklodesAzonossag(e: Erdeklodes): string {
  const h = createHash('sha256');
  h.update(`${e.host}\n${e.oldal}\n${e.blokk}\n`);
  for (const m of e.mezok) h.update(`${m.kulcs}=${m.ertek}\n`);
  if (e.source) h.update(`source=${e.source}\n`);
  return `urlap-${h.digest('hex').slice(0, 40)}`;
}

export async function erdeklodesKuld(b: UrlapBeallitas, e: Erdeklodes, fetchFn: typeof fetch = fetch): Promise<ResendEredmeny> {
  const l = erdeklodesLevel(e);
  const cfg: ResendConfig = { key: b.kulcs, from: `${e.oldalNev.replace(/[<>"\r\n]/g, '')} <${b.felado}>` };
  return resendKuld(cfg, { to: [b.cimzett], subject: l.targy, text: l.szoveg, ...(l.replyTo ? { replyTo: l.replyTo } : {}) }, erdeklodesAzonossag(e), fetchFn);
}
