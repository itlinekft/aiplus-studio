// selfhost-github-app-setup: the person's own content Apps from manifests (D1-D5), on fixtures only. The loopback
// server is real (127.0.0.1, an OS-picked port); GitHub is a stubbed fetch; the key is a sentinel RSA key made here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import http from 'node:http';

import {
  APP_NAME_MAX,
  AppStepError,
  CONVERT_TRIES,
  MAX_STRIKES,
  appName,
  FAILED_PAGE_GRACE_MS,
  appsListUrl,
  buildManifest,
  convertCode,
  installUrl,
  installationScope,
  makeApp,
  newAppAction,
  proveApp,
  readConversion,
  startCallback,
} from './github-app.mjs';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = privateKey.export({ type: 'pkcs1', format: 'pem' });
const KEY_LINE = PEM.split('\n')[1];
const text = (key) => `T(${key})`;
const OWNER = { login: 'minta-ceg', id: 4242, type: 'Organization' };
const REPO = 'minta-ceg/minta-tartalom';
const bytes = (n) => Buffer.alloc(n, 7);

/** A GET to the local server with a chosen Host header: `{status, location, body}`. */
function get(port, path, { host = `127.0.0.1:${port}`, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method: 'GET', headers: { host, ...headers } }, (res) => {
      let body = '';
      res.setEncoding('utf8').on('data', (c) => (body += c)).on('end', () => resolve({ status: res.statusCode, location: res.headers.location, body, headers: res.headers }));
    });
    req.on('error', reject);
    req.end();
  });
}

const json = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status });

/** A stubbed GitHub: `routes` maps `METHOD path` (path without the API origin, query kept) to a handler. */
function github(routes) {
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    const key = `${init.method ?? 'GET'} ${u.pathname}${u.search}`;
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ key, auth: init.headers?.authorization, body });
    const h = routes[key] ?? routes[`${init.method ?? 'GET'} ${u.pathname}`];
    if (!h) return json(599, { message: `no route ${key}` });
    return h({ body, auth: init.headers?.authorization, calls });
  };
  return { fetchFn, calls };
}

const conversion = (over = {}) => ({ id: 9001, slug: 'minta-site-read-0707', owner: { login: OWNER.login, id: OWNER.id }, pem: PEM, client_secret: 'CS-SENTINEL', webhook_secret: 'WS-SENTINEL', ...over });

test('D1a: the name fits GitHub\'s limit, carries the role, and the id is lowercased and cut', () => {
  const long = 'Egy-Nagyon-Hosszu-Ceg-Azonosito-Ami-Nem-Fer-Bele';
  for (const role of ['read', 'write']) {
    const n = appName(long, role, bytes);
    assert.ok(n.length <= APP_NAME_MAX, n);
    assert.match(n, role === 'read' ? /-site-read-0707$/ : /-studio-write-0707$/);
    assert.equal(n, n.toLowerCase());
  }
  assert.equal(appName('minta', 'read', bytes), 'minta-site-read-0707');
  assert.throws(() => appName('x', 'admin', bytes), AppStepError);
});

test('D1: the manifest is closed, private, has no live hook, and the role decides contents', () => {
  const m = buildManifest({ role: 'read', name: 'n', homeUrl: 'https://minta.hu', redirectUrl: 'http://127.0.0.1:1/callback', setupUrl: 'http://127.0.0.1:1/installed/x' });
  assert.deepEqual(Object.keys(m).sort(), ['default_events', 'default_permissions', 'description', 'hook_attributes', 'name', 'public', 'redirect_url', 'request_oauth_on_install', 'setup_on_update', 'setup_url', 'url'].sort());
  assert.deepEqual(m.default_permissions, { contents: 'read', metadata: 'read' });
  assert.equal(m.public, false);
  assert.equal(m.hook_attributes.active, false);
  assert.deepEqual(m.default_events, []);
  assert.equal(buildManifest({ role: 'write', name: 'n', homeUrl: 'u', redirectUrl: 'r', setupUrl: 's' }).default_permissions.contents, 'write');
});

