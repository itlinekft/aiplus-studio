import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';

import { PROBE_CODES, FIXED_HEAD_OID, tokenProbePing, type AppContentsReader } from './token-probe.ts';
import { createGitHubTransport } from './transport-github.ts';

// SELFTEST — studio-self-host-setup 3.3 (design D3): the token probe on a verified ping, with an injected transport.
//
// The GitHub answers below copy the shapes recorded on 2026-11-20 (task 1.2, `docs/beta/selfhost-setup-measure.md`,
// which does not ship and is never read here), under an invented owner and repo. The real `createGitHubTransport()`
// runs on a fake `fetch`, so the classification goes through the same `status` / `graphqlType` the deployment sees.

const OWNER = 'pelda-kavezo';
const REPO = `${OWNER}/kavezo-tartalom`;
const TOKEN = 'probe-test-token-never-shown';
const HEADER_VALUE = 'header-value-never-shown';

type Answer = { status: number; body: unknown };

const ok = (body: unknown): Answer => ({ status: 200, body });
const gqlErrors = (type: string, message: string, path: string): Answer => ({
  status: 200,
  body: { data: { [path]: null }, errors: [{ type, path: [path], locations: [{ line: 2, column: 10 }], message }] },
});

const HEAD_READ = ok({ data: { repository: { ref: { target: { oid: 'c0ffee'.padEnd(40, '0'), tree: { oid: 'beef'.padEnd(40, '0') } } } } } });
const BAD_CREDENTIALS: Answer = { status: 401, body: { message: 'Bad credentials', documentation_url: 'https://docs.github.com/graphql', status: '401' } };
const NOT_ACCESSIBLE = 'Resource not accessible by personal access token';

/** The recorded cases: step 1 (the head read) and step 2 (the fixed-OID commit), as GitHub answered each token. */
const CASES = {
  write: [HEAD_READ, gqlErrors('NOT_FOUND', `No commit exists with specified expectedHeadOid '${FIXED_HEAD_OID}'.`, 'createCommitOnBranch')],
  read: [HEAD_READ, gqlErrors('FORBIDDEN', NOT_ACCESSIBLE, 'createCommitOnBranch')],
  otherRepo: [gqlErrors('NOT_FOUND', `Could not resolve to a Repository with the name '${REPO}'.`, 'repository')],
  metadataOnly: [gqlErrors('FORBIDDEN', NOT_ACCESSIBLE, 'repository')],
  revoked: [BAD_CREDENTIALS],
} satisfies Record<string, Answer[]>;

/** A transport whose `fetch` plays `answers` in order and records each request body. */
function transport(answers: Answer[]) {
  const calls: { query: string; variables: Record<string, unknown> }[] = [];
  const t = createGitHubTransport({
    token: TOKEN,
    fetchFn: (async (_url: string, init: RequestInit) => {
      calls.push(JSON.parse(String(init.body)) as (typeof calls)[number]);
      const a = answers[calls.length - 1];
      if (!a) throw new Error('unexpected extra GitHub call');
      return new Response(JSON.stringify(a.body), { status: a.status, headers: { 'x-github-request-id': HEADER_VALUE } });
    }) as typeof fetch,
  });
  return { t, calls };
}

const ownEnv = (studio: boolean): Record<string, string> => ({
  STUDIO_CONTENT_BACKEND: 'git',
  STUDIO_CONTENT_REPO: REPO,
  STUDIO_CONTENT_BRANCH: 'main',
  STUDIO_CONTENT_GITHUB_TOKEN: TOKEN,
  ...(studio ? { STUDIO_ENABLED: 'true' } : {}),
});

/** Runs the ping branch with the logs captured; returns the response, its body and every log line. */
async function ping(o: { answers: Answer[]; studio: boolean; verified?: boolean; event?: string | null; env?: Record<string, string>; appContents?: AppContentsReader }) {
  const { t, calls } = transport(o.answers);
  const logs: string[] = [];
  const saved = { info: console.info, warn: console.warn, error: console.error, log: console.log };
  for (const k of ['info', 'warn', 'error', 'log'] as const) console[k] = (...a: unknown[]) => void logs.push(a.map(String).join(' '));
  try {
    const res = await tokenProbePing({
      verified: o.verified ?? true,
      event: o.event === undefined ? 'ping' : o.event,
      env: o.env ?? ownEnv(o.studio),
      transport: t,
      ...(o.appContents ? { appContents: o.appContents } : {}),
    });
    const text = res ? await res.text() : null;
    return { res, text, body: text ? (JSON.parse(text) as Record<string, unknown>) : null, calls, logs };
  } finally {
    Object.assign(console, saved);
  }
}

