import { test } from 'node:test';
import assert from 'node:assert/strict';

import { generateKeyPairSync, verify } from 'node:crypto';

import {
  APP_TOKEN_REFRESH_MARGIN_MS,
  BUILD_RATE_LIMIT_POLICY,
  GitHubAuthConflictError,
  MAX_CONCURRENT_GITHUB_REQUESTS,
  RUNTIME_RATE_LIMIT_POLICY,
  SECONDARY_LIMIT_DEFAULT_WAIT_MS,
  createAppJwt,
  createGitHubTransport,
  githubHivasSzam,
  rateLimitKind,
  rateLimitWaitMs,
} from './transport-github.ts';
import { isStaleAnchorError } from './store-git.ts';
import { isTokenRejection } from './token-state.ts';

// SELFTEST — `content-store-interface` 7.2.
//
// A tárgy: a TÁVOLI hívások számlálója, és az, hogy a számlálás NEM nyúlt bele a
// hibaszövegbe. A 4.2 selftest (`l2-cache.test.ts`) a cache SZERKEZETÉT méri mockolt
// tárral; ez itt a másik fél — hogy a produkcióban is MEGSZÁMOLHATÓ legyen, ami ott
// történik, a token ismerete nélkül.

function valasz(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

test('⚠ minden GraphQL-hívás EGYET számol — se többet, se kevesebbet', async () => {
  const elotte = githubHivasSzam();
  const t = createGitHubTransport({
    token: 'x',
    fetchFn: async () => valasz({ data: { ok: true } }),
  } as Parameters<typeof createGitHubTransport>[0]);

  await t.graphql('query{ok}', {});
  await t.graphql('query{ok}', {});

  assert.equal(githubHivasSzam() - elotte, 2, 'két hívás ⇒ kettő');
});

test('⚠ a REST-ág is ugyanazon a szűk keresztmetszeten megy át', async () => {
  const elotte = githubHivasSzam();
  const t = createGitHubTransport({
    token: 'x',
    fetchFn: async () => valasz({ ok: true }),
  } as Parameters<typeof createGitHubTransport>[0]);

  await t.rest('/repos/a/b');

  // ⚠⚠ Ez az állítás akkor bukik, ha valaki a `rest()`-et közvetlen `fetch`-re cseréli:
  // a számláló akkor NÉMÁN alulmérne, és a 7.2 szám hazudna.
  assert.equal(githubHivasSzam() - elotte, 1, 'a REST-hívás nem került a számlálóba');
});

test('⚠⚠ a GitHub HIBASZÖVEGE VÁLTOZATLAN marad — az elavult horgony ezen áll', async () => {
  // A fájl fejléce kimondja: az `isStaleAnchorError()` SZÖVEGRE illeszt, mert a GraphQL
  // nem ad gépi hibakódot. Ha a számláló becsomagolná vagy átfogalmazná a hibát, a
  // TECHNIKAI konfliktus ÉRDEMInek látszana, és a szerkesztő ütközés-hibát kapna ott,
  // ahol az újrapróbálás némán megoldotta volna.
  const t = createGitHubTransport({
    token: 'x',
    fetchFn: async () => valasz({ errors: [{ message: 'Expected head oid abc, got def' }] }),
  } as Parameters<typeof createGitHubTransport>[0]);

  const err = await t.graphql('mutation{}', {}).then(
    () => null,
    (e: unknown) => e,
  );
  assert.ok(err !== null, 'a hibának DOBNIA kell');
  assert.match((err as Error).message, /Expected head oid/, 'a GitHub szövege elveszett');
  assert.equal(isStaleAnchorError(err), true, '⚠⚠ az elavult horgony felismerése ELROMLOTT');
});

test('studio-self-host-setup D3: the thrown error carries status and graphqlType, its message unchanged', async () => {
  const catchOf = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e as Error & { status?: number; graphqlType?: string });
  const stale = 'Expected branch to point to "abc" but it did not. Pull and try again.';
  const forbidden = 'Resource not accessible by personal access token';

  // A GraphQL refusal at HTTP 200: the first error's type, no status; the message is GitHub's, joined as before.
  const gql = createGitHubTransport({
    token: 'x',
    fetchFn: async () => valasz({ errors: [{ type: 'FORBIDDEN', message: forbidden }, { type: 'NOT_FOUND', message: stale }] }),
  } as Parameters<typeof createGitHubTransport>[0]);
  const e1 = await catchOf(gql.graphql('mutation{}', {}));
  assert.equal(e1?.message, `${forbidden} · ${stale}`);
  assert.equal(e1?.graphqlType, 'FORBIDDEN');
  assert.equal(e1?.status, undefined);
  assert.equal(isStaleAnchorError(e1), true, 'a real stale head still matches');

  // An error with no type: no graphqlType, and the stale head still recognised by its text.
  const untyped = createGitHubTransport({ token: 'x', fetchFn: async () => valasz({ errors: [{ message: stale }] }) } as Parameters<
    typeof createGitHubTransport
  >[0]);
  const e2 = await catchOf(untyped.graphql('mutation{}', {}));
  assert.equal(e2?.message, stale);
  assert.equal('graphqlType' in (e2 ?? {}), false);
  assert.equal(isStaleAnchorError(e2), true);

  // HTTP failures: 401, 403 and any other status, on both paths, each message as before.
  for (const status of [401, 403, 500]) {
    const t = createGitHubTransport({
      token: 'x',
      fetchFn: async () => valasz({ message: 'Bad credentials' }, status),
    } as Parameters<typeof createGitHubTransport>[0]);
    const g = await catchOf(t.graphql('query{x}', {}));
    const r = await catchOf(t.rest('/repos/a/b'));
    assert.equal(g?.status, status);
    assert.equal(r?.status, status);
    assert.equal(g?.graphqlType, undefined);
    assert.match(g!.message, new RegExp(`^\\[content-store\\] GitHub (GraphQL )?HTTP ${status}`));
    assert.match(r!.message, new RegExp(`^\\[content-store\\] GitHub (REST )?HTTP ${status}`));
  }
});

