/**
 * A KEZDŐ DESIGN FELTÖLTÉSE — `design-upload` D1–D3.
 *
 * Az ügyfél Claude-ja a Claude Design „Project archive" zipjét egy rövid életű jeggyel tölti fel (`curl`), ahogy a
 * képet a `create_image_upload` jegyével. Mérve 2026-10-26 (egy Windows tesztgépen): a Cowork shellje egy Linux VM, és eléri a Studiót
 * HTTPS-en (`docs/beta/design-feltoltes-meres.md`), tehát a bájt nem a beszélgetésen át megy.
 *
 * - **Előbb ellenőrzés, aztán írás.** A zipet memóriában nézzük: biztonságos relatív utak, legalább egy `*.dc.html`,
 *   fájlszám- és méret-plafon (zip-bomba ellen a kicsomagolt méret is). Ami nem felel meg, nevesített kóddal és a
 *   kiutat megnevező mondattal bukik, és semmi nem íródik.
 * - **Egy verzió = egy commit** a bérlő privát tartalom-repójába: `design/v<N>/archivum/…`, mellé az opcionális
 *   `DESIGN.md` és `ATADAS.md` (a „Hiányzó elem" lista és a `[KITÖLTENDŐ]` helyek), és a `manifest.json`.
 * - **A jegy egyszer használható, tartósan is:** a jegy azonosítója a manifestbe kerül, és egy már tárolt verzió
 *   jegyével jövő feltöltés elutasított (a folyamaton belüli halmaz serverless alatt nem elég).
 * - A lapra, a draftra és az élő oldalra ez semmit nem ír.
 */
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';

import { ContentStoreConflictError, type ContentStore, type ContentWrite } from '../content-store/contract.ts';
import { assertContentWriteScope } from './content-scope.ts';
import { ARTIFACT_UZENETEK, artifactCsomag, artifactEllenoriz, type ArtifactHibaKod } from './design-artifact.ts';
import { aiSurfaceLanguage, resultLang } from './ai-surface-language.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { mcpNext } from './mcp-copy.ts';
import { signPayload, verifyPayload } from './session.ts';
import { vonalSzoveg } from './sajat-vonal.ts';

const CIMKE = '[studio/design]';

// ── plafonok (design D2) ─────────────────────────────────────────────────────────────────────────────────────────

/** A feltöltés: a platform 4,5 MB-os kérés-plafonja alatt, mint a képé. */
export const MAX_ARCHIVUM_BAJT = 4 * 1024 * 1024;
export const MAX_FAJL_DB = 400;
export const MAX_FAJL_BAJT = 2 * 1024 * 1024;
export const MAX_KIBONTOTT_BAJT = 12 * 1024 * 1024;
/** A `DESIGN.md` és az `ATADAS.md` egyenként. */
export const MAX_KISERO_BAJT = 256 * 1024;
export const DESIGN_JEGY_TTL_MS = 15 * 60_000;
const JEGY_TIPUS = 'design-upload';

/** A tár-gyökér a tartalom-tárban (a repóban: `content/design/`). */
export const DESIGN_GYOKER = 'design';

// ── a szerkesztőnek kimenő mondatok (kulcs: a hibakód) ───────────────────────────────────────────────────────────

export type DesignHibaKod =
  | 'not_configured'
  | 'bad_ticket'
  | 'ticket_used'
  | 'bad_request'
  | 'too_large'
  | 'not_a_zip'
  | 'unsafe_path'
  | 'too_many_files'
  | 'no_design_page'
  | ArtifactHibaKod
  | 'conflict';

