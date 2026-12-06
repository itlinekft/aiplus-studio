/**
 * `get_company_details` — the company details AS THE SITE PUBLISHES THEM (read only).
 *
 * Why it exists (measured on a Windows test machine, 2026-11-06): the `cegprofil` skill must check that the name, phone and address in
 * a Google Business Profile match the site, but no Studio tool could read the published details. The contact page
 * said one phone number, the JSON-LD another, and the skill had no way to see the second. This answers from the same
 * view every page, `llms.txt`, the JSON-LD and the public MCP read (`cegAdatok()`): `ceg.json` laid over the
 * build-time values, sample lines left out.
 *
 * Pure: the route passes the view in; nothing here reads a store or writes anything.
 */
import type { CegNezet } from '../oldal/ceg-nezet.ts';
import type { Nyitvatartas } from '../oldal/ceg.ts';
import { studioCegUrl } from './ceg-beallitas.ts';
import { mcpNext } from './mcp-copy.ts';
import { registrationNumberKind, type RegistrationKind } from '../legal-pages/registration-number.ts';

export type CegOlvasValasz = {
  readonly ok: true;
  readonly nev: string;
  readonly telefon: string | null;
  readonly email: string | null;
  readonly adoszam: string | null;
  readonly szekhely: string | null;
  /** `legal-pages-and-registration-number` D2: the number and its kind, or both `null`. */
  readonly registrationNumber: string | null;
  readonly registrationKind: RegistrationKind | null;
  readonly terulet: readonly string[];
  readonly profilok: readonly string[];
  readonly nyitvatartas: readonly Nyitvatartas[];
  readonly studioUrl: string;
  readonly nextStep: string;
};

const ures = (s: string | null | undefined): string | null => (typeof s === 'string' && s.trim() !== '' ? s : null);

export function cegOlvas(n: CegNezet, eredet: string): CegOlvasValasz {
  const r = n.REGISTERED_DETAILS;
  return {
    ok: true,
    nev: n.LEGAL_NAME,
    telefon: ures(r.phone),
    email: ures(r.email),
    adoszam: ures(r.taxNumber),
    szekhely: n.seatLine,
    registrationNumber: registrationNumberKind(r.registrationNumber) ? r.registrationNumber : null,
    registrationKind: registrationNumberKind(r.registrationNumber),
    terulet: [...new Set([...n.PRIMARY_CITIES, ...n.SERVICE_AREA_CITIES])],
    profilok: n.SAME_AS,
    nyitvatartas: n.NYITVATARTAS,
    studioUrl: studioCegUrl(eredet),
    nextStep: mcpNext('company.read'),
  };
}