test('D1, D5: the form and page URLs are built from the owner, never read from an answer', () => {
  assert.equal(newAppAction({ ownerType: 'User', ownerLogin: 'anna', state: 'a b' }), 'https://github.com/settings/apps/new?state=a%20b');
  assert.equal(newAppAction({ ownerType: 'Organization', ownerLogin: 'minta-ceg', state: 's' }), 'https://github.com/organizations/minta-ceg/settings/apps/new?state=s');
  assert.equal(installUrl({ slug: 'minta-site-read-0707', ownerId: 4242 }), 'https://github.com/apps/minta-site-read-0707/installations/new/permissions?target_id=4242');
  assert.equal(appsListUrl({ ownerType: 'User', ownerLogin: 'anna' }), 'https://github.com/settings/apps');
  assert.throws(() => newAppAction({ ownerType: 'User', ownerLogin: 'evil/../x', state: 's' }), AppStepError);
});

test('D3: the conversion keeps id, slug, owner and key only; the client and webhook secrets are dropped', () => {
  const c = readConversion(conversion());
  assert.deepEqual(Object.keys(c).sort(), ['id', 'ownerId', 'ownerLogin', 'pem', 'slug']);
  assert.doesNotMatch(JSON.stringify(c), /CS-SENTINEL|WS-SENTINEL/);
  assert.throws(() => readConversion(conversion({ pem: 'not a key' })), /appConversionUnreadable/);
  assert.throws(() => readConversion(conversion({ slug: 'Bad Slug' })), /appConversionUnreadable/);
});

test('D2 round 5: the conversion is tried again on a 5xx or a network error, never on a 4xx', async () => {
  let n = 0;
  const flaky = async () => (++n < CONVERT_TRIES ? json(502, {}) : json(201, conversion()));
  assert.equal((await convertCode(flaky, 'code1', { sleep: async () => {} })).id, 9001);
  assert.equal(n, CONVERT_TRIES);
  let m = 0;
  const gone = async () => {
    m += 1;
    return json(404, {});
  };
  await assert.rejects(convertCode(gone, 'code1', { sleep: async () => {} }), (e) => e.key === 'setup.appConversionFailed' && e.vars.status === 404);
  assert.equal(m, 1);
});

/** A callback whose `convert` answers `app` or throws `err`. */
async function callback({ convert, deadlineMs = 60_000, setTimer } = {}) {
  const cb = await startCallback({
    manifestFor: ({ redirectUrl, setupUrl }) => buildManifest({ role: 'read', name: 'n', homeUrl: 'https://minta.hu', redirectUrl, setupUrl }),
    ownerType: OWNER.type,
    ownerLogin: OWNER.login,
    convert: convert ?? (async () => ({ id: 1, slug: 's' })),
    text,
    deadlineMs,
    ...(setTimer ? { setTimer } : {}),
  });
  const start = new URL(cb.startUrl);
  return { cb, port: Number(start.port), startPath: start.pathname };
}

const stateOf = (html) => {
  const action = /action="([^"]+)"/.exec(html)[1].replace(/&amp;/g, '&');
  return new URL(action).searchParams.get('state');
};