test('⚠ a hálózati hiba is TOVÁBBMEGY, és közben SZÁMOLÓDIK', async () => {
  // Egy elnyelt hálózati hiba pont azt rejtené el, amit a számláló mérni hivatott.
  const elotte = githubHivasSzam();
  const t = createGitHubTransport({
    token: 'x',
    fetchFn: async () => {
      throw new Error('ECONNRESET');
    },
  } as Parameters<typeof createGitHubTransport>[0]);

  const err = await t.rest('/x').then(
    () => null,
    (e: unknown) => e,
  );
  assert.match((err as Error).message, /ECONNRESET/, 'a hálózati hiba elveszett');
  assert.equal(githubHivasSzam() - elotte, 1, 'a bukott hívás is HÍVÁS — enélkül alulmérnénk');
});

test('token nélkül a transport DOB — fail-closed (D5), és nem számol', () => {
  const elotte = githubHivasSzam();
  assert.throws(
    () => createGitHubTransport({ token: '  ' } as Parameters<typeof createGitHubTransport>[0]),
    /token kell/,
  );
  assert.equal(githubHivasSzam(), elotte, 'létre sem jött transport nem hívhatott');
});

/* ════════════════════════════════════════════════════════════════════════════
 * 6.3b — A TARTALOM-APP ÚTJA (`hosted-tenants` D18)
 * ════════════════════════════════════════════════════════════════════════════
 * A `scripts/mutacio`-szerű bizonyítás a tesztnév `TA-xx` előtagjára illeszt.
 */

const { privateKey: KULCS, publicKey: NYILVANOS } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const APP = { appId: '424242', privateKey: KULCS, repo: 'minta-szervezet/minta-ceg-tartalom', scope: 'write' as const };
const T0 = Date.parse('2026-10-04T12:00:00Z');
const ORA = 60 * 60 * 1000;

type Hivas = { url: string; method: string; auth: string; body: unknown };

/** Hamis GitHub: telepítés-keresés, token-verés (sorszámozott tokenekkel), és minden más 200. */
function hamisGithub(ora: { most: number }, opciok: { kesleltet?: () => Promise<void> } = {}) {
  const hivasok: Hivas[] = [];
  let n = 0;
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const h = (init?.headers ?? {}) as Record<string, string>;
    const hivas = { url, method: init?.method ?? 'GET', auth: h.authorization, body: init?.body ? JSON.parse(String(init.body)) : null };
    hivasok.push(hivas);
    if (url.endsWith('/repos/minta-szervezet/minta-ceg-tartalom/installation')) return valasz({ id: 777 });
    if (url.endsWith('/app/installations/777/access_tokens')) {
      await opciok.kesleltet?.();
      n += 1;
      return valasz({ token: `ghs_${n}`, expires_at: new Date(ora.most + ORA).toISOString() }, 201);
    }
    return valasz({ data: { ok: true } });
  }) as typeof fetch;
  return { hivasok, fetchFn, vertek: () => n };
}

