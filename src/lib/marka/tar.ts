/**
 * THE BRAND KIT STORE — `marka-keszlet` D1, D3, D4, D8. The Studio side: the MCP tools, the upload route and the
 * Studio's „Márka" section call this module; the rules live here once.
 *
 * - **Upload** (`markaFeltoltes`): a `marka-upload` ticket or a signed-in editor with `content.write` → clean and check
 *   the SVG (`svg.ts`) → `marka/logok/<sha256>.svg`, one commit. Nothing else changes.
 * - **Save** (`markaMentes`): merge onto the current kit, map a Design System's tokens, check, then ONE version-checked
 *   commit of the draft and a `varakozik` record. Any origin: it touches only the draft and, through the worker, the
 *   preview. Refused while the worker uses the draft.
 * - **Read** (`markaAllas`): never gated (principle 7).
 * - **The go-live request** (`markaElesitesKeres`): two phases, in the shape of `designElesitesKeres`. ⚠⚠ The gate is
 *   the request's ORIGIN: a machine never writes, whatever plan id it holds.
 *
 * ⚠ Imports are RELATIVE (Node tests load this module). Logs carry codes, counts, hashes and ids only.
 */
import { createHash } from 'node:crypto';

import { ContentStoreConflictError, type ContentStore, type ContentVersion } from '../content-store/contract.ts';
import { designMunkak, kinezetStudioUrl } from '../design-munka/tar.ts';
import { MissingCapabilityError, requireCapability } from '../studio/authz.ts';
import { withAudit, type AuditContext } from '../studio/audit/index.ts';
import { assertContentWriteScope } from '../studio/content-scope.ts';
import { signPayload, verifyPayload } from '../studio/session.ts';
import { SZEMELY_TESZI_ELESRE_KOD } from '../studio/szemely-eles.ts';
import type { Subject } from '../studio/types.ts';
import type { ApiHibaKod } from '../studio/error-codes.ts';
import {
  LOGO_NEV_RE,
  MARKA_ELO_KULCS,
  MARKA_PISZKOZAT_KULCS,
  kanonikus,
  keszletHibak,
  keszletJson,
  keszletOlvas,
  logoKulcs,
  markaHash,
  osszefesul,
  type MarkaBemenet,
  type MarkaKeszlet,
  type MarkaLelet,
} from './keszlet.ts';
import { FOGLALT_ALLAPOTOK, MUNKA_KULCS, atmenet, munkaJson, munkaOlvas, ujMunka, type MarkaMunka } from './munka.ts';
import { KERES_HIBAK, type KeresHibaKod } from './szovegek.ts';
import { MAX_LOGO_BAJT, svgTisztit, type SvgLelet } from './svg.ts';
import { designSystemLekepez, lekepezesEsBemenet, type Lekepezes } from './tokenek.ts';
import { sajatVonalon, sajatVonalSzoveg, vonalSzoveg } from '../studio/sajat-vonal.ts';

const CIMKE = '[marka]';
const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

export type MarkaHiba = {
  readonly ok: false;
  readonly error: ApiHibaKod;
  readonly message: string;
  readonly nextStep: string;
  readonly hibak?: readonly MarkaLelet[];
  readonly lekepezes?: Pick<Lekepezes, 'ketseges' | 'hianyzik'>;
  readonly terv?: MarkaElesitesTerv;
  readonly studioUrl?: string;
};

const hiba = (kod: KeresHibaKod, extra: Partial<Omit<MarkaHiba, 'ok' | 'error' | 'message' | 'nextStep'>> = {}): MarkaHiba => ({ ok: false, error: kod, ...KERES_HIBAK[kod], ...extra });

function hibaHibabol(err: unknown): MarkaHiba {
  if (err instanceof MissingCapabilityError)
    return { ok: false, error: 'nincs_jogosultsag', message: err.message, nextStep: `A belépésed érvényes, de hiányzik hozzá a jog (${err.capability}). Kérd a Studio adminisztrátorától.` };
  if (err instanceof ContentStoreConflictError) return hiba('konfliktus');
  throw err;
}

