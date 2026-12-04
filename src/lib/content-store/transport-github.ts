/**
 * A `git`-ág GITHUB-TRANSPORTJA — `content-store-activation` 2.1.
 *
 * Referencia: `a referencia `src/lib/content-store/store-git.ts` (`gql`, `halo`).
 *
 * ## ⚠ MIÉRT KÜLÖN FÁJL, ÉS MIÉRT NEM A `store-git.ts`-BEN
 *
 * A `store-git.ts` szándékosan NEM hoz magának transportot (D4): a tesztelhetőség
 * ezen áll — a `store-git.test.ts` mockolt `GitTransport`-tal méri a CAS-t, a
 * konfliktus-osztályozást és a csonkolást, hálózat nélkül. Ez a modul az a
 * HIÁNYZÓ fél, amit a produkció ad hozzá.
 *
 * ## A szerződés, amit a `store-git.ts` VÁR
 *
 *   `graphql()` → a GraphQL **`data`** objektuma KICSOMAGOLVA, nem `{data,errors}`.
 *   `rest()`    → a REST-válasz JSON-ja.
 *   Mindkettő DOB hibára — és a hiba SZÖVEGE számít.
 *
 * ⚠⚠ **A HIBAÜZENET NEM KOZMETIKA.** Az `isStaleAnchorError()`
 * (`store-git.ts:76`) SZÖVEGRE illeszt (`/expected .*head|stale|not a
 * fast[- ]forward|head oid/i`), mert a GraphQL nem ad gépi hibakódot az elavult
 * horgonyra. Ha ez a modul elnyelné vagy átfogalmazná a GitHub üzenetét, a
 * TECHNIKAI konfliktus ÉRDEMInek látszana: a szerkesztő ütközés-hibát kapna ott,
 * ahol az újrapróbálás némán megoldotta volna. Ezért a GitHub szövege VÁLTOZATLANUL
 * kerül az `Error.message`-be.
 */
import { createTokenSzolgaltatasForras, type TokenSzolgaltatasConfig } from './token-szolgaltatas.ts';
import { sign } from 'node:crypto';

import type { GitTransport } from './store-git.ts';

const GRAPHQL_ENDPOINT = 'https://api.github.com/graphql';
const REST_ENDPOINT = 'https://api.github.com';
/** GitHub's transient gateway answers; a read that gets one is asked again (see `fetchRead`). */
const READ_RETRY_STATUSES: ReadonlySet<number> = new Set([502, 503, 504]);
const READ_RETRY_DELAYS_MS = [500, 1500] as const;

/**
 * A tartalom-App hitelesítője (`hosted-tenants` D18, 6.3b). A PAT ALTERNATÍVÁJA — a kettő
 * egymást KIZÁRJA (`createGitHubTransport` dob, ha mindkettő meg van adva).
 */
export type GitHubAppConfig = {
  /** Az App azonosítója (`STUDIO_CONTENT_GITHUB_APP_ID`) — a JWT `iss` mezője. */
  readonly appId: string;
  /** Az App privát kulcsa, PEM (`STUDIO_CONTENT_GITHUB_APP_KEY`). */
  readonly privateKey: string;
  /** A tár-repó `tulajdonos/repo` alakban: a telepítés ehhez keresődik, a token erre SZŰKÜL. */
  readonly repo: string;
};

export type GitHubTransportConfig = {
  /** Finomhangolt PAT, KIZÁRÓLAG a tartalom-repóra (D8). Az `app`-pal KIZÁRÓ. */
  readonly token?: string;
  /** Tartalom-App: a kulcsból vert, 1 órás, a saját tár-repóra szűkített token. A `token`-nel KIZÁRÓ. */
  readonly app?: GitHubAppConfig;
  /** Token-szolgáltatás (`content-token-service` D4): aláírt kérés, App-kulcs nélkül. A másik kettővel KIZÁRÓ. */
  readonly tokenService?: TokenSzolgaltatasConfig;
  /** Seam a teszteknek; alapértelmezésben a globális `fetch`. */
  readonly fetchFn?: typeof fetch;
  /** Waits between read retries (tests inject an instant one). */
  readonly sleepFn?: (ms: number) => Promise<void>;
  /** Seam a teszteknek: az óra, ezredmásodpercben. Alapértelmezésben `Date.now`. */
  readonly now?: () => number;
};