const tokenHivasok = (hivasok: Hivas[]) => hivasok.filter((h) => h.url.endsWith('/access_tokens'));
const adatHivasok = (hivasok: Hivas[]) => hivasok.filter((h) => h.url.endsWith('/graphql'));

test('TA-01 a JWT alakja: RS256, iss = App-azonosító, iat visszadátumozva, exp ≤ 10 perc, érvényes aláírás', () => {
  const jwt = createAppJwt('424242', KULCS, T0);
  const [fej, torzs, alairas] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(fej, 'base64url').toString()), { alg: 'RS256', typ: 'JWT' });
  const c = JSON.parse(Buffer.from(torzs, 'base64url').toString()) as { iat: number; exp: number; iss: string };
  const most = T0 / 1000;
  assert.equal(c.iss, '424242');
  assert.ok(c.iat < most, 'az iat nincs visszadátumozva — óracsúszásnál a GitHub elutasítja');
  assert.ok(most - c.iat <= 120, 'az iat túl régi');
  assert.ok(c.exp > most && c.exp - c.iat <= 600, 'az exp a GitHub 10 perces korlátján túl van');
  assert.ok(
    verify('RSA-SHA256', Buffer.from(`${fej}.${torzs}`), NYILVANOS, Buffer.from(alairas, 'base64url')),
    'az aláírás nem ellenőrizhető a nyilvános kulccsal',
  );
  // az egysoros, `\n`-escape-elt PEM ugyanazt az aláírást adja
  assert.equal(createAppJwt('424242', KULCS.replace(/\n/g, '\\n'), T0), jwt);
});

test('TA-02 a telepítés a SAJÁT tár-repóhoz keresődik, App-JWT-vel', async () => {
  const ora = { most: T0 };
  const g = hamisGithub(ora);
  const t = createGitHubTransport({ app: APP, fetchFn: g.fetchFn, now: () => ora.most });
  await t.graphql('query{ok}', {});
  const [keres] = g.hivasok;
  assert.equal(keres.url, 'https://api.github.com/repos/minta-szervezet/minta-ceg-tartalom/installation');
  assert.equal(keres.method, 'GET');
  assert.match(keres.auth, /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
});

test('TA-03 a token-kérés a saját tár-repóra SZŰKÍT, contents:write + metadata:read joggal', async () => {
  const ora = { most: T0 };
  const g = hamisGithub(ora);
  const t = createGitHubTransport({ app: APP, fetchFn: g.fetchFn, now: () => ora.most });
  await t.graphql('query{ok}', {});
  const [k] = tokenHivasok(g.hivasok);
  assert.equal(k.method, 'POST');
  assert.equal(k.url, 'https://api.github.com/app/installations/777/access_tokens');
  // ⚠⚠ szűkítés nélkül a token a tartalom-szervezet MINDEN tár-repóját írná
  assert.deepEqual(k.body, {
    repositories: ['minta-ceg-tartalom'],
    permissions: { contents: 'write', metadata: 'read' },
  });
  // és az adat-hívás a vert tokennel megy
  assert.equal(adatHivasok(g.hivasok)[0].auth, 'bearer ghs_1');
});

test('TA-04 a token gyorsítótárazott, és 5 percnél kevesebb hátralévő időnél ÚJ verődik', async () => {
  const ora = { most: T0 };
  const g = hamisGithub(ora);
  const t = createGitHubTransport({ app: APP, fetchFn: g.fetchFn, now: () => ora.most });

  await t.graphql('query{ok}', {});
  ora.most = T0 + 30 * 60 * 1000; // 30 perc múlva: még 30 perc van hátra
  await t.rest('/x');
  assert.equal(g.vertek(), 1, 'érvényes token mellett újat vert — a gyorsítótár nem él');

  ora.most = T0 + ORA - APP_TOKEN_REFRESH_MARGIN_MS + 1000; // 4 perc 59 mp van hátra
  await t.graphql('query{ok}', {});
  assert.equal(g.vertek(), 2, 'a lejárat előtti 5 percben nem frissített — lejárt tokennel futhatna');
  assert.equal(adatHivasok(g.hivasok).at(-1)!.auth, 'bearer ghs_2');
  // a telepítés-keresés egyszer fut: az azonosító folyamatonként állandó
  assert.equal(g.hivasok.filter((h) => h.url.endsWith('/installation')).length, 1);
});

test('TA-05 az egyidejű hívók EGY folyamatban lévő frissítésen osztoznak', async () => {
  const ora = { most: T0 };
  let elenged!: () => void;
  const kapu = new Promise<void>((r) => (elenged = r));
  const g = hamisGithub(ora, { kesleltet: () => kapu });
  const t = createGitHubTransport({ app: APP, fetchFn: g.fetchFn, now: () => ora.most });

  const futnak = Promise.all([t.graphql('query{a}', {}), t.rest('/b'), t.graphql('query{c}', {})]);
  await new Promise((r) => setTimeout(r, 10));
  elenged();
  await futnak;
  assert.equal(g.vertek(), 1, 'három egyidejű hívó három tokent vert');
  assert.equal(tokenHivasok(g.hivasok).length, 1);
});

test('TA-06 a bukott verés nem ragad: a következő hívás újra próbál', async () => {
  const ora = { most: T0 };
  let elso = true;
  const g = hamisGithub(ora);
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/access_tokens') && elso) {
      elso = false;
      return new Response('{"message":"Bad credentials"}', { status: 401 });
    }
    return g.fetchFn(input, init);
  }) as typeof fetch;
  const t = createGitHubTransport({ app: APP, fetchFn, now: () => ora.most });
  await assert.rejects(t.graphql('query{ok}', {}), /GitHub App: a token kérése HTTP 401/);
  await t.graphql('query{ok}', {});
  assert.equal(g.vertek(), 1);
});

