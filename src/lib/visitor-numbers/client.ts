/**
 * THE STUDIO'S VISITOR-NUMBERS CLIENT — `visitor-numbers` D6.
 *
 * The hosted Studio asks the central box (the token service, `POST /v1/visitor-numbers`) for its own site's Vercel Web
 * Analytics numbers. The request is `{ repo, ts, nonce, site, days? }`, signed with the deployment's WRITE request
 * secret over the box canonical with kind `visitor-numbers` and the body's sha256 — the Search Console client's shape,
 * and the same settings (`STUDIO_CONTENT_TOKEN_SERVICE_URL`, `STUDIO_CONTENT_TOKEN_SECRET`, `STUDIO_CONTENT_REPO`, the
 * canonical `SITE_URL`). On the self-host line the box is never called: the person's own Vercel connector carries it.
 *
 * - **The answer is projected, not trusted:** only the known fields are read, each type-checked; an extra field from a
 *   newer service is ignored, a wrong type reads as `unavailable`.
 * - **One state** of six; the MCP module turns it into one next step in the person's language.
 * - ⚠ The secret and the signature never reach a log or an answer; the log has codes and counts only.
 *
 * Pure apart from the injected `fetch`: `node --test` loads it. ⚠ Imports RELATIVE with extensions.
 */
import { createHash, createHmac, randomBytes } from 'node:crypto';

const LOG = '[visitor-numbers]';
export const VISITOR_TIMEOUT_MS = 25_000;
export const DAYS = [7, 28, 90] as const;
export type Days = (typeof DAYS)[number];

export type VisitorSettings = {
  readonly url: string | undefined;
  readonly secret: string | undefined;
  readonly repo: string | undefined;
  /** The canonical site URL (`SITE_URL`): the site whose numbers are read. */
  readonly site: string;
  /** The deployment runs on the person's own GitHub and Vercel (`sajat-vonal.ts`). */
  readonly selfHost: boolean;
};

export function visitorSettingsEnv(env: Record<string, string | undefined>, site: string, selfHost: boolean): VisitorSettings {
  return {
    url: env.STUDIO_CONTENT_TOKEN_SERVICE_URL?.trim() || undefined,
    secret: env.STUDIO_CONTENT_TOKEN_SECRET?.trim() || undefined,
    repo: env.STUDIO_CONTENT_REPO?.trim() || undefined,
    site,
    selfHost,
  };
}

/** The canonical the token service verifies (`services/token-service/src/visitor-numbers.ts` `visitorCanonical`). */
export function visitorCanonical(k: { repo: string; ts: number; nonce: string }, bodySha256: string): string {
  return JSON.stringify({ repo: k.repo, scope: 'write', ts: k.ts, nonce: k.nonce, kind: 'visitor-numbers', body_sha256: bodySha256 });
}

function urlAllowed(raw: string): boolean {
  try {
    const u = new URL(raw);
    const local = u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
    return (u.protocol === 'https:' || local) && !u.username && !u.password;
  } catch {
    return false;
  }
}

export type VisitorState = 'self_host' | 'not_configured' | 'unavailable' | 'binding_unproven' | 'analytics_off' | 'connected';

export type Counts = { readonly visitors: number; readonly pageviews: number };
export type VisitorNumbers = {
  readonly range: { readonly from: string; readonly to: string; readonly days: Days };
  readonly totals: Counts;
  readonly topPages: readonly (Counts & { readonly path: string })[];
  readonly topReferrers: readonly (Counts & { readonly host: string })[];
  readonly daily: readonly (Counts & { readonly date: string })[];
};

export type VisitorResult =
  | { readonly state: Exclude<VisitorState, 'connected'>; readonly days: Days }
  | ({ readonly state: 'connected'; readonly days: Days } & VisitorNumbers);

/**
 * The page paths and referrer hosts are written by visitors (foreign text, `aiplus-foreign-text.md`): the client applies
 * the box's shape checks again, so an older or a wrong box cannot pass a sentence through as a path or a host.
 */
export const OTHER_PATH = '(other)';
const PATH_SHAPE = /^\/[\x21-\x7e]{0,299}$/;
const HOST_SHAPE = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
const shapeOf = { path: (k: string) => (PATH_SHAPE.test(k) ? k : OTHER_PATH), host: (k: string) => (HOST_SHAPE.test(k) ? k : ''), date: (k: string) => k };

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

