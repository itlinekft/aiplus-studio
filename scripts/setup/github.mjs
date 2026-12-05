/**
 * The setup walk's GitHub calls (studio-self-host-setup design D2, D3; task 12.1), all through the person's `gh`
 * login. `gh` is an injected transport: `gh(args, {input, secrets})` resolves `{code, stdout, stderr}`.
 *
 * - A body that holds a secret (a webhook's) goes on stdin (`--input -`), never in an argument; a hook write with a
 *   field flag (`-f`, `-F`, `--field`, `--raw-field`) is refused, so the argv form of a hook body cannot happen.
 * - Delivery ids exceed 2^53 (task 1.2): every `id` is kept as a string (`parseJsonKeepIds`), never a number, which
 *   would round it and make the read by id answer 404.
 * - Store reads go to `content/oldal.json` and `content/editors.json` of the content repo (design D2).
 * - Nothing here prints. A failure is a `GithubError` with a `setup` message key and a closed `code`; GitHub's body
 *   never leaves this module.
 */
import { EXIT } from '../studio-admin/exit.mjs';

/** The store's paths in the content repo (design D2). */
export const STORE_PATHS = Object.freeze({ site: 'content/oldal.json', editors: 'content/editors.json' });
/** The content webhook's route on both deployments. */
export const HOOK_PATH = '/api/cms/revalidate/';
/** The probe's closed codes (design D3). */
export const PROBE_CODES = Object.freeze(['token_invalid', 'no_read', 'permission', 'stale_head', 'unexpected', 'unreachable', 'app_permission']);

const REPO_SHAPE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const ID_SHAPE = /^\d{1,30}$/;
const FIELD_FLAGS = /^(-f|-F|--field|--raw-field)(=|$)/;

/** A failure of this module: `key` a `setup` message key, `exit` an `EXIT` code; never GitHub's text. */
export class GithubError extends Error {
  constructor(key, { exit = EXIT.FAILED, code = null } = {}) {
    super(`[setup/github] ${key}${code ? ` (${code})` : ''}`);
    this.name = 'GithubError';
    this.key = key;
    this.exit = exit;
    this.code = code;
  }
}

let reviverSource = null;
function reviverHasSource() {
  if (reviverSource === null) {
    try {
      reviverSource = JSON.parse('1', (_k, _v, ctx) => ctx?.source) === '1';
    } catch {
      reviverSource = false;
    }
  }
  return reviverSource;
}

/** JSON with every `id` field kept as a string (its source digits), so a 19-digit delivery id is never rounded. */
export function parseJsonKeepIds(text) {
  if (reviverHasSource()) {
    return JSON.parse(text, (k, v, ctx) => (k === 'id' && typeof v === 'number' ? ctx.source : v));
  }
  // older engines: quote a bare number after an `"id":` key before parsing
  return JSON.parse(String(text).replace(/("id"\s*:\s*)(-?\d+)(?=\s*[,}\]])/g, '$1"$2"'));
}

function checkRepo(repo) {
  if (typeof repo !== 'string' || !REPO_SHAPE.test(repo)) throw new GithubError('setup.contentRepoMissing', { exit: EXIT.USAGE });
}

/** One `gh` call; a failure reduced to its key. `notFound` resolves null on a 404 instead of failing. */
export async function ghCall(gh, args, { input, secrets = [], notFound = false } = {}) {
  const values = secrets.filter((s) => typeof s === 'string' && s.length > 0);
  if (args.some((a) => values.some((s) => String(a).includes(s)))) throw new GithubError('setup.secretInArgv', { exit: EXIT.USAGE });
  let out;
  try {
    out = await gh(args, input === undefined ? {} : { input, secrets: values });
  } catch (e) {
    if (e instanceof GithubError) throw e;
    if (e?.key === 'setup.ghMissing') throw new GithubError('setup.ghMissing');
    if (e?.key === 'setup.secretInArgv') throw new GithubError('setup.secretInArgv', { exit: EXIT.USAGE });
    throw new GithubError('setup.ghFailed');
  }
  if (out.code === 0) return out;
  const text = `${out.stdout ?? ''}\n${out.stderr ?? ''}`;
  if (notFound && /HTTP 404|Not Found/i.test(text)) return null;
  if (/HTTP 401|gh auth login|not logged in/i.test(text)) throw new GithubError('setup.ghLoginMissing', { code: 'login_missing' });
  const status = /HTTP (\d{3})/.exec(text)?.[1] ?? null;
  throw new GithubError('setup.ghApiFailed', { code: status ? `http_${status}` : null });
}

/** A GET through `gh api`, its JSON with ids kept as strings. `null` on a 404 when `notFound` is set. */
export async function ghJson(gh, apiPath, { notFound = false } = {}) {
  const out = await ghCall(gh, ['api', apiPath], { notFound });
  if (out === null) return null;
  try {
    return parseJsonKeepIds(out.stdout);
  } catch {
    throw new GithubError('setup.ghOutputUnreadable');
  }
}