test('TA-07 PAT ÉS App egyszerre: KIZÁRÓ — névvel dob, nem választ csendben', () => {
  assert.throws(() => createGitHubTransport({ token: 'ghp_x', app: APP }), (e: unknown) => {
    assert.ok(e instanceof GitHubAuthConflictError);
    assert.match((e as Error).message, /STUDIO_CONTENT_GITHUB_TOKEN.*STUDIO_CONTENT_GITHUB_APP_ID/);
    return true;
  });
});

test('TA-08 sem PAT, sem App: a hiba MINDKÉT utat megnevezi', () => {
  assert.throws(() => createGitHubTransport({}), /token kell.*STUDIO_CONTENT_GITHUB_TOKEN.*STUDIO_CONTENT_GITHUB_APP_ID \+ STUDIO_CONTENT_GITHUB_APP_KEY/);
});

test('TA-09 a PAT-út VÁLTOZATLAN: a PAT megy a fejlécben, App-hívás nincs', async () => {
  const hivasok: Hivas[] = [];
  const t = createGitHubTransport({
    token: 'ghp_valtozatlan',
    fetchFn: (async (input: RequestInfo | URL, init?: RequestInit) => {
      hivasok.push({ url: String(input), method: init?.method ?? 'GET', auth: (init?.headers as Record<string, string>).authorization, body: null });
      return valasz({ data: { ok: true } });
    }) as typeof fetch,
  });
  await t.graphql('query{ok}', {});
  await t.rest('/repos/a/b');
  assert.deepEqual(
    hivasok.map((h) => [h.url, h.auth]),
    [
      ['https://api.github.com/graphql', 'bearer ghp_valtozatlan'],
      ['https://api.github.com/repos/a/b', 'bearer ghp_valtozatlan'],
    ],
  );
});

test('TA-10 az App-út `tulajdonos/repo` nélkül nem épül meg (a szűkítés célja hiányozna)', () => {
  assert.throws(() => createGitHubTransport({ app: { ...APP, repo: 'csak-nev' } }), /tulajdonos\/repo/);
});

// selfhost-github-app-setup D7: the App token's scope is required, checked after the conflict and the repo shape.
test('TA-11 the App path refuses a missing or other scope at run time, after the repo-shape check', () => {
  const { scope: _s, ...noScope } = APP;
  assert.throws(() => createGitHubTransport({ app: noScope as never }), /token scope, "read" \(public site\) or "write"/);
  assert.throws(() => createGitHubTransport({ app: { ...APP, scope: 'admin' as never } }), /token scope/);
  // the repo-shape refusal still comes first
  assert.throws(() => createGitHubTransport({ app: { ...noScope, repo: 'csak-nev' } as never }), /tulajdonos\/repo/);
});

test('TA-12 a read-scoped App asks GitHub for contents: read, narrowed to its repo', async () => {
  const ora = { most: T0 };
  const g = hamisGithub(ora);
  const t = createGitHubTransport({ app: { ...APP, scope: 'read' }, fetchFn: g.fetchFn, now: () => ora.most });
  await t.graphql('query{ok}', {});
  assert.deepEqual(tokenHivasok(g.hivasok)[0].body, { repositories: ['minta-ceg-tartalom'], permissions: { contents: 'read', metadata: 'read' } });
});