test('D2: the start page answers once, posts the manifest to the owner\'s form, and carries the safety headers', async () => {
  const { cb, port, startPath } = await callback();
  try {
    const r = await get(port, startPath);
    assert.equal(r.status, 200);
    assert.match(r.body, /action="https:\/\/github\.com\/organizations\/minta-ceg\/settings\/apps\/new\?state=/);
    assert.match(r.body, /name="manifest"/);
    assert.match(r.body, /rel="icon" href="data:,"/);
    assert.equal(r.headers['cache-control'], 'no-store');
    assert.equal(r.headers['referrer-policy'], 'no-referrer');
    assert.equal(r.headers['x-frame-options'], 'DENY');
    assert.equal((await get(port, startPath)).status, 410, 'a repeat gets a fixed page, no strike');
  } finally {
    cb.close();
  }
});

test('D2: the code is converted at once and the answer is a 303 to /created, the code not in it', async () => {
  let got = null;
  const { cb, port, startPath } = await callback({ convert: async (code) => ((got = code), { id: 7, slug: 'x' }) });
  try {
    const state = stateOf((await get(port, startPath)).body);
    const r = await get(port, `/callback?code=abc123&state=${encodeURIComponent(state)}`);
    assert.equal(r.status, 303);
    assert.equal(r.location, '/created');
    assert.equal(got, 'abc123');
    assert.deepEqual(await cb.created, { id: 7, slug: 'x' });
    assert.equal((await get(port, '/created')).status, 200);
  } finally {
    cb.close();
  }
});

test('D2 round 5: a failed conversion still answers 303, to /failed, and ends the wait', async () => {
  const { cb, port, startPath } = await callback({ convert: async () => {
    throw new AppStepError('setup.appConversionFailedDelete', { vars: { name: 'n', url: 'u', status: 502 } });
  } });
  try {
    const state = stateOf((await get(port, startPath)).body);
    const r = await get(port, `/callback?code=abc123&state=${encodeURIComponent(state)}`);
    assert.equal(r.status, 303);
    assert.equal(r.location, '/failed');
    await assert.rejects(cb.created, (e) => e.key === 'setup.appConversionFailedDelete');
  } finally {
    cb.close();
  }
});

test('D2 round 2: the caller\'s close right after a failed conversion still lets the browser fetch /failed', async () => {
  const short = (fn, ms) => setTimeout(fn, ms === FAILED_PAGE_GRACE_MS ? 300 : ms);
  const { cb, port, startPath } = await callback({ setTimer: short, convert: async () => {
    throw new AppStepError('setup.appConversionFailedDelete', { vars: { name: 'n', url: 'u', status: 502 } });
  } });
  const state = stateOf((await get(port, startPath)).body);
  const r = await get(port, `/callback?code=abc123&state=${encodeURIComponent(state)}`);
  assert.equal(r.location, '/failed');
  await assert.rejects(cb.created);
  // as makeApp's finally does, at once after the rejection
  cb.close();
  const failed = await get(port, '/failed');
  assert.equal(failed.status, 200);
  await new Promise((res) => setTimeout(res, 400));
  await assert.rejects(get(port, '/failed'), 'closed once the grace is over');
});

test('D2: a wrong state or Host is a strike; the third closes the server; a favicon is no strike', async () => {
  let converted = false;
  const { cb, port, startPath } = await callback({ convert: async () => ((converted = true), { id: 1, slug: 's' }) });
  try {
    await get(port, startPath);
    for (let i = 0; i < 5; i += 1) assert.equal((await get(port, '/favicon.ico')).status, 404);
    assert.equal((await get(port, '/callback?code=abc&state=wrong')).status, 400);
    assert.equal((await get(port, startPath, { host: 'evil.example:80' })).status, 400, 'another host name');
    assert.equal((await get(port, '/callback?code=abc&state=wrong2')).status, 400);
    await assert.rejects(cb.created, (e) => e.key === 'setup.appCallbackRefused' && e.exit === 4);
    assert.equal(converted, false);
    assert.equal(MAX_STRIKES, 3);
  } finally {
    cb.close();
  }
});

test('D2: the creation wait ends at its deadline with its key', async () => {
  const { cb } = await callback({ deadlineMs: 30 });
  try {
    await assert.rejects(cb.created, (e) => e.key === 'setup.appCreateTimeout');
  } finally {
    cb.close();
  }
});

const APP = { id: 9001, pem: PEM };

test('D5: a selection of "all" is too wide, and no listing token is minted for it', async () => {
  const g = github({ 'GET /app/installations/55': () => json(200, { repository_selection: 'all' }) });
  const r = await installationScope(g.fetchFn, { app: APP, installationId: 55, repo: REPO, nowMs: Date.now() });
  assert.equal(r.ok, false);
  assert.equal(g.calls.filter((c) => c.key.includes('access_tokens')).length, 0);
});

test('D5: the listing token asks metadata read only, is read by total_count, and is revoked after the list', async () => {
  const g = github({
    'GET /app/installations/55': () => json(200, { repository_selection: 'selected' }),
    'POST /app/installations/55/access_tokens': () => json(201, { token: 'ghs_LIST' }),
    'GET /installation/repositories?per_page=2': () => json(200, { total_count: 1, repositories: [{ full_name: REPO }] }),
    'DELETE /installation/token': () => json(204),
  });
  const r = await installationScope(g.fetchFn, { app: APP, installationId: 55, repo: REPO, nowMs: Date.now() });
  assert.equal(r.ok, true);
  const mint = g.calls.find((c) => c.key === 'POST /app/installations/55/access_tokens');
  assert.deepEqual(mint.body, { permissions: { metadata: 'read' } });
  const revoke = g.calls.find((c) => c.key === 'DELETE /installation/token');
  assert.equal(revoke.auth, 'Bearer ghs_LIST');
});

test('D5 round 5: one wrong repository, or two on the first page of a longer list, is not the content repo', async () => {
  for (const answer of [{ total_count: 1, repositories: [{ full_name: 'minta-ceg/minta-oldal' }] }, { total_count: 3, repositories: [{ full_name: REPO }] }, { total_count: 0, repositories: [] }]) {
    const g = github({
      'GET /app/installations/55': () => json(200, { repository_selection: 'selected' }),
      'POST /app/installations/55/access_tokens': () => json(201, { token: 'ghs_LIST' }),
      'GET /installation/repositories?per_page=2': () => json(200, answer),
      'DELETE /installation/token': () => json(204),
    });
    assert.equal((await installationScope(g.fetchFn, { app: APP, installationId: 55, repo: REPO, nowMs: Date.now() })).ok, false);
  }
});

/** GitHub for the proof: `GET /app` answers `contents`, the GraphQL write answers `writeType`. */
function proofGithub({ contents, writeType, revoke = 204 }) {
  return github({
    'GET /app': () => json(200, { permissions: { contents, metadata: 'read' } }),
    'POST /app/installations/55/access_tokens': () => json(201, { token: 'ghs_PROBE' }),
    'POST /graphql': ({ body }) =>
      body.query.startsWith('query')
        ? json(200, { data: { repository: { ref: { target: { oid: 'a1', tree: { oid: 't1' } } } } } })
        : json(200, { errors: [{ type: writeType, message: 'x' }] }),
    'DELETE /installation/token': () => json(revoke),
  });
}

test('D5: the read App passes on permission, the write App on stale_head, each token narrowed and revoked', async () => {
  const r = proofGithub({ contents: 'read', writeType: 'FORBIDDEN' });
  assert.deepEqual(await proveApp(r.fetchFn, { role: 'read', app: APP, installationId: 55, repo: REPO, branch: 'main', nowMs: Date.now() }), { ok: true, code: 'permission' });
  assert.deepEqual(r.calls.find((c) => c.key.endsWith('access_tokens')).body, { repositories: ['minta-tartalom'], permissions: { contents: 'read', metadata: 'read' } });
  assert.ok(r.calls.some((c) => c.key === 'DELETE /installation/token'));
  const w = proofGithub({ contents: 'write', writeType: 'NOT_FOUND' });
  assert.deepEqual(await proveApp(w.fetchFn, { role: 'write', app: APP, installationId: 55, repo: REPO, branch: 'main', nowMs: Date.now() }), { ok: true, code: 'stale_head' });
});

test('D5, D7: an App whose own permission is not its role\'s fails with app_permission before any token', async () => {
  const g = proofGithub({ contents: 'write', writeType: 'NOT_FOUND' });
  assert.deepEqual(await proveApp(g.fetchFn, { role: 'read', app: APP, installationId: 55, repo: REPO, branch: 'main', nowMs: Date.now() }), { ok: false, code: 'app_permission' });
  assert.equal(g.calls.filter((c) => c.key.endsWith('access_tokens')).length, 0);
});

test('D5: a failed revoke is a warning, never a failure', async () => {
  const g = proofGithub({ contents: 'read', writeType: 'FORBIDDEN', revoke: 500 });
  let warned = 0;
  const r = await proveApp(g.fetchFn, { role: 'read', app: APP, installationId: 55, repo: REPO, branch: 'main', nowMs: Date.now(), onRevokeFailed: () => (warned += 1) });
  assert.equal(r.ok, true);
  assert.equal(warned, 1);
});

/**
 * The whole App, start to proof, with the browser played by the test: it follows the printed start address and sends
 * the callback. The installation is found by the poll. `selection` and `scopeAnswers` are answered in order (the last
 * repeats).
 */
function walkApp({ scopeAnswers = [{ total_count: 1, repositories: [{ full_name: REPO }] }], selection = ['selected'], contents = 'read', writeType = 'FORBIDDEN', deadlineMs = 2_000, role = 'read', routes = {}, conversionOver = {}, onInstallLine = null } = {}) {
  const lines = [];
  const events = [];
  let scopeN = 0;
  let selN = 0;
  const g = github({
    'POST /app-manifests/abc123/conversions': () => json(201, conversion(conversionOver)),
    'GET /repos/minta-ceg/minta-tartalom/installation': () => json(200, { id: 55 }),
    'GET /app/installations/55': () => json(200, { repository_selection: selection[Math.min(selN++, selection.length - 1)] }),
    'POST /app/installations/55/access_tokens': () => json(201, { token: 'ghs_T' }),
    'GET /installation/repositories?per_page=2': () => json(200, scopeAnswers[Math.min(scopeN++, scopeAnswers.length - 1)]),
    'DELETE /installation/token': () => json(204),
    'GET /app': () => json(200, { permissions: { contents } }),
    'POST /graphql': ({ body }) =>
      body.query.startsWith('query')
        ? json(200, { data: { repository: { ref: { target: { oid: 'a1', tree: { oid: 't1' } } } } } })
        : json(200, { errors: [{ type: writeType }] }),
    ...routes,
  });
  let startPort = 0;
  const browser = async (url) => {
    const u = new URL(url);
    const state = stateOf((await get(Number(u.port), u.pathname)).body);
    await get(Number(u.port), `/callback?code=abc123&state=${encodeURIComponent(state)}`);
  };
  const result = makeApp({
    role, siteId: 'minta', homeUrl: 'https://minta.hu', owner: OWNER, repo: REPO, branch: 'main', fetchFn: g.fetchFn, text,
    say: (key, vars = {}) => {
      lines.push({ key, vars });
      if (key === 'setup.appCreateRead' || key === 'setup.appCreateWrite') {
        startPort = Number(new URL(vars.url).port);
        void browser(vars.url);
      }
      if (key === 'setup.appInstall' && onInstallLine) void onInstallLine(startPort);
    },
    randomBytes: (n) => Buffer.alloc(n, 7),
    sleep: async () => new Promise((r) => setTimeout(r, 2)),
    pollMs: 1,
    deadlineMs,
    onCreated: (c) => events.push(`recorded:${c.id}:${c.slug}`),
    onInstalled: (id) => events.push(`installation:${id}`),
  });
  return { result, lines, events, g };
}

const printedSecrets = (lines) => {
  const printed = JSON.stringify(lines);
  return [PEM, KEY_LINE, 'CS-SENTINEL', 'WS-SENTINEL', 'abc123', 'ghs_T'].filter((x) => printed.includes(x));
};

test('the App start to proof: recorded at conversion, installed, scoped, proven; nothing secret printed', async () => {
  const { result, lines, events } = walkApp();
  const made = await result;
  assert.deepEqual({ ...made, pem: made.pem === PEM }, { id: 9001, slug: 'minta-site-read-0707', installationId: 55, pem: true });
  assert.deepEqual(events, ['recorded:9001:minta-site-read-0707', 'installation:55']);
  assert.deepEqual(lines.map((l) => l.key), ['setup.appCreateRead', 'setup.appInstall']);
  assert.match(lines[1].vars.url, /\/apps\/minta-site-read-0707\/installations\/new\/permissions\?target_id=4242$/);
  assert.deepEqual(printedSecrets(lines), []);
});

test('D5: a too-wide installation keeps the step waiting with the key, and a narrowed one goes on', async () => {
  const { result, lines } = walkApp({ selection: ['all', 'all', 'selected'] });
  const made = await result;
  assert.equal(made.installationId, 55);
  assert.equal(lines.filter((l) => l.key === 'setup.appInstallTooWide').length, 1, 'said once');
  assert.match(lines.find((l) => l.key === 'setup.appInstallTooWide').vars.url, /^https:\/\/github\.com\/organizations\/minta-ceg\/settings\/installations\/55$/);
});

test('D5: a too-wide installation at the deadline exits 4 and names the App for deletion', async () => {
  const { result, lines } = walkApp({ selection: ['all'], deadlineMs: 300 });
  await assert.rejects(result, (e) => e.key === 'setup.appInstallTooWideTimeout' && e.exit === 4);
  assert.match(lines.find((l) => l.key === 'setup.appToDelete').vars.url, /\/organizations\/minta-ceg\/settings\/apps\/minta-site-read-0707$/);
  assert.deepEqual(printedSecrets(lines), []);
});

test('D5: a probe that fails writes nothing and names the App for deletion', async () => {
  const { result, lines } = walkApp({ writeType: 'NOT_FOUND' });
  await assert.rejects(result, (e) => e.key === 'setup.appProbeFailed' && e.vars.code === 'stale_head');
  assert.ok(lines.some((l) => l.key === 'setup.appToDelete'));
});

test('the start line is printed before the callback arrives', async () => {
  const order = [];
  const g = github({ 'POST /app-manifests/abc123/conversions': () => json(201, conversion()) });
  const run = makeApp({
    role: 'read', siteId: 'minta', homeUrl: 'https://minta.hu', owner: OWNER, repo: REPO, branch: 'main', fetchFn: g.fetchFn, text,
    say: (k) => order.push(k),
    deadlineMs: 40,
    randomBytes: (n) => Buffer.alloc(n, 7),
  });
  await assert.rejects(run, (e) => e.key === 'setup.appCreateTimeout');
  assert.equal(order[0], 'setup.appCreateRead');
});

// ── C6 (the family secret-store contract) vector groups on the App key's path ──────────────────────────────────────
// The values are the contract's own vectors (pem-shape, child-env, scrub), copied here: the walk reads no sibling repo.
// Declared difference for pem-shape: the conversion takes a private key only, so the contract's certificate and EC
// parameter blocks (ok there as PEM shapes) are refused here too; the argv group is covered by `upsertRows`' secretForms
// test in vercel.test.mjs (the key, its JSON form and its lines never in an argument).

const C6 = {
  pemShape: [
    '-----BEGIN EC PARAMETERS-----\nBggqhkjOPQMBBw==\n-----END EC PARAMETERS-----\n',
    '-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIUQ\n-----END CERTIFICATE-----',
    '-----BEGIN CERTIFICATE-----\nMIIBszCC\n-----END EC PARAMETERS-----\n',
    '-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----\n',
    'k7Qx9Lm2Pv8Rk4Tz6Wn3Yb5Hc1Jd0Fg',
    '-----BEGIN CERTIFICATE-----\n\n-----END CERTIFICATE-----\n',
  ],
  childEnvSecrets: { AIPLUS_API_KEY: 'k7Qx9Lm2Pv8Rk4Tz6Wn3Yb5Hc1Jd0Fg', AWS_SECRET_ACCESS_KEY: 's3cr3tValue0123456789' },
  scrub: [
    ['Authorization: Bearer abcDEF123456789ghiJKL', 'abcDEF123456789ghiJKL'],
    ['GET /x?api_key=k7Qx9Lm2Pv8Rk4Tz6Wn3Yb5Hc1Jd0Fg&page=2', 'k7Qx9Lm2Pv8Rk4Tz6Wn3Yb5Hc1Jd0Fg'],
    ['token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl rejected', 'eyJhbGciOiJIUzI1NiJ9'],
  ],
};

test('C6 pem-shape: the conversion takes a private key only; every contract vector and a key with a broken body is refused', () => {
  const base = conversion();
  assert.equal(readConversion(base).pem, PEM, 'a run-time built private key is taken');
  assert.equal(readConversion({ ...base, pem: PEM.replace(/\n/g, '\r\n') }).pem, PEM, 'CRLF is read as LF');
  const broken = PEM.split('\n');
  for (const pem of [...C6.pemShape, `${broken[0]}\n...\n${broken.at(-2)}\n`, `${PEM}${PEM}`, '', null]) {
    assert.throws(() => readConversion({ ...base, pem }), (e) => e.key === 'setup.appConversionUnreadable' && !JSON.stringify(e).includes('MII'), String(pem).slice(0, 30));
  }
});

test('C6 child-env: no tool the walk starts inherits the App key, the PAT or the contract\'s parent secrets', async () => {
  const { TOOLS, childEnv } = await import('./spawn.mjs');
  const parent = { PATH: '/usr/bin', HOME: '/h', STUDIO_CONTENT_GITHUB_APP_KEY: PEM, STUDIO_CONTENT_GITHUB_APP_ID: '9001', STUDIO_CONTENT_GITHUB_TOKEN: 'ghp_x', ...C6.childEnvSecrets };
  for (const tool of TOOLS) {
    const env = childEnv(tool, { parent, platform: 'linux' });
    for (const k of ['STUDIO_CONTENT_GITHUB_APP_KEY', 'STUDIO_CONTENT_GITHUB_APP_ID', 'STUDIO_CONTENT_GITHUB_TOKEN', ...Object.keys(C6.childEnvSecrets)]) {
      assert.ok(!(k in env), `${tool} got ${k}`);
    }
    assert.ok(!JSON.stringify(env).includes(KEY_LINE), tool);
  }
});

test('C6 scrub: GitHub\'s body, whatever it carries, never reaches a refusal of the conversion or the installation read', async () => {
  for (const [body, secret] of C6.scrub) {
    for (const status of [400, 500]) {
      const g = github({ 'POST /app-manifests/abc123/conversions': () => new Response(body, { status }) });
      await assert.rejects(convertCode(g.fetchFn, 'abc123', { sleep: async () => {} }), (e) => {
        const seen = `${e.message} ${JSON.stringify(e)}`;
        return e.key === 'setup.appConversionFailed' && !seen.includes(secret);
      });
    }
    // a 404 there is "not installed yet" (null); any other refusal names its status only
    const { findInstallation } = await import('./github-app.mjs');
    for (const status of [401, 500]) {
      const g = github({ 'GET /repos/minta-ceg/minta-tartalom/installation': () => new Response(body, { status }) });
      await assert.rejects(findInstallation(g.fetchFn, { app: { id: 9001, pem: PEM }, repo: REPO, nowMs: Date.now() }), (e) => {
        const seen = `${e.message} ${JSON.stringify(e)}`;
        return e.key === 'setup.appInstallUnreadable' && !seen.includes(secret);
      });
    }
  }
});


// ── the merge review's cases ─────────────────────────────────────────────────────────────────────────────────────

test('/installed/<nonce>: before the creation or with a wrong nonce a strike; then 303 to /done with the id, a repeat 303', async () => {
  const setupNonceOf = (html) => {
    const manifest = JSON.parse(/name="manifest" value="([^"]+)"/.exec(html)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
    return new URL(manifest.setup_url).pathname.split('/')[2];
  };
  const { cb, port, startPath } = await callback();
  try {
    const page = (await get(port, startPath)).body;
    const nonce = setupNonceOf(page);
    assert.equal((await get(port, `/installed/${nonce}?installation_id=55`)).status, 400, 'before the creation: a strike');
    const state = stateOf(page);
    await get(port, `/callback?code=abc123&state=${encodeURIComponent(state)}`);
    await cb.created;
    assert.equal((await get(port, '/installed/wrong-nonce?installation_id=55')).status, 400, 'a wrong nonce: the second strike');
    const r = await get(port, `/installed/${nonce}?installation_id=55&setup_action=install`);
    assert.deepEqual([r.status, r.location], [303, '/done']);
    assert.equal(await cb.installed, 55);
    assert.deepEqual([(await get(port, `/installed/${nonce}`)).status], [303], 'a repeat goes to /done again');
  } finally {
    cb.close();
  }
  const other = await callback();
  try {
    const page = (await get(other.port, other.startPath)).body;
    await get(other.port, `/callback?code=abc123&state=${encodeURIComponent(stateOf(page))}`);
    await other.cb.created;
    await get(other.port, `/installed/${setupNonceOf(page)}?installation_id=12ab`);
    assert.equal(await other.cb.installed, null, 'a non-numeric id resolves null; the poll finds it');
  } finally {
    other.cb.close();
  }
});

