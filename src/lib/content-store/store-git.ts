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
  /** Az idő forrása — a selftest injektálja, várakozás nélkül. */
  readonly now?: () => number;
};

/** Az alapértelmezett fej-élettartam. Egy Studio-renderelés ennyi idő alatt lefut. */
const DEFAULT_HEAD_TTL_MS = 2000;
/** A blob- és fa-gyorsítótár plafonja — efölött ürül, hogy a példány memóriája ne nőjön korlátlanul. */
const CACHE_PLAFON = 1000;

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
  type FaElem = { path?: string; type?: string; sha?: string };
  const fak = new Map<string, { elemek: readonly FaElem[]; csonkolt: boolean; sha: Map<string, string> | null }>();
  const shaTartalom = new Map<string, string>();
  const tarol = <V>(m: Map<string, V>, k: string, v: V) => {
    if (m.size >= CACHE_PLAFON) m.clear();
    m.set(k, v);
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
  const faKeres = new Map<string, Promise<{ elemek: readonly FaElem[]; csonkolt: boolean; sha: Map<string, string> | null }>>();
  const faja = async (oid: string) => {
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
        const uj = {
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

  const readAt = async (path: string, version: ContentVersion): Promise<ContentDoc | null> => {
    const fa = await faja(version.oid);
    let blobSha: string | null = null;
    if (fa.sha !== null) {
      const sha = fa.sha.get(toRepo(path));
      // A teljes fában nem szereplő út NEM LÉTEZIK ebben a commitban — hívás nélkül.
      if (sha === undefined) return null;
      const meglevo = shaTartalom.get(sha);
      if (meglevo !== undefined) return { bytes: new TextEncoder().encode(meglevo), version };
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
    if (blobSha !== null) tarol(shaTartalom, blobSha, object.text);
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