test('TA-13 an App GitHub refuses (401/403/404) carries status and appRejected; a 404 drops the cached installation', async () => {
  let installs = 0;
  let mintStatus = 201;
  const fetchFn = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/installation')) {
      installs += 1;
      return valasz({ id: 777 });
    }
    if (url.endsWith('/access_tokens')) {
      return mintStatus === 201 ? valasz({ token: 'ghs_x', expires_at: new Date(T0 + ORA).toISOString() }, 201) : valasz({ message: 'Not Found' }, mintStatus);
    }
    return valasz({ data: { ok: true } });
  }) as typeof fetch;
  for (const status of [401, 403, 404]) {
    mintStatus = status;
    const t = createGitHubTransport({ app: APP, fetchFn, now: () => T0 });
    await assert.rejects(t.graphql('query{ok}', {}), (e: { status?: number; appRejected?: boolean }) => e.status === status && e.appRejected === true && isTokenRejection(e));
  }
  // a 404 on the mint drops the cached installation id: the next call looks it up again
  installs = 0;
  mintStatus = 404;
  const t = createGitHubTransport({ app: APP, fetchFn, now: () => T0 });
  await assert.rejects(t.graphql('query{ok}', {}));
  mintStatus = 201;
  await t.graphql('query{ok}', {});
  assert.equal(installs, 2);
});

test('TA-13b an uninstalled App: the installation lookup answers 404, which is appRejected and a rejection', async () => {
  const fetchFn = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/installation')) return valasz({ message: 'Not Found' }, 404);
    return valasz({ data: { ok: true } });
  }) as typeof fetch;
  const t = createGitHubTransport({ app: APP, fetchFn, now: () => T0 });
  await assert.rejects(t.graphql('query{ok}', {}), (e: { status?: number; appRejected?: boolean }) => e.status === 404 && e.appRejected === true && isTokenRejection(e));
});

test('TA-14 a rate-limited App call never carries appRejected', async () => {
  const fetchFn = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/installation')) {
      return new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(T0 / 1000) + 3600) },
      });
    }
    return valasz({ data: { ok: true } });
  }) as typeof fetch;
  const t = createGitHubTransport({ app: APP, fetchFn, now: () => T0, sleepFn: async () => {} });
  await assert.rejects(t.graphql('query{ok}', {}), (e: { rateLimited?: boolean; appRejected?: boolean }) => e.rateLimited === true && e.appRejected !== true && !isTokenRejection(e));
});

// A tenant's Vercel build failed three times on GitHub's 504 page for a read: reads are asked again, writes never.
const kapu = (status: number) => new Response('<!DOCTYPE html><title>Unicorn!</title>', { status });
test('GH-READ-RETRY: a read answered 504 is asked again and recovers; each attempt is counted', async () => {
  const valaszok = [kapu(504), kapu(502), valasz({ data: { ok: 1 } })];
  const varasok: number[] = [];
  const elotte = githubHivasSzam();
  const t = createGitHubTransport({ token: 'x', fetchFn: async () => valaszok.shift() as Response, sleepFn: async (ms: number) => { varasok.push(ms); } });
  assert.deepEqual(await t.graphql('query{ok}', {}), { ok: 1 });
  assert.equal(githubHivasSzam() - elotte, 3);
  assert.deepEqual(varasok, [500, 1500]);
  const rest = [kapu(503), valasz({ sha: 'a' })];
  const t2 = createGitHubTransport({ token: 'x', fetchFn: async () => rest.shift() as Response, sleepFn: async () => {} });
  assert.deepEqual(await t2.rest('/repos/o/r'), { sha: 'a' });
});

test('GH-READ-RETRY: a third 504 surfaces with its status and GitHub text; a 500 or 404 is not retried', async () => {
  let n = 0;
  const t = createGitHubTransport({ token: 'x', fetchFn: async () => { n += 1; return kapu(504); }, sleepFn: async () => {} });
  await assert.rejects(t.graphql('query{ok}', {}), (e: Error & { status?: number }) => e.status === 504 && /Unicorn/.test(e.message));
  assert.equal(n, 3);
  for (const s of [500, 404]) {
    let m = 0;
    const t3 = createGitHubTransport({ token: 'x', fetchFn: async () => { m += 1; return kapu(s); }, sleepFn: async () => {} });
    await assert.rejects(t3.graphql('query{ok}', {}));
    assert.equal(m, 1, `HTTP ${s} retried`);
  }
});