test('security L1: a request with no state, or a background fetch, costs no strike; a navigation with a wrong state does', async () => {
  const { cb, port, startPath } = await callback();
  try {
    await get(port, startPath);
    for (let i = 0; i < 5; i += 1) {
      assert.equal((await get(port, '/callback')).status, 404);
      assert.equal((await get(port, '/callback?state=wrong&code=abc', { headers: { 'sec-fetch-mode': 'no-cors' } })).status, 404);
    }
    assert.equal((await get(port, '/callback?state=wrong&code=abc', { headers: { 'sec-fetch-mode': 'navigate' } })).status, 400);
    let settled = false;
    cb.created.then(() => (settled = true), () => (settled = true));
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(settled, false, 'the server is still waiting');
  } finally {
    cb.close();
  }
});

test('security L2: an App made under another account is refused, not recorded, named, and its key never printed', async () => {
  const { result, lines, events } = walkApp({ conversionOver: { owner: { login: 'masik-fiok', id: 99 } } });
  await assert.rejects(result, (e) => e.key === 'setup.appOwnerWrong' && e.vars.name === 'minta-site-read-0707');
  assert.deepEqual(events, [], 'onCreated is not called');
  assert.deepEqual(printedSecrets(lines), []);
});

test('the installation deadline ends the step with its key and names the App for deletion', async () => {
  const { result, lines } = walkApp({ deadlineMs: 150, routes: { 'GET /repos/minta-ceg/minta-tartalom/installation': () => json(404, {}) } });
  await assert.rejects(result, (e) => e.key === 'setup.appInstallTimeout');
  assert.ok(lines.some((l) => l.key === 'setup.appToDelete'));
});

