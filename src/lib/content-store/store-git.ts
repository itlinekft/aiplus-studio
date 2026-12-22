/**
 * GIT-BACKEND — a produkciós út. GitHub GraphQL `createCommitOnBranch`, CAS-horgonnyal.
 *
 * Tézis: `openspec/changes/content-store-interface/` 2.1–2.5, D2–D4.
 *
 * ## Miért GITHUB, és miért nem választás (proposal)
 *
 * A `createCommitOnBranch(expectedHeadOid:)` **branch-fej compare-and-swapet** ad: a commit
 * vagy a várt fejre megy, vagy elhasal. A GitLabnak NINCS ilyenje. CAS nélkül nincs
 * konkurencia-modell — zárat kellene bevezetni, ami a szerkesztői úton rosszabb.
 *
 * ## A commit ATOMI, mert a git commit maga atomi (D2)
 *
 * Minden `put` és `delete` EGY `fileChanges` blokkba megy. Nem azért, hogy kevesebb hívás
 * legyen, hanem mert egy logikai mentés (dokumentum + history-pillanatkép + nyelvi pár)
 * félbeszakadva inkonzisztens tárat hagyna. A lemezes backend ezt két fázissal és
 * visszaállítással közelíti; itt a git adja ingyen.
 *
 * ## A CAS-bukás OSZTÁLYOZÁSA (D4) — és miért nem elég újrapróbálni
 *
 * Elavult horgonynál nem tudjuk, ki mit írt. Két eset van, és a KETTŐ KÜLÖNBÖZŐ:
 *
 *   - **technikai**: közben más lapot írtak. A szerkesztőt ez nem érdekli, sőt: ha
 *     megkérdezzük, megtanulja átkattintani. Friss horgonnyal ÚJRAPRÓBÁLUNK.
 *   - **érdemi**: ugyanazt a védett útvonalat írták. Ezt LÁTNIA KELL, mert különben
 *     csendben felülírja más munkáját.
 *
 * A védett halmaz = az írt útvonalak ∪ `dependentPaths`.
 *
 * ⚠ **CSONKOLT compare ⇒ ÉRDEMI, újrapróbálás NÉLKÜL.** A GitHub `compare` legfeljebb
 * 300 fájlt ad vissza. Ha ennyit kapunk, nem tudhatjuk, hogy a 301. nem épp a mi
 * lapunk volt-e. A nem-tudás itt nem tippelésre ok: fail-closed.
 */
import { createHash } from 'node:crypto';

import {
  ContentHistoryTruncatedError,
  ContentStoreConflictError,
  ContentStoreOutcomeUnknownError,
  type CommitOptions,
  type ContentDoc,
  type ContentStore,
  type ContentVersion,
  type ContentWrite,
} from './contract.ts';
import { MAX_CONCURRENT_GITHUB_REQUESTS, SECONDARY_LIMIT_DEFAULT_WAIT_MS } from './transport-github.ts';

/**
 * A GitHub felé menő KÉT hívásforma, kiemelve, hogy a selftest HÁLÓZAT NÉLKÜL mérhesse
 * mindhárom konfliktus-ágat. Ez nem tesztelési kényelem: hálózatra kötött selftest a
 * CI-ban vagy flakyzik, vagy kvótát éget — és ez a modul épp a kvótáról szól.
 */
export type GitTransport = {
  graphql(query: string, variables: Record<string, unknown>): Promise<unknown>;
  rest(path: string): Promise<unknown>;
};

export type GitStoreConfig = {
  /** `owner/repo`. */
  readonly repo: string;
  readonly branch: string;
  readonly transport: GitTransport;
  /**
   * A TARTALOM-GYÖKÉR a tár-repón belül, repó-relatívan — pl. `content`.
   *
   * ⚠⚠ **EZ A 0.1 DÖNTÉS MÁSIK FELE, ÉS NÉLKÜLE A DÖNTÉS CSAK PAPÍRON VOLT MEG.**
   * A `file`-ág gyökerét a `createFileStore(dir)` adja, tehát ott a kulcs
   * (`pages/x.hu.json`) a tartalom-gyökérhez képest értendő. A `git`-ág enélkül a
   * REPÓ GYÖKERÉHEZ képest értette ugyanazt a kulcsot — vagyis `pages/x.hu.json`-t
   * keresett ott, ahol `content/pages/x.hu.json` van. A két backend UGYANARRA a
   * kulcsra MÁST adott volna: pontosan az, amit a 0.1 spec-szcenáriója tilt.
   *
   * Üresen hagyva a repó gyökere a tartalom-gyökér (prefix nélküli tükör).
   */
  readonly root?: string;
  /** Hány újrapróbálás TECHNIKAI konfliktusnál. Korlátos, hogy ne éhezzen végtelenül. */
  readonly maxRetries?: number;
  /**
   * Meddig érvényes egy kiolvasott ág-fej (ms). `0` = minden hívás friss fejet kér (a régi viselkedés).
   * L. a `createGitStore` „GYORSÍTÓTÁR" jegyzetét.
   */
  readonly headTtlMs?: number;
  /** The wait before the one retry after a host internal error, in ms (2000 when left out; tests pass 0). */
  readonly retryDelayMs?: number;
  /**
   * Fill the blob cache for a commit's tree in batched queries the first time a read needs it
   * (`studio-first-refresh-fast` D1, D5). Off when left out: the public build, `scripts/studio-admin` and every test
   * store read per file as before. The resolver turns it on only where the Studio is enabled.
   */
  readonly prefetch?: boolean;
  /** Az idő forrása — a selftest injektálja, várakozás nélkül. */
  readonly now?: () => number;
};

/** Az alapértelmezett fej-élettartam. Egy Studio-renderelés ennyi idő alatt lefut. */
const DEFAULT_HEAD_TTL_MS = 2000;
/** A blob- és fa-gyorsítótár plafonja — efölött ürül, hogy a példány memóriája ne nőjön korlátlanul. */
const CACHE_PLAFON = 1000;
/**
 * The blob-SHA layer's byte bound, counted in UTF-8 bytes of the cached text (what the tree's `size` says). A JS
 * string holds mostly-ASCII JSON as UTF-16, so the heap cost is up to about 2x this. It evicts least recently used
 * first, never as a whole.
 */