test('GH-READ-RETRY: a mutation answered 504 is never sent twice (it may have landed)', async () => {
  let n = 0;
  const t = createGitHubTransport({ token: 'x', fetchFn: async () => { n += 1; return kapu(504); }, sleepFn: async () => {} });
  await assert.rejects(t.graphql('  mutation($i:CreateCommitOnBranchInput!){createCommitOnBranch(input:$i){commit{oid}}}', {}));
  assert.equal(n, 1);
  // a comment, a fragment or a named query before the mutation does not hide it (review of 6c319ae8)
  for (const q of ['# write\nmutation{x}', 'fragment F on Commit{oid}\nmutation{x{...F}}', 'query Q{a} mutation M{x}']) {
    n = 0;
    await assert.rejects(t.graphql(q, {}));
    assert.equal(n, 1, q);
  }
});

/* ── content-store-rate-limit: a rate limit is not a scope refusal; reads wait it out ─────────────────────────────── */

const SECONDARY_BODY = {
  documentation_url: 'https://docs.github.com/rest/overview/rate-limits-for-the-rest-api#about-secondary-rate-limits',
  message: 'You have exceeded a secondary rate limit. Please wait a few minutes before you try again.',
};
function limited(status: number, headers: Record<string, string>, body: unknown = SECONDARY_BODY): Response {
  return new Response(JSON.stringify(body), { status, headers });
}
const READ_QUERY = 'query { viewer { login } }';

test('RL-01 a secondary-limit 403 on a read is waited out (retry-after honoured) and recovers', async () => {
  const waits: number[] = [];
  let n = 0;
  const t = createGitHubTransport({
    token: 'x',
    sleepFn: async (ms) => void waits.push(ms),
    now: () => 0,
    fetchFn: async () => (++n === 1 ? limited(403, { 'retry-after': '2' }) : valasz({ data: { ok: true } })),
  });
  assert.deepEqual(await t.graphql(READ_QUERY, {}), { ok: true });
  assert.equal(n, 2);
  assert.ok(waits.includes(2000), `waited ${JSON.stringify(waits)}`);
});

test('RL-02 a secondary limit that persists fails with the rate-limit message, never the scope sentence', async () => {
  let n = 0;
  const t = createGitHubTransport({
    token: 'x',
    sleepFn: async () => {},
    fetchFn: async () => {
      n += 1;
      return limited(403, { 'retry-after': '1' });
    },
  });
  await assert.rejects(t.graphql(READ_QUERY, {}), (err: Error & { status?: number; rateLimited?: boolean }) => {
    assert.match(err.message, /secondary rate limit — the token is valid/);
    assert.match(err.message, /Way out:/);
    assert.doesNotMatch(err.message, /NINCS JOGA/);
    assert.equal(err.status, 403);
    assert.equal(err.rateLimited, true);
    return true;
  });
  assert.equal(n, 1 + RUNTIME_RATE_LIMIT_POLICY.maxRetries);
});

test('RL-03 a 403 with no rate-limit signal is still the scope refusal, asked once', async () => {
  let n = 0;
  const t = createGitHubTransport({
    token: 'x',
    sleepFn: async () => {},
    fetchFn: async () => {
      n += 1;
      return limited(403, { 'x-ratelimit-remaining': '4321' }, { message: 'Resource not accessible by personal access token' });
    },
  });
  await assert.rejects(t.rest('/repos/o/r'), (err: Error & { status?: number; rateLimited?: boolean }) => {
    assert.match(err.message, /NINCS JOGA/);
    assert.equal(err.status, 403);
    assert.equal(err.rateLimited, undefined);
    return true;
  });
  assert.equal(n, 1);
});

test('RL-04 a primary limit whose reset is past the wait budget fails at once as a primary rate limit', async () => {
  let n = 0;
  const t = createGitHubTransport({
    token: 'x',
    now: () => 1_000_000,
    sleepFn: async () => {},
    rateLimit: BUILD_RATE_LIMIT_POLICY,
    fetchFn: async () => {
      n += 1;
      return limited(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(1_000 + 3600) }, { message: 'API rate limit exceeded for installation.' });
    },
  });
  await assert.rejects(t.rest('/repos/o/r'), (err: Error & { rateLimited?: boolean }) => {
    assert.match(err.message, /primary rate limit/);
    assert.equal(err.rateLimited, true);
    return true;
  });
  assert.equal(n, 1);
});

