/**
 * The person's own content Apps, made from manifests (selfhost-github-app-setup D1-D5).
 *
 * The walk's `app` step makes two private GitHub Apps owned by the content repo's owner: a READ App (contents read)
 * for the public deployment and a WRITE App (contents write) for the Studio, so the public site still cannot write
 * (owner #122). Per App, through GitHub's manifest flow ("Registering a GitHub App from a manifest", docs.github.com,
 * read 2026-12-05):
 *   1. a loopback one-shot server starts (`127.0.0.1`, a port the OS picks); its start page auto-posts the manifest to
 *      GitHub with an unguessable `state`;
 *   2. the person clicks "Create GitHub App"; GitHub redirects to `/callback?code&state`; the code is converted AT
 *      ONCE and the answer is a 303 to `/created`, so the code is spent before anyone reads the address bar;
 *   3. the person installs the App on the content repo only; the walk learns the installation from the setup redirect
 *      or by polling with the App's JWT;
 *   4. scope: the installation must say `repository_selection: selected`, and a listing token (metadata read only,
 *      not narrowed by repository) must list exactly the content repo; a too-wide installation keeps the step waiting,
 *      with the key in memory, until the person narrows it or the deadline ends it;
 *   5. proof, while the key is in memory: `GET /app` shows the role's own `contents` permission, then a token of the
 *      role's scope reads the head and root tree and is refused a fixed-OID commit with the role's code (read:
 *      `permission`, write: `stale_head`), the classification of `src/lib/content-store/token-probe.ts`.
 *
 * Every installation token this module mints is revoked right after its use (`DELETE /installation/token`).
 *
 * The private key lives in one variable of the step's process: never argv, a file, the state, the output or a log
 * line. GitHub's answers are foreign text: only closed fields are read, and every URL printed is built from the slug
 * and the owner. Nothing here prints; lines go through the caller's `say(key, vars)` with `setup` catalogue keys.
 * Every transport (fetch, clock, randomness, sleep, the server's listen) is injectable, so the tests run on fixtures.
 */