/* ══════════════════════════════════════════════════════════════════════════
   READ
   ══════════════════════════════════════════════════════════════════════════ */

async function jsonOlvas(store: ContentStore, kulcs: string): Promise<{ x: unknown; version: ContentVersion } | null> {
  const d = await store.read(kulcs);
  if (d === null) return null;
  try {
    return { x: JSON.parse(dec(d.bytes)), version: d.version };
  } catch {
    console.warn(`${CIMKE} ${kulcs}: not JSON — treated as absent`);
    return null;
  }
}

export type MarkaAllas = {
  readonly elo: MarkaKeszlet | null;
  readonly piszkozat: MarkaKeszlet | null;
  readonly munka: MarkaMunka | null;
  /** The current kit (draft, else live) — what the next apply and the voice use. */
  readonly aktualis: MarkaKeszlet | null;
  readonly forras: 'piszkozat' | 'elo' | null;
  /** Whether the draft is the same kit as the live one. */
  readonly piszkozatEl: boolean;
};

export async function markaAllas(store: ContentStore): Promise<MarkaAllas> {
  const [e, p, m] = await Promise.all([jsonOlvas(store, MARKA_ELO_KULCS), jsonOlvas(store, MARKA_PISZKOZAT_KULCS), jsonOlvas(store, MUNKA_KULCS)]);
  const elo = e ? keszletOlvas(e.x, MARKA_ELO_KULCS) : null;
  const piszkozat = p ? keszletOlvas(p.x, MARKA_PISZKOZAT_KULCS) : null;
  const munka = m ? munkaOlvas(m.x) : null;
  return {
    elo,
    piszkozat,
    munka,
    aktualis: piszkozat ?? elo,
    forras: piszkozat ? 'piszkozat' : elo ? 'elo' : null,
    piszkozatEl: piszkozat !== null && elo !== null && keszletJson(piszkozat) === keszletJson(elo),
  };
}

/** What the Studio's „Márka" section shows (`src/components/studio/marka-panel.tsx`): the current kit and its logo text. */
export async function markaPanelAdat(store: ContentStore) {
  const a = await markaAllas(store);
  return {
    keszlet: a.aktualis,
    forras: a.forras,
    piszkozatEl: a.piszkozatEl,
    vanElo: a.elo !== null,
    munka: a.munka,
    logoSvg: a.aktualis?.logo ? await logoOlvas(store, a.aktualis.logo.svg) : null,
  };
}

/** A stored logo's text (for the Studio's image and the worker's hash), or `null`. */
export async function logoOlvas(store: ContentStore, nev: string): Promise<string | null> {
  if (!LOGO_NEV_RE.test(nev)) return null;
  const d = await store.read(logoKulcs(nev));
  return d === null ? null : dec(d.bytes);
}

async function keszletHash(store: ContentStore, k: MarkaKeszlet): Promise<string> {
  const b = async (n: string | null | undefined) => (n ? ((await store.read(logoKulcs(n)))?.bytes ?? null) : null);
  return markaHash(k, await b(k.logo?.svg), await b(k.logo?.jel));
}

/* ══════════════════════════════════════════════════════════════════════════
   UPLOAD (D3)
   ══════════════════════════════════════════════════════════════════════════ */

export const MARKA_JEGY_TTL_MS = 15 * 60_000;
const JEGY_TIPUS = 'marka-upload';
const elkoltott = new Map<string, number>();

export type MarkaJegy = { readonly uploadUrl: string; readonly ticket: string; readonly expiresAt: string };