test('RL-05 a GraphQL RATE_LIMITED error (HTTP 200) is a rate limit, flagged, with its type', async () => {
  const t = createGitHubTransport({
    token: 'x',
    sleepFn: async () => {},
    fetchFn: async () => valasz({ errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded' }] }),
  });
  await assert.rejects(t.graphql(READ_QUERY, {}), (err: Error & { rateLimited?: boolean; graphqlType?: string; status?: number }) => {
    assert.match(err.message, /primary rate limit/);
    assert.equal(err.rateLimited, true);
    assert.equal(err.graphqlType, 'RATE_LIMITED');
    assert.equal(err.status, undefined);
    return true;
  });
});

test('RL-06 a mutation answered with a rate limit is never sent twice, and still names the limit', async () => {
  let n = 0;
  const t = createGitHubTransport({
    token: 'x',
    sleepFn: async () => {},
    fetchFn: async () => {
      n += 1;
      return limited(403, { 'retry-after': '1' });
    },
  });
  await assert.rejects(t.graphql('mutation { createCommitOnBranch { clientMutationId } }', {}), /secondary rate limit — the token is valid/);
  assert.equal(n, 1);
});

test('RL-07 a 429, and a secondary limit with no retry-after past the runtime budget, are not waited at run time', async () => {
  let n = 0;
  const waits: number[] = [];
  const t = createGitHubTransport({
    token: 'x',
    now: () => 0,
    sleepFn: async (ms) => void waits.push(ms),
    fetchFn: async () => {
      n += 1;
      return limited(429, {});
    },
  });
  await assert.rejects(t.rest('/repos/o/r'), /secondary rate limit — the token is valid/);
  // the documented one-minute minimum exceeds RUNTIME_RATE_LIMIT_POLICY.maxWaitMs: no retry
  assert.equal(n, 1);
  assert.equal(waits.filter((w) => w >= SECONDARY_LIMIT_DEFAULT_WAIT_MS).length, 0);
});

test('RL-08 the build policy waits the documented minute for a secondary limit with no retry-after', async () => {
  const waits: number[] = [];
  let n = 0;
  const t = createGitHubTransport({
    token: 'x',
    now: () => 0,
    rateLimit: BUILD_RATE_LIMIT_POLICY,
    sleepFn: async (ms) => void waits.push(ms),
    fetchFn: async () => (++n === 1 ? limited(403, {}) : valasz({ data: { ok: true } })),
  });
  assert.deepEqual(await t.graphql(READ_QUERY, {}), { ok: true });
  assert.ok(waits.includes(SECONDARY_LIMIT_DEFAULT_WAIT_MS), `waited ${JSON.stringify(waits)}`);
});

test('RL-09 rateLimitWaitMs: retry-after doubles per attempt; a spent primary waits for the reset', () => {
  assert.equal(rateLimitWaitMs(new Headers({ 'retry-after': '1' }), 0, 0), 1000);
  assert.equal(rateLimitWaitMs(new Headers({ 'retry-after': '1' }), 2, 0), 4000);
  assert.equal(rateLimitWaitMs(new Headers({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '100' }), 0, 40_000), 60_000);
  assert.equal(rateLimitWaitMs(new Headers({}), 1, 0), 2 * SECONDARY_LIMIT_DEFAULT_WAIT_MS);
  assert.equal(rateLimitKind(403, new Headers({}), '{"message":"Must have admin rights to Repository."}'), null);
  assert.equal(rateLimitKind(200, new Headers({}), '{"data":{"ok":true}}'), null);
});

test('RL-10 after a limit the other requests of the transport hold back until the wait is over', async () => {
  const waits: number[] = [];
  let n = 0;
  const t = createGitHubTransport({
    token: 'x',
    now: () => 0,
    sleepFn: async (ms) => void waits.push(ms),
    fetchFn: async () => (++n === 1 ? limited(403, { 'retry-after': '3' }) : valasz({ data: { ok: true } })),
  });
  // a write: never retried, but its limit pauses the next request
  await assert.rejects(t.graphql('mutation { x }', {}), /rate limit/);
  await t.graphql(READ_QUERY, {});
  assert.deepEqual(waits, [3000]);
});

test(`RL-11 at most ${MAX_CONCURRENT_GITHUB_REQUESTS} GitHub requests of one transport are in flight`, async () => {
  let inFlight = 0;
  let peak = 0;
  const t = createGitHubTransport({
    token: 'x',
    fetchFn: async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 2));
      inFlight -= 1;
      return valasz({ data: { ok: true } });
    },
  });
  const results = await Promise.all(Array.from({ length: 40 }, () => t.graphql(READ_QUERY, {})));
  assert.equal(results.length, 40);
  assert.equal(peak, MAX_CONCURRENT_GITHUB_REQUESTS);
});

/* ── review of f64ab06c: the pause holds queued requests; a 200 secondary limit; the App mint ─────────────────────── */