/** The closed answer: exactly `{probe, code}`, a known code, and nothing of the token, GitHub's body or a header. */
function assertClosed(r: Awaited<ReturnType<typeof ping>>) {
  assert.ok(r.body && r.text);
  assert.deepEqual(Object.keys(r.body).sort(), ['code', 'probe']);
  assert.ok(r.body.probe === 'pass' || r.body.probe === 'fail');
  assert.ok((PROBE_CODES as readonly unknown[]).includes(r.body.code), String(r.body.code));
  assert.equal(r.res!.status, r.body.probe === 'pass' ? 200 : 503);
  for (const secret of [TOKEN, HEADER_VALUE, OWNER, 'Bad credentials', NOT_ACCESSIBLE, 'expectedHeadOid', 'Could not resolve']) {
    assert.ok(!r.text.includes(secret), `the answer carries ${secret}`);
    assert.ok(!r.logs.some((l) => l.includes(secret)), `a log line carries ${secret}`);
  }
}

test('the write token on the Studio deployment passes: the fixed head is not found (stale_head)', async () => {
  const r = await ping({ answers: CASES.write, studio: true });
  assertClosed(r);
  assert.deepEqual([r.res!.status, r.body], [200, { probe: 'pass', code: 'stale_head' }]);
  assert.equal(r.calls.length, 2);
  assert.match(r.calls[0]!.query, /ref\(qualifiedName:\$ref\)[\s\S]*tree/);
  assert.deepEqual(r.calls[0]!.variables, { owner: OWNER, name: 'kavezo-tartalom', ref: 'refs/heads/main' });
  const input = r.calls[1]!.variables.input as Record<string, unknown>;
  assert.equal(input.expectedHeadOid, FIXED_HEAD_OID);
  assert.deepEqual(input.branch, { repositoryNameWithOwner: REPO, branchName: 'main' });
});

test('the read token on the public deployment passes: the write is refused for permission', async () => {
  const r = await ping({ answers: CASES.read, studio: false });
  assertClosed(r);
  assert.deepEqual([r.res!.status, r.body], [200, { probe: 'pass', code: 'permission' }]);
});

test('swapped: the write token on Production fails with stale_head, the read token on the Studio with permission', async () => {
  const prod = await ping({ answers: CASES.write, studio: false });
  assertClosed(prod);
  assert.deepEqual([prod.res!.status, prod.body], [503, { probe: 'fail', code: 'stale_head' }]);
  const studio = await ping({ answers: CASES.read, studio: true });
  assertClosed(studio);
  assert.deepEqual([studio.res!.status, studio.body], [503, { probe: 'fail', code: 'permission' }]);
});

test('a token that cannot read fails at the head read, never as a refusal, and no write is tried', async () => {
  for (const [name, answers, code] of [
    ['revoked', CASES.revoked, 'token_invalid'],
    ['another repo', CASES.otherRepo, 'no_read'],
    ['metadata only', CASES.metadataOnly, 'no_read'],
  ] as const) {
    for (const studio of [true, false]) {
      const r = await ping({ answers, studio });
      assertClosed(r);
      assert.deepEqual([r.res!.status, r.body], [503, { probe: 'fail', code }], `${name}, studio=${studio}`);
      assert.equal(r.calls.length, 1, `${name}: step 2 ran`);
    }
  }
});

test('a head read with no head (HTTP 200, no errors) is no_read', async () => {
  const r = await ping({ answers: [ok({ data: { repository: { ref: null } } })], studio: true });
  assert.deepEqual(r.body, { probe: 'fail', code: 'no_read' });
});