/** Mindkét út be van állítva — a fail-closed hibája, NÉVVEL, hogy a hívó szétválaszthassa. */
export class GitHubAuthConflictError extends Error {
  constructor() {
    super(
      '[content-store] a GitHub-hitelesítés KIZÁRÓ: vagy STUDIO_CONTENT_GITHUB_TOKEN (PAT), ' +
        'vagy STUDIO_CONTENT_GITHUB_APP_ID + STUDIO_CONTENT_GITHUB_APP_KEY (App), ' +
        'vagy STUDIO_CONTENT_TOKEN_SERVICE_URL + STUDIO_CONTENT_TOKEN_SECRET (token-szolgáltatás) — itt egynél több be van állítva. ' +
        'Nem választunk helyetted: a két út más jogkört ad, és a csendes elsőbbség épp a rosszabbat hagyhatná élve.',
    );
    this.name = 'GitHubAuthConflictError';
  }
}

/**
 * The error `graphql()` and `rest()` throw (studio-self-host-setup D3): the message is GitHub's text, unchanged (see the
 * file header), and two machine fields ride along, so a caller can classify without reading the text.
 * - `status`: the HTTP status of a failed response (401, 403, any other non-2xx); absent on a GraphQL refusal that
 *   arrives as HTTP 200 with an `errors` array.
 * - `graphqlType`: the first GraphQL error's `type` (`FORBIDDEN`, `NOT_FOUND`, …), when GitHub gave one.
 */
export type GitHubTransportError = Error & { readonly status?: number; readonly graphqlType?: string; readonly rateLimited?: boolean };

function transportError(
  message: string,
  fields: { status?: number; graphqlType?: string; rateLimited?: boolean },
): GitHubTransportError {
  const err = new Error(message) as Error & { status?: number; graphqlType?: string; rateLimited?: boolean };
  if (fields.rateLimited) err.rateLimited = true;
  if (fields.status !== undefined) err.status = fields.status;
  if (fields.graphqlType !== undefined) err.graphqlType = fields.graphqlType;
  return err;
}

type GqlResponse = {
  data?: Record<string, unknown>;
  errors?: { type?: string; message?: string }[];
};

/**
 * A 401 és a 403 NEM ugyanaz, és a kettőt egy mondatba fogni MÉRHETŐ kárt okozott
 * a referencián (2026-09-10): három production build hasalt el „a token hiányzik,
 * lejárt, vagy nincs joga" üzenettel, mire kiderült, hogy a token ÉL — csak a
 * rate limit merült ki. A diagnózishoz szükséges jelek ezért itt MIND megmaradnak.
 */