type DesignUzenet = { readonly message: string; readonly nextStep: string };
// The artifact entries carry `nextStep` getters: copy the descriptors (a spread would freeze the text at load).
export const DESIGN_UZENETEK = Object.defineProperties(
  {
  not_configured: {
    get message() { return resolveCopy('mcp.designUpload.notConfigured', {}, resultLang(aiSurfaceLanguage())); },
    // studio-self-host-mode D8: on the own line the person sets it up
    get nextStep() {
      return vonalSzoveg(mcpNext('designUpload.notConfiguredOperator'), 'settingOwn', undefined, resultLang(aiSurfaceLanguage()));
    },
  },
  bad_ticket: {
    get message() { return resolveCopy('mcp.designUpload.badTicket', {}, resultLang(aiSurfaceLanguage())); },
    get nextStep() {
      return mcpNext('designUpload.badTicket');
    },
  },
  ticket_used: {
    get message() { return resolveCopy('mcp.designUpload.ticketUsed', {}, resultLang(aiSurfaceLanguage())); },
    get nextStep() {
      return mcpNext('designUpload.ticketUsed');
    },
  },
  bad_request: {
    get message() { return resolveCopy('mcp.designUpload.badRequest', {}, resultLang(aiSurfaceLanguage())); },
    get nextStep() {
      return mcpNext('designUpload.badRequest');
    },
  },
  too_large: {
    get message() { return resolveCopy('mcp.designUpload.tooLarge', {}, resultLang(aiSurfaceLanguage())); },
    get nextStep() {
      return mcpNext('designUpload.tooLarge');
    },
  },
  not_a_zip: {
    get message() { return resolveCopy('mcp.designUpload.notAZip', {}, resultLang(aiSurfaceLanguage())); },
    get nextStep() {
      return mcpNext('designUpload.notAZip');
    },
  },
  unsafe_path: {
    get message() { return resolveCopy('mcp.designUpload.unsafePath', {}, resultLang(aiSurfaceLanguage())); },
    get nextStep() {
      return mcpNext('designUpload.unsafePath');
    },
  },
  too_many_files: {
    get message() { return resolveCopy('mcp.designUpload.tooManyFiles', {}, resultLang(aiSurfaceLanguage())); },
    get nextStep() {
      return mcpNext('designUpload.tooManyFiles');
    },
  },
  no_design_page: {
    get message() { return resolveCopy('mcp.designUpload.noDesignPage', {}, resultLang(aiSurfaceLanguage())); },
    get nextStep() {
      return mcpNext('designUpload.noDesignPage');
    },
  },
  conflict: {
    get message() { return resolveCopy('mcp.designUpload.conflict', {}, resultLang(aiSurfaceLanguage())); },
    get nextStep() {
      return mcpNext('designUpload.conflict');
    },
  },
  },
  Object.getOwnPropertyDescriptors(ARTIFACT_UZENETEK),
) as Readonly<Record<DesignHibaKod, DesignUzenet>>;

export type DesignHiba = { ok: false; error: DesignHibaKod; message: string; nextStep: string; fajl?: string };
export const designHiba = (error: DesignHibaKod, fajl?: string): DesignHiba => ({
  ok: false,
  error,
  ...DESIGN_UZENETEK[error],
  ...(fajl ? { fajl } : {}),
});

// ── a jegy ───────────────────────────────────────────────────────────────────────────────────────────────────────

export type DesignJegy = { uploadUrl: string; ticket: string; expiresAt: string };
export type DesignJegyAllitas = { jti: string; exp: number; szerkeszto: string };

/** `null`, ha nincs aláíró titok. A jegy a kiadó szerkesztő azonosítóját viszi, az kerül a manifestbe. */
export async function designJegyKiad(
  titok: string | undefined,
  eredet: string,
  szerkeszto: string,
  most: number = Date.now(),
): Promise<DesignJegy | null> {
  if (titok === undefined || titok.trim() === '') return null;
  const exp = most + DESIGN_JEGY_TTL_MS;
  return {
    // a záró perjel kell: perjel nélkül 308 jön, és a curl (-L nélkül) nem próbálja újra
    uploadUrl: `${eredet.replace(/\/+$/, '')}/api/studio/design-upload/`,
    ticket: await signPayload({ typ: JEGY_TIPUS, jti: globalThis.crypto.randomUUID(), exp, sz: szerkeszto }, titok),
    expiresAt: new Date(exp).toISOString(),
  };
}

