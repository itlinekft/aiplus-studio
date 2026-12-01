/**
 * RÖVID ÉLETŰ FELTÖLTŐ-JEGY — `studio-images` D4, a referencia `upload-ticket.ts` nevein.
 *
 * MIÉRT: egy MCP-kliens csak tool-ARGUMENTUMOT tud küldeni, tehát a soron belüli kép base64-ként
 * a modell kontextusán megy át — a bájtot tokenként fizetjük, és a referenciában MÉRVE az agent
 * rontani kezdte a képet (lapos háttér, kevesebb szín), hogy olcsóbb legyen. A jegy ezt töri meg:
 * a tool aláírt, rövid életű belépőt ad, az agent a fájlt sima HTTP-kéréssel tölti fel, a modell
 * csak a `/api/assets/<név>` címet látja.
 *
 * ⚠ A HATÓKÖR SZŰK: a jegy EGY KÉP TÁROLÁSÁRA jogosít, semmi másra. Dokumentumot nem nevezhet
 * meg, lapot nem írhat — az elhelyezés a hitelesített `set_block_image` / `kepBeallit` dolga. Egy
 * kiszivárgott jegy legfeljebb egy hivatkozatlan fájlt tehet a tárba, a lejáratig.
 *
 * Állapotmentes, mint az OAuth-token (ugyanaz a `signPayload`, ugyanaz a titok); a `typ` választja
 * el az OAuth-tokentől. Az elköltött jegyek halmaza folyamaton belüli — serverless alatt
 * PÉLDÁNYONKÉNT él, és a hideg indítás elfelejti. A rövid TTL és a tartalom-hash név (ugyanaz a
 * bájt ugyanaz a név) teszi ezt ártalmatlanná; ez kimondott korlát, nem védelem.
 */
import { signPayload, verifyPayload } from './session.ts';

/** Elég egy kép megrajzolására és feltöltésére; elég rövid, hogy az elfelejtett elköltés ne számítson. */
export const UPLOAD_TICKET_TTL_MS = 15 * 60_000;

const TIPUS = 'upload';

/** Elköltött jti → lejárat; önmagát metszi. */
const elkoltott = new Map<string, number>();

function metsz(most: number): void {
  for (const [id, exp] of elkoltott) if (exp <= most) elkoltott.delete(id);
}

export type UploadTicket = { uploadUrl: string; ticket: string; expiresAt: string };

/** Az MCP SDK kérés-fejléc zsákja (`extra.requestInfo.headers`). */
export type HeaderBag = Record<string, string | string[] | undefined>;

function fejlec(h: HeaderBag | undefined, nev: string): string | null {
  const v = h?.[nev] ?? h?.[nev.toLowerCase()];
  if (Array.isArray(v)) return v[0] ?? null;
  return typeof v === 'string' && v !== '' ? v : null;
}

/**
 * Az `uploadUrl` eredete. Az agentnek POST-olnia kell rá, tehát a tipp rosszabb a semminél: a
 * kifejezett beállítás nyer (`STUDIO_PUBLIC_ORIGIN`), aztán az a hoszt, AMIN az agent minket
 * elért (az bizonyítottan routol), és csak utána a hívó tartaléka.
 */
export function feltoltesEredet(headers: HeaderBag | undefined, tartalek: string, env: Readonly<Record<string, string | undefined>> = process.env): string {
  const kifejezett = env.STUDIO_PUBLIC_ORIGIN?.trim();
  if (kifejezett) return kifejezett.replace(/\/+$/, '');
  const host = fejlec(headers, 'x-forwarded-host') ?? fejlec(headers, 'host');
  if (host !== null) {
    const helyi = /^(localhost|127\.|\[::1\])/.test(host);
    const proto = fejlec(headers, 'x-forwarded-proto') ?? (helyi ? 'http' : 'https');
    return `${proto}://${host}`;
  }
  return tartalek.replace(/\/+$/, '');
}

/**
 * Jegy kiadása. `null`, ha nincs aláíró titok — ugyanaz a feltétel, ami az OAuth-ot is
 * használhatatlanná teszi; az őszinte válasz ilyenkor „ez az út itt nem elérhető", nem egy
 * aláíratlan belépő.
 */
export async function createUploadTicket(
  titok: string | undefined,
  eredet: string,
  most: number = Date.now(),
): Promise<UploadTicket | null> {
  if (titok === undefined || titok.trim() === '') return null;
  const exp = most + UPLOAD_TICKET_TTL_MS;
  return {
    // ⚠ A ZÁRÓ PERJEL KELL (mérve dev-en 2026-09-29): a lap `trailingSlash`-es, perjel nélkül a POST
    // 308-at kap, és a `curl` (-L nélkül) meg sem próbálja újra — a feltöltés némán elmarad.
    uploadUrl: `${eredet}/api/studio/assets/`,
    ticket: await signPayload({ typ: TIPUS, jti: globalThis.crypto.randomUUID(), exp }, titok),
    expiresAt: new Date(exp).toISOString(),
  };
}

export type TicketClaims = { jti: string; exp: number };

/**
 * Egy bearer mint élő, el nem költött feltöltő-jegy. `null` minden másra — egy ÉRVÉNYES OAuth
 * access tokenre is, ami más `typ`-ot visz, és nem lehet feltöltő-belépő.
 *
 * ⚠ Az ellenőrzés és az elköltés SZÁNDÉKOSAN külön: egy rossz fájltípus miatt elutasított jegy
 * különben elégne, és az agentnek egy MIME-hiba javításáért új jegyet kellene kérnie.
 */
export async function readUploadTicket(
  bearer: string | null | undefined,
  titok: string | undefined,
  most: number = Date.now(),
): Promise<TicketClaims | null> {
  if (!bearer || titok === undefined || titok.trim() === '') return null;
  const nyers = (await verifyPayload(bearer, titok)) as Record<string, unknown> | null;
  if (nyers === null || typeof nyers !== 'object' || nyers.typ !== TIPUS) return null;
  const jti = typeof nyers.jti === 'string' && nyers.jti !== '' ? nyers.jti : null;
  const exp = typeof nyers.exp === 'number' ? nyers.exp : 0;
  if (jti === null || exp <= most) return null;
  metsz(most);
  return elkoltott.has(jti) ? null : { jti, exp };
}

/** A jegy elköltése — CSAK miután a feltöltés, amit engedélyezett, sikerült. */
export function spendUploadTicket(jegy: TicketClaims): void {
  elkoltott.set(jegy.jti, jegy.exp);
}