function authErrorMessage(status: number, headers: Headers, body: string): string {
  const remaining = headers.get('x-ratelimit-remaining');
  const reset = headers.get('x-ratelimit-reset');
  const retryAfter = headers.get('retry-after');
  const jelek = [
    remaining !== null ? `x-ratelimit-remaining: ${remaining}` : null,
    reset !== null ? `x-ratelimit-reset: ${reset}` : null,
    retryAfter !== null ? `retry-after: ${retryAfter}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  const diagnozis =
    status === 401
      ? 'a token ROSSZ vagy LEJÁRT (a 401 magáról a hitelesítésről szól)'
      : remaining === '0'
        ? 'a RATE LIMIT merült ki — a token ÉL, csak várni kell'
        : 'a token ÉL, de NINCS JOGA ehhez a repóhoz (fine-grained PAT hatóköre)';

  return (
    `[content-store] GitHub HTTP ${status}: ${diagnozis}. ` +
    (jelek ? `Fejlécek: ${jelek}. ` : '') +
    `Válasz: ${body.slice(0, 300)}`
  );
}

/**
 * A TÁVOLI HÍVÁSOK SZÁMLÁLÓJA — `content-store-interface` 7.2.
 *
 * ## ⚠⚠ Miért kellett, ha a 4.2 selftest már méri ugyanezt
 *
 * A `l2-cache.test.ts` 4.2 tesztje SZÁMLÁLÓ tárral bizonyítja, hogy 50 olvasás = EGY
 * fej-olvasás + EGY dokumentum-olvasás. Az a SZERKEZETET méri, mockolt transporttal —
 * és pontosan ezért nem mond semmit a PRODUKCIÓS számról: ott más a fej TTL-je, más a
 * példány-élettartam, és a serverless hideg indítás nullázza a memóriát.
 *
 * ⚠ A valódi szám eddig CSAK a tokennel volt kiolvasható (`GET /rate_limit` delta), a
 * token viszont szándékosan nem kerül session-naplóba. Ez a számláló ezt oldja fel: a
 * hívások a SZERVER naplójába kerülnek, tokentől függetlenül olvashatóan.
 *
 * ## ⚠ Ami NEM változik
 *
 * A GitHub hibaszövege VÁLTOZATLAN marad — l. a fájl fejlécét: az `isStaleAnchorError()`
 * erre a szövegre illeszt. A számláló a `fetch` KÖRÉ kerül, a hibakezelésbe nem nyúl.
 *
 * ⚠ PÉLDÁNYONKÉNTI, és ez kimondva van: serverlessen N példány N számlálót jelent, a
 * hideg indítás nullázza. A napló-sor ezért a példány-azonosítót is viszi, különben két
 * példány sorai egy futásnak látszanának.
 */
let hivasSzamlalo = 0;
const PELDANY = Math.random().toString(36).slice(2, 8);

/** Selftestnek: a jelenlegi állás. ⚠ Nem nullázható kívülről — a napló a forrás. */
export function githubHivasSzam(): number {
  return hivasSzamlalo;
}

export function createGitHubTransport(config: GitHubTransportConfig): GitTransport {
  const token = config.token?.trim();
  const app = config.app;
  const szolgaltatas = config.tokenService;
  if ([token, app, szolgaltatas].filter(Boolean).length > 1) throw new GitHubAuthConflictError();
  if (!token && !app && !szolgaltatas) {
    // Fail-closed (D5): token nélkül minden hívás 401-et adna, és a hibát a
    // legrosszabb helyen — az első mentésnél — látnánk meg.
    throw new Error(
      '[content-store] a GitHub-transporthoz token kell: STUDIO_CONTENT_GITHUB_TOKEN (PAT), ' +
        'VAGY STUDIO_CONTENT_GITHUB_APP_ID + STUDIO_CONTENT_GITHUB_APP_KEY (App), ' +
        'VAGY STUDIO_CONTENT_TOKEN_SERVICE_URL + STUDIO_CONTENT_TOKEN_SECRET (token-szolgáltatás) — pontosan az egyik.',
    );
  }
  const nyersFetch = config.fetchFn ?? globalThis.fetch;

  // ⚠⚠ EGYETLEN SZŰK KERESZTMETSZET: a `graphql()` és a `rest()` is ezen megy át, tehát
  // a számláló nem maradhat le egy ágról. Ha valaha közvetlen `fetch` kerül a modulba,
  // a `check:content-store` ágának kell buktatnia — a számláló magától nem veszi észre.
  const doFetch: typeof nyersFetch = async (input, init) => {
    hivasSzamlalo += 1;
    const sajat = hivasSzamlalo;
    const kezdet = Date.now();
    const cel = typeof input === 'string' ? input : String(input);
    const fajta = cel.includes('/graphql') ? 'graphql' : 'rest';
    try {
      const res = await nyersFetch(input, init);
      console.info(
        `[content-store/github] hivas#${sajat} peldany=${PELDANY} fajta=${fajta} ` +
          `status=${res.status} ms=${Date.now() - kezdet}`,
      );
      return res;
    } catch (err) {
      // ⚠ A hiba TOVÁBBMEGY változatlanul; csak láthatóvá tesszük. Egy elnyelt hálózati
      // hiba itt pont azt rejtené el, amit a számláló mérni hivatott.
      console.warn(
        `[content-store/github] hivas#${sajat} peldany=${PELDANY} fajta=${fajta} ` +
          `HIBA ms=${Date.now() - kezdet}: ${(err as Error).message}`,
      );
      throw err;
    }
  };

  /*
   * A READ that GitHub answers with 502/503/504 is asked again, at most twice (0.5 s, then 1.5 s). Measured
   * 2026-11-29: a tenant's Vercel build failed three times in a row on „a GitHub GraphQL válasza nem JSON (HTTP 504)”
   * (GitHub's own error page, githubstatus „All Systems Operational”), every rebuild a coin toss. A write (a GraphQL
   * `mutation`) is never repeated here: it may have landed, and its stale-anchor answer must reach the store unchanged.
   * Every attempt goes through `doFetch`, so the call counter sees each one.
   */
  const sleep = config.sleepFn ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const fetchRead = async (input: string, init: RequestInit, read: boolean): Promise<Response> => {
    for (let attempt = 0; ; attempt += 1) {
      const res = await doFetch(input, init);
      if (!read || attempt >= READ_RETRY_DELAYS_MS.length || !READ_RETRY_STATUSES.has(res.status)) return res;
      await res.text().catch(() => '');
      await sleep(READ_RETRY_DELAYS_MS[attempt] as number);
    }
  };

  // A PAT állandó; az App-token a kulcsból vert, gyorsítótárazott, lejárat előtt frissített.
  // ⚠ A token-szolgáltatás hívása NEM GitHub-hívás: a nyers fetch-en megy, a számláló kívül marad.
  const appToken = app
    ? createAppTokenSource(app, doFetch, config.now ?? Date.now)
    : szolgaltatas
      ? createTokenSzolgaltatasForras(szolgaltatas, nyersFetch, config.now ?? Date.now)
      : null;
  const headers = async () => ({
    authorization: `bearer ${appToken ? await appToken.get() : token}`,
    'content-type': 'application/json',
    accept: 'application/vnd.github+json',
  });

  return {
    async graphql(query, variables) {
      const res = await fetchRead(
        GRAPHQL_ENDPOINT,
        { method: 'POST', headers: await headers(), body: JSON.stringify({ query, variables }) },
        // fail closed: the word anywhere (after a comment, a fragment, a named query) makes it a write
        !/\bmutation\b/.test(query),
      );
      const text = await res.text();

      // A visszavont App-token ne ragadjon a gyorsítótárban a lejáratáig.
      if (res.status === 401) appToken?.invalidate();
      if (res.status === 401 || res.status === 403) {
        throw transportError(authErrorMessage(res.status, res.headers, text), {
          status: res.status,
          rateLimited: res.headers.get('x-ratelimit-remaining') === '0',
        });
      }

      let json: GqlResponse;
      try {
        json = JSON.parse(text) as GqlResponse;
      } catch {
        throw transportError(
          `[content-store] a GitHub GraphQL válasza nem JSON (HTTP ${res.status}): ${text.slice(0, 300)}`,
          { status: res.ok ? undefined : res.status },
        );
      }

      if (json.errors && json.errors.length > 0) {
        // ⚠ A GitHub SZÖVEGE VÁLTOZATLANUL — l. a fájl fejlécét: az elavult horgony
        // felismerése ezen a szövegen áll.
        const graphqlType = typeof json.errors[0]?.type === 'string' ? json.errors[0].type : undefined;
        throw transportError(json.errors.map((e) => e.message ?? e.type ?? 'ismeretlen hiba').join(' · '), {
          status: res.ok ? undefined : res.status,
          graphqlType,
        });
      }
      if (!res.ok) {
        throw transportError(`[content-store] GitHub GraphQL HTTP ${res.status}: ${text.slice(0, 300)}`, { status: res.status });
      }
      // ⚠ A `data` KICSOMAGOLVA — a `store-git.ts` közvetlenül a mezőkre indexel.
      return json.data ?? {};
    },

    async rest(path) {
      const res = await fetchRead(`${REST_ENDPOINT}${path}`, { method: 'GET', headers: await headers() }, true);
      const text = await res.text();

      if (res.status === 401) appToken?.invalidate();
      if (res.status === 401 || res.status === 403) {
        throw transportError(authErrorMessage(res.status, res.headers, text), {
          status: res.status,
          rateLimited: res.headers.get('x-ratelimit-remaining') === '0',
        });
      }
      if (!res.ok) {
        throw transportError(`[content-store] GitHub REST HTTP ${res.status} (${path}): ${text.slice(0, 300)}`, { status: res.status });
      }
      try {
        return JSON.parse(text) as unknown;
      } catch {
        throw new Error(`[content-store] a GitHub REST válasza nem JSON (${path}): ${text.slice(0, 300)}`);
      }
    },
  };
}