test('a 5xx or no answer while waiting for the installation is tried again; the key is kept', async () => {
  let n = 0;
  const { result } = walkApp({ routes: { 'GET /repos/minta-ceg/minta-tartalom/installation': () => (++n < 3 ? json(n === 1 ? 502 : 429, {}) : json(200, { id: 55 })) } });
  assert.equal((await result).installationId, 55);
  assert.ok(n >= 3);
  let m = 0;
  const hard = walkApp({ routes: { 'GET /repos/minta-ceg/minta-tartalom/installation': () => (++m, json(401, {})) } });
  await assert.rejects(hard.result, (e) => e.key === 'setup.appInstallUnreadable' && e.vars.status === 401);
  assert.equal(m, 1, 'a refusal is final');
});

test('a token whose use fails is still revoked', async () => {
  const { result, g } = walkApp({ routes: { 'GET /installation/repositories?per_page=2': () => json(500, {}) }, deadlineMs: 100 });
  await assert.rejects(result);
  assert.ok(g.calls.some((c) => c.key === 'DELETE /installation/token'), 'the listing token is revoked after its failed use');
});

test('the write role end to end: manifest with contents write, proven on stale_head', async () => {
  const { result, lines, g } = walkApp({ role: 'write', contents: 'write', writeType: 'NOT_FOUND' });
  const made = await result;
  assert.equal(made.installationId, 55);
  assert.equal(lines[0].key, 'setup.appCreateWrite');
  assert.deepEqual(g.calls.find((c) => c.key === 'POST /app/installations/55/access_tokens' && c.body?.permissions?.contents).body.permissions.contents, 'write');
});

test('a refused callback after the creation (the third strike) ends the installation wait with its key', async () => {
  const { result } = walkApp({
    deadlineMs: 5_000,
    routes: { 'GET /repos/minta-ceg/minta-tartalom/installation': () => json(404, {}) },
    onInstallLine: async (port) => {
      for (let i = 0; i < 3; i += 1) await get(port, '/installed/wrong-nonce');
    },
  });
  const t0 = Date.now();
  await assert.rejects(result, (e) => e.key === 'setup.appCallbackRefused' && e.exit === 4);
  assert.ok(Date.now() - t0 < 4_000, 'well before the deadline');
});
