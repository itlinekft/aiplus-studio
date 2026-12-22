/**
 * BACKEND-FELOLDÁS — FAIL-CLOSED (D5).
 *
 * Tézis: `openspec/changes/content-store-interface/` 3.1–3.4.
 *
 * ## ⚠⚠ MIÉRT DOB, ÉS MIÉRT NEM ESIK VISSZA LEMEZRE
 *
 * Ez a fájl egyetlen szabály körül épül: **deklarált `git` + hiányos koordináták ⇒
 * DOBÁS**. A csendes visszaesés a Vercel függvény EFEMER lemezére írna. A mentés zöld
 * lesz, a szerkesztő elégedett, és a tartalom a következő hideg indításkor ELTŰNIK.
 *
 * Ez a hibafajta hetekig észrevétlen marad, mert minden felület azt mutatja, hogy
 * működik. Egy induláskori dobás ennél MINDIG jobb.
 *
 * ## A bináris tengely UGYANEHHEZ a kapcsolóhoz kötött (3.2)
 *
 * `git ⇒ blob`, `file ⇒ lemez`. NINCS `STUDIO_ASSET_BACKEND`, mert egy kétfelé
 * állítható konfigurációnak van olyan állása, ami félig helyes — dokumentum a gitben,
 * kép a törlődő lemezen. Az ilyen állapotot nem elkapni kell, hanem lehetetlenné tenni.
 */
import nodeOs from 'node:os';
import nodePath from 'node:path';

import { createDiskAssetStore } from './store-disk-assets.ts';
import { createBlobAssetStore, type BlobTransport } from './store-blob.ts';
import { createFileStore } from './store-file.ts';
import { createGitStore, type GitTransport } from './store-git.ts';
import type { AssetStore, ContentStore } from './contract.ts';

export type BackendKind = 'file' | 'git';

/** A feloldott PÁR. A két tengely együtt jön, mert együtt is dől el. */
export type ResolvedBackend = {
  readonly kind: BackendKind;
  readonly store: ContentStore;
  readonly assets: AssetStore;
};

export type ResolveEnv = Record<string, string | undefined>;

/**
 * A transportok INJEKTÁLHATÓK, hogy a selftest hálózat nélkül mérhesse a fail-closed
 * ágat. ⚠ Éles használatban egyik sincs megadva, és ez SZÁNDÉKOS: a hiányukra a
 * feloldás dob, tehát nem lehet „majdnem beállított" git-úton elindulni.
 */
export type ResolveOptions = {
  readonly gitTransport?: GitTransport;
  readonly blobTransport?: BlobTransport;
  /**
   * The git store's own head TTL (`GitStoreConfig.headTtlMs`; default 2000 ms). The public deploy passes 0: its cached
   * store (server.ts) keeps the head already, and a second, inner copy would outlive the webhook's head drop.
   */
  readonly gitHeadTtlMs?: number;
  /**
   * The git store's batched fill (`GitStoreConfig.prefetch`; `studio-first-refresh-fast` D5). When left out it comes
   * from the env: on only where the Studio is enabled and the operator has not switched it off (`gitPrefetchFromEnv`).
   */
  readonly gitPrefetch?: boolean;
};

/** The `STUDIO_STORE_PREFETCH` values that switch the fill off (trimmed, case-insensitive). */
const PREFETCH_OFF_VALUES: ReadonlySet<string> = new Set(['off', '0', 'false', 'no']);

/**
 * The fill's default: on only with `STUDIO_ENABLED` exactly `true` (the public build reads through its own cache) and
 * `STUDIO_STORE_PREFETCH` not one of `off`, `0`, `false`, `no` (trimmed, case-insensitive). Read once, when the store is built: on Vercel a change takes effect at the next
 * deployment, on a self-hosted box at a restart of the process.
 */
export function gitPrefetchFromEnv(env: ResolveEnv): boolean {
  const off = PREFETCH_OFF_VALUES.has(env.STUDIO_STORE_PREFETCH?.trim().toLowerCase() ?? '');
  return env.STUDIO_ENABLED?.trim() === 'true' && !off;
}

