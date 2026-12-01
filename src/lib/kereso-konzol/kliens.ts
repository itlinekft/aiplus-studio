/**
 * THE STUDIO'S SEARCH CONSOLE CLIENT — `kereso-konzol` D2, D7.
 *
 * The Studio asks the central reader (the content token service, `POST /v1/search-console`) for its own site's data.
 * The request is `{ repo, ts, nonce, site, muvelet, napok? }`, signed with the deployment's WRITE request secret
 * (`STUDIO_CONTENT_TOKEN_SECRET` on the Studio branch) over the box canonical with kind `search-console` and the
 * body's sha256 — the shape `design-elemzes.ts` uses. No new setting: the token service's URL, the secret and the repo
 * are the content store's.
 *
 * - **The answer is projected, not trusted:** only the known fields are read, each type-checked; an extra field from a
 *   newer service is ignored (so a service update never breaks an older Studio — the trap the ops console's closed
 *   status check fell into), a wrong type reads as `nem-erheto-el`.
 * - **The state** is one of six, each with one fixed Hungarian next step. The MCP tools and the Studio section derive
 *   it here, so the person and their Claude see the same thing.
 * - ⚠ The secret and the signature never reach a log or an answer.
 *
 * Pure apart from the injected `fetch`: `node --test` loads it. ⚠ Imports RELATIVE with extensions.
 */
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { vonalSzoveg } from '../studio/sajat-vonal.ts';

const CIMKE = '[kereso-konzol]';
export const KERESO_IDOKORLAT_MS = 25_000;
export const NAPOK = [7, 28, 90] as const;
export type Napok = (typeof NAPOK)[number];

export type KeresoBeallitasEnv = {
  readonly url: string | undefined;
  readonly secret: string | undefined;
  readonly repo: string | undefined;
  /** The canonical site URL (`SITE_URL`): the site whose property is read. */
  readonly site: string;
};

export function keresoBeallitasEnv(env: Record<string, string | undefined>, site: string): KeresoBeallitasEnv {
  return {
    url: env.STUDIO_CONTENT_TOKEN_SERVICE_URL?.trim() || undefined,
    secret: env.STUDIO_CONTENT_TOKEN_SECRET?.trim() || undefined,
    repo: env.STUDIO_CONTENT_REPO?.trim() || undefined,
    site,
  };
}

/** The canonical the token service verifies (`services/token-service/src/kereso-konzol.ts` `keresoKanonikus`). */
export function keresoKanonikus(k: { repo: string; ts: number; nonce: string }, bodySha256: string): string {
  return JSON.stringify({ repo: k.repo, scope: 'write', ts: k.ts, nonce: k.nonce, kind: 'search-console', body_sha256: bodySha256 });
}

/** The two properties the reader may ask for: the URL-prefix one and the domain one (D3). */
export function tulajdonsagUrl(siteUrl: string): { readonly urlElotag: string; readonly domain: string } {
  const host = new URL(siteUrl).host;
  return { urlElotag: `https://${host}/`, domain: `sc-domain:${host.replace(/^www\./, '')}` };
}

function urlRendben(nyers: string): boolean {
  try {
    const u = new URL(nyers);
    const helyi = u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
    return (u.protocol === 'https:' || helyi) && !u.username && !u.password;
  } catch {
    return false;
  }
}

export type KeresoAllapotKod = 'nincs-bekapcsolva' | 'nem-erheto-el' | 'kotes-nem-igazolt' | 'nincs-ellenorzo-kod' | 'nincs-hozzaferes' | 'kapcsolodva';

/** The states a refusal reports, and their `error` code: the state with `_` for `-` (registered in `error-codes.ts`). */
type HibaAllapot = Exclude<KeresoAllapotKod, 'kapcsolodva'>;
type Underscored<S extends string> = S extends `${infer A}-${infer B}` ? Underscored<`${A}_${B}`> : S;

