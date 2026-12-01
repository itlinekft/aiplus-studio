/** A bérlő cégadatai (renderelve: `berlo:init`). Ami `MINTA:`, azt élesítés előtt cseréld. */
import type { Seat } from '../lib/tenant-szerzodes.ts';
import { azonossag } from './identity.ts';

export const LEGAL_NAME = azonossag.legalName;

export const REGISTERED_DETAILS: {
  readonly name: string;
  readonly taxNumber: string;
  readonly email: string;
  readonly phone: string;
  readonly seat: Seat | null;
  readonly registrationNumber: string | null;
} = {
  name: LEGAL_NAME,
  taxNumber: "MINTA: adószám",
  email: "info@pelda.hu",
  phone: "MINTA: telefonszám",
  seat: null,
  registrationNumber: null,
};

export function seatLine(): string | null {
  const s = REGISTERED_DETAILS.seat;
  return s ? `${s.postalCode} ${s.locality}, ${s.street}` : null;
}

/** `null`: a bérlő nem adta meg (D28) — a JSON-LD ilyenkor nem ír `foundingDate`-et. */
export const FOUNDING_YEAR: number | null = 2010;

/** Külső profilok, amiket a lap maga is linkel. Üres, amíg a lábléc nem linkel egyet sem. */
export const SAME_AS: string[] = [];