/** `null` when no signing secret exists. The ticket carries the issuing editor's id (the upload's audit subject). */
export async function markaJegyKiad(titok: string | undefined, eredet: string, szerkeszto: string, most = Date.now()): Promise<MarkaJegy | null> {
  if (titok === undefined || titok.trim() === '') return null;
  const exp = most + MARKA_JEGY_TTL_MS;
  return {
    // the trailing slash matters: without it the POST gets a 308, and curl (no -L) does not retry
    uploadUrl: `${eredet.replace(/\/+$/, '')}/api/studio/marka-upload/`,
    ticket: await signPayload({ typ: JEGY_TIPUS, jti: globalThis.crypto.randomUUID(), exp, sz: szerkeszto }, titok),
    expiresAt: new Date(exp).toISOString(),
  };
}

export async function markaJegyOlvas(bearer: string | null, titok: string | undefined, most = Date.now()): Promise<{ jti: string; exp: number; szerkeszto: string } | null> {
  if (!bearer || titok === undefined || titok.trim() === '') return null;
  const n = (await verifyPayload(bearer, titok)) as Record<string, unknown> | null;
  if (n === null || typeof n !== 'object' || n.typ !== JEGY_TIPUS) return null;
  const jti = typeof n.jti === 'string' && n.jti !== '' ? n.jti : null;
  const exp = typeof n.exp === 'number' ? n.exp : 0;
  const sz = typeof n.sz === 'string' ? n.sz : '';
  if (jti === null || exp <= most || sz === '') return null;
  for (const [id, e] of elkoltott) if (e <= most) elkoltott.delete(id);
  return elkoltott.has(jti) ? null : { jti, exp, szerkeszto: sz };
}

export const FELTOLTES_HIBAK = {
  not_configured: {
    status: 503,
    message: 'A logó-feltöltés ezen a telepítésen nem érhető el.',
    // studio-self-host-mode D8: on the own line the person sets it up
    get nextStep() {
      return vonalSzoveg('Ez üzemeltetési beállítás. Szólj annak, aki meghívott a Studióba.', 'settingOwn');
    },
  },
  bad_ticket: { status: 401, message: 'A feltöltő-jegy érvénytelen, lejárt vagy már felhasználták.', nextStep: 'Kérj új jegyet a create_brand_upload hívással, és 15 percen belül töltsd fel vele a logót.' },
  bad_request: { status: 400, message: 'A feltöltésből hiányzik a fájl.', nextStep: 'A logó a `file` mezőben menjen: curl -F "file=@logo.svg".' },
  tul_nagy: { status: 413, message: `A logó nagyobb ${MAX_LOGO_BAJT / 1024} kB-nál.`, nextStep: 'Mentsd el egyszerűsített SVG-ként (beágyazott képek és felesleges útvonalak nélkül), és töltsd fel újra.' },
  nem_svg: { status: 415, message: 'A feltöltött fájl nem SVG.', nextStep: 'A logót SVG-ként exportáld, és azt töltsd fel. Más képformátum logónak nem jó.' },
  svg_tiltott: { status: 422, message: 'Az SVG olyan elemet tartalmaz, amit nem tárolunk (szkript, eseménykezelő, külső hivatkozás vagy entitás).', nextStep: 'Exportáld a logót sima SVG-ként a hibak listában nevezett elemek nélkül, és töltsd fel újra.' },
  nincs_viewbox: { status: 422, message: 'Az SVG gyökér elemén nincs viewBox, így az ikonok nem méretezhetők belőle.', nextStep: 'Add meg a viewBox attribútumot (például viewBox="0 0 120 40"), és töltsd fel újra.' },
  konfliktus: { status: 409, message: 'Közben egy másik mentés történt, ezért a logó nem került tárolásra.', nextStep: 'Kérj új jegyet, és töltsd fel újra.' },
} as const;
type FeltoltesKod = keyof typeof FELTOLTES_HIBAK;

export type FeltoltesEredmeny =
  | { readonly ok: true; readonly logo: string; readonly bajt: number; readonly eltavolitva: readonly string[] }
  | { readonly ok: false; readonly error: FeltoltesKod; readonly hibak?: readonly SvgLelet[] };