/** A `git` úthoz KÖTELEZŐ koordináták. A lista a hibaüzenetben is megjelenik. */
const GIT_REQUIRED = ['STUDIO_CONTENT_REPO', 'STUDIO_CONTENT_BRANCH'] as const;

/**
 * A tár-repó hitelesítése: KÉT, egymást KIZÁRÓ út (`hosted-tenants` D18, 6.3b) — a szerződésben
 * `@kizaro=github-auth/pat` és `@kizaro=github-auth/app`.
 *   · PAT:  `STUDIO_CONTENT_GITHUB_TOKEN` (önhosztoló út);
 *   · App:  `STUDIO_CONTENT_GITHUB_APP_ID` + `STUDIO_CONTENT_GITHUB_APP_KEY` (hosztolt bérlő).
 */
export const GIT_AUTH_PAT = ['STUDIO_CONTENT_GITHUB_TOKEN'] as const;
export const GIT_AUTH_APP = ['STUDIO_CONTENT_GITHUB_APP_ID', 'STUDIO_CONTENT_GITHUB_APP_KEY'] as const;
/** `content-token-service` D4: a harmadik út, App-kulcs nélkül. */
export const GIT_AUTH_SZOLGALTATAS = ['STUDIO_CONTENT_TOKEN_SERVICE_URL', 'STUDIO_CONTENT_TOKEN_SECRET'] as const;

export type GitAuth =
  | { readonly kind: 'pat'; readonly token: string }
  | { readonly kind: 'app'; readonly appId: string; readonly privateKey: string }
  | { readonly kind: 'szolgaltatas'; readonly url: string; readonly secret: string };

/** Mindkét út be van állítva. Név szerint, hogy a hívó (és a teszt) szétválaszthassa. */
export class GitAuthConflictError extends Error {
  constructor(beallitott: readonly string[]) {
    super(
      `[content-store] a "git" backend hitelesítése KIZÁRÓ: vagy ${GIT_AUTH_PAT.join(' + ')} (PAT), ` +
        `vagy ${GIT_AUTH_APP.join(' + ')} (App), vagy ${GIT_AUTH_SZOLGALTATAS.join(' + ')} (token-szolgáltatás) — ` +
        `itt több útból is van érték: ${beallitott.join(', ')}. ` +
        'Nem választunk helyetted: a két út más jogkört ad, és a csendes elsőbbség épp a rosszabbat hagyhatná élve.',
    );
    this.name = 'GitAuthConflictError';
  }
}

const van = (env: ResolveEnv, k: string) => Boolean(env[k]?.trim());

/**
 * A hitelesítés kiválasztása, vagy a hiányzó nevek. ⚠ A „mindkettő" DOB — az a konfliktus,
 * nem hiány; a „semmi" és a „fél App" a hiányzó-listába kerül, a koordinátákkal együtt.
 */
function gitAuthFeloldas(env: ResolveEnv): { auth: GitAuth | null; hiany: string[] } {
  const pat = GIT_AUTH_PAT.filter((k) => van(env, k));
  const app = GIT_AUTH_APP.filter((k) => van(env, k));
  const szo = GIT_AUTH_SZOLGALTATAS.filter((k) => van(env, k));
  if ([pat, app, szo].filter((x) => x.length > 0).length > 1) throw new GitAuthConflictError([...pat, ...app, ...szo]);
  if (szo.length === GIT_AUTH_SZOLGALTATAS.length) {
    return {
      auth: { kind: 'szolgaltatas', url: env.STUDIO_CONTENT_TOKEN_SERVICE_URL!.trim(), secret: env.STUDIO_CONTENT_TOKEN_SECRET!.trim() },
      hiany: [],
    };
  }
  if (szo.length > 0) return { auth: null, hiany: GIT_AUTH_SZOLGALTATAS.filter((k) => !van(env, k)) };
  if (pat.length > 0) return { auth: { kind: 'pat', token: env.STUDIO_CONTENT_GITHUB_TOKEN!.trim() }, hiany: [] };
  if (app.length === GIT_AUTH_APP.length) {
    return {
      auth: {
        kind: 'app',
        appId: env.STUDIO_CONTENT_GITHUB_APP_ID!.trim(),
        privateKey: env.STUDIO_CONTENT_GITHUB_APP_KEY!.trim(),
      },
      hiany: [],
    };
  }
  if (app.length > 0) return { auth: null, hiany: GIT_AUTH_APP.filter((k) => !van(env, k)) };
  return {
    auth: null,
    hiany: [`${GIT_AUTH_PAT.join(' + ')} (vagy ${GIT_AUTH_APP.join(' + ')}, vagy ${GIT_AUTH_SZOLGALTATAS.join(' + ')})`],
  };
}