/** Egy bearer mint élő design-jegy; minden másra (képjegy, OAuth-token, lejárt) `null`. */
export async function designJegyOlvas(
  bearer: string | null | undefined,
  titok: string | undefined,
  most: number = Date.now(),
): Promise<DesignJegyAllitas | null> {
  if (!bearer || titok === undefined || titok.trim() === '') return null;
  const n = (await verifyPayload(bearer, titok)) as Record<string, unknown> | null;
  if (n === null || typeof n !== 'object' || n.typ !== JEGY_TIPUS) return null;
  const jti = typeof n.jti === 'string' && n.jti !== '' ? n.jti : null;
  const exp = typeof n.exp === 'number' ? n.exp : 0;
  const sz = typeof n.sz === 'string' ? n.sz : '';
  if (jti === null || exp <= most || sz === '') return null;
  return { jti, exp, szerkeszto: sz };
}

// ── a zip, memóriában ────────────────────────────────────────────────────────────────────────────────────────────

export type ZipFajl = { readonly ut: string; readonly bajtok: Uint8Array };

/**
 * The shape a design came in (`design-utod` D1, D3): the standalone Claude Design „Project archive", or a „Design"
 * artifact made in Claude, packed under `project/` by the client's Claude (`design-artifact.ts`).
 */
export type DesignForma = 'archivum' | 'artifact';

/** How a shape is named to the person and to the client's Claude. */
export const DESIGN_FORMA_NEV: Readonly<Record<DesignForma, string>> = {
  archivum: 'Claude Design Project archive',
  artifact: 'Claude Design artifact',
};

export type ZipEredmeny =
  | {
      ok: true;
      forma: DesignForma;
      fajlok: ZipFajl[];
      /** Artifact only: blob id → the stored file, relative to `project/`; and how many references were rewritten. */
      blobok?: Record<string, string>;
      atirasok?: number;
    }
  | DesignHiba;

/** A Mac-es és egyéb kísérő szemét, amit csendben kihagyunk (nem a terv része). */
const KIHAGY = (ut: string) => ut.startsWith('__MACOSX/') || /(^|\/)\.DS_Store$/.test(ut) || /(^|\/)Thumbs\.db$/i.test(ut);

/** Biztonságos relatív út: nincs `..`, nincs abszolút, nincs meghajtó-betű, nincs visszaperjel és vezérlőkarakter. */
export function biztonsagosUt(ut: string): boolean {
  if (ut === '' || ut.length > 300) return false;
  if (ut.startsWith('/') || /^[A-Za-z]:/.test(ut) || ut.includes('\\')) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(ut)) return false;
  return ut.split('/').every((r) => r !== '' && r !== '.' && r !== '..');
}

/**
 * A Claude Design zipje: „stored" és „deflate" (a `services/design/src/zip.ts` mérte), a központi könyvtárból olvasva.
 * Minden plafont a KIBONTÁS ELŐTT nézünk a deklarált méretekből, és a kibontást is korlátozzuk (`maxOutputLength`),
 * mert a deklarált méret hazudhat.
 */