test('any other refusal of the fixed-OID commit is unexpected, whatever its message says', async () => {
  const stale = gqlErrors('UNPROCESSABLE', 'Expected branch to point to "abc" but it did not. Pull and try again.', 'createCommitOnBranch');
  const r = await ping({ answers: [HEAD_READ, stale], studio: true });
  assertClosed(r);
  assert.deepEqual(r.body, { probe: 'fail', code: 'unexpected' });
  const accepted = await ping({ answers: [HEAD_READ, ok({ data: { createCommitOnBranch: { commit: { oid: 'x' } } } })], studio: true });
  assert.deepEqual(accepted.body, { probe: 'fail', code: 'unexpected' });
});

test('a repo not in owner/name form cannot start the probe: unreachable, no GitHub call', async () => {
  const r = await ping({ answers: [], studio: true, env: { ...ownEnv(true), STUDIO_CONTENT_REPO: 'csak-nev' } });
  assertClosed(r);
  assert.deepEqual(r.body, { probe: 'fail', code: 'unreachable' });
  assert.equal(r.calls.length, 0);
});

test('an unsigned ping is refused before the probe: no answer of its own, no GitHub call', async () => {
  const r = await ping({ answers: CASES.write, studio: true, verified: false });
  assert.equal(r.res, null);
  assert.equal(r.calls.length, 0);
});

test('every other event on the own line goes on as before', async () => {
  for (const event of ['push', null, 'Ping']) {
    const r = await ping({ answers: CASES.write, studio: true, event });
    assert.equal(r.res, null, String(event));
    assert.equal(r.calls.length, 0);
  }
});

test('line B (the hosted line, App or token service) keeps its ping answer: no probe', async () => {
  const base = { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: REPO, STUDIO_CONTENT_BRANCH: 'main', STUDIO_ENABLED: 'true' };
  for (const env of [
    { ...base, STUDIO_CONTENT_GITHUB_APP_ID: '1', STUDIO_CONTENT_GITHUB_APP_KEY: 'k' },
    { ...base, STUDIO_CONTENT_TOKEN_SERVICE_URL: 'https://token.example', STUDIO_CONTENT_TOKEN_SECRET: 's' },
    { STUDIO_CONTENT_BACKEND: 'file' },
  ]) {
    const r = await ping({ answers: CASES.write, studio: true, env });
    assert.equal(r.res, null);
    assert.equal(r.calls.length, 0);
  }
});

// selfhost-github-app-setup D7: the person's own Apps, marked with STUDIO_OWN_LINE. The App's own permission is read
// first (`GET /app`, injected here), then the same two-step probe runs on the deployment's scoped token.