/** The next step per state — for the person's Claude (and the client skill), in the person's language. */
export const KOVETKEZO_LEPES: Readonly<Record<KeresoAllapotKod, string>> = {
  // studio-self-host-mode D8: the reader is operator-only
  get 'nincs-bekapcsolva'() {
    return vonalSzoveg('A Search Console kapcsolat ezen a telepítésen nincs bekapcsolva. Ezt az üzemeltető kapcsolja be, szólj annak, aki meghívott a Studióba.', 'gscOffOwn');
  },
  'nem-erheto-el':
    'A Search Console olvasója most nem válaszolt. Próbáld újra pár perc múlva, és ha akkor sem megy, szólj annak, aki meghívott a Studióba.',
  'kotes-nem-igazolt':
    'Az oldal még nem igazolta, hogy ehhez a Studióhoz tartozik. Ez a friss kiadás előtt fordul elő, vagy ha az oldal más címen fut, mint ami a Studióban áll. Szólj annak, aki meghívott a Studióba.',
  'nincs-ellenorzo-kod':
    'Az oldal még nincs a Search Console-ban. Ott add hozzá URL-előtag tulajdonságként a tulajdonsagUrl.urlElotag címet, ellenőrzésnek a HTML-címkét válaszd, ' +
    'és a kapott kódot add át a set_search_console_verification toolnak. Amikor a kód kint van az oldalon, a Search Console-ban kattints az Ellenőrzés gombra, ' +
    'aztán a Beállítások, Felhasználók és engedélyek oldalon add hozzá a szolgaltatasFiok címet Korlátozott jogosultsággal.',
  'nincs-hozzaferes':
    'Az ellenőrző kód kint van, de a Studio még nem látja az adatokat. Ha a tulajdonság még nincs ellenőrizve, a Search Console-ban kattints az Ellenőrzés gombra. ' +
    'Utána a Beállítások, Felhasználók és engedélyek oldalon add hozzá a szolgaltatasFiok címet Korlátozott jogosultsággal, és hívd újra ezt a toolt.',
  kapcsolodva:
    'A kapcsolat él. A get_search_performance adja az elmúlt napok kattintásait, megjelenéseit és keresőkifejezéseit. Ha a sitemap még nincs beküldve, ' +
    'a Search Console Webhelytérképek oldalán küldd be a sitemap.xml címet: ezt a Studio nem teheti meg helyetted, mert csak olvasási joga van.',
};

export const ADAT_FRISSESSEG =
  'A Search Console adatai két-három nap késéssel érkeznek, ezért az időszak három nappal a mai nap előtt zárul. Az átlagos helyezés az összes keresés átlaga, egy-egy keresésnél az oldal feljebb vagy lejjebb is állhatott.';

type Nyers = { ok: true; j: Record<string, unknown> } | { ok: false; kod: 'nincs_beallitva_helyben' | 'nem_erheto_el' };

/** One signed call. Never throws: every failure is a code. */
export async function keresoHivas(
  b: KeresoBeallitasEnv,
  muvelet: 'allapot' | 'teljesitmeny',
  napok: Napok | undefined,
  fetchFn: typeof fetch = fetch,
  most: () => number = Date.now,
): Promise<Nyers> {
  if (!b.url || !b.secret || !b.repo) return { ok: false, kod: 'nincs_beallitva_helyben' };
  if (!urlRendben(b.url)) {
    console.warn(`${CIMKE} a STUDIO_CONTENT_TOKEN_SERVICE_URL csak https:// lehet (helyi próbán http://127.0.0.1)`);
    return { ok: false, kod: 'nincs_beallitva_helyben' };
  }
  const k = { repo: b.repo, ts: Math.floor(most() / 1000), nonce: randomBytes(16).toString('hex'), site: b.site.replace(/\/+$/, ''), muvelet, ...(napok ? { napok } : {}) };
  const torzs = JSON.stringify(k);
  const alairas = createHmac('sha256', b.secret).update(keresoKanonikus(k, createHash('sha256').update(torzs).digest('hex'))).digest('hex');
  let v: Response;
  try {
    v = await fetchFn(`${b.url.replace(/\/+$/, '')}/v1/search-console`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-aiplus-signature': alairas },
      body: torzs,
      signal: AbortSignal.timeout(KERESO_IDOKORLAT_MS),
    });
  } catch (e) {
    console.warn(`${CIMKE} ${muvelet}: az olvasó nem érhető el (${e instanceof Error ? e.name : 'ismeretlen'})`);
    return { ok: false, kod: 'nem_erheto_el' };
  }
  let j: unknown;
  try {
    j = await v.json();
  } catch {
    j = null;
  }
  if (typeof j !== 'object' || j === null || Array.isArray(j)) {
    console.warn(`${CIMKE} ${muvelet}: HTTP ${v.status}, nem JSON válasz`);
    return { ok: false, kod: 'nem_erheto_el' };
  }
  // 401 is the reader's fixed refusal; 502 a Google failure. Both: the person cannot fix it, the operator can.
  if (v.status !== 200) {
    console.warn(`${CIMKE} ${muvelet}: HTTP ${v.status}`);
    return { ok: false, kod: 'nem_erheto_el' };
  }
  return { ok: true, j: j as Record<string, unknown> };
}