export function zipEllenoriz(buf: Uint8Array): ZipEredmeny {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (b.length < 22) return designHiba('not_a_zip');
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i--) {
    if (b.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return designHiba('not_a_zip');
  const db = b.readUInt16LE(eocd + 10);
  if (db > MAX_FAJL_DB * 2) return designHiba('too_many_files');
  let p = b.readUInt32LE(eocd + 16);
  const fajlok: ZipFajl[] = [];
  let osszes = 0;
  try {
    for (let n = 0; n < db; n++) {
      if (p + 46 > b.length || b.readUInt32LE(p) !== 0x02014b50) return designHiba('not_a_zip');
      const flag = b.readUInt16LE(p + 8);
      const modszer = b.readUInt16LE(p + 10);
      const tomoritett = b.readUInt32LE(p + 20);
      const kibontott = b.readUInt32LE(p + 24);
      const nevHossz = b.readUInt16LE(p + 28);
      const extraHossz = b.readUInt16LE(p + 30);
      const megjHossz = b.readUInt16LE(p + 32);
      const kulsoAttr = b.readUInt32LE(p + 38);
      const helyi = b.readUInt32LE(p + 42);
      const ut = b.subarray(p + 46, p + 46 + nevHossz).toString('utf8');
      p += 46 + nevHossz + extraHossz + megjHossz;
      if (ut.endsWith('/')) continue;
      if (KIHAGY(ut)) continue;
      if (!biztonsagosUt(ut)) return designHiba('unsafe_path', ut);
      // unix symlink (S_IFLNK) a külső attribútum felső 16 bitjén
      if (((kulsoAttr >>> 16) & 0o170000) === 0o120000) return designHiba('unsafe_path', ut);
      if (flag & 0x1) return designHiba('not_a_zip', ut); // titkosított bejegyzés
      if (kibontott > MAX_FAJL_BAJT) return designHiba('too_many_files', ut);
      osszes += kibontott;
      if (osszes > MAX_KIBONTOTT_BAJT || fajlok.length >= MAX_FAJL_DB) return designHiba('too_many_files');
      if (helyi + 30 > b.length || b.readUInt32LE(helyi) !== 0x04034b50) return designHiba('not_a_zip', ut);
      const kezd = helyi + 30 + b.readUInt16LE(helyi + 26) + b.readUInt16LE(helyi + 28);
      const adat = b.subarray(kezd, kezd + tomoritett);
      let bajtok: Buffer;
      if (modszer === 0) bajtok = Buffer.from(adat);
      else if (modszer === 8) bajtok = inflateRawSync(adat, { maxOutputLength: MAX_FAJL_BAJT });
      else return designHiba('not_a_zip', ut);
      if (bajtok.length !== kibontott) return designHiba('not_a_zip', ut);
      fajlok.push({ ut, bajtok: new Uint8Array(bajtok) });
    }
  } catch {
    return designHiba('not_a_zip');
  }
  if (artifactCsomag(fajlok)) {
    const a = artifactEllenoriz(fajlok);
    return a.ok ? { ok: true, forma: 'artifact', fajlok: a.fajlok, blobok: a.blobok, atirasok: a.atirasok } : designHiba(a.error, a.fajl);
  }
  if (!fajlok.some((f) => f.ut.endsWith('.dc.html'))) return designHiba('no_design_page');
  return { ok: true, forma: 'archivum', fajlok };
}

// ── a tár ────────────────────────────────────────────────────────────────────────────────────────────────────────

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const VERZIO_RE = new RegExp(`^${DESIGN_GYOKER}/v(\\d+)/manifest\\.json$`);

export type DesignManifest = {
  schema: 1;
  verzio: number;
  feltoltve: string;
  szerkeszto: string;
  jegy: string;
  archivum: { sha256: string; bajt: number };
  /** `design-utod` D3: the shape it came in. A manifest written before it has none: read it with `manifestForma`. */
  forma?: DesignForma;
  /** Artifact only: blob id → the stored file (relative to `project/`), and how many references were rewritten. */
  blobok?: Record<string, string>;
  atirasok?: number;
  kiserok: string[];
  fajlok: { ut: string; bajt: number; sha256: string }[];
};

/** The shape of a stored version; an older manifest has no `forma`, and was always a standalone archive. */
export const manifestForma = (m: Pick<DesignManifest, 'forma'>): DesignForma => m.forma ?? 'archivum';

/** The console's name for a stored version's shape (the „Kinézet" section, `design-utod` D7); `null` if no such version. */
export async function designForrasNev(store: ContentStore, verzio: number): Promise<string | null> {
  const m = await designManifest(store, verzio);
  return m === null ? null : DESIGN_FORMA_NEV[manifestForma(m)];
}

/** A tárolt verziók száma szerint növekvő sorrendben. */
export async function designVerziok(store: ContentStore): Promise<number[]> {
  const utak = await store.list(`${DESIGN_GYOKER}/`);
  return utak
    .map((u) => VERZIO_RE.exec(u))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => Number(m[1]))
    .sort((a, c) => a - c);
}

export async function designManifest(store: ContentStore, verzio: number): Promise<DesignManifest | null> {
  const d = await store.read(`${DESIGN_GYOKER}/v${verzio}/manifest.json`);
  if (d === null) return null;
  try {
    return JSON.parse(new TextDecoder().decode(d.bytes)) as DesignManifest;
  } catch {
    return null;
  }
}

export type TarolasBemenet = {
  readonly archivum: Uint8Array;
  readonly designMd?: Uint8Array;
  readonly atadas?: Uint8Array;
  readonly jegy: DesignJegyAllitas;
};

export type TarolasEredmeny = { ok: true; verzio: number; fajlok: number; manifest: DesignManifest } | DesignHiba;