import { createSign, randomBytes as nodeRandomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

import { EXIT } from '../studio-admin/exit.mjs';

export const GITHUB = 'https://github.com';
export const API = 'https://api.github.com';
/** GitHub's App name limit (D1a; the proof measures it, the docs do not state it). */
export const APP_NAME_MAX = 34;
/** The two roles (D1): their `contents` permission and the probe code each must be refused with. */
export const ROLES = Object.freeze({
  read: Object.freeze({ contents: 'read', infix: 'site-read', expect: 'permission', target: 'production' }),
  write: Object.freeze({ contents: 'write', infix: 'studio-write', expect: 'stale_head', target: 'preview' }),
});
/** How long the server stays up after a failed conversion, so the browser gets the `/failed` page (merge review). */
export const FAILED_PAGE_GRACE_MS = 3_000;
/** Each wait (the creation, the installation) ends after this long (D2). */
export const WAIT_DEADLINE_MS = 10 * 60_000;
/** The installation poll and the too-wide re-check interval (D5). */
export const POLL_MS = 5_000;
/** Wrong `state`, nonce or Host requests on a protected path before the server closes (D2). */
export const MAX_STRIKES = 3;
/** An OID no repo holds (the same as `token-probe.ts` FIXED_HEAD_OID). */
export const FIXED_HEAD_OID = '0000000000000000000000000000000000000001';
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const CODE = /^[A-Za-z0-9_-]{1,100}$/;
const PEM = /^-----BEGIN (?:RSA )?PRIVATE KEY-----\n[A-Za-z0-9+/=\n]+\n-----END (?:RSA )?PRIVATE KEY-----\n?$/;
const API_VERSION = '2022-11-28';

/** A stop of the step: `key` a `setup` catalogue key, `exit` an `EXIT` code, `vars` never a secret. */
export class AppStepError extends Error {
  constructor(key, { exit = EXIT.FAILED, vars = {} } = {}) {
    super(`[setup/github-app] ${key}`);
    this.name = 'AppStepError';
    this.key = key;
    this.exit = exit;
    this.vars = vars;
  }
}

/** D1a: `<site id>-<role infix>-<4 hex>`, the id lowercased and cut so the name fits GitHub's limit. */
export function appName(siteId, role, randomBytes = nodeRandomBytes) {
  const r = ROLES[role];
  if (!r) throw new AppStepError('setup.appRoleUnknown', { exit: EXIT.USAGE });
  const suffix = `-${r.infix}-${randomBytes(2).toString('hex')}`;
  const id = String(siteId ?? '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'site';
  return `${id.slice(0, APP_NAME_MAX - suffix.length).replace(/-+$/, '') || 's'}${suffix}`;
}

/** The manifest (D1), a closed shape: the role's permissions, no webhook, private. */
export function buildManifest({ role, name, homeUrl, redirectUrl, setupUrl }) {
  const r = ROLES[role];
  if (!r) throw new AppStepError('setup.appRoleUnknown', { exit: EXIT.USAGE });
  return {
    name,
    url: homeUrl,
    description: role === 'read' ? 'AI+ Studio: reads this site\'s content repository.' : 'AI+ Studio: the Studio\'s writes to this site\'s content repository.',
    public: false,
    default_permissions: { contents: r.contents, metadata: 'read' },
    default_events: [],
    hook_attributes: { url: homeUrl, active: false },
    redirect_url: redirectUrl,
    setup_url: setupUrl,
    setup_on_update: false,
    request_oauth_on_install: false,
  };
}

/** GitHub's "new App" form for the owner (D1): a personal account or an organization; `state` in the action URL. */
export function newAppAction({ ownerType, ownerLogin, state }) {
  if (!LOGIN.test(String(ownerLogin))) throw new AppStepError('setup.ghOutputUnreadable');
  const base = ownerType === 'Organization' ? `${GITHUB}/organizations/${ownerLogin}/settings/apps/new` : `${GITHUB}/settings/apps/new`;
  return `${base}?state=${encodeURIComponent(state)}`;
}

/** The install page (D5): the account preselected; `repository_ids[]` is ignored by GitHub (measured), so not sent. */
export function installUrl({ slug, ownerId }) {
  if (!SLUG.test(String(slug)) || !Number.isSafeInteger(ownerId)) throw new AppStepError('setup.appConversionUnreadable');
  return `${GITHUB}/apps/${slug}/installations/new/permissions?target_id=${ownerId}`;
}

/** The installation's settings page, where a too-wide installation is narrowed (D5). */
export function installationSettingsUrl({ ownerType, ownerLogin, installationId }) {
  if (!LOGIN.test(String(ownerLogin)) || !Number.isSafeInteger(installationId)) throw new AppStepError('setup.ghOutputUnreadable');
  return ownerType === 'Organization'
    ? `${GITHUB}/organizations/${ownerLogin}/settings/installations/${installationId}`
    : `${GITHUB}/settings/installations/${installationId}`;
}

/** The App's own settings page, where the person deletes an App (D6, take-down). */
export function appSettingsUrl({ ownerType, ownerLogin, slug }) {
  if (!LOGIN.test(String(ownerLogin)) || !SLUG.test(String(slug))) throw new AppStepError('setup.ghOutputUnreadable');
  return ownerType === 'Organization' ? `${GITHUB}/organizations/${ownerLogin}/settings/apps/${slug}` : `${GITHUB}/settings/apps/${slug}`;
}

/** The owner's list of Apps, where an App the walk could not read back is found by its name (D2). */
export function appsListUrl({ ownerType, ownerLogin }) {
  if (!LOGIN.test(String(ownerLogin))) throw new AppStepError('setup.ghOutputUnreadable');
  return ownerType === 'Organization' ? `${GITHUB}/organizations/${ownerLogin}/settings/apps` : `${GITHUB}/settings/apps`;
}

/** GitHub's fine-grained token page, where an older site's tokens are revoked (D4, D9). */
export const TOKEN_PAGE = `${GITHUB}/settings/personal-access-tokens`;

// ── the local pages and the callback (D2) ───────────────────────────────────────────────────────────────────────

const html = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const HEADERS = Object.freeze({
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
});
const page = (lang, body) =>
  `<!doctype html><html lang="${lang === 'en' ? 'en' : 'hu'}"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><link rel="icon" href="data:,"><title>AI+ Studio</title></head><body>${body}</body></html>`;

/** The start page: one form that posts the manifest to GitHub on load, and its button if scripts are off. */
export function startPage({ action, manifest, text, lang = 'hu' }) {
  return page(
    lang,
    `<p>${html(text('setup.appPageStart'))}</p><form id="f" method="post" action="${html(action)}"><input type="hidden" name="manifest" value="${html(JSON.stringify(manifest))}"><button type="submit">${html(text('setup.appPageContinue'))}</button></form><script>document.getElementById('f').submit()</script>`,
  );
}

const fixedPage = (key, text, lang) => page(lang, `<p>${html(text(key))}</p>`);

const nonce = (randomBytes) => randomBytes(32).toString('base64url');
function same(a, b) {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * The loopback one-shot server for one App (D2). Resolves `{startUrl, created, installed, close}` once it listens:
 * - `created` resolves with what `convert(code)` returned (called at once, inside the callback, before the 303);
 * - `installed` resolves with the installation id from the setup redirect (a positive integer), or null without one.
 * Both reject with `AppStepError` on a deadline, a failed conversion or the third strike; the server then closes.
 * Protected paths (`/start/<n1>`, `/callback`, `/installed/<n2>`) answer once; a repeat with the right nonce gets a
 * fixed page and no strike. `/created` and `/done` are fixed pages with no secret. Any other path is a 404, no strike.
 */
export async function startCallback({ manifestFor, ownerType, ownerLogin, convert, text, lang = 'hu', randomBytes = nodeRandomBytes, deadlineMs = WAIT_DEADLINE_MS, listen, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const state = nonce(randomBytes);
  const startNonce = nonce(randomBytes);
  const setupNonce = nonce(randomBytes);
  let strikes = 0;
  let port = 0;
  const used = { start: false, callback: false, installed: false };
  let closed = false;
  const s = {};
  const created = new Promise((resolve, reject) => Object.assign(s, { createdOk: resolve, createdErr: reject }));
  const installed = new Promise((resolve, reject) => Object.assign(s, { installedOk: resolve, installedErr: reject }));
  // the caller awaits them in order: an early rejection must not be unhandled
  created.catch(() => {});
  installed.catch(() => {});
  let createdDone = false;
  let installedDone = false;
  const timers = new Set();

  const answer = (res, status, body, extra = {}) => {
    res.writeHead(status, { ...HEADERS, ...extra });
    res.end(body);
  };
  const shut = () => {
    if (closed) return;
    closed = true;
    for (const t of timers) clearTimer(t);
    server.close();
    server.closeAllConnections?.();
  };
  // round 2: while the `/failed` page's grace runs, the caller's close waits for it (the caller closes in a `finally`
  // right after the rejection, which would refuse the browser's redirect); the timer stays referenced for that moment
  let grace = null;
  const close = () => {
    if (grace === null) shut();
  };
  const fail = (err, { graceMs = 0 } = {}) => {
    if (!createdDone) s.createdErr(err);
    if (!installedDone) s.installedErr(err);
    createdDone = true;
    installedDone = true;
    if (graceMs > 0 && grace === null && !closed) {
      grace = setTimer(() => {
        grace = null;
        shut();
      }, graceMs);
    } else if (grace === null) shut();
  };
  const strike = (res) => {
    strikes += 1;
    answer(res, 400, fixedPage('setup.appPageRefused', text, lang));
    if (strikes >= MAX_STRIKES) fail(new AppStepError('setup.appCallbackRefused', { exit: EXIT.REFUSED }));
  };
  const deadline = (key) => {
    const t = setTimer(() => fail(new AppStepError(key)), deadlineMs);
    t?.unref?.();
    timers.add(t);
    return t;
  };

  const server = createServer((req, res) => {
    // round 5: nothing of an error reaches the output; the request gets a fixed page
    handle(req, res).catch(() => {
      try {
        if (!res.headersSent) answer(res, 500, fixedPage('setup.appPageFailed', text, lang));
        else res.end();
      } catch {
        /* the connection is gone */
      }
    });
  });

  async function handle(req, res) {
    let url;
    try {
      url = new URL(req.url ?? '/', 'http://127.0.0.1');
    } catch {
      return answer(res, 404, fixedPage('setup.appPageNotFound', text, lang));
    }
    const parts = url.pathname.split('/').filter(Boolean);
    const protectedPath = ['start', 'callback', 'installed'].includes(parts[0]);
    // the Host check comes first on a protected path (D2): a page of another origin cannot reach the callback by name
    if (protectedPath && req.headers.host !== `127.0.0.1:${port}`) return strike(res);
    // security review L1: GitHub's redirects are top-level navigations. A page's background fetch (any other
    // Sec-Fetch-Mode) gets a 404 and costs no strike. A navigation (a frame or a new top-level page) still counts, so a
    // page can at worst end this one wait; it never learns or passes a secret (round 2: the comment said more)
    const mode = req.headers['sec-fetch-mode'];
    if (protectedPath && mode !== undefined && mode !== 'navigate') return answer(res, 404, fixedPage('setup.appPageNotFound', text, lang));
    if (req.method !== 'GET') return protectedPath ? strike(res) : answer(res, 404, fixedPage('setup.appPageNotFound', text, lang));
    if (parts[0] === 'start' && parts.length === 2) {
      if (!same(parts[1], startNonce)) return strike(res);
      if (used.start) return answer(res, 410, fixedPage('setup.appPageUsed', text, lang));
      used.start = true;
      const manifest = manifestFor({ redirectUrl: `http://127.0.0.1:${port}/callback`, setupUrl: `http://127.0.0.1:${port}/installed/${setupNonce}` });
      return answer(res, 200, startPage({ action: newAppAction({ ownerType, ownerLogin, state }), manifest, text, lang }));
    }
    if (parts[0] === 'callback' && parts.length === 1) {
      const code = url.searchParams.get('code');
      // security review L1: a request with no state at all is no strike; a wrong one is
      if (url.searchParams.get('state') === null) return answer(res, 404, fixedPage('setup.appPageNotFound', text, lang));
      if (!same(url.searchParams.get('state'), state) || !code || !CODE.test(code)) return strike(res);
      if (used.callback) return answer(res, 410, fixedPage('setup.appPageUsed', text, lang));
      used.callback = true;
      let app;
      try {
        app = await convert(code);
      } catch (e) {
        // round 5: the code never stays in the address bar, whatever the conversion did
        answer(res, 303, '', { location: '/failed' });
        // the wait ends now; the server stays a moment longer so the browser gets the `/failed` page
        return fail(e instanceof AppStepError ? e : new AppStepError('setup.appConversionFailed', { vars: { status: 0 } }), { graceMs: FAILED_PAGE_GRACE_MS });
      }
      createdDone = true;
      s.createdOk(app);
      for (const t of timers) clearTimer(t);
      timers.clear();
      deadline('setup.appInstallTimeout');
      // the code is spent: the address bar shows `/created`, never the code
      return answer(res, 303, '', { location: '/created' });
    }
    if (parts[0] === 'installed' && parts.length === 2) {
      if (!same(parts[1], setupNonce) || !createdDone) return strike(res);
      if (used.installed) return answer(res, 303, '', { location: '/done' });
      used.installed = true;
      const raw = url.searchParams.get('installation_id');
      const id = raw && /^\d{1,15}$/.test(raw) ? Number(raw) : null;
      installedDone = true;
      s.installedOk(id);
      return answer(res, 303, '', { location: '/done' });
    }
    if (parts.length === 1 && parts[0] === 'created') return answer(res, 200, fixedPage('setup.appPageCreated', text, lang));
    if (parts.length === 1 && parts[0] === 'done') return answer(res, 200, fixedPage('setup.appPageDone', text, lang));
    if (parts.length === 1 && parts[0] === 'failed') return answer(res, 200, fixedPage('setup.appPageFailed', text, lang));
    // the browser asks `/favicon.ico` and the like: no strike (D2)
    return answer(res, 404, fixedPage('setup.appPageNotFound', text, lang));
  }

  port = await (listen ?? ((srv) => new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => resolve(srv.address().port));
  })))(server);
  deadline('setup.appCreateTimeout');
  return { startUrl: `http://127.0.0.1:${port}/start/${startNonce}`, port, created, installed, close };
}

// ── GitHub's API (D3, D5) ───────────────────────────────────────────────────────────────────────────────────────

/** The conversion's answer, read as foreign text: the closed fields only; the client and webhook secrets dropped unread. */
export function readConversion(body) {
  const id = body?.id;
  const slug = body?.slug;
  const ownerLogin = body?.owner?.login;
  const ownerId = body?.owner?.id;
  const pem = typeof body?.pem === 'string' ? body.pem.replace(/\r\n/g, '\n') : null;
  if (!Number.isSafeInteger(id) || id <= 0 || !SLUG.test(String(slug)) || !LOGIN.test(String(ownerLogin)) || !Number.isSafeInteger(ownerId) || ownerId <= 0 || !pem || !PEM.test(pem)) {
    throw new AppStepError('setup.appConversionUnreadable');
  }
  return { id, slug, ownerLogin, ownerId, pem };
}

async function readJson(res) {
  try {
    return JSON.parse(await res.text());
  } catch {
    return null;
  }
}

/** Conversion attempts: a network error or a 5xx is tried again, a 4xx is final (D2, round 5). */
export const CONVERT_TRIES = 3;

/** `POST /app-manifests/<code>/conversions`, no credential (D3, measured), tried up to `CONVERT_TRIES` times. */
export async function convertCode(fetchFn, code, { sleep = (ms) => new Promise((r) => setTimeout(r, ms)), backoffMs = 1000 } = {}) {
  if (!CODE.test(String(code))) throw new AppStepError('setup.appConversionFailed', { vars: { status: 0 } });
  let status = 0;
  for (let i = 0; i < CONVERT_TRIES; i += 1) {
    if (i > 0) await sleep(backoffMs * i);
    let res;
    try {
      res = await fetchFn(`${API}/app-manifests/${code}/conversions`, { method: 'POST', headers: { accept: 'application/vnd.github+json', 'x-github-api-version': API_VERSION } });
    } catch {
      status = 0;
      continue;
    }
    status = res.status;
    if (res.status === 201) return readConversion(await readJson(res));
    if (res.status < 500) break;
  }
  throw new AppStepError('setup.appConversionFailed', { vars: { status } });
}

const b64url = (b) => Buffer.from(b).toString('base64url');
/** An RS256 App JWT (`iss` the App id, `iat` back-dated 60 s, `exp` 9 min), as `transport-github.ts` mints it. */
export function appJwt(appId, pem, nowMs) {
  const now = Math.floor(nowMs / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iat: now - 60, exp: now + 9 * 60, iss: String(appId) }));
  const signer = createSign('RSA-SHA256');
  signer.update(`${head}.${body}`);
  return `${head}.${body}.${b64url(signer.sign(pem))}`;
}