const APP_KEY_VALUE = 'app-key-never-shown';
const appEnv = (studio: boolean, marker = 'true'): Record<string, string> => ({
  STUDIO_CONTENT_BACKEND: 'git',
  STUDIO_CONTENT_REPO: REPO,
  STUDIO_CONTENT_BRANCH: 'main',
  STUDIO_CONTENT_GITHUB_APP_ID: '9001',
  STUDIO_CONTENT_GITHUB_APP_KEY: APP_KEY_VALUE,
  STUDIO_OWN_LINE: marker,
  ...(studio ? { STUDIO_ENABLED: 'true' } : {}),
});
const reads = (answer: Awaited<ReturnType<AppContentsReader>> | Error) => {
  let n = 0;
  const reader: AppContentsReader = async () => {
    n += 1;
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { reader, count: () => n };
};

test('a marked App passes with its role on its deployment: write on the Studio, read on the public site', async () => {
  const w = await ping({ answers: CASES.write, studio: true, env: appEnv(true), appContents: reads('write').reader });
  assertClosed(w);
  assert.deepEqual(w.body, { probe: 'pass', code: 'stale_head' });
  const r = await ping({ answers: CASES.read, studio: false, env: appEnv(false), appContents: reads('read').reader });
  assertClosed(r);
  assert.deepEqual(r.body, { probe: 'pass', code: 'permission' });
  assert.ok(!w.logs.concat(r.logs).some((l) => l.includes(APP_KEY_VALUE)));
});

test('each App on the other deployment fails with app_permission before any GitHub call', async () => {
  for (const [studio, own] of [[false, 'write'], [true, 'read']] as const) {
    const r = await ping({ answers: studio ? CASES.read : CASES.write, studio, env: appEnv(studio), appContents: reads(own).reader });
    assertClosed(r);
    assert.deepEqual(r.body, { probe: 'fail', code: 'app_permission' }, `${own} App, studio=${studio}`);
    assert.equal(r.calls.length, 0, 'the scoped token is never asked for');
  }
});

test('a refused App JWT is token_invalid; an unreadable or failed permission read is unexpected, never a pass', async () => {
  const rejected = await ping({ answers: CASES.write, studio: true, env: appEnv(true), appContents: reads('rejected').reader });
  assert.deepEqual(rejected.body, { probe: 'fail', code: 'token_invalid' });
  for (const answer of [null, new Error(`boom ${APP_KEY_VALUE}`)]) {
    const r = await ping({ answers: CASES.write, studio: true, env: appEnv(true), appContents: reads(answer).reader });
    assertClosed(r);
    assert.deepEqual(r.body, { probe: 'fail', code: 'unexpected' });
    assert.equal(r.calls.length, 0);
    assert.ok(!r.logs.some((l) => l.includes(APP_KEY_VALUE)));
  }
});

test('an App without the marker, or with another value, is the hosted line: no probe, no permission read', async () => {
  for (const marker of ['', 'false', 'yes']) {
    const own = reads('write');
    const r = await ping({ answers: CASES.write, studio: true, env: appEnv(true, marker), appContents: own.reader });
    assert.equal(r.res, null, marker);
    assert.equal(own.count(), 0);
    assert.equal(r.calls.length, 0);
  }
});

// merge review C1, M4: with no injected transport or reader, the probe's own App transport asks the deployment's scope,
// and the default `GET /app` reader reads the App's own contents permission.
async function withFetch<T>(handler: (url: string, init?: RequestInit) => Response, fn: () => Promise<T>): Promise<T> {
  const g = globalThis as unknown as { fetch: typeof fetch };
  const saved = g.fetch;
  g.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init)) as typeof fetch;
  try {
    return await fn();
  } finally {
    g.fetch = saved;
  }
}

test('the probe\'s own App transport mints the deployment\'s scope; the default reader reads GET /app', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
  for (const [studio, contents, expected] of [[false, 'read', 'permission'], [true, 'write', 'stale_head']] as const) {
    const mints: unknown[] = [];
    const answers = studio ? CASES.write : CASES.read;
    let gql = 0;
    const env = { ...appEnv(studio), STUDIO_CONTENT_GITHUB_APP_KEY: pem };
    const res = await withFetch((url, init) => {
      if (url.endsWith('/app')) return new Response(JSON.stringify({ permissions: { contents, metadata: 'read' } }), { status: 200 });
      if (url.endsWith('/installation')) return new Response(JSON.stringify({ id: 777 }), { status: 200 });
      if (url.endsWith('/access_tokens')) {
        mints.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ token: 'ghs_probe', expires_at: new Date(Date.now() + 3_600_000).toISOString() }), { status: 201 });
      }
      const a = answers[gql++];
      return new Response(JSON.stringify(a.body), { status: a.status });
    }, () => tokenProbePing({ verified: true, event: 'ping', env }));
    assert.deepEqual(await res!.json(), { probe: 'pass', code: expected }, `studio=${studio}`);
    assert.deepEqual(mints, [{ repositories: ['kavezo-tartalom'], permissions: { contents, metadata: 'read' } }]);
  }
  // the default reader: a refused JWT, a server error and an unreadable body
  for (const [status, body, code] of [[401, '{}', 'token_invalid'], [404, '{}', 'token_invalid'], [500, '{}', 'unexpected'], [200, 'not json', 'unexpected'], [200, '{"permissions":{"contents":"admin"}}', 'unexpected']] as const) {
    const env = { ...appEnv(true), STUDIO_CONTENT_GITHUB_APP_KEY: pem };
    const res = await withFetch((url) => (url.endsWith('/app') ? new Response(body, { status }) : new Response('{}', { status: 599 })), () => tokenProbePing({ verified: true, event: 'ping', env }));
    assert.deepEqual(await res!.json(), { probe: 'fail', code }, `${status} ${body}`);
  }
});