/**
 * Ellenőriz, aztán EGY committal tárol. Ütközésnél (a tár feje közben elmozdult) egyszer újra próbálja friss
 * verziószámmal; másodszorra `conflict`. A jegy tartós egyszer-használatát a manifestek jegy-azonosítója adja.
 */
export async function designTarol(store: ContentStore, be: TarolasBemenet, most: Date = new Date()): Promise<TarolasEredmeny> {
  if (be.archivum.byteLength > MAX_ARCHIVUM_BAJT) return designHiba('too_large');
  for (const k of [be.designMd, be.atadas]) if (k !== undefined && k.byteLength > MAX_KISERO_BAJT) return designHiba('too_large');
  const z = zipEllenoriz(be.archivum);
  if (!z.ok) return z;

  for (let kiserlet = 0; kiserlet < 2; kiserlet++) {
    const fej = await store.head();
    const verziok = await designVerziok(store);
    for (const v of verziok) {
      const m = await designManifest(store, v);
      if (m?.jegy === be.jegy.jti) return designHiba('ticket_used');
    }
    const verzio = (verziok.at(-1) ?? 0) + 1;
    const alap = `${DESIGN_GYOKER}/v${verzio}`;
    const irasok: ContentWrite[] = z.fajlok.map((f) => ({ op: 'put', path: `${alap}/archivum/${f.ut}`, bytes: f.bajtok }));
    const kiserok: string[] = [];
    if (be.designMd) {
      irasok.push({ op: 'put', path: `${alap}/DESIGN.md`, bytes: be.designMd });
      kiserok.push('DESIGN.md');
    }
    if (be.atadas) {
      irasok.push({ op: 'put', path: `${alap}/ATADAS.md`, bytes: be.atadas });
      kiserok.push('ATADAS.md');
    }
    const manifest: DesignManifest = {
      schema: 1,
      verzio,
      feltoltve: most.toISOString(),
      szerkeszto: be.jegy.szerkeszto,
      jegy: be.jegy.jti,
      archivum: { sha256: sha(be.archivum), bajt: be.archivum.byteLength },
      forma: z.forma,
      ...(z.forma === 'artifact' ? { blobok: z.blobok ?? {}, atirasok: z.atirasok ?? 0 } : {}),
      kiserok,
      fajlok: z.fajlok.map((f) => ({ ut: f.ut, bajt: f.bajtok.byteLength, sha256: sha(f.bajtok) })),
    };
    irasok.push({ op: 'put', path: `${alap}/manifest.json`, bytes: new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`) });
    // a `check:authz` kapuja: a tartalom-író út a szerkesztő-tár kulcsát nem érheti el
    assertContentWriteScope(irasok.map((i) => i.path));
    try {
      await store.commit(irasok, {
        message: `design: v${verzio} (${z.forma}, ${z.fajlok.length} fájl)`,
        expectedVersion: fej,
        dependentPaths: [`${alap}/manifest.json`],
      });
      console.info(
        `${CIMKE} tárolva v${verzio}: forma=${z.forma}, ${z.fajlok.length} fájl, ${Object.keys(z.blobok ?? {}).length} blob, ` +
          `${z.atirasok ?? 0} átírás, ${be.archivum.byteLength} bájt, szerkesztő ${be.jegy.szerkeszto}`,
      );
      return { ok: true, verzio, fajlok: z.fajlok.length, manifest };
    } catch (e) {
      if (!(e instanceof ContentStoreConflictError)) throw e;
      console.warn(`${CIMKE} ütközés v${verzio}-nél (${kiserlet + 1}. kísérlet): ${e.contendedPaths.join(', ')}`);
    }
  }
  return designHiba('conflict');
}

// ── a HTTP-út (`POST /api/studio/design-upload/`) ───────────────────────────────────────────────────────────────

export type DesignFeltoltesFuggosegek = {
  readonly store: ContentStore;
  /** A jegy aláíró titka (`STUDIO_OAUTH_SIGNING_SECRET`). */
  readonly titok: string | undefined;
  /** A jegy nélküli út: bejelentkezett szerkesztő `content.write`-tal, vagy DOB (401 / 403). */
  readonly kapu: (request: Request) => Promise<{ editor: { id: string } }>;
  readonly kapuHiba: (err: unknown) => Response;
};

const STATUSZ: Readonly<Record<DesignHibaKod, number>> = {
  not_configured: 503,
  bad_ticket: 401,
  ticket_used: 409,
  bad_request: 400,
  too_large: 413,
  not_a_zip: 415,
  unsafe_path: 422,
  too_many_files: 413,
  no_design_page: 422,
  artifact_layout: 422,
  not_in_whitelist: 422,
  bad_canvas: 422,
  missing_board: 422,
  bad_blob_manifest: 422,
  missing_blob: 422,
  conflict: 409,
};

function bearerOf(request: Request): string | null {
  const h = request.headers.get('authorization');
  const m = h === null ? null : /^Bearer\s+(.+)$/i.exec(h.trim());
  return m === null ? null : m[1].trim();
}

async function mezoBajtok(urlap: FormData, nev: string): Promise<Uint8Array | undefined> {
  const v = urlap.get(nev);
  if (v instanceof Blob) return v.size > 0 ? new Uint8Array(await v.arrayBuffer()) : undefined;
  if (typeof v === 'string' && v.trim() !== '') return new TextEncoder().encode(v);
  return undefined;
}

export async function designFeltoltes(request: Request, f: DesignFeltoltesFuggosegek): Promise<Response> {
  const hiba = (kod: DesignHibaKod, fajl?: string) => Response.json(designHiba(kod, fajl), { status: STATUSZ[kod] });
  const bearer = bearerOf(request);
  let jegy: DesignJegyAllitas | null = null;
  // egy bearer, ami nem design-jegy, lehet a szerkesztő OAuth-tokenje: azt a kapu dönti el
  if (bearer !== null) jegy = await designJegyOlvas(bearer, f.titok);
  if (jegy === null) {
    try {
      const s = await f.kapu(request);
      jegy = { jti: globalThis.crypto.randomUUID(), exp: Date.now() + DESIGN_JEGY_TTL_MS, szerkeszto: s.editor.id };
    } catch (err) {
      if (bearer !== null) return hiba('bad_ticket');
      return f.kapuHiba(err);
    }
  }
  let urlap: FormData;
  try {
    urlap = await request.formData();
  } catch {
    return hiba('bad_request');
  }
  const file = urlap.get('file');
  if (!(file instanceof Blob) || file.size === 0) return hiba('bad_request');
  if (file.size > MAX_ARCHIVUM_BAJT) return hiba('too_large');
  const e = await designTarol(f.store, {
    archivum: new Uint8Array(await file.arrayBuffer()),
    designMd: await mezoBajtok(urlap, 'design_md'),
    atadas: await mezoBajtok(urlap, 'atadas'),
    jegy,
  });
  if (!e.ok) {
    console.warn(`${CIMKE} elutasítva (${jegy.szerkeszto}): ${e.error}${e.fajl ? ` ${e.fajl}` : ''}, ${file.size} bájt`);
    return Response.json(e, { status: STATUSZ[e.error] });
  }
  return Response.json({
    ok: true,
    verzio: e.verzio,
    forma: manifestForma(e.manifest),
    fajlok: e.fajlok,
    kiserok: e.manifest.kiserok,
    nextStep:
      mcpNext('designUpload.stored', { version: e.verzio, shape: DESIGN_FORMA_NEV[manifestForma(e.manifest)] }),
  });
}

/** A `create_design_upload` válasza. `null` jegy = nincs aláíró titok ezen a telepítésen. */
export function createDesignUploadValasz(j: DesignJegy | null): Record<string, unknown> {
  if (j === null) return designHiba('not_configured');
  return {
    ok: true,
    uploadUrl: j.uploadUrl,
    ticket: j.ticket,
    expiresAt: j.expiresAt,
    maxBytes: MAX_ARCHIVUM_BAJT,
    // No shell command in the answer: the upload procedure is fixed in the `design-valtoztatas` skill, which pins the
    // origin. The answer carries data only, as `create_brand_upload` does.
    next: mcpNext('designUpload.createNext', { maxMb: MAX_ARCHIVUM_BAJT / 1024 / 1024 }),
  };
}