/**
 * The resolved auth kind of the `git` backend, or `null` (not `git`, nothing set, a half branch, or more than one
 * branch). Never throws: a probe for wording (studio-self-host-mode D8), not a gate — `gitCoordinates` stays the gate.
 */
export function gitAuthKind(env: ResolveEnv): GitAuth['kind'] | null {
  if (env.STUDIO_CONTENT_BACKEND?.trim() !== 'git') return null;
  try {
    return gitAuthFeloldas(env).auth?.kind ?? null;
  } catch {
    return null;
  }
}

/**
 * Whether the deployment is on the own line (studio-self-host-mode D8, selfhost-github-app-setup D7): the PAT branch,
 * or the App branch marked with `STUDIO_OWN_LINE=true`. The token-service branch never is. Never throws.
 */
export function isOwnLine(env: ResolveEnv): boolean {
  const kind = gitAuthKind(env);
  return kind === 'pat' || (kind === 'app' && env.STUDIO_OWN_LINE?.trim() === 'true');
}

/**
 * A deklarált `git` koordinátái — MIND megvan, vagy DOB. A `server.ts` ezt hívja a transport
 * megépítése ELŐTT, hogy a hiány/konfliktus ugyanazzal a szöveggel álljon meg, mint itt.
 */
export function gitCoordinates(env: ResolveEnv): { repo: string; branch: string; auth: GitAuth } {
  const { auth, hiany } = gitAuthFeloldas(env);
  const missing = [...GIT_REQUIRED.filter((k) => !van(env, k)), ...hiany];
  if (missing.length > 0 || !auth) {
    throw new Error(
      `[content-store] a deklarált "git" backend koordinátái hiányosak: ${missing.join(', ')}. ` +
        'NEM esünk vissza lemezre: a Vercel függvény lemeze efemer, tehát a mentés zöld lenne, ' +
        'a tartalom pedig a következő hideg indításkor eltűnne.',
    );
  }
  return { repo: env.STUDIO_CONTENT_REPO!.trim(), branch: env.STUDIO_CONTENT_BRANCH!.trim(), auth };
}

