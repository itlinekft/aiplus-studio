/**
 * A TÁR PRODUKCIÓS BELÉPÉSI PONTJA — `content-store-activation` 2.3.
 *
 * ## ⚠ MIÉRT NEM AZ `index.ts`-BEN
 *
 * Az `index.ts` kimondott szabálya, hogy csak a SZERZŐDÉS és a feloldó látszik
 * rajta — `export *` nélkül, hogy a `file`-úton futó fejlesztés ne vigye magával a
 * git-kódot a bundle-ba. Ez a modul viszont FUTÁSIDEJŰ importot hoz
 * (`@vercel/blob` a `transport-blob.ts`-en át), tehát az `index.ts`-be téve MINDEN
 * hívó bundle-jébe bekerülne — pont az, amit az a fájl megtilt.
 *
 * Ezért: `index.ts` = szerződés, `server.ts` = a produkció összeszerelése. Aki a
 * tárat HASZNÁLJA, ezt importálja; aki csak a TÍPUSOKAT, az az `index.ts`-t.
 *
 * ⚠ **SZERVER-OLDALI.** A transportok titkot olvasnak `process.env`-ből; ez a modul
 * kliens-komponensbe nem kerülhet.
 *
 * ## A transportok CSAK a `git`-ágon születnek
 *
 * Szándékos: a `createGitHubTransport` és a `createVercelBlobTransport` hiányzó
 * tokenre DOB (D5). Ha a `file`-ágon is megépítenénk őket, a lokális fejlesztés
 * elhasalna egy olyan titok hiányán, amire semmi szüksége.
 */
import {
  gitCoordinates,
  resolveBackend,
  type ResolveOptions,
  type ResolvedBackend,
} from './backend-resolve.ts';
import { CACHE_PREFIX, createCachedStore, resolveL2 } from './l2-cache.ts';
import { nextL2 } from './l2-next.ts';
import { BUILD_RATE_LIMIT_POLICY, RUNTIME_RATE_LIMIT_POLICY, createGitHubTransport } from './transport-github.ts';
import { createVercelBlobTransport } from './transport-blob.ts';

let source: ResolvedBackend | null = null;
let assembled: ResolvedBackend | null = null;
/** The public deploy's cached store's head drop (`CachedStore.invalidateHead`); null where no cache is built. */
// ⚠ On globalThis: the webhook route and the pages may be bundled with separate copies of this module, and a
// module-level handle would then be null in the route (the drop would silently do nothing).
const DROP_KEY = Symbol.for('content-store.head-drop');
type DropHolder = { [DROP_KEY]?: (() => void) | null };
const dropHolder = globalThis as unknown as DropHolder;

/**
 * A NYILVÁNOS deploy olvasási cache-e — `public-read-cache` D1. A `git`-ágon, és CSAK ott, ahol a Studio
 * NINCS bekapcsolva (`STUDIO_ENABLED` nem pontosan `true`): a Studio olvasásai (draftok, a commit előtti
 * olvasás, a szerkesztő-tár) frissek maradnak, a nyilvános oldal pedig nem kérdezi a GitHubot laponként.
 * A kulcs az ágat is viszi (D3). `STUDIO_TAR_L2=off` kikapcsolja az L2-t, deploy nélkül.
 */
function nyilvanosCache(env: Record<string, string | undefined>, src: ResolvedBackend): ResolvedBackend {
  if (src.kind !== 'git' || env.STUDIO_ENABLED?.trim() === 'true') return src;
  const { branch } = gitCoordinates(env);
  const cached = createCachedStore(src.store, { l2: resolveL2(env, nextL2), prefix: `${CACHE_PREFIX}${branch}:` });
  dropHolder[DROP_KEY] = cached.invalidateHead;
  return { ...src, store: cached.store };
}

/**
 * Drop this process's cached content head, so the next read asks the source (the content webhook calls it, D7).
 *
 * ⚠ Measured on a real VPS (2026-12-02): the webhook dropped only the Next cache (the L2 tag and the paths),
 * not the in-process L1 head (10 s). One long-lived `next start` serves every request there, so a page re-rendered
 * within 10 s of the previous head read was built from the OLD commit and then cached as if fresh: 3 of 6 outside
 * changes never reached the public site. A no-op where no cache was built (the Studio, the `file` backend).
 */