test('RL-12 under a burst, no request starts inside the penalty a limited answer set (queued ones included)', async () => {
  let clock = 0;
  const starts: number[] = [];
  let first = true;
  const t = createGitHubTransport({
    token: 'x',
    now: () => clock,
    // the fake sleep advances the clock, so "inside the penalty" is measurable without real time
    sleepFn: async (ms) => {
      clock += ms;
    },
    fetchFn: async () => {
      starts.push(clock);
      await new Promise((r) => setTimeout(r, 1));
      if (first) {
        first = false;
        return limited(403, { 'retry-after': '1' });
      }
      return valasz({ data: { ok: true } });
    },
  });
  const results = await Promise.all(Array.from({ length: 40 }, () => t.graphql(READ_QUERY, {})));
  assert.equal(results.length, 40);
  // the first MAX_CONCURRENT_GITHUB_REQUESTS started at 0 together with the limited one; every later start waited
  const early = starts.filter((s) => s < 1000).length;
  assert.ok(early <= MAX_CONCURRENT_GITHUB_REQUESTS, `${early} requests started inside the 1 s penalty`);
});

test('RL-13 an HTTP 200 whose GraphQL error names a secondary limit is a rate limit, waited out', async () => {
  const waits: number[] = [];
  let n = 0;
  const t = createGitHubTransport({
    token: 'x',
    now: () => 0,
    rateLimit: BUILD_RATE_LIMIT_POLICY,
    sleepFn: async (ms) => void waits.push(ms),
    fetchFn: async () =>
      ++n === 1
        ? valasz({ errors: [{ message: 'You have exceeded a secondary rate limit. Please wait a few minutes before you try again.' }] })
        : valasz({ data: { ok: true } }),
  });
  assert.deepEqual(await t.graphql(READ_QUERY, {}), { ok: true });
  assert.equal(n, 2);
  assert.ok(waits.includes(SECONDARY_LIMIT_DEFAULT_WAIT_MS));
  // `data` that quotes the words is content, not a limit
  assert.equal(rateLimitKind(200, new Headers({}), '{"data":{"text":"secondary rate limit"}}'), null);
});

test('RL-14 a wait past the policy sets no pause: later requests go at once and fail fast', async () => {
  const waits: number[] = [];
  let n = 0;
  const t = createGitHubTransport({
    token: 'x',
    now: () => 1_000_000,
    sleepFn: async (ms) => void waits.push(ms),
    fetchFn: async () =>
      ++n === 1
        ? limited(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(1_000 + 3600) }, { message: 'API rate limit exceeded' })
        : valasz({ data: { ok: true } }),
  });
  await assert.rejects(t.graphql(READ_QUERY, {}), /primary rate limit/);
  await t.graphql(READ_QUERY, {});
  assert.deepEqual(waits, []);
});

test('RL-15 a rate-limited App token mint says rate limit, flagged, not a generic App error', async () => {
  const fetchFn = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/installation')) return valasz({ id: 777 });
    if (url.endsWith('/access_tokens')) return limited(403, { 'retry-after': '30' });
    return valasz({ data: { ok: true } });
  }) as typeof fetch;
  const t = createGitHubTransport({ app: APP, fetchFn, now: () => T0, sleepFn: async () => {} });
  await assert.rejects(t.graphql(READ_QUERY, {}), (err: Error & { rateLimited?: boolean }) => {
    assert.match(err.message, /GitHub App: .*secondary rate limit — the token is valid/);
    assert.equal(err.rateLimited, true);
    return true;
  });
});

test('RL-16 a longer pause set while a request sleeps on a shorter one holds that request too', async () => {
  let clock = 0;
  let n = 0;
  const t = createGitHubTransport({
    token: 'x',
    now: () => clock,
    rateLimit: BUILD_RATE_LIMIT_POLICY,
    sleepFn: async (ms) => {
      clock += ms;
      // during the read's first (1 s) sleep, an older request comes back with a 3 s penalty
      if (n === 1) {
        n += 1;
        await assert.rejects(t.graphql('mutation { y }', {}), /rate limit/);
      }
    },
    fetchFn: async () => {
      n += 1;
      if (n === 1) return limited(403, { 'retry-after': '1' });
      if (n === 3) return limited(403, { 'retry-after': '3' });
      return valasz({ data: { ok: true } });
    },
  });
  await assert.rejects(t.graphql('mutation { x }', {}), /rate limit/);
  await t.graphql(READ_QUERY, {});
  // the read went only after the 3 s penalty set at 1 s was over
  assert.equal(clock, 4000);
  assert.equal(n, 4);
});