/** One REST call: `{status, json}` (json null when unreadable). Never logs, never returns a header. */
async function rest(fetchFn, path, { method = 'GET', bearer, body } = {}) {
  let res;
  try {
    res = await fetchFn(`${API}${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': API_VERSION,
        ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    return { status: 0, json: null };
  }
  return { status: res.status, json: res.status === 204 ? null : await readJson(res) };
}

/** The installation on the content repo, by the App's JWT: its id, or null while it is not installed. */
export async function findInstallation(fetchFn, { app, repo, nowMs }) {
  const r = await rest(fetchFn, `/repos/${repo}/installation`, { bearer: appJwt(app.id, app.pem, nowMs) });
  if (r.status === 404) return null;
  if (r.status !== 200 || !Number.isSafeInteger(r.json?.id)) throw new AppStepError('setup.appInstallUnreadable', { vars: { status: r.status } });
  return r.json.id;
}

/** The App's own `contents` permission (`GET /app`, the JWT): `read`, `write`, or null. */
export async function appContents(fetchFn, { app, nowMs }) {
  const r = await rest(fetchFn, '/app', { bearer: appJwt(app.id, app.pem, nowMs) });
  if (r.status !== 200) throw new AppStepError('setup.appInstallUnreadable', { vars: { status: r.status } });
  const c = r.json?.permissions?.contents;
  return c === 'read' || c === 'write' ? c : null;
}

/** An installation token; `body` names its narrowing. Held in memory only. */
async function mint(fetchFn, { app, installationId, nowMs, body }) {
  const r = await rest(fetchFn, `/app/installations/${installationId}/access_tokens`, { method: 'POST', bearer: appJwt(app.id, app.pem, nowMs), body });
  if (r.status !== 201 || typeof r.json?.token !== 'string' || r.json.token.length === 0) throw new AppStepError('setup.appTokenRefused', { vars: { status: r.status } });
  return r.json.token;
}

/** `DELETE /installation/token`: true when GitHub revoked it (204). A failure is the caller's warning, never a stop. */
export async function revokeToken(fetchFn, token) {
  const r = await rest(fetchFn, '/installation/token', { method: 'DELETE', bearer: token });
  return r.status === 204;
}

/** Runs `use(token)` with a fresh token, and revokes the token after it, whatever `use` did. */
async function withToken(fetchFn, mintArgs, use, onRevokeFailed) {
  const token = await mint(fetchFn, mintArgs);
  try {
    return await use(token);
  } finally {
    if (!(await revokeToken(fetchFn, token))) onRevokeFailed?.();
  }
}

/**
 * D5's scope check: `{ok, selection, count}`. `ok` only when the installation says `repository_selection: selected`
 * AND a listing token (metadata read only, not narrowed by repository, minted only after the selection was seen)
 * lists exactly the content repo. The listing token is revoked after the list.
 */
export async function installationScope(fetchFn, { app, installationId, repo, nowMs, onRevokeFailed }) {
  const inst = await rest(fetchFn, `/app/installations/${installationId}`, { bearer: appJwt(app.id, app.pem, nowMs) });
  if (inst.status !== 200) throw new AppStepError('setup.appInstallUnreadable', { vars: { status: inst.status } });
  const selection = inst.json?.repository_selection === 'selected' ? 'selected' : 'all';
  if (selection !== 'selected') return { ok: false, selection, count: null };
  const names = await withToken(
    fetchFn,
    { app, installationId, nowMs, body: { permissions: { metadata: 'read' } } },
    async (token) => {
      const r = await rest(fetchFn, '/installation/repositories?per_page=2', { bearer: token });
      if (r.status !== 200 || !Array.isArray(r.json?.repositories) || !Number.isSafeInteger(r.json?.total_count)) {
        throw new AppStepError('setup.appInstallUnreadable', { vars: { status: r.status } });
      }
      // the list is paged: the count is `total_count`, never the page's length
      return { total: r.json.total_count, first: r.json.repositories[0]?.full_name };
    },
    onRevokeFailed,
  );
  const ok = names.total === 1 && typeof names.first === 'string' && names.first.toLowerCase() === repo.toLowerCase();
  return { ok, selection, count: names.total };
}

/** A GraphQL call with an installation token: `{status, data, type}`, `type` the first error's `type` or null. */
async function graphql(fetchFn, bearer, query, variables) {
  let res;
  try {
    res = await fetchFn(`${API}/graphql`, { method: 'POST', headers: { authorization: `bearer ${bearer}`, 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  } catch {
    return { status: 0, data: null, type: null };
  }
  const json = await readJson(res);
  const type = Array.isArray(json?.errors) && typeof json.errors[0]?.type === 'string' ? json.errors[0].type : null;
  return { status: res.status, data: json?.data ?? null, type };
}

/** `token-probe.ts`'s two steps with one token: `token_invalid`, `no_read`, `permission`, `stale_head` or `unexpected`. */
export async function probeWithToken(fetchFn, { bearer, repo, branch }) {
  const [owner, name] = repo.split('/');
  const read = await graphql(fetchFn, bearer, 'query($owner:String!,$name:String!,$ref:String!){repository(owner:$owner,name:$name){ref(qualifiedName:$ref){target{oid ... on Commit{tree{oid}}}}}}', { owner, name, ref: `refs/heads/${branch}` });
  if (read.status === 401) return 'token_invalid';
  const target = read.data?.repository?.ref?.target;
  if (!(typeof target?.oid === 'string' && target.oid && typeof target?.tree?.oid === 'string' && target.tree.oid)) return 'no_read';
  const write = await graphql(fetchFn, bearer, 'mutation($input:CreateCommitOnBranchInput!){createCommitOnBranch(input:$input){commit{oid}}}', {
    input: { branch: { repositoryNameWithOwner: repo, branchName: branch }, message: { headline: 'token probe (never written)' }, expectedHeadOid: FIXED_HEAD_OID, fileChanges: { additions: [], deletions: [] } },
  });
  if (write.type === 'FORBIDDEN') return 'permission';
  if (write.type === 'NOT_FOUND') return 'stale_head';
  return 'unexpected';
}

/**
 * D5's proof of one App before any row is written: its own permission (`app_permission` when it is not the role's),
 * then a token of the role's scope, narrowed to the content repo, refused with the role's code. Returns the code;
 * `ok` when it is the expected one. The token is revoked after the probe.
 */
export async function proveApp(fetchFn, { role, app, installationId, repo, branch, nowMs, onRevokeFailed }) {
  const r = ROLES[role];
  if ((await appContents(fetchFn, { app, nowMs })) !== r.contents) return { ok: false, code: 'app_permission' };
  const code = await withToken(
    fetchFn,
    { app, installationId, nowMs, body: { repositories: [repo.split('/')[1]], permissions: { contents: r.contents, metadata: 'read' } } },
    (token) => probeWithToken(fetchFn, { bearer: token, repo, branch }),
    onRevokeFailed,
  );
  return { ok: code === r.expect, code };
}

// ── one App, start to proof ─────────────────────────────────────────────────────────────────────────────────────

/**
 * Makes, installs, scope-checks and proves one App (D4's order up to the rows). `say(key, vars)` prints a line at once;
 * `open(url)` opens a page when the walk is the opener (`--open system`), else the skill opens the printed address.
 * `onCreated({id, slug})` records the App in the state right after its conversion; `onInstalled(id)` the installation.
 * Resolves `{id, slug, installationId, pem}`; the caller writes the rows and drops the key. Every failure after the
 * conversion carries the App's settings page, so the person can delete it.
 */
/** An installation read that may pass on a retry: no answer, a 5xx, or a 429. */
const isTransient = (e) => e instanceof AppStepError && e.key === 'setup.appInstallUnreadable' && (e.vars?.status === 0 || e.vars?.status === 429 || e.vars?.status >= 500);

export async function makeApp(o) {
  const { role, siteId, homeUrl, owner, repo, branch, fetchFn, say, open, onCreated, onInstalled, text, lang = 'hu' } = o;
  const now = o.now ?? (() => Date.now());
  const sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const pollMs = o.pollMs ?? POLL_MS;
  const deadlineMs = o.deadlineMs ?? WAIT_DEADLINE_MS;
  if (!REPO.test(String(repo))) throw new AppStepError('setup.ghOutputUnreadable');
  const name = appName(siteId, role, o.randomBytes);
  let app = null;
  const cb = await startCallback({
    manifestFor: ({ redirectUrl, setupUrl }) => buildManifest({ role, name, homeUrl, redirectUrl, setupUrl }),
    ownerType: owner.type,
    ownerLogin: owner.login,
    convert: async (code) => {
      let c;
      try {
        c = await convertCode(fetchFn, code, { sleep });
      } catch (e) {
        // the App may exist on GitHub with no slug read back: name it by its manifest name on the owner's Apps page
        const list = appsListUrl({ ownerType: owner.type, ownerLogin: owner.login });
        if (e instanceof AppStepError && e.key === 'setup.appConversionFailed') {
          throw new AppStepError('setup.appConversionFailedDelete', { vars: { name, url: list, status: e.vars.status } });
        }
        if (e instanceof AppStepError && e.key === 'setup.appConversionUnreadable') throw new AppStepError(e.key, { vars: { name, url: list } });
        throw e;
      }
      // merge review: the App exists under another account; it is named, and deleted where it was made
      if (c.ownerLogin.toLowerCase() !== owner.login.toLowerCase()) throw new AppStepError('setup.appOwnerWrong', { vars: { name } });
      app = c;
      return { id: c.id, slug: c.slug };
    },
    text,
    lang,
    randomBytes: o.randomBytes,
    deadlineMs,
    listen: o.listen,
  });
  try {
    say(`setup.appCreate${role === 'read' ? 'Read' : 'Write'}`, { url: cb.startUrl, owner: owner.login });
    await open?.(cb.startUrl);
    const created = await cb.created;
    await onCreated?.(created);
    const settings = appSettingsUrl({ ownerType: owner.type, ownerLogin: owner.login, slug: app.slug });
    try {
      const install = installUrl({ slug: app.slug, ownerId: owner.id });
      say('setup.appInstall', { url: install, repo });
      await open?.(install);
      // the setup redirect or the poll, whichever comes first
      let fromRedirect = null;
      // merge review: a refusal of the callback (the third strike) ends the wait, as before the creation
      let callbackErr = null;
      cb.installed.then((id) => (fromRedirect = id), (e) => (callbackErr = e));
      const until = now() + deadlineMs;
      // merge review: a network error, a 5xx or a 429 on the installation reads is tried again until the deadline, and
      // the key is kept; a refused token mint is not (round 2: it ends the step like the later probe)
      const unlessTransient = async (fn) => {
        try {
          return await fn();
        } catch (e) {
          if (isTransient(e) && now() < until) return undefined;
          throw e;
        }
      };
      let installationId = null;
      while (installationId === null) {
        if (callbackErr) throw callbackErr;
        installationId = fromRedirect ?? (await unlessTransient(() => findInstallation(fetchFn, { app, repo, nowMs: now() }))) ?? null;
        if (installationId !== null) break;
        if (now() >= until) throw new AppStepError('setup.appInstallTimeout');
        await sleep(pollMs);
      }
      await onInstalled?.(installationId);
      const warnRevoke = () => say('setup.appTokenNotRevoked');
      let toldTooWide = false;
      for (;;) {
        const scope = await unlessTransient(() => installationScope(fetchFn, { app, installationId, repo, nowMs: now(), onRevokeFailed: warnRevoke }));
        if (scope?.ok) break;
        if (scope && !toldTooWide) {
          say('setup.appInstallTooWide', { url: installationSettingsUrl({ ownerType: owner.type, ownerLogin: owner.login, installationId }), repo });
          toldTooWide = true;
        }
        if (now() >= until) throw new AppStepError('setup.appInstallTooWideTimeout', { exit: EXIT.REFUSED });
        await sleep(pollMs);
      }
      const proof = await proveApp(fetchFn, { role, app, installationId, repo, branch, nowMs: now(), onRevokeFailed: warnRevoke });
      if (!proof.ok) throw new AppStepError('setup.appProbeFailed', { vars: { code: proof.code } });
      return { id: app.id, slug: app.slug, installationId, pem: app.pem };
    } catch (e) {
      // the App exists on GitHub: name it for deletion (D4), never leave it unnamed
      say('setup.appToDelete', { url: settings });
      throw e;
    }
  } finally {
    cb.close();
  }
}