export const CACHE_MAX_BYTES = 32 * 1024 * 1024;

/*
 * ── THE FILL (`studio-first-refresh-fast` D1, D2) ─────────────────────────────────────────────
 * Measured 2026-12-22 on a demo tenant: the first Studio render on a new function instance made 61–65 GitHub calls,
 * one per file (19–21 s of call time). The fill fetches the blobs the render reads in a few batched queries instead.
 * It is a speed layer: anything it does not bring is read per file as before.
 */

/**
 * What the Studio page render reads, as keys relative to the content root. A string is a key prefix, a pattern
 * matches a whole key. Never under it: `design/v<n>/archivum/`, the design job folders (`design/munkak/<id>/` but for
 * a job's `findings.json`, `design/munkak-archiv/`), `site-snapshots/` and `media/` (measured: ~95 % of a demo tree's
 * bytes, read by no render).
 *
 * ⚠ A render reader that starts reading a new folder is still correct (per file) but slow. The drift test
 * (`render-read-prefixes.test.ts`) turns red then: extend this list in the same change.
 */
export const RENDER_READ_PREFIXES: readonly (string | RegExp)[] = [
  'pages/',
  'pages-draft/',
  'pages-archive/',
  'articles/',
  'articles-draft/',
  'articles-archive/',
  'social-posztok/',
  'szabalyok/',
  'studio/',
  'marka/',
  // the site's own files at the root: `nav.<l>.json`, `oldal*.json`, `ceg.json`, `kereso.json`, `editors.json`, …
  /^[^/]+\.json$/,
  // the design jobs, direct children only, as `designMunkak` reads them
  /^design\/munkak\/[^/]+\.json$/,
  /^design\/v\d+\/manifest\.json$/,
  /^design\/elo\.json$/,
  // Found by the drift test, 2026-12-22 (not in design D1's grep): the menu proposal the page reads per language on
  // every render (`nav/menu-javaslat.ts`), and the findings of a design job that ended red on the gates
  // (`design-munka/findings-answer.ts`). That one file only: the rest of a job folder stays out.
  /^design\/menu-javaslat\.[^/]+\.json$/,
  /^design\/munkak\/[^/]+\/findings\.json$/,
];

/** Whether a key (relative to the content root) is one the Studio page render reads. */
export function isRenderReadKey(key: string): boolean {
  return RENDER_READ_PREFIXES.some((p) => (typeof p === 'string' ? key.startsWith(p) : p.test(key)));
}

/** Blobs per batched query. */
export const PREFETCH_BATCH = 40;
/** Over this many missing scoped blobs: no fill, per-file reads as before. */
export const PREFETCH_MAX_BLOBS = 400;
/** Over this many bytes (the summed `size` of the missing scoped blobs): no fill. */
export const PREFETCH_MAX_BYTES = 4 * 1024 * 1024;
/** A bigger blob is skipped alone and read per file later. */
export const PREFETCH_MAX_BLOB_BYTES = 256 * 1024;
/** A read waits for its commit's fill at most this long after the fill began, then reads per file. */
export const PREFETCH_DEADLINE_MS = 4000;

/** A git object id as the tree gives it. Anything else never reaches a query: no fill for that tree. */
const BLOB_SHA = /^[0-9a-f]{40,64}$/;

/**
 * Whether `text` is the blob `sha` names: git's blob id is the hash of `blob <byteLength>\0<bytes>`, SHA-1 for a
 * 40-hex id and SHA-256 for a 64-hex one. A text that does not hash to its id is never cached under it, so a wrong
 * answer (same length, other bytes) cannot poison the SHA-keyed layer that every later commit reads.
 */
export function isBlobText(sha: string, text: string): boolean {
  const algo = sha.length === 40 ? 'sha1' : sha.length === 64 ? 'sha256' : null;
  if (algo === null) return false;
  const body = Buffer.from(text, 'utf8');
  const id = createHash(algo).update(`blob ${body.length}\0`).update(body).digest('hex');
  return id === sha;
}

/** The closed code of a failed batch for the log line: never GitHub's text (principle 8). */
function prefetchErrorCode(err: unknown): string {
  const e = (err ?? {}) as { rateLimited?: unknown; status?: unknown; graphqlType?: unknown; malformed?: unknown };
  if (e.rateLimited === true) return 'rate-limit';
  if (e.malformed === true) return 'malformed-answer';
  if (typeof e.status === 'number' && Number.isInteger(e.status)) return `http-${e.status}`;
  if (typeof e.graphqlType === 'string' && /^[A-Z_]{1,40}$/.test(e.graphqlType)) return `graphql-${e.graphqlType}`;
  return 'error';
}

/** A GitHub `compare` fájl-plafonja. Efölött nem tudjuk, mi maradt ki. */
export const COMPARE_FILE_CAP = 300;

const DEFAULT_MAX_RETRIES = 3;
/** `selfhost-design-handover-fixes` D1: long enough for a short GitHub hiccup, short enough for a waiting person. */
const DEFAULT_RETRY_DELAY_MS = 2000;
/** The gateway answers that mean „the host failed”, never „the write was refused”. */
const HOST_INTERNAL_STATUSES: ReadonlySet<number> = new Set([502, 503, 504]);

/**
 * Elavult-horgony hiba felismerése.
 *
 * ⚠ SZÖVEGRE illeszt, mert a GraphQL nem ad gépi hibakódot erre. Ezért SZŰKEN illeszt,
 * és ami nem ismerhető fel, az FELSZÁLL — nem „biztos ami biztos, próbáljuk újra".
 * Egy félreismert hiba végtelen újrapróbálást adna egy valódi hibán.
 */
export function isStaleAnchorError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  // ⚠ GitHub's createCommitOnBranch answers a stale `expectedHeadOid` with „Expected branch to point to "<oid>" but
  // it did not. Pull and try again." (measured 2026-11-03) or „... is at <oid> but expected <oid>" (measured
  // 2026-12-14 on a tenant publish). Without matching both, a purely technical conflict is never retried and the raw
  // English SHA error reaches the editor.
  return /expected .*head|expected branch to point to|\bis at [0-9a-f]{7,40}\b.*\bexpected [0-9a-f]{7,40}\b|stale|not a fast[- ]forward|head oid/i.test(msg);
}