function counts(v: unknown): Counts | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  return isCount(o.visitors) && isCount(o.pageviews) ? { visitors: o.visitors, pageviews: o.pageviews } : null;
}

function rows<K extends 'path' | 'host' | 'date'>(v: unknown, key: K, max: number): (Counts & Record<K, string>)[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  const out: (Counts & Record<K, string>)[] = [];
  for (const r of v) {
    const c = counts(r);
    const k = (r as Record<string, unknown> | null)?.[key];
    if (c === null || typeof k !== 'string' || k.length > 300 || (key === 'date' && !isDate(k))) return null;
    out.push({ ...c, [key]: shapeOf[key](k) } as Counts & Record<K, string>);
  }
  return out;
}

/** The box's answer, projected. `null`: a shape this client does not know (read as `unavailable`). */
export function projectAnswer(j: unknown, days: Days): VisitorResult | null {
  if (typeof j !== 'object' || j === null || Array.isArray(j)) return null;
  const o = j as Record<string, unknown>;
  if (o.ok === false) return o.error === 'project_not_found' || o.error === 'vercel_error' ? { state: 'unavailable', days } : null;
  if (o.ok !== true) return null;
  if (o.configured === false) return { state: 'not_configured', days };
  if (o.configured !== true) return null;
  if (o.bound === false) return { state: 'binding_unproven', days };
  if (o.bound !== true) return null;
  if (o.analytics === 'off') return { state: 'analytics_off', days };
  if (o.analytics !== 'on') return null;
  const r = o.range as Record<string, unknown> | undefined;
  const totals = counts(o.totals);
  const topPages = rows(o.topPages, 'path', 10);
  const topReferrers = rows(o.topReferrers, 'host', 10);
  const daily = rows(o.daily, 'date', 100);
  if (!r || !isDate(r.from) || !isDate(r.to) || r.days !== days || !totals || !topPages || !topReferrers || !daily) return null;
  return { state: 'connected', days, range: { from: r.from, to: r.to, days }, totals, topPages, topReferrers, daily };
}

/** One signed call. Never throws: every failure is a state. */
export async function readVisitorNumbers(
  s: VisitorSettings,
  days: Days,
  fetchFn: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<VisitorResult> {
  const done = (r: VisitorResult): VisitorResult => {
    console.info(`${LOG} state=${r.state} days=${days}`);
    return r;
  };
  if (s.selfHost) return done({ state: 'self_host', days });
  if (!s.url || !s.secret || !s.repo) return done({ state: 'not_configured', days });
  if (!urlAllowed(s.url)) {
    console.warn(`${LOG} STUDIO_CONTENT_TOKEN_SERVICE_URL must be https:// (http://127.0.0.1 on a local run)`);
    return done({ state: 'not_configured', days });
  }
  const k = { repo: s.repo, ts: Math.floor(now() / 1000), nonce: randomBytes(16).toString('hex'), site: s.site.replace(/\/+$/, ''), days };
  const body = JSON.stringify(k);
  const signature = createHmac('sha256', s.secret).update(visitorCanonical(k, createHash('sha256').update(body).digest('hex'))).digest('hex');
  let r: Response;
  try {
    r = await fetchFn(`${s.url.replace(/\/+$/, '')}/v1/visitor-numbers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-aiplus-signature': signature },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(VISITOR_TIMEOUT_MS),
    });
  } catch (e) {
    console.warn(`${LOG} the box did not answer (${e instanceof Error ? e.name : 'unknown'})`);
    return done({ state: 'unavailable', days });
  }
  let j: unknown = null;
  try {
    j = await r.json();
  } catch {
    j = null;
  }
  // 401 is the box's fixed refusal, 502 a Vercel failure: the person cannot fix either, the operator can.
  if (r.status !== 200 && r.status !== 502) {
    console.warn(`${LOG} HTTP ${r.status}`);
    return done({ state: 'unavailable', days });
  }
  const p = projectAnswer(j, days);
  if (p === null) console.warn(`${LOG} HTTP ${r.status}, an answer of unknown shape`);
  return done(p ?? { state: 'unavailable', days });
}