export function invalidateContentHead(): void {
  dropHolder[DROP_KEY]?.();
}

/**
 * A folyamat tára. MEMOIZÁLT — egy invokáción belül egy tár.
 *
 * ⚠ A memoizálás nem teljesítmény-fogás: a `file`-backend `computeHead()`-je és a
 * `git`-ág L1-cache-e is PÉLDÁNY-szintű állapot. Két példány két külön fej-képet
 * vinne, és a kettő elcsúszása némán régi tartalmat szolgálna ki.
 */
export function contentStore(): ResolvedBackend {
  if (assembled) return assembled;
  assembled = nyilvanosCache(process.env as Record<string, string | undefined>, contentStoreSource());
  return assembled;
}

/**
 * A tár CACHE NÉLKÜL, a forrásig — `public-read-cache` D1. A szerkesztő-tár (`studio-editor-identity` 7.5:
 * visszavont szerkesztő soha nem jöhet cache-ből) ezt olvassa, hogy a védelem ne a `STUDIO_ENABLED`
 * helyességén múljon. Memoizált, ugyanúgy, mint a `contentStore()`.
 */
export function contentStoreSource(): ResolvedBackend {
  if (source) return source;

  const env = process.env as Record<string, string | undefined>;
  const git = env.STUDIO_CONTENT_BACKEND?.trim() === 'git';

  let options: ResolveOptions = {};
  if (git) {
    // ⚠ A koordináták és a hitelesítés ELLENŐRZÉSE a transport ELŐTT: a hiány és a „PAT és App
    // egyszerre" konfliktus ugyanazzal a szöveggel álljon meg, mint a `resolveBackend`-ben.
    const { repo, auth } = gitCoordinates(env);
    // content-store-rate-limit D4: a build waits out GitHub's rate limit (minutes are cheap there, a failed page fails
    // the deployment); at run time a person is waiting, so the wait stays short.
    const rateLimit = env.NEXT_PHASE === 'phase-production-build' ? BUILD_RATE_LIMIT_POLICY : RUNTIME_RATE_LIMIT_POLICY;
    options = {
      gitTransport: createGitHubTransport({
        rateLimit,
        ...(auth.kind === 'pat'
          ? { token: auth.token }
          : auth.kind === 'app'
            ? // selfhost-github-app-setup D7: the same switch as the token service's — the public site asks a read token
              { app: { appId: auth.appId, privateKey: auth.privateKey, repo, scope: env.STUDIO_ENABLED?.trim() === 'true' ? 'write' : 'read' } }
            : // content-token-service D2: a Studio ír, a nyilvános oldal olvas — ugyanaz a kapcsoló, mint a cache-é
              { tokenService: { url: auth.url, secret: auth.secret, repo, scope: env.STUDIO_ENABLED?.trim() === 'true' ? 'write' : 'read' } }),
      }),
      // studio-vps-mode D1: with STUDIO_ASSET_DIR the images stay on disk, so no Blob transport is built (it throws on a
      // missing token). The resolver judges the pair, conflicts included; this only skips what the pair does not use.
      ...(env.STUDIO_ASSET_DIR?.trim() ? {} : { blobTransport: createVercelBlobTransport({ token: env.BLOB_READ_WRITE_TOKEN ?? '' }) }),
      // The public deploy's head is cached once, in nyilvanosCache's store, where the webhook can drop it.
      ...(env.STUDIO_ENABLED?.trim() === 'true' ? {} : { gitHeadTtlMs: 0 }),
    };
  }

  source = resolveBackend(env, options);
  return source;
}

/**
 * A memoizálás eldobása — KIZÁRÓLAG teszthez.
 *
 * ⚠ Enélkül egy teszt, ami a `file`-ágat méri, örökre rögzítené a tárat a
 * következő teszt elől is. Produkciós kódból hívni HIBA: a futó tár eldobása a
 * fej-képet is eldobja.
 */
export function resetContentStoreForTests(): void {
  assembled = null;
  source = null;
  dropHolder[DROP_KEY] = null;
}