/**
 * A host-side internal error (`selfhost-design-handover-fixes` D1): GitHub's GraphQL „Something went wrong while
 * executing your query”, or HTTP 502/503/504 on the transport error. Narrow on purpose, like `isStaleAnchorError`: a
 * token, permission or rate-limit answer is never one. The write it answers may have landed.
 */
export function isHostInternalError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const { status } = err as Error & { status?: unknown };
  if (typeof status === 'number' && HOST_INTERNAL_STATUSES.has(status)) return true;
  return /something went wrong while executing your query/i.test(err.message);
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

export function createGitStore(config: GitStoreConfig): ContentStore {
  const { repo, branch, transport } = config;
  const maxRetries = config.maxRetries ?? DEFAULT_MAX_RETRIES;
  const retryDelayMs = config.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;

  /* ── KULCS ↔ REPÓ-ÚT ────────────────────────────────────────────────────────
   * A szerződés KULCSOKKAL dolgozik (a tartalom-gyökérhez képest); a GitHub
   * REPÓ-UTAKKAL. A két alak között ez a két függvény vált, és SEHOL máshol nem
   * szabad prefixelni — a kétszeres prefix `content/content/…`-ot adna, ami némán
   * nem-létezésnek látszana.
   */
  const root = (config.root ?? '').replace(/^\/+|\/+$/g, '');
  const toRepo = (key: string): string => (root ? `${root}/${key}` : key);
  const toKey = (repoPath: string): string =>
    root && repoPath.startsWith(`${root}/`) ? repoPath.slice(root.length + 1) : repoPath;
  const [owner, name] = repo.split('/');
  if (!owner || !name) {
    throw new Error(`[content-store] a repó alakja "owner/repo" kell legyen, ez: ${repo}`);
  }

  /* ── GYORSÍTÓTÁR — mérve 2026-09-25, a dev-hoszton ───────────────────────────
   * Előtte minden `read` KÉT GitHub-hívás volt (fej + blob), minden `list` kettő (fej + fa), és
   * egy Studio-renderelés mindkét nyelv minden lapját, a cikkeket, a menüt és a mintákat olvasta:
   * a lap letöltése 12,2 s, egy mentés a felületről 17,3 s (a válasz a frissített Studiót is
   * hozza). Három réteg, mindegyik HELYESSÉG-semleges:
   *
   *   • FEJ: `headTtlMs`-ig egy kiolvasás, a párhuzamos hívók EGY kérésen osztoznak, és a SAJÁT
   *     commit a fejet azonnal beírja (a mentés utáni renderelés tehát a saját írását látja).
   *     ⚠ Egy IDEGEN írás legfeljebb `headTtlMs`-ig láthatatlan az olvasónak — az ÍRÁST ez nem
   *     érinti: a CAS a commit pillanatában a GitHub valódi fejéhez mér (`expectedHeadOid`), és
   *     az ütközés-osztályozás FRISS fejet kér (`head(true)`).
   *   • BLOB: `commitOid:út` kulccsal — egy commit tartalma MEGVÁLTOZHATATLAN, tehát a találat
   *     sosem elavult.
   *   • FA (`list`): `commitOid` kulccsal, ugyanezért.
   *   • BLOB-SHA (2026-09-25, a tulajdonos kérésére, a mért első kör után): a `read` a commit fájából
   *     a fájl blob-SHA-ját veszi, és a tartalmat SHA szerint tárolja. Egy commit után csak a
   *     VÁLTOZOTT fájlok jönnek le újra — a többi SHA-ja ugyanaz. A fában nem szereplő út `null`,
   *     GitHub-hívás nélkül (ugyanaz a commit, ugyanaz a fa: a hiány maga a nem-létezés).
   *     ⚠ Ha a fa csonkolt vagy SHA nélküli, a `read` a commit:út alakra esik vissza — a csonkolt
   *     fa hiánya NEM nem-létezés.
   */
  const headTtl = config.headTtlMs ?? DEFAULT_HEAD_TTL_MS;
  const now = config.now ?? (() => Date.now());
  let fejKep: { version: ContentVersion; at: number } | null = null;
  let fejKeres: Promise<ContentVersion> | null = null;
  const blobok = new Map<string, ContentDoc | null>();
  type FaElem = { path?: string; type?: string; sha?: string; size?: number };
  /** One commit's tree. `fillTried` is set once a fill was planned for it (whatever the plan said). */
  type Fa = { elemek: readonly FaElem[]; csonkolt: boolean; sha: Map<string, string> | null; fillTried?: boolean };
  const fak = new Map<string, Fa>();
  const tarol = <V>(m: Map<string, V>, k: string, v: V) => {
    if (m.size >= CACHE_PLAFON) m.clear();
    m.set(k, v);
  };

  /*
   * The blob-SHA layer has its own insert (`studio-first-refresh-fast` D2). `tarol` clears the whole map at the
   * ceiling, which would empty the cache in the middle of a fill. Here an insert evicts the least recently used
   * entries (Map order; a read hit or a repeated insert moves the entry to the end) until the count and the byte bound
   * hold; nothing ever clears it as a whole.
   */
  const shaTartalom = new Map<string, { text: string; bytes: number }>();
  let shaBytes = 0;
  const evictSha = (sha: string) => {
    const e = shaTartalom.get(sha);
    if (e === undefined) return;
    shaTartalom.delete(sha);
    shaBytes -= e.bytes;
  };
  /** A held entry, moved to the end of the Map so it counts as recently used (LRU); `undefined` when not held. */
  const touchSha = (sha: string) => {
    const held = shaTartalom.get(sha);
    if (held === undefined) return undefined;
    shaTartalom.delete(sha);
    shaTartalom.set(sha, held);
    return held;
  };
  const insertSha = (sha: string, text: string) => {
    // Content-addressed: a sha already held has this very text. A hit only refreshes its recency.
    if (touchSha(sha) !== undefined) return;
    const bytes = Buffer.byteLength(text, 'utf8');
    // One text over the whole bound is not kept: it would push everything else out and still not fit.
    if (bytes > CACHE_MAX_BYTES) return;
    for (const oldest of shaTartalom.keys()) {
      if (shaTartalom.size < CACHE_PLAFON && shaBytes + bytes <= CACHE_MAX_BYTES) break;
      evictSha(oldest);
    }
    shaTartalom.set(sha, { text, bytes });
    shaBytes += bytes;
  };
  /**
   * Room for a fill of `count` blobs and `bytes` bytes: evicts only SHAs the tree being filled does not name, oldest
   * first. `false` when the fill still does not fit: the caller then does no fill.
   */
  const makeRoomForFill = (count: number, bytes: number, current: ReadonlySet<string>): boolean => {
    const fits = () => shaTartalom.size + count <= CACHE_PLAFON && shaBytes + bytes <= CACHE_MAX_BYTES;
    if (fits()) return true;
    // Would it fit with every absent SHA gone? If not, nothing is evicted for a fill that will not run.
    let keptCount = 0;
    let keptBytes = 0;
    for (const [sha, e] of shaTartalom) {
      if (!current.has(sha)) continue;
      keptCount += 1;
      keptBytes += e.bytes;
    }
    if (keptCount + count > CACHE_PLAFON || keptBytes + bytes > CACHE_MAX_BYTES) return false;
    for (const sha of shaTartalom.keys()) {
      if (current.has(sha)) continue;
      evictSha(sha);
      if (fits()) return true;
    }
    return fits();
  };

  const head = async (friss = false): Promise<ContentVersion> => {
    if (!friss && headTtl > 0 && fejKep !== null && now() - fejKep.at < headTtl) return fejKep.version;
    if (!friss && fejKeres !== null) return fejKeres;
    const keres = olvasFejet();
    if (!friss) fejKeres = keres;
    try {
      const version = await keres;
      fejKep = { version, at: now() };
      return version;
    } finally {
      if (fejKeres === keres) fejKeres = null;
    }
  };

  const olvasFejet = async (): Promise<ContentVersion> => {
    const data = (await transport.graphql(
      `query($owner:String!,$name:String!,$ref:String!){
         repository(owner:$owner,name:$name){ ref(qualifiedName:$ref){ target{ oid } } }
       }`,
      { owner, name, ref: `refs/heads/${branch}` },
    )) as { repository?: { ref?: { target?: { oid?: string } } } };
    const oid = data?.repository?.ref?.target?.oid;
    if (typeof oid !== 'string' || oid.length === 0) {
      // NEM null és nem csendes alapérték: fej nélkül nincs horgony, tehát nincs
      // biztonságos írás sem. Az üresen seedelt repó épp ezért hasal el klónozáskor.
      throw new Error(`[content-store] a "${branch}" ág feje nem olvasható — seedelt-e a repó?`);
    }
    return { oid };
  };

  /**
   * A két fej közti VÉDETT változás. `null` = nincs érintés (technikai konfliktus).
   * Csonkolásnál `{ truncated: true }`, és a hívó ilyenkor NEM próbál újra.
   */
  const classify = async (
    base: ContentVersion,
    fresh: ContentVersion,
    protectedPaths: readonly string[],
  ): Promise<{ contended: string[]; truncated: boolean } | null> => {
    const res = (await transport.rest(
      `/repos/${owner}/${name}/compare/${base.oid}...${fresh.oid}`,
    )) as { files?: { filename?: string }[] };
    const files = res?.files ?? [];
    if (files.length >= COMPARE_FILE_CAP) {
      // Fail-closed. A 301. fájl lehet épp a mienk.
      return { contended: [...protectedPaths].map(toKey).sort(), truncated: true };
    }
    const changed = new Set(files.map((f) => f.filename).filter((f): f is string => !!f));
    const contended = protectedPaths.filter((p) => changed.has(p)).map(toKey).sort();
    return contended.length > 0 ? { contended, truncated: false } : null;
  };

  /**
   * A commit fája — commitonként EGY REST-hívás, a `read` és a `list` közös forrása.
   * `content-store-rate-limit` D3: concurrent callers of the same commit share ONE request. Measured 2026-12-05 on a
   * production build (3 workers): 21 tree reads where 3 commits' worth would do, every page that started before the
   * first answer asked again.
   */
  const faKeres = new Map<string, Promise<Fa>>();
  const faja = async (oid: string): Promise<Fa> => {
    const fa = fak.get(oid);
    if (fa !== undefined) return fa;
    let keres = faKeres.get(oid);
    if (keres === undefined) {
      keres = (async () => {
        const res = (await transport.rest(`/repos/${owner}/${name}/git/trees/${oid}?recursive=1`)) as {
          tree?: FaElem[];
          truncated?: boolean;
        };
        const elemek = res?.tree ?? [];
        const blobElemek = elemek.filter((e) => e.type === 'blob' && typeof e.path === 'string');
        // SHA-mód csak TELJES fán, és ha a blobok SHA-t visznek — különben a hiány nem bizonyít semmit.
        const shaMod = !res?.truncated && blobElemek.length > 0 && blobElemek.every((e) => typeof e.sha === 'string');
        const uj: Fa = {
          elemek,
          csonkolt: res?.truncated === true,
          sha: shaMod ? new Map(blobElemek.map((e) => [e.path as string, e.sha as string])) : null,
        };
        tarol(fak, oid, uj);
        return uj;
      })().finally(() => faKeres.delete(oid));
      faKeres.set(oid, keres);
    }
    return keres;
  };

  /** One blob read in flight per key (`content-store-rate-limit` D3): pages rendered together share it. */
  const blobKeres = new Map<string, Promise<ContentDoc | null>>();

  /*
   * ── THE FILL of the blob-SHA layer (`studio-first-refresh-fast` D1, D2) ──────────────────────
   * Started by the READ path only, once per tree; `list()` and `treeAt()` load trees for listings, snapshots and
   * restores and never start one. One fill in flight per commit oid. It never throws and never rejects: whatever it
   * does not bring, the read fetches per file, exactly as without it.
   */
  const prefetch = config.prefetch === true;
  /** The fill in flight per commit oid: the SHAs it asked for, and a promise that settles when it ends OR at its deadline. */
  type Fill = { readonly shas: ReadonlySet<string>; readonly settled: Promise<void> };
  const fillRequests = new Map<string, Fill>();
  /** After a rate-limit answer no fill starts on this store until this time (`now()` clock). */
  let fillPausedUntil = 0;

  type Wanted = { readonly sha: string; readonly size: number };

  /**
   * What a fill of this tree would fetch, or the code of why there is none. Scoped to `RENDER_READ_PREFIXES` under
   * the store's root; a blob entry with no numeric `size` or a SHA that is not 40–64 hex means no fill for the tree.
   */
  const planFill = (fa: Fa): { want: Wanted[]; oversize: number } | { none: string; blobs: number } => {
    const rootPrefix = root ? `${root}/` : '';
    const want: Wanted[] = [];
    const seen = new Set<string>();
    let bytes = 0;
    let oversize = 0;
    for (const e of fa.elemek) {
      if (e.type !== 'blob' || typeof e.path !== 'string') continue;
      if (rootPrefix && !e.path.startsWith(rootPrefix)) continue;
      if (typeof e.sha !== 'string' || !BLOB_SHA.test(e.sha)) return { none: 'bad-sha', blobs: 0 };
      if (typeof e.size !== 'number' || !Number.isInteger(e.size) || e.size < 0) return { none: 'no-size', blobs: 0 };
      if (!isRenderReadKey(toKey(e.path))) continue;
      if (shaTartalom.has(e.sha) || seen.has(e.sha)) continue;
      seen.add(e.sha);
      if (e.size > PREFETCH_MAX_BLOB_BYTES) {
        oversize += 1;
        continue;
      }
      want.push({ sha: e.sha, size: e.size });
      bytes += e.size;
    }
    if (want.length > PREFETCH_MAX_BLOBS) return { none: 'over-blob-cap', blobs: want.length };
    if (bytes > PREFETCH_MAX_BYTES) return { none: 'over-byte-cap', blobs: want.length };
    if (want.length > 0 && !makeRoomForFill(want.length, bytes, new Set(fa.sha?.values() ?? []))) {
      return { none: 'no-room', blobs: want.length };
    }
    return { want, oversize };
  };

  /** One batched query: the SHAs travel as `GitObjectID!` variables, never in the query text. Returns how many it cached. */
  const fetchBatch = async (batch: readonly Wanted[]): Promise<number> => {
    const vars: Record<string, unknown> = { owner, name };
    const fields = batch.map((b, i) => {
      vars[`o${i}`] = b.sha;
      return `b${i}: object(oid:$o${i}){ ... on Blob { isBinary isTruncated byteSize text } }`;
    });
    const data = (await transport.graphql(
      `query($owner:String!,$name:String!,${batch.map((_, i) => `$o${i}:GitObjectID!`).join(',')}){
         repository(owner:$owner,name:$name){ ${fields.join(' ')} }
       }`,
      vars,
    )) as { repository?: Record<string, { isBinary?: unknown; isTruncated?: unknown; text?: unknown } | null | undefined> | null };
    const answer = data?.repository;
    if (answer === null || typeof answer !== 'object') {
      throw Object.assign(new Error('[content-store] prefetch: malformed answer'), { malformed: true });
    }
    let cached = 0;
    batch.forEach((b, i) => {
      const o = answer[`b${i}`];
      // Only a whole text blob of exactly the tree's size is kept. Binary, truncated, missing or mismatched: the
      // read takes the per-file path and gives today's result (which throws on binary).
      if (o === null || o === undefined || o.isBinary !== false || o.isTruncated !== false || typeof o.text !== 'string') return;
      if (Buffer.byteLength(o.text, 'utf8') !== b.size) return;
      // Same length is not same text: only a text that hashes to its SHA is kept.
      if (!isBlobText(b.sha, o.text)) return;
      insertSha(b.sha, o.text);
      cached += 1;
    });
    return cached;
  };

  /** Set by the fill's deadline or a rate-limit answer: no lane starts a new batch after it (in-flight ones may land). */
  type FillControl = { stopped: boolean };

  const runFill = async (want: readonly Wanted[], oversize: number, ctl: FillControl): Promise<void> => {
    const started = now();
    const batches: Wanted[][] = [];
    for (let i = 0; i < want.length; i += PREFETCH_BATCH) batches.push(want.slice(i, i + PREFETCH_BATCH));
    let next = 0;
    let sent = 0;
    let cached = 0;
    // The batches start together, up to the transport's own in-flight bound; one past it starts when a slot frees,
    // unless the fill's deadline passed or a rate-limit answer (to this fill or to another one of this store) came
    // meanwhile.
    const lane = async (): Promise<void> => {
      while (!ctl.stopped && now() >= fillPausedUntil && next < batches.length) {
        const batch = batches[next];
        next += 1;
        sent += 1;
        try {
          // Not `cached += await …`: the lanes run together, and that form reads the count before the wait.
          const kept = await fetchBatch(batch);
          cached += kept;
        } catch (err) {
          // The batch is dropped; the good ones stay. Codes and counts only: the error's text may hold content.
          if ((err as { rateLimited?: unknown } | null)?.rateLimited === true) {
            // The hosted sites share one installation's secondary limit. No further batch, no retry of our own,
            // and no new fill on this store object for a minute. The pause lives in this store's memory only: it
            // is not shared with other function instances or other stores, which learn of the limit from their own
            // answers. The reads go per file through the transport's policy.
            ctl.stopped = true;
            fillPausedUntil = now() + SECONDARY_LIMIT_DEFAULT_WAIT_MS;
          }
          console.warn(`[content-store/github] prefetch failed code=${prefetchErrorCode(err)} blobs=${batch.length}`);
        }
      }
    };
    await Promise.allSettled(Array.from({ length: Math.min(MAX_CONCURRENT_GITHUB_REQUESTS, batches.length) }, lane));
    console.info(
      `[content-store/github] prefetch blobs=${cached} skipped=${oversize + want.length - cached} queries=${sent} ms=${now() - started}`,
    );
  };

  /** The fill a read of this tree may wait for: the one in flight, a new one, or `null` (none to wait for). */
  const fillFor = (oid: string, fa: Fa): Fill | null => {
    const running = fillRequests.get(oid);
    if (running !== undefined) return running;
    if (fa.fillTried === true || fa.sha === null) return null;
    // Paused after a rate-limit answer: not planned and not marked, so a read after the pause may fill.
    if (now() < fillPausedUntil) return null;
    fa.fillTried = true;
    try {
      const plan = planFill(fa);
      if ('none' in plan) {
        console.warn(`[content-store/github] prefetch none code=${plan.none} blobs=${plan.blobs}`);
        return null;
      }
      if (plan.want.length === 0) return null;
      const ctl: FillControl = { stopped: false };
      const done = runFill(plan.want, plan.oversize, ctl).catch(() => undefined);
      // The transport takes no AbortSignal, so the deadline stops only what has not started: no lane takes a new
      // batch after it, and a batch in flight that answers later still caches its text (keyed by sha and checked
      // against it, so it is correct whenever it lands).
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          ctl.stopped = true;
          resolve();
        }, PREFETCH_DEADLINE_MS);
        (timer as { unref?: () => void }).unref?.();
      });
      const fill: Fill = { shas: new Set(plan.want.map((w) => w.sha)), settled: Promise.race([done, deadline]) };
      fillRequests.set(oid, fill);
      // A batch that never settles must not pin the entry: at twice the deadline it is dropped (reads then go per file).
      const sweep = setTimeout(() => {
        if (fillRequests.get(oid) === fill) fillRequests.delete(oid);
      }, 2 * PREFETCH_DEADLINE_MS);
      (sweep as { unref?: () => void }).unref?.();
      void done.then(() => {
        clearTimeout(timer);
        clearTimeout(sweep);
        if (fillRequests.get(oid) === fill) fillRequests.delete(oid);
      });
      return fill;
    } catch {
      // A speed layer fails open: no fill, per-file reads.
      console.warn('[content-store/github] prefetch failed code=plan blobs=0');
      return null;
    }
  };

  const readAt = async (path: string, version: ContentVersion): Promise<ContentDoc | null> => {
    const fa = await faja(version.oid);
    let blobSha: string | null = null;
    if (fa.sha !== null) {
      const sha = fa.sha.get(toRepo(path));
      // A teljes fában nem szereplő út NEM LÉTEZIK ebben a commitban — hívás nélkül.
      if (sha === undefined) return null;
      let meglevo = touchSha(sha);
      if (prefetch) {
        const fill = fillFor(version.oid, fa);
        // Only a read whose blob the fill asked for waits, and only until the fill's deadline.
        if (meglevo === undefined && fill !== null && fill.shas.has(sha)) {
          await fill.settled;
          meglevo = touchSha(sha);
        }
      }
      if (meglevo !== undefined) return { bytes: new TextEncoder().encode(meglevo.text), version };
      blobSha = sha;
    }
    const kulcs = `${version.oid}:${path}`;
    if (blobok.has(kulcs)) return blobok.get(kulcs)!;
    // The same blob under one sha is one request; the doc carries the caller's version, so the shared promise
    // yields the text and each caller wraps it with its own version.
    const keresKulcs = blobSha !== null ? `sha:${blobSha}` : `at:${kulcs}`;
    let keres = blobKeres.get(keresKulcs);
    if (keres === undefined) {
      keres = olvasBlobot(path, version, blobSha, kulcs).finally(() => blobKeres.delete(keresKulcs));
      blobKeres.set(keresKulcs, keres);
    }
    const doc = await keres;
    return doc === null ? null : { bytes: doc.bytes, version };
  };

  const olvasBlobot = async (
    path: string,
    version: ContentVersion,
    blobSha: string | null,
    kulcs: string,
  ): Promise<ContentDoc | null> => {
    const data = (await transport.graphql(
      `query($owner:String!,$name:String!,$expr:String!){
         repository(owner:$owner,name:$name){ object(expression:$expr){
           ... on Blob { isBinary text oid } } }
       }`,
      { owner, name, expr: `${version.oid}:${toRepo(path)}` },
    )) as {
      repository?: { object?: { isBinary?: boolean; text?: string | null } | null };
    };
    const object = data?.repository?.object;
    // ⚠ A `null` object KIZÁRÓLAG a nem-létezést jelenti. Minden más baj felszáll —
    // l. a `contract.ts` `read` jegyzetét.
    if (object === null || object === undefined) {
      tarol(blobok, kulcs, null);
      return null;
    }
    if (object.isBinary || typeof object.text !== 'string') {
      // A tár SZÖVEG-tár (D2 / proposal): a bináris a `store-blob`-ba megy. Ha ide
      // került, az konfigurációs hiba, nem olvasási eset — ezért dob.
      throw new Error(
        `[content-store] a "${path}" bináris vagy nem szöveges blob — a bináris az asset-tárba megy`,
      );
    }
    const doc = { bytes: new TextEncoder().encode(object.text), version };
    // The SHA layer takes only a text that hashes to its SHA; any other goes to the commit:path layer, which is
    // keyed by the very expression this answer was read with.
    if (blobSha !== null && isBlobText(blobSha, object.text)) insertSha(blobSha, object.text);
    else tarol(blobok, kulcs, doc);
    return doc;
  };

  const listAt = async (prefix: string, version: ContentVersion): Promise<readonly string[]> => {
    const fa = await faja(version.oid);
    if (fa.csonkolt) {
      // Ugyanaz a szabály, mint a compare-nál: a csonkolt lista NEM lista.
      throw new Error(
        '[content-store] a fa-listázás CSONKOLT — a hiányos lista rosszabb, mint a hiba',
      );
    }
    const repoPrefix = toRepo(prefix);
    return fa.elemek
      .filter((e) => e.type === 'blob' && typeof e.path === 'string')
      .map((e) => e.path as string)
      .filter((p) => p.startsWith(repoPrefix))
      // ⚠ KULCSOT adunk vissza, nem repó-utat: a hívó a kulcs-térben él, és a
      // `list()` eredménye `read()`-be megy tovább.
      .map(toKey)
      .sort();
  };

  return {
    async read(path: string): Promise<ContentDoc | null> {
      return readAt(path, await head());
    },

    async list(prefix: string): Promise<readonly string[]> {
      return listAt(prefix, await head());
    },

    // `content-store-rate-limit` D2: a caller that already holds the head (the public read cache) reads at it, with
    // no second head request. A commit's tree and blobs never change, so this is as fresh as the head it was given.
    readAtVersion: readAt,
    listAtVersion: listAt,

    head: () => head(),

    async commit(
      writes: readonly ContentWrite[],
      options: CommitOptions,
    ): Promise<ContentVersion> {
      if (writes.length === 0) {
        throw new Error('[content-store] üres commit — egy művelet legalább egy írás');
      }
      if (!options.message || options.message.trim().length === 0) {
        throw new Error('[content-store] a commit üzenete kötelező');
      }

      // MINDEN írás EGY blokkba (D2). Az `additions`/`deletions` a GitHub alakja.
      const additions = writes
        .filter((w): w is Extract<ContentWrite, { op: 'put' }> => w.op === 'put')
        .map((w) => ({ path: toRepo(w.path), contents: toBase64(w.bytes) }));
      const deletions = writes
        .filter((w) => w.op === 'delete')
        .map((w) => ({ path: toRepo(w.path) }));

      // ⚠ REPÓ-ÚT alakban, mert a `compare` válasza is az — a kettőt kulcs-térben
      // összevetve SOHA nem lenne találat, és minden érdemi ütközés TECHNIKAInak
      // látszana: némán újrapróbálnánk valakinek a friss írására.
      const protectedPaths = [
        ...new Set([...writes.map((w) => w.path), ...(options.dependentPaths ?? [])]),
      ]
        .map(toRepo)
        .sort();

      const send = async (at: ContentVersion): Promise<ContentVersion> => {
        const data = (await transport.graphql(
          `mutation($input:CreateCommitOnBranchInput!){
             createCommitOnBranch(input:$input){ commit{ oid } }
           }`,
          {
            input: {
              branch: { repositoryNameWithOwner: repo, branchName: branch },
              message: { headline: options.message },
              expectedHeadOid: at.oid,
              fileChanges: { additions, deletions },
            },
          },
        )) as { createCommitOnBranch?: { commit?: { oid?: string } } };
        const oid = data?.createCommitOnBranch?.commit?.oid;
        if (typeof oid !== 'string' || oid.length === 0) {
          throw new Error('[content-store] a commit válasza nem tartalmaz oid-ot');
        }
        // ⚠ A SAJÁT írás azonnal a fej: a mentés utáni renderelés nem láthatja a régit.
        fejKep = { version: { oid }, at: now() };
        return { oid };
      };

      /**
       * The one retry after a host internal error (`selfhost-design-handover-fixes` D1). It always ends the commit: a
       * result or a throw, so it runs at most once per call and never enters the stale-anchor loop.
       *
       * ⚠ `classify` is never asked here. The first attempt may have landed, and the compare would then name our own
       * commit on our own paths as a foreign change: a false conflict. The CAS itself rules out a double write.
       */
      const retryAfterInternalError = async (at: ContentVersion, cause: unknown): Promise<ContentVersion> => {
        if (retryDelayMs > 0) await new Promise<void>((r) => setTimeout(r, retryDelayMs));
        let fresh: ContentVersion;
        try {
          fresh = await head(true);
        } catch {
          throw new ContentStoreOutcomeUnknownError({ cause });
        }
        if (fresh.oid !== at.oid) throw new ContentStoreOutcomeUnknownError({ cause });
        // The head just read may be a lagging replica's: whatever the retry ends with, the next read asks again.
        fejKep = null;
        try {
          return await send(at);
        } catch (err) {
          // A second internal error may have landed too, like the first: its outcome is not known either.
          if (isHostInternalError(err) || isStaleAnchorError(err)) throw new ContentStoreOutcomeUnknownError({ cause });
          throw err;
        }
      };

      let anchor = options.expectedVersion ?? (await head());

      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        try {
          return await send(anchor);
        } catch (err) {
          if (isHostInternalError(err)) return await retryAfterInternalError(anchor, err);
          // ⚠ Csak az ELAVULT HORGONY ág próbál újra. Minden más hiba felszáll — a
          // „hátha elmúlik" újrapróbálás kvótát éget, és elrejti a valódi hibát.
          if (!isStaleAnchorError(err)) throw err;

          // `r2-site-snapshot` D5: a strict write takes no technical retry: any movement is a conflict. No path is named
          // (none is known to have changed), and no compare is spent on a verdict that would not change the answer.
          if (options.strict) throw new ContentStoreConflictError([]);
          // ⚠ FRISS fej — az ütközés-osztályozás nem mérhet gyorsítótárazott képhez.
          const fresh = await head(true);
          const verdict = await classify(anchor, fresh, protectedPaths);
          if (verdict) {
            throw new ContentStoreConflictError(verdict.contended, {
              truncated: verdict.truncated,
            });
          }
          // Technikai konfliktus: a szerkesztő ezt nem is látja.
          anchor = fresh;
        }
      }

      throw new Error(
        `[content-store] a CAS ${maxRetries + 1} kísérlet után sem ment át — ` +
          'a tár feje folyamatosan mozog. Ez nem konfliktus, hanem terhelés.',
      );
    },

    history: {
      /*
       * `page-version-history` D2, measured 2026-11-27 against GitHub's GraphQL API: `history(path:)` takes ONE path,
       * so each key is its own alias in ONE query; which touched keys still exist at a commit is a second, aliased
       * `object(expression:)` query. `Commit.file(path:)` would do it inline, but a missing path there is a NOT_FOUND
       * entry in `errors`, and the transport throws on any error; `object(expression:)` answers a missing path with
       * `null`, the same rule `read` relies on.
       */
      async versionsOf(keys, first) {
        if (keys.length === 0 || keys.length > HISTORY_MAX_KEYS) {
          throw new Error(`[content-store] history: 1–${HISTORY_MAX_KEYS} keys, got ${keys.length}`);
        }
        const n = Math.max(1, Math.min(HISTORY_MAX_FIRST, Math.floor(first)));
        const vars: Record<string, unknown> = { owner, name, ref: `refs/heads/${branch}`, first: n };
        const aliases = keys.map((key, i) => {
          vars[`p${i}`] = toRepo(key);
          return `h${i}: history(first:$first, path:$p${i}){ pageInfo{ hasNextPage } nodes{ oid committedDate messageHeadline } }`;
        });
        const data = (await transport.graphql(
          `query($owner:String!,$name:String!,$ref:String!,$first:Int!,${keys.map((_, i) => `$p${i}:String!`).join(',')}){
             repository(owner:$owner,name:$name){ ref(qualifiedName:$ref){ target{ ... on Commit { ${aliases.join(' ')} } } } }
           }`,
          vars,
        )) as { repository?: { ref?: { target?: Record<string, HistoryConnection | undefined> } | null } };
        const target = data?.repository?.ref?.target;
        if (target === undefined || target === null) {
          throw new Error(`[content-store] history: the "${branch}" branch could not be read`);
        }

        const byOid = new Map<string, { oid: string; at: string; message: string; touched: Set<string> }>();
        let more = false;
        keys.forEach((key, i) => {
          const conn = target[`h${i}`];
          if (conn === undefined || !Array.isArray(conn.nodes)) {
            throw new Error(`[content-store] history: malformed answer for key ${i}`);
          }
          if (conn.pageInfo?.hasNextPage === true) more = true;
          for (const node of conn.nodes) {
            if (typeof node?.oid !== 'string' || typeof node.committedDate !== 'string') continue;
            const e = byOid.get(node.oid) ?? {
              oid: node.oid,
              at: node.committedDate,
              message: typeof node.messageHeadline === 'string' ? node.messageHeadline : '',
              touched: new Set<string>(),
            };
            e.touched.add(key);
            byOid.set(node.oid, e);
          }
        });
        const merged = [...byOid.values()].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
        if (merged.length > n) more = true;
        const top = merged.slice(0, n);

        // Which touched keys exist at each commit: one aliased query, `null` = deleted by that commit.
        const pairs = top.flatMap((e) => keys.filter((k) => e.touched.has(k)).map((k) => ({ oid: e.oid, key: k })));
        const present = new Set<string>();
        if (pairs.length > 0) {
          const ev: Record<string, unknown> = { owner, name };
          const sel = pairs.map((pr, i) => {
            ev[`x${i}`] = `${pr.oid}:${toRepo(pr.key)}`;
            return `e${i}: object(expression:$x${i}){ oid }`;
          });
          const ex = (await transport.graphql(
            `query($owner:String!,$name:String!,${pairs.map((_, i) => `$x${i}:String!`).join(',')}){
               repository(owner:$owner,name:$name){ ${sel.join(' ')} }
             }`,
            ev,
          )) as { repository?: Record<string, { oid?: string } | null | undefined> };
          const repoAnswer = ex?.repository;
          if (repoAnswer === undefined) throw new Error('[content-store] history: malformed existence answer');
          pairs.forEach((pr, i) => {
            const o = repoAnswer[`e${i}`];
            if (o !== null && o !== undefined) present.add(`${pr.oid}\u0000${pr.key}`);
          });
        }

        return {
          entries: top.map((e) => {
            const touched = keys.filter((k) => e.touched.has(k));
            return {
              oid: e.oid,
              at: e.at,
              message: e.message,
              touched,
              present: touched.filter((k) => present.has(`${e.oid}\u0000${k}`)),
            };
          }),
          more,
        };
      },

      async readAt(key, oid) {
        if (!/^[0-9a-f]{7,64}$/i.test(oid)) throw new Error('[content-store] history: not a commit id');
        const data = (await transport.graphql(
          `query($owner:String!,$name:String!,$expr:String!){
             repository(owner:$owner,name:$name){ object(expression:$expr){
               ... on Blob { isBinary text } } }
           }`,
          { owner, name, expr: `${oid}:${toRepo(key)}` },
        )) as { repository?: { object?: { isBinary?: boolean; text?: string | null } | null } };
        const object = data?.repository?.object;
        if (object === null || object === undefined) return null;
        if (object.isBinary || typeof object.text !== 'string') {
          throw new Error(`[content-store] a "${key}" bináris vagy nem szöveges blob — a bináris az asset-tárba megy`);
        }
        return new TextEncoder().encode(object.text);
      },

      async treeAt(oid) {
        if (!/^[0-9a-f]{7,64}$/i.test(oid)) throw new Error('[content-store] history: not a commit id');
        const fa = await faja(oid);
        // `r2-site-snapshot` D3: only the WHOLE tree with every blob id. A truncated or sha-less tree is not a tree:
        // a restore planned on it would delete what it did not see.
        if (fa.csonkolt || fa.sha === null) {
          throw new ContentHistoryTruncatedError();
        }
        const out = new Map<string, string>();
        const prefix = root ? `${root}/` : '';
        for (const [repoPath, sha] of fa.sha) {
          if (prefix && !repoPath.startsWith(prefix)) continue;
          out.set(toKey(repoPath), sha);
        }
        return out;
      },
    },
  };
}

/** One `history(path:)` connection of the GraphQL answer. */
type HistoryConnection = {
  pageInfo?: { hasNextPage?: boolean };
  nodes?: { oid?: string; committedDate?: string; messageHeadline?: string }[];
};

/** At most this many keys per `versionsOf` call (a page's published and draft document, with room to spare). */
export const HISTORY_MAX_KEYS = 4;
/** GitHub's own ceiling for `first` on a connection. */
export const HISTORY_MAX_FIRST = 100;

/** Tartalom-hash — az asset-tár és a pillanatkép-nevek közös alapja. */
export function contentHash(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