/* ════════════════════════════════════════════════════════════════════════════
 * A TARTALOM-APP TOKENJE — `hosted-tenants` 6.3b (D18)
 * ════════════════════════════════════════════════════════════════════════════
 * Menet: RS256-tal aláírt App-JWT → a tár-repó telepítése
 * (`GET /repos/{tulajdonos}/{repo}/installation`) → telepítési token
 * (`POST /app/installations/{id}/access_tokens`), a `repositories` paraméterrel a SAJÁT
 * tár-repóra SZŰKÍTVE, `contents: write` + `metadata: read` joggal.
 *
 * ⚠⚠ A SZŰKÍTÉS A LÉNYEG. A telepítés a tartalom-szervezet MINDEN tár-repójára szól („All
 * repositories"); szűkítés nélkül a token az összes bérlő tárát írná. A kulcs kiszivárgását ez
 * nem védi ki (a kulccsal szűkítetlen token is verhető), a FUTÓ Studio tokenjét viszont igen.
 *
 * A token 1 órás. A transport (a `server.ts` memoizálása miatt: a folyamat) gyorsítótárazza, és
 * ha 5 percnél kevesebb van hátra, újat ver; az egyidejű hívók EGY folyamatban lévő frissítésen
 * osztoznak. A hívások a `doFetch`-en mennek át, tehát a számláló ezeket is látja.
 */