/** Clean, check and store one SVG. Pure of HTTP: the route and the tests call it. */
export async function logoTarol(store: ContentStore, bajtok: Uint8Array, szerkeszto: string): Promise<FeltoltesEredmeny> {
  const t = svgTisztit(bajtok);
  if (!t.ok) {
    const elso = t.hibak[0]!.kod;
    return { ok: false, error: elso, hibak: t.hibak };
  }
  const b = enc(t.svg);
  const nev = `${createHash('sha256').update(b).digest('hex')}.svg`;
  const kulcs = logoKulcs(nev);
  if ((await store.read(kulcs)) === null) {
    assertContentWriteScope([kulcs]);
    try {
      await store.commit([{ op: 'put', path: kulcs, bytes: b }], { message: `studio: márka-logó ${nev.slice(0, 12)}…`, expectedVersion: await store.head(), dependentPaths: [kulcs] });
    } catch (e) {
      if (e instanceof ContentStoreConflictError) return { ok: false, error: 'konfliktus' };
      throw e;
    }
  }
  console.info(`${CIMKE} logo stored: ${nev.slice(0, 12)}…, ${b.byteLength} bytes, ${t.eltavolitva.length} part(s) removed, by ${szerkeszto}`);
  return { ok: true, logo: nev, bajt: b.byteLength, eltavolitva: t.eltavolitva };
}

export type FeltoltesFuggosegek = {
  readonly store: ContentStore;
  readonly titok: string | undefined;
  readonly kapu: (request: Request) => Promise<{ editor: { id: string } }>;
  readonly kapuHiba: (err: unknown) => Response;
};

function bearerOf(request: Request): string | null {
  const m = /^Bearer\s+(.+)$/i.exec((request.headers.get('authorization') ?? '').trim());
  return m === null ? null : m[1]!.trim();
}

/** `POST /api/studio/marka-upload/`. */
export async function markaFeltoltes(request: Request, f: FeltoltesFuggosegek): Promise<Response> {
  const valasz = (kod: FeltoltesKod, hibak?: readonly SvgLelet[]) =>
    Response.json({ ok: false, error: kod, message: FELTOLTES_HIBAK[kod].message, nextStep: FELTOLTES_HIBAK[kod].nextStep, ...(hibak ? { hibak } : {}) }, { status: FELTOLTES_HIBAK[kod].status });
  if (!f.titok?.trim()) return valasz('not_configured');
  const bearer = bearerOf(request);
  let jegy = bearer !== null ? await markaJegyOlvas(bearer, f.titok) : null;
  if (jegy === null) {
    try {
      const s = await f.kapu(request);
      jegy = { jti: '', exp: 0, szerkeszto: s.editor.id };
    } catch (err) {
      if (bearer !== null) return valasz('bad_ticket');
      return f.kapuHiba(err);
    }
  }
  let urlap: FormData;
  try {
    urlap = await request.formData();
  } catch {
    return valasz('bad_request');
  }
  const file = urlap.get('file');
  if (!(file instanceof Blob) || file.size === 0) return valasz('bad_request');
  if (file.size > MAX_LOGO_BAJT) return valasz('tul_nagy');
  const e = await logoTarol(f.store, new Uint8Array(await file.arrayBuffer()), jegy.szerkeszto);
  if (!e.ok) {
    console.warn(`${CIMKE} upload refused (${jegy.szerkeszto}): ${e.error}, ${e.hibak?.length ?? 0} finding(s), ${file.size} bytes`);
    return valasz(e.error, e.hibak);
  }
  if (jegy.jti) elkoltott.set(jegy.jti, jegy.exp);
  return Response.json({
    ok: true,
    logo: e.logo,
    bajt: e.bajt,
    eltavolitva: e.eltavolitva,
    nextStep:
      `A logó tárolva ${e.logo} néven. Az oldalon ettől semmi nem változott. A set_brand_kit hívásban a logo.svg mezőbe ` +
      '(vagy a négyzetes jelnél a logo.jel mezőbe) írd ezt a nevet.',
  });
}