/**
 * A write through `gh api -X <method> <path> --input -`, the body on stdin. `secrets` are the values the body holds;
 * an argument holding one, or any field flag, is refused before `gh` runs.
 */
export async function ghWrite(gh, method, apiPath, body, { secrets = [], extraArgs = [] } = {}) {
  const args = ['api', '-X', method, apiPath, ...extraArgs];
  if (args.some((a) => FIELD_FLAGS.test(String(a)))) throw new GithubError('setup.secretInArgv', { exit: EXIT.USAGE });
  if (body !== undefined) args.push('--input', '-');
  const out = await ghCall(gh, args, body === undefined ? { secrets } : { input: JSON.stringify(body), secrets });
  if (out.stdout && out.stdout.trim().startsWith('{')) {
    try {
      return parseJsonKeepIds(out.stdout);
    } catch {
      return null;
    }
  }
  return null;
}

// ── the store ───────────────────────────────────────────────────────────────────────────────────────────────────

/** The content repo's default branch. */
export async function defaultBranch(gh, repo) {
  checkRepo(repo);
  const r = await ghJson(gh, `repos/${repo}`);
  const b = r?.default_branch;
  if (typeof b !== 'string' || !/^[A-Za-z0-9._/-]{1,100}$/.test(b)) throw new GithubError('setup.ghOutputUnreadable');
  return b;
}

/** A store file (`STORE_PATHS`), parsed; `null` when absent. Only the file's JSON is returned. */
export async function readStoreFile(gh, repo, which, { branch } = {}) {
  checkRepo(repo);
  const rel = STORE_PATHS[which];
  if (!rel) throw new GithubError('setup.storePathUnknown', { exit: EXIT.USAGE });
  const ref = branch ? `?ref=${encodeURIComponent(branch)}` : '';
  const data = await ghJson(gh, `repos/${repo}/contents/${rel}${ref}`, { notFound: true });
  if (data === null) return null;
  if (typeof data?.content !== 'string' || data.encoding !== 'base64') throw new GithubError('setup.storeFileUnreadable');
  try {
    return JSON.parse(Buffer.from(data.content, 'base64').toString('utf8'));
  } catch {
    throw new GithubError('setup.storeFileUnreadable');
  }
}

/** The contact blocks that may carry a form (`src/lib/urlap/mezok.ts` `KAPCSOLAT_TIPUSOK`; a test keeps them equal). */
export const FORM_BLOCK_TYPES = Object.freeze(['contact-section', 'landing-contact']);
const PAGE_FILE = /^[A-Za-z0-9._-]+\.json$/;

const hasForm = (doc) => Array.isArray(doc?.blocks) && doc.blocks.some((b) => FORM_BLOCK_TYPES.includes(b?.type) && typeof b?.props?.urlap === 'object' && b.props.urlap !== null);

/** Whether any page of the content repo carries a contact form. Stops at the first one; a missing or unparsable page is skipped, any other gh error ends the scan. */
export async function storeHasForm(gh, repo, { branch } = {}) {
  checkRepo(repo);
  const ref = branch ? `?ref=${encodeURIComponent(branch)}` : '';
  const list = await ghJson(gh, `repos/${repo}/contents/content/pages${ref}`, { notFound: true });
  if (!Array.isArray(list)) return false;
  for (const entry of list) {
    if (typeof entry?.name !== 'string' || !PAGE_FILE.test(entry.name)) continue;
    const data = await ghJson(gh, `repos/${repo}/contents/content/pages/${entry.name}${ref}`, { notFound: true });
    if (typeof data?.content !== 'string' || data.encoding !== 'base64') continue;
    try {
      if (hasForm(JSON.parse(Buffer.from(data.content, 'base64').toString('utf8')))) return true;
    } catch {
      /* not a page document */
    }
  }
  return false;
}

// ── webhooks ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The webhook URL of a deployment host. */
export function hookUrl(host) {
  return `https://${host}${HOOK_PATH}`;
}

const sameUrl = (a, b) => typeof a === 'string' && a.replace(/\/+$/, '') === b.replace(/\/+$/, '');

/** The content repo's hooks: `[{id, url}]` (ids as strings). */
export async function listHooks(gh, repo) {
  checkRepo(repo);
  const list = await ghJson(gh, `repos/${repo}/hooks?per_page=100`);
  if (!Array.isArray(list)) throw new GithubError('setup.ghOutputUnreadable');
  return list.filter((h) => typeof h?.id === 'string' && ID_SHAPE.test(h.id)).map((h) => ({ id: h.id, url: h.config?.url ?? null }));
}

/** The hook aimed at `url`, matched by URL; null when none. */
export async function findHook(gh, repo, url) {
  return (await listHooks(gh, repo)).find((h) => sameUrl(h.url, url)) ?? null;
}

/**
 * Creates the hook aimed at `url`, or patches the one already aimed there (never a second one), with `secret`. The
 * body (which holds the secret) goes on stdin only. Returns `{id, created}`.
 */