/** Ennyivel a lejárat előtt már új token kell — egy hosszú mentés se fusson lejárt tokennel. */
export const APP_TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000;
/** A JWT élettartama; a GitHub legfeljebb 10 percet fogad el. */
const APP_JWT_TTL_S = 9 * 60;
/** Az `iat` visszadátumozása: a GitHub órájával való csúszás ne tegye „jövőbelivé" a JWT-t. */
const APP_JWT_BACKDATE_S = 60;

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');

/**
 * Az egysoros env-felületen tárolt PEM sokszor `\n`-escape-elt. Ha a kulcsban nincs valódi
 * sortörés, az escape-eket visszaalakítjuk; különben érintetlen.
 */
function pemNormalizal(kulcs: string): string {
  const k = kulcs.trim();
  return k.includes('\n') ? k : k.replace(/\\n/g, '\n');
}

/** RS256 App-JWT: `iss` = App-azonosító, `iat` visszadátumozva, `exp` ≤ 10 perc. */
export function createAppJwt(appId: string, privateKey: string, nowMs: number): string {
  const most = Math.floor(nowMs / 1000);
  const fej = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const torzs = b64url(JSON.stringify({ iat: most - APP_JWT_BACKDATE_S, exp: most + APP_JWT_TTL_S, iss: appId }));
  const alairas = sign('RSA-SHA256', Buffer.from(`${fej}.${torzs}`), pemNormalizal(privateKey));
  return `${fej}.${torzs}.${b64url(alairas)}`;
}