/* ══════════════════════════════════════════════════════════════════════════
   SAVE (D4, D5)
   ══════════════════════════════════════════════════════════════════════════ */

export type MarkaIroFuggosegek = {
  readonly store: ContentStore;
  readonly subject: Subject;
  readonly audit: AuditContext;
  readonly most?: () => Date;
  /** studio-self-host-mode D8: on the own line no worker takes a go-live job. Default: from the deployment's env. */
  readonly sajatVonal?: boolean;
};

export type MentesKeres = { readonly bemenet: MarkaBemenet; readonly tokens?: unknown; readonly ellenorzes?: boolean };
export type MentesValasz =
  | { readonly ok: true; readonly ellenorzes: boolean; readonly keszlet: MarkaKeszlet; readonly hash: string; readonly munka: MarkaMunka | null; readonly lekepezes?: Pick<Lekepezes, 'hianyzik'>; readonly waitingDesignPreview?: boolean }
  | MarkaHiba;

export async function markaMentes(f: MarkaIroFuggosegek, k: MentesKeres): Promise<MentesValasz> {
  try {
    requireCapability(f.subject, 'content.write');
    const fej = await f.store.head();
    const allas = await markaAllas(f.store);
    let bemenet = k.bemenet;
    let lekepezes: Lekepezes | null = null;
    if (k.tokens !== undefined) {
      lekepezes = designSystemLekepez(k.tokens);
      const l = lekepezesEsBemenet(lekepezes, bemenet);
      if (l.nyitott.length) return hiba('lekepezes_ketseges', { lekepezes: { ketseges: l.nyitott, hianyzik: l.hianyzik } });
      bemenet = l.bemenet;
    }
    const osszes = osszefesul(allas.aktualis, bemenet);
    const nevek = [osszes.logo && (osszes.logo as { svg?: unknown }).svg, osszes.logo && (osszes.logo as { jel?: unknown }).jel].filter((x): x is string => typeof x === 'string' && LOGO_NEV_RE.test(x));
    const van = new Set<string>();
    for (const n of nevek) if ((await f.store.read(logoKulcs(n))) !== null) van.add(n);
    const hibak = keszletHibak(osszes, (n) => van.has(n));
    if (hibak.length) return hiba('ervenytelen_keszlet', { hibak, ...(lekepezes ? { lekepezes: { ketseges: [], hianyzik: lekepezes.hianyzik } } : {}) });
    const keszlet = kanonikus(osszes);
    const hash = await keszletHash(f.store, keszlet);
    // A waiting design preview takes the new brand on `dev`, and its go-live takes the brand too (spec
    // `brand-kit`, „A design preview is waiting”); the answer says so before and after the save.
    const varoKinezet = !(f.sajatVonal ?? sajatVonalon()) && (await kinezetAkadaly(f.store)) === 'kinezet_elonezeten';
    const kinezetJel = varoKinezet ? { waitingDesignPreview: true as const } : {};
    if (k.ellenorzes) return { ok: true, ellenorzes: true, keszlet, hash, munka: allas.munka, ...(lekepezes ? { lekepezes: { hianyzik: lekepezes.hianyzik } } : {}), ...kinezetJel };
    if (allas.munka && FOGLALT_ALLAPOTOK.includes(allas.munka.allapot)) return hiba('marka_munka_fut');
    const most = (f.most ?? (() => new Date()))();
    if (f.sajatVonal ?? sajatVonalon()) {
      // The own line: the draft is stored, and no go-live job is written, since no worker would take it (D8).
      return await withAudit(f.subject, { action: 'marka.mentes', resource: MARKA_PISZKOZAT_KULCS }, f.audit, async () => {
        assertContentWriteScope([MARKA_PISZKOZAT_KULCS]);
        await f.store.commit([{ op: 'put', path: MARKA_PISZKOZAT_KULCS, bytes: enc(keszletJson(keszlet)) }], {
          message: `studio: márkakészlet piszkozata (${hash})`,
          expectedVersion: fej,
        });
        console.info(`${CIMKE} draft saved on the own line: ${hash}, by ${f.subject.editor.id} (${f.subject.origin}); no go-live job`);
        return { ok: true as const, ellenorzes: false, keszlet, hash, munka: null, ...(lekepezes ? { lekepezes: { hianyzik: lekepezes.hianyzik } } : {}) };
      });
    }
    const munka = ujMunka({ hash, kerte: f.subject.editor.id, most });
    return await withAudit(f.subject, { action: 'marka.mentes', resource: MARKA_PISZKOZAT_KULCS }, f.audit, async () => {
      assertContentWriteScope([MARKA_PISZKOZAT_KULCS, MUNKA_KULCS]);
      await f.store.commit(
        [
          { op: 'put', path: MARKA_PISZKOZAT_KULCS, bytes: enc(keszletJson(keszlet)) },
          { op: 'put', path: MUNKA_KULCS, bytes: enc(munkaJson(munka)) },
        ],
        { message: `studio: márkakészlet piszkozata (${hash})`, expectedVersion: fej },
      );
      console.info(`${CIMKE} draft saved: ${hash}, by ${f.subject.editor.id} (${f.subject.origin}); record ${allas.munka?.allapot ?? '—'} → varakozik`);
      return { ok: true as const, ellenorzes: false, keszlet, hash, munka, ...(lekepezes ? { lekepezes: { hianyzik: lekepezes.hianyzik } } : {}), ...kinezetJel };
    });
  } catch (err) {
    return hibaHibabol(err);
  }
}