export async function upsertHook(gh, repo, url, secret) {
  checkRepo(repo);
  if (typeof secret !== 'string' || secret.length < 32) throw new GithubError('setup.generatedSecretInvalid', { exit: EXIT.USAGE });
  const config = { url, content_type: 'json', insecure_ssl: '0', secret };
  const existing = await findHook(gh, repo, url);
  if (existing) {
    await ghWrite(gh, 'PATCH', `repos/${repo}/hooks/${existing.id}`, { active: true, events: ['push'], config }, { secrets: [secret] });
    return { id: existing.id, created: false };
  }
  await ghWrite(gh, 'POST', `repos/${repo}/hooks`, { name: 'web', active: true, events: ['push'], config }, { secrets: [secret] });
  // the write's answer is not trusted for the id: the list is read back
  const back = await findHook(gh, repo, url);
  if (!back) throw new GithubError('setup.hookMissing');
  return { id: back.id, created: true };
}

/** A hook's deliveries: `[{id, event, deliveredAt}]`, ids as strings. */
export async function listDeliveries(gh, repo, hookId) {
  const list = await ghJson(gh, `repos/${repo}/hooks/${hookId}/deliveries?per_page=50`);
  if (!Array.isArray(list)) throw new GithubError('setup.ghOutputUnreadable');
  return list
    .filter((d) => typeof d?.id === 'string' && ID_SHAPE.test(d.id))
    .map((d) => ({ id: d.id, event: d.event ?? null, deliveredAt: d.delivered_at ?? null }));
}

/** The probe's answer read from a delivery: `{probe, code}` of the closed shape, or `unexpected`. */
export function probeAnswer(delivery) {
  const payload = delivery?.response?.payload;
  let body = null;
  try {
    body = typeof payload === 'string' ? JSON.parse(payload) : null;
  } catch {
    body = null;
  }
  if (body && (body.probe === 'pass' || body.probe === 'fail')) {
    const code = PROBE_CODES.includes(body.code) ? body.code : body.probe === 'pass' ? null : 'unexpected';
    return { probe: body.probe, code };
  }
  return { probe: 'fail', code: delivery?.status_code ? 'unexpected' : 'unreachable' };
}

/**
 * Sends a fresh ping to the hook and reads that delivery by id (never an older one, design D3): the deliveries the
 * hook had before the ping are set aside, the new `ping` one is waited for, then read by its id. Returns the probe's
 * `{probe, code, deliveryId}`.
 */
export async function pingProbe(gh, repo, hookId, { sleep = (ms) => new Promise((r) => setTimeout(r, ms)), pollMs = 2000, maxPolls = 30 } = {}) {
  checkRepo(repo);
  if (typeof hookId !== 'string' || !ID_SHAPE.test(hookId)) throw new GithubError('setup.hookMissing');
  const before = new Set((await listDeliveries(gh, repo, hookId)).map((d) => d.id));
  await ghWrite(gh, 'POST', `repos/${repo}/hooks/${hookId}/pings`);
  for (let i = 0; i < maxPolls; i += 1) {
    const fresh = (await listDeliveries(gh, repo, hookId)).find((d) => !before.has(d.id) && d.event === 'ping');
    if (fresh) {
      const delivery = await ghJson(gh, `repos/${repo}/hooks/${hookId}/deliveries/${fresh.id}`);
      if (delivery?.id !== fresh.id) throw new GithubError('setup.deliveryUnreadable');
      return { ...probeAnswer(delivery), deliveryId: fresh.id };
    }
    await sleep(pollMs);
  }
  throw new GithubError('setup.pingNotDelivered');
}

// ── the person's login ──────────────────────────────────────────────────────────────────────────────────────────

/** `gh auth status`: `{ok, scopes}`; `ok: false` when there is no login. The token is never asked for. */
export async function authStatus(gh) {
  let out;
  try {
    out = await gh(['auth', 'status', '-h', 'github.com']);
  } catch (e) {
    if (e?.key === 'setup.ghMissing') throw new GithubError('setup.ghMissing');
    throw new GithubError('setup.ghFailed');
  }
  if (out.code !== 0) return { ok: false, scopes: [] };
  const line = /Token scopes:\s*(.*)/.exec(`${out.stdout ?? ''}\n${out.stderr ?? ''}`)?.[1] ?? '';
  const scopes = line.split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
  return { ok: true, scopes };
}

/**
 * The person's `gh` token, for a child's environment object only (design D3): never printed, never in argv, never
 * on disk. A missing login is `setup.ghLoginMissing`.
 */
export async function ghToken(gh) {
  let out;
  try {
    out = await gh(['auth', 'token']);
  } catch (e) {
    if (e?.key === 'setup.ghMissing') throw new GithubError('setup.ghMissing');
    throw new GithubError('setup.ghFailed');
  }
  const token = String(out.stdout ?? '').trim();
  if (out.code !== 0 || token === '' || /\s/.test(token)) throw new GithubError('setup.ghLoginMissing', { code: 'login_missing' });
  return token;
}