type AppTokenSource = { get(): Promise<string>; invalidate(): void };

function createAppTokenSource(app: GitHubAppConfig, doFetch: typeof fetch, now: () => number): AppTokenSource {
  const appId = app.appId?.trim();
  const privateKey = app.privateKey?.trim();
  const [tulajdonos, repoNev, ...tobb] = (app.repo ?? '').trim().split('/');
  if (!appId || !privateKey) {
    throw new Error('[content-store] az App-úthoz STUDIO_CONTENT_GITHUB_APP_ID ÉS STUDIO_CONTENT_GITHUB_APP_KEY is kell.');
  }
  if (!tulajdonos || !repoNev || tobb.length > 0) {
    throw new Error(
      `[content-store] az App-út a tár-repóra szűkít, ehhez \`tulajdonos/repo\` kell (STUDIO_CONTENT_REPO), ez: ${JSON.stringify(app.repo)}.`,
    );
  }

  let gyorsitott: { token: string; lejar: number } | null = null;
  let folyamatban: Promise<string> | null = null;
  let telepites: number | null = null;

  const appHivas = async (ut: string, init: RequestInit, mit: string): Promise<unknown> => {
    const res = await doFetch(`${REST_ENDPOINT}${ut}`, {
      ...init,
      headers: {
        authorization: `Bearer ${createAppJwt(appId, privateKey, now())}`,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
      },
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`[content-store] GitHub App: ${mit} HTTP ${res.status} (${tulajdonos}/${repoNev}): ${text.slice(0, 300)}`);
    }
    return JSON.parse(text) as unknown;
  };

  const ver = async (): Promise<string> => {
    if (telepites === null) {
      const t = (await appHivas(`/repos/${tulajdonos}/${repoNev}/installation`, { method: 'GET' }, 'a telepítés keresése')) as {
        id?: unknown;
      };
      if (typeof t.id !== 'number') throw new Error('[content-store] GitHub App: a telepítés-válaszban nincs `id`.');
      telepites = t.id;
    }
    const v = (await appHivas(
      `/app/installations/${telepites}/access_tokens`,
      {
        method: 'POST',
        body: JSON.stringify({
          // ⚠⚠ A SZŰKÍTÉS: CSAK a saját tár-repó — l. a szakasz fejlécét.
          repositories: [repoNev],
          permissions: { contents: 'write', metadata: 'read' },
        }),
      },
      'a token kérése',
    )) as { token?: string; expires_at?: string };
    const lejar = Date.parse(v.expires_at ?? '');
    if (!v.token || Number.isNaN(lejar)) {
      throw new Error('[content-store] GitHub App: a token-válaszból hiányzik a `token` vagy az `expires_at`.');
    }
    gyorsitott = { token: v.token, lejar };
    console.info(`[content-store/github] App-token vert telepites=${telepites} repo=${tulajdonos}/${repoNev} lejar=${v.expires_at}`);
    return v.token;
  };

  return {
    async get() {
      if (gyorsitott && gyorsitott.lejar - now() > APP_TOKEN_REFRESH_MARGIN_MS) return gyorsitott.token;
      // Egy frissítés egyszerre: aki közben jön, ugyanarra a Promise-ra vár.
      folyamatban ??= ver().finally(() => {
        folyamatban = null;
      });
      return folyamatban;
    },
    invalidate() {
      gyorsitott = null;
    },
  };
}