export function resolveBackend(env: ResolveEnv, options: ResolveOptions = {}): ResolvedBackend {
  const declared = env.STUDIO_CONTENT_BACKEND?.trim();

  // Az alapértelmezés `file` (7.1): a `git` bekapcsolása KÜLÖN, mért, visszafordítható
  // lépés. Az üres érték is alapértelmezés — de a HIBÁS érték nem.
  const kind: BackendKind = declared === undefined || declared === '' ? 'file' : (declared as BackendKind);
  if (kind !== 'file' && kind !== 'git') {
    throw new Error(
      `[content-store] a STUDIO_CONTENT_BACKEND csak "file" vagy "git" lehet, ez: ${JSON.stringify(declared)}. ` +
        'Elgépelt érték NEM eshet vissza alapértelmezésre — az épp a néma degradálás.',
    );
  }

  const assetDir = env.STUDIO_ASSET_DIR?.trim() || null;

  if (kind === 'file') {
    if (assetDir !== null) {
      throw new Error(
        '[content-store] STUDIO_ASSET_DIR only pairs with STUDIO_CONTENT_BACKEND=git (studio-vps-mode D1); the "file" ' +
          'backend keeps its images in <STUDIO_CONTENT_DIR>/.assets. Remove STUDIO_ASSET_DIR.',
      );
    }
    const dir = contentDir(env.STUDIO_CONTENT_DIR);
    return {
      kind,
      store: createFileStore(dir),
      assets: createDiskAssetStore(`${dir}/.assets`, env.STUDIO_ASSET_PREFIX ?? ''),
    };
  }

  // ── `git` — MINDEN koordináta megvan, vagy dobunk. ─────────────────────────
  const { repo, branch } = gitCoordinates(env);
  const prefetch = options.gitPrefetch ?? gitPrefetchFromEnv(env);

  // studio-vps-mode D1: on a host with a PERSISTENT disk (a VPS), the images may stay on that disk. The half-right state
  // D5 forbids (the document in git, the image on a disk that vanishes) stays unreachable: Vercel (`VERCEL` is set in
  // its build and runtime) refuses the disk, two answers are refused, and an ephemeral path is refused in production.
  if (assetDir !== null) {
    if (env.VERCEL?.trim()) {
      throw new Error(
        "[content-store] STUDIO_ASSET_DIR is refused on Vercel: a Vercel function's disk is ephemeral, so an image saved " +
          'there would vanish at the next cold start. Remove STUDIO_ASSET_DIR and set BLOB_READ_WRITE_TOKEN (Vercel Blob).',
      );
    }
    if (env.BLOB_READ_WRITE_TOKEN?.trim()) {
      throw new Error(
        '[content-store] STUDIO_ASSET_DIR and BLOB_READ_WRITE_TOKEN are both set: the images go to one place, never two. ' +
          'Keep STUDIO_ASSET_DIR on a VPS, or BLOB_READ_WRITE_TOKEN on Vercel, and remove the other.',
      );
    }
    if (process.env.NODE_ENV === 'production' && !nodePath.isAbsolute(assetDir)) {
      // A relative path resolves against the process's cwd (`current/<role>` on a VPS), which a deploy prunes.
      throw new Error('[content-store] STUDIO_ASSET_DIR must be an absolute path in production (a relative one would live inside a release directory).');
    }
    ensureNotEphemeral(assetDir, 'STUDIO_ASSET_DIR');
    if (!options.gitTransport) {
      throw new Error(
        '[content-store] the "git" backend needs a transport (gitTransport). The caller passes it, so the selftest can ' +
          'measure this branch without a network.',
      );
    }
    return {
      kind,
      store: createGitStore({ repo, branch, transport: options.gitTransport, root: contentDir(env.STUDIO_CONTENT_DIR), headTtlMs: options.gitHeadTtlMs, prefetch }),
      assets: createDiskAssetStore(assetDir, env.STUDIO_ASSET_PREFIX ?? ''),
    };
  }

  if (!env.BLOB_READ_WRITE_TOKEN?.trim()) {
    // 3.2: a bináris tengely UGYANEZ a kapcsoló. Ha a git-út él, a Blob-út is kell —
    // különben a dokumentum a gitben lenne, a kép meg a törlődő lemezen.
    throw new Error(
      '[content-store] a "git" backendhez BLOB_READ_WRITE_TOKEN is kell: a bináris tengely ' +
        'ugyanahhoz a kapcsolóhoz kötött (D5), külön selector nélkül. On a VPS with a persistent disk, set ' +
        'STUDIO_ASSET_DIR instead (studio-vps-mode D1).',
    );
  }
  if (!options.gitTransport || !options.blobTransport) {
    throw new Error(
      '[content-store] a "git" backendhez transport kell (gitTransport, blobTransport). ' +
        'Ezt a hívó adja — így a selftest hálózat nélkül is mérheti ezt az ágat.',
    );
  }

  return {
    kind,
    store: createGitStore({
      repo,
      branch,
      transport: options.gitTransport,
      // ⚠ UGYANAZ az érték, mint a `file`-ágon — csak más bázishoz értve (0.1).
      root: contentDir(env.STUDIO_CONTENT_DIR),
      headTtlMs: options.gitHeadTtlMs,
      prefetch,
    }),
    assets: createBlobAssetStore({
      transport: options.blobTransport,
      prefix: env.STUDIO_ASSET_PREFIX ?? '',
    }),
  };
}