const szoveg = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

export type KeresoAllapot = {
  readonly ok: true;
  readonly allapot: KeresoAllapotKod;
  readonly beallitva: boolean;
  readonly ellenorzoKod: boolean;
  readonly hozzaferes: boolean;
  readonly szolgaltatasFiok: string | null;
  readonly tulajdonsagUrl: { readonly urlElotag: string; readonly domain: string };
  readonly tulajdonsag: string | null;
  readonly kovetkezoLepes: string;
};

/** The state from one status call. `ellenorzoKod`: a Google verification token is on the site's pages. */
export async function keresoAllapot(
  b: KeresoBeallitasEnv,
  ellenorzoKod: boolean,
  fetchFn: typeof fetch = fetch,
  most: () => number = Date.now,
): Promise<KeresoAllapot> {
  const alap = { ok: true as const, ellenorzoKod, tulajdonsagUrl: tulajdonsagUrl(b.site) };
  const ki = (allapot: KeresoAllapotKod, r: { beallitva: boolean; hozzaferes?: boolean; szolgaltatasFiok?: string | null; tulajdonsag?: string | null }): KeresoAllapot => {
    console.info(`${CIMKE} allapot=${allapot}`);
    return {
      ...alap,
      allapot,
      beallitva: r.beallitva,
      hozzaferes: r.hozzaferes ?? false,
      szolgaltatasFiok: r.szolgaltatasFiok ?? null,
      tulajdonsag: r.tulajdonsag ?? null,
      kovetkezoLepes: KOVETKEZO_LEPES[allapot],
    };
  };
  const v = await keresoHivas(b, 'allapot', undefined, fetchFn, most);
  if (!v.ok) return v.kod === 'nincs_beallitva_helyben' ? ki('nincs-bekapcsolva', { beallitva: false }) : ki('nem-erheto-el', { beallitva: true });
  const j = v.j;
  if (j.ok !== true || typeof j.beallitva !== 'boolean') return ki('nem-erheto-el', { beallitva: true });
  if (!j.beallitva) return ki('nincs-bekapcsolva', { beallitva: false });
  const fiok = szoveg(j.szolgaltatasFiok);
  if (j.kotes !== true) return ki('kotes-nem-igazolt', { beallitva: true, szolgaltatasFiok: fiok });
  const tulajdonsag = szoveg(j.tulajdonsag);
  if (tulajdonsag !== null) return ki('kapcsolodva', { beallitva: true, hozzaferes: true, szolgaltatasFiok: fiok, tulajdonsag });
  return ki(ellenorzoKod ? 'nincs-hozzaferes' : 'nincs-ellenorzo-kod', { beallitva: true, szolgaltatasFiok: fiok });
}

export type TeljesitmenySor = { readonly kulcs: string; readonly kattintas: number; readonly megjelenes: number; readonly ctr: number; readonly helyezes: number };

export type Teljesitmeny =
  | {
      readonly ok: true;
      readonly tulajdonsag: string;
      readonly idoszak: { readonly kezdet: string; readonly veg: string; readonly napok: number };
      readonly osszesen: { readonly kattintas: number; readonly megjelenes: number; readonly ctr: number; readonly atlagHelyezes: number | null };
      readonly lekerdezesek: readonly TeljesitmenySor[];
      readonly oldalak: readonly TeljesitmenySor[];
      readonly adatFrissesseg: string;
    }
  | { readonly ok: false; readonly error: Underscored<HibaAllapot>; readonly allapot: KeresoAllapotKod; readonly szolgaltatasFiok: string | null; readonly kovetkezoLepes: string };