/* ══════════════════════════════════════════════════════════════════════════
   THE GO-LIVE REQUEST — two phases, a person only (D8)
   ══════════════════════════════════════════════════════════════════════════ */

export type MarkaElesitesTerv = { readonly hash: string; readonly elonezet: string; readonly lepesek: readonly string[]; readonly tervAzonosito: string };

export const markaTervAzonosito = (m: MarkaMunka) => createHash('sha256').update(JSON.stringify(['marka', m.hash, m.allapot, m.frissitve, m.elonezet])).digest('hex').slice(0, 32);

export function markaElesitesTerv(m: MarkaMunka): MarkaElesitesTerv {
  const elonezet = m.elonezet ?? '';
  return {
    hash: m.hash,
    elonezet,
    lepesek: [
      `Az élő oldal megkapja az előnézet márkáját: a logót, a színeket, a betűket, az ikonokat és a megosztási képet (${elonezet}).`,
      'A lapok szövege és a publikált tartalom nem változik.',
      'A közösségi képek a következő rajzolástól az új márkával készülnek.',
    ],
    tervAzonosito: markaTervAzonosito(m),
  };
}

/** The design job states that block a brand go-live (one preview branch, D8). */
async function kinezetAkadaly(store: ContentStore): Promise<KeresHibaKod | 'kinezet_elonezeten' | null> {
  const munkak = await designMunkak(store);
  // `elvetes-kerve` too: `dev` carries the look until the worker's discard resets it (`design-preview-discard`).
  if (munkak.some((x) => x.munka.allapot === 'elonezeten' || x.munka.allapot === 'elesites-kerve' || x.munka.allapot === 'elvetes-kerve')) return 'kinezet_elonezeten';
  if (munkak.some((x) => x.munka.allapot === 'fut' || x.munka.allapot === 'javit' || x.munka.allapot === 'varakozik')) return 'kinezet_fut';
  return null;
}

export type MarkaElesitesValasz =
  | { readonly ok: true; readonly fazis: 'terv'; readonly terv: MarkaElesitesTerv; readonly studioUrl: string }
  | { readonly ok: true; readonly fazis: 'kerve'; readonly munka: MarkaMunka }
  | MarkaHiba;