/* ════════════════════════════════════════════════════════════════════════════
 * A TARTALOM-GYÖKÉR ÉS AZ EFEMER-ŐR
 * ════════════════════════════════════════════════════════════════════════════
 * ⚠ 2026-09-24-ig a `file`-ág DOBOTT hiányzó `STUDIO_CONTENT_DIR` mellett („a tár
 * helyét nem tippeljük meg"). A referencia MÉRÉSE ezt megfordította, és az irány
 * fontos: a referencia-implementáció `backend-resolve.ts`-e a hiányzó DIR-re SOHA nem dob —
 * minden hívó KONVENCIONÁLIS alapértéket ad (`content`, `content/home`,
 * `content/articles`, …) —, cserébe van egy őre, ami itt NEM VOLT MEG:
 * `ellenorizdEfemerGyokeret`.
 *
 * ⚠⚠ ÉS EZ A FONTOSABB FELE. A két őr NEM ugyanazt fogja el:
 *   · a régi dobás a HIÁNYZÓ értéket fogta — ami csak kényelmetlenség: lokálisan és
 *     CI-ben bukott el a `file`-ág, holott a konvencionális hely ismert;
 *   · az efemer-őr a VESZÉLYES ÉRTÉKET fogja — `STUDIO_CONTENT_DIR=/tmp/…`, amit a
 *     régi kód ELFOGADOTT VOLNA. Az a valódi adatvesztés-út: a `/tmp` ÍRHATÓ, tehát
 *     a mentés sikeres választ ad, majd a tartalom a következő invokációval eltűnik.
 * A csere tehát nem lazítás: a gyengébb őrt cseréli az erősebbre, és a hiányzó eset
 * a mért konvencióra esik vissza.
 */

/** A projekt mért tartalom-gyökere, repó-relatívan. */
export const DEFAULT_CONTENT_DIR = 'content';

/**
 * A tartalom-gyökér env-ből, a mért konvencióra visszaesve.
 *
 * ⚠ A záró `/` közömbös — a git-ág útjai repó-relatívak, és a dupla perjel ott
 * MÁS útvonal volna, nem ugyanaz.
 */
export function contentDir(envValue: string | undefined): string {
  const dir = envValue?.trim() || DEFAULT_CONTENT_DIR;
  const normalt = dir.replace(/\/+$/, '');
  ensureNotEphemeral(normalt, 'STUDIO_CONTENT_DIR');
  return normalt;
}

/**
 * Efemer gyökér = a produkciós futás legrosszabb hibairánya.
 *
 * ⚠ CSAK produkcióban dob. A tesztek LEGITIM módon `os.tmpdir()`-be
 * `mkdtemp`-elnek (l. `store-file.test.ts` `freshStore()`), tehát a fejlesztői és
 * teszt-futásban az efemer gyökér a NORMÁLIS eset, nem a hiba.
 */
export function ensureNotEphemeral(dir: string, envName: string): void {
  if (process.env.NODE_ENV !== 'production') return;

  const absolute = nodePath.resolve(process.cwd(), dir);
  // /run and /dev/shm are tmpfs on a server: they vanish on reboot like /tmp (studio-vps-mode).
  const ephemeralRoots = ['/tmp', '/run', '/dev/shm', nodeOs.tmpdir()].map((r) => nodePath.resolve(r));
  const ephemeral = ephemeralRoots.some(
    (root) => absolute === root || absolute.startsWith(root + nodePath.sep),
  );
  if (!ephemeral) return;

  throw new Error(
    `[content-store] a ${envName} EFEMER helyre mutat: "${dir}" (feloldva: "${absolute}"). ` +
      'Produkcióban ez a legrosszabb hibairány: a /tmp ÍRHATÓ, tehát a mentés SIKERES ' +
      'választ adna, majd a tartalom a következő invokációval eltűnne — a szerkesztő zöld ' +
      'visszajelzést kapna arról, ami nem történt meg. Állítsd perzisztens útra, vagy ' +
      'használd a git-backendet (STUDIO_CONTENT_BACKEND=git).',
  );
}