const szam = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const NAP = /^\d{4}-\d{2}-\d{2}$/;

function sorok(v: unknown): TeljesitmenySor[] | null {
  if (!Array.isArray(v)) return null;
  const ki: TeljesitmenySor[] = [];
  for (const r of v.slice(0, 10)) {
    if (typeof r !== 'object' || r === null) return null;
    const o = r as Record<string, unknown>;
    const [kattintas, megjelenes, ctr, helyezes] = [szam(o.kattintas), szam(o.megjelenes), szam(o.ctr), szam(o.helyezes)];
    if (typeof o.kulcs !== 'string' || kattintas === null || megjelenes === null || ctr === null || helyezes === null) return null;
    ki.push({ kulcs: o.kulcs, kattintas, megjelenes, ctr, helyezes });
  }
  return ki;
}

/** The last `napok` days. A failure carries the state and its next step, like the status. */
export async function keresoTeljesitmeny(
  b: KeresoBeallitasEnv,
  napok: Napok,
  ellenorzoKod: boolean,
  fetchFn: typeof fetch = fetch,
  most: () => number = Date.now,
): Promise<Teljesitmeny> {
  const hiba = (allapot: HibaAllapot, fiok: string | null = null): Teljesitmeny => {
    console.info(`${CIMKE} teljesitmeny: ${allapot}`);
    return { ok: false, error: allapot.replaceAll('-', '_') as Underscored<HibaAllapot>, allapot, szolgaltatasFiok: fiok, kovetkezoLepes: KOVETKEZO_LEPES[allapot] };
  };
  const v = await keresoHivas(b, 'teljesitmeny', napok, fetchFn, most);
  if (!v.ok) return hiba(v.kod === 'nincs_beallitva_helyben' ? 'nincs-bekapcsolva' : 'nem-erheto-el');
  const j = v.j;
  const fiok = szoveg(j.szolgaltatasFiok);
  if (j.ok !== true) {
    if (j.error === 'nincs_beallitva') return hiba('nincs-bekapcsolva');
    if (j.error === 'kotes_nem_igazolt') return hiba('kotes-nem-igazolt', fiok);
    if (j.error === 'nincs_hozzaferes') return hiba(ellenorzoKod ? 'nincs-hozzaferes' : 'nincs-ellenorzo-kod', fiok);
    return hiba('nem-erheto-el');
  }
  const sz = j.idoszak as Record<string, unknown> | undefined;
  const o = j.osszesen as Record<string, unknown> | undefined;
  const lek = sorok(j.lekerdezesek);
  const old = sorok(j.oldalak);
  const tulajdonsag = szoveg(j.tulajdonsag);
  if (
    tulajdonsag === null ||
    !sz ||
    typeof sz.kezdet !== 'string' ||
    !NAP.test(sz.kezdet) ||
    typeof sz.veg !== 'string' ||
    !NAP.test(sz.veg) ||
    !o ||
    szam(o.kattintas) === null ||
    szam(o.megjelenes) === null ||
    szam(o.ctr) === null ||
    (o.atlagHelyezes !== null && szam(o.atlagHelyezes) === null) ||
    lek === null ||
    old === null
  ) {
    console.warn(`${CIMKE} teljesitmeny: a válasz alakja nem a várt`);
    return hiba('nem-erheto-el');
  }
  console.info(`${CIMKE} teljesitmeny napok=${napok} lekerdezes=${lek.length} oldal=${old.length}`);
  return {
    ok: true,
    tulajdonsag,
    idoszak: { kezdet: sz.kezdet, veg: sz.veg, napok },
    osszesen: { kattintas: szam(o.kattintas)!, megjelenes: szam(o.megjelenes)!, ctr: szam(o.ctr)!, atlagHelyezes: o.atlagHelyezes === null ? null : szam(o.atlagHelyezes) },
    lekerdezesek: lek,
    oldalak: old,
    adatFrissesseg: ADAT_FRISSESSEG,
  };
}