export const KINEZET_ELONEZETEN_HIBA = {
  message: 'Az előnézeten egy új kinézet is vár, és az élesítése a márkát is élesíti. A márka külön most nem élesíthető. Semmi nem változott.',
  nextStep: 'A Kinézet részben nézd meg az új kinézetet, és ha jó, élesítsd: a márka vele együtt él. Ha nem kéred, szólj annak, aki meghívott a Studióba.',
} as const;

export async function markaElesitesKeres(f: MarkaIroFuggosegek, keres: { readonly tervAzonosito?: string }, eredet: string): Promise<MarkaElesitesValasz> {
  try {
    const allas = await markaAllas(f.store);
    const m = allas.munka;
    if (!m && allas.aktualis && (f.sajatVonal ?? sajatVonalon()))
      // The own line: no worker puts a draft on the preview, so there is never one to take live (D8).
      return { ok: false, error: 'nincs_elonezeten', message: KERES_HIBAK.nincs_elonezeten.message, nextStep: sajatVonalSzoveg('brandNoPreviewOwn') };
    if (!m) return hiba(allas.aktualis ? 'nincs_elonezeten' : 'nincs_keszlet');
    if (m.allapot !== 'elonezeten') return hiba('nincs_elonezeten');
    const studioUrl = kinezetStudioUrl(eredet);
    const terv = markaElesitesTerv(m);
    const akadaly = await kinezetAkadaly(f.store);
    if (akadaly === 'kinezet_elonezeten') return { ok: false, error: 'kinezet_elonezeten', ...KINEZET_ELONEZETEN_HIBA, studioUrl };
    if (akadaly) return hiba(akadaly, { studioUrl });

    if (!keres.tervAzonosito) return { ok: true, fazis: 'terv', terv, studioUrl };

    // ⚠⚠ THE GATE: the request's origin. A machine never applies, whatever its role and whatever plan id it holds.
    if (f.subject.origin === 'machine') {
      console.info(`${CIMKE} go-live request refused for a machine-origin caller (${m.hash}): ${SZEMELY_TESZI_ELESRE_KOD}`);
      return {
        ok: false,
        error: SZEMELY_TESZI_ELESRE_KOD,
        message: `A márkát csak a szerkesztő élesítheti, a Studióban, az Indulás fülön: ${studioUrl}. Semmi nem változott.`,
        nextStep: 'Mutasd meg a szerkesztőnek a tervet változatlanul, és add meg neki ezt a linket. Ott az „Élesítem a márkát” gombbal indítja.',
        terv,
        studioUrl,
      };
    }
    requireCapability(f.subject, 'content.publish');

    return await withAudit(f.subject, { action: 'marka.elesites-keres', resource: MUNKA_KULCS, tervAzonosito: keres.tervAzonosito }, f.audit, async () => {
      const d = await jsonOlvas(f.store, MUNKA_KULCS);
      const friss = d ? munkaOlvas(d.x) : null;
      if (!d || !friss || friss.allapot !== 'elonezeten' || markaTervAzonosito(friss) !== keres.tervAzonosito)
        return hiba('terv_elavult', friss && friss.allapot === 'elonezeten' ? { terv: markaElesitesTerv(friss) } : {});
      const most = (f.most ?? (() => new Date()))();
      const uj = atmenet(friss, 'elesites-kerve', most, { elesites: { kerte: f.subject.editor.id, kerve: most.toISOString() } });
      assertContentWriteScope([MUNKA_KULCS]);
      try {
        await f.store.commit([{ op: 'put', path: MUNKA_KULCS, bytes: enc(munkaJson(uj)) }], { message: `studio: márka élesítése kérve (${uj.hash})`, expectedVersion: d.version });
      } catch (err) {
        if (!(err instanceof ContentStoreConflictError)) throw err;
        return hiba('terv_elavult');
      }
      console.info(`${CIMKE} ${uj.hash}: go-live requested by ${f.subject.editor.id} (elonezeten -> elesites-kerve)`);
      return { ok: true as const, fazis: 'kerve' as const, munka: uj };
    });
  } catch (err) {
    return hibaHibabol(err);
  }
}
