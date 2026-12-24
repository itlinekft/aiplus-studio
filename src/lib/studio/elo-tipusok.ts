/**
 * THE LIVE-TYPE GATE OF PUBLISHING — `design-to-site` D5 and `live-block-types` D2–D4.
 *
 * Two sources say which tenant block types (`tenant-*`) the LIVE build can render, and a page passes only when both
 * say yes:
 *
 * 1. **The live build itself** (`live-block-types`). The Studio may run a newer commit than the live site (a self-host
 *    site's Studio branch, or a hosted site between two rollouts). Before a page with a tenant type is published or
 *    made visible, the Studio asks the site's public address `GET /api/block-types/?types=…` (`liveTypes`). Three
 *    outcomes, never an open gate (principle 2): `answered` (the list decides), `too-old` (the live build has no such
 *    route), `unreachable`. On the last two only the types in `design/elo.json` count as live, none without the file.
 * 2. **`design/elo.json`** (`design-to-site` D5): the tenant block types the live LAYOUT declares, written by a design
 *    install and updated by its go-live. While a converted design waits on the Studio branch, a draft that uses one
 *    of its types is refused. No file: this source says nothing. An unreadable file: fail closed, no tenant type
 *    counts.
 *
 * The refusal is one fixed sentence that names the way out (principle 6); the type names go to the log. Egress: only
 * the site's own public host and at most one https redirect target that keeps the path and the query. Nothing is
 * stored: the answer lives in the plan's memo.
 */
import type { ContentStore } from '../content-store/contract.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { TENANT_PREFIX, isTenantName, mapLegacyTenantName } from '../blocks/tenant-names.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { ASKABLE_TYPE_NAME, MAX_ASKED_TYPES } from '../blocks/block-types-presence.ts';
import { berloTipusCimkek } from '../blocks/berlo-tipusok.ts';
import { siteUrlFeloldas } from '../site-url.ts';
import { berlo } from '../../tenant/index.ts';
import { sajatVonalon } from './sajat-vonal.ts';

const LABEL = '[studio:elo-tipusok]';
export const ELO_KULCS = 'design/elo.json';
/** The Hungarian refusal sentence (`studio.publishGate.newDesignNotLive`), kept for the callers and tests that compare. */
export const ELO_MONDAT = resolveCopy('studio.publishGate.newDesignNotLive', {}, 'hu');

export type EloTipusok = { readonly schema: 1; readonly blokkTipusok: readonly string[] };

/**
 * The tenant block types the live layout declares, or `null` when no design install is pending. The list values are
 * mapped from the legacy `berlo-` spelling (`english-public-names` D4); the key stays `blokkTipusok`.
 */
export async function eloBlokkTipusok(store: ContentStore): Promise<ReadonlySet<string> | null> {
  const d = await store.read(ELO_KULCS);
  if (d === null) return null;
  try {
    const j = JSON.parse(new TextDecoder().decode(d.bytes)) as Partial<EloTipusok>;
    if (!Array.isArray(j.blokkTipusok)) throw new Error('no blokkTipusok array');
    return new Set(j.blokkTipusok.map((t) => mapLegacyTenantName(String(t))));
  } catch (e) {
    console.warn(`${LABEL} ${ELO_KULCS} unreadable (${e instanceof Error ? e.message : 'unknown'}): only core block types may be published`);
    return new Set();
  }
}

/**
 * The `design/elo.json` half alone: the fixed refusal when the document uses a tenant block type the live layout lacks,
 * otherwise `null`. The publish builders call `liveTypeRefusal`, which asks the live build too; this stays for the
 * callers that check a document against the pending design only.
 */
export function eloTipusHiba(
  doc: PageDocument,
  elo: ReadonlySet<string> | null,
  page: string,
  locale: string,
  lang: CopyLang = 'hu',
): string | null {
  if (elo === null) return null;
  const hianyzo = [...new Set(doc.blocks.map((b) => b.type).filter((t) => isTenantName(t) && !elo.has(t)))];
  if (hianyzo.length === 0) return null;
  console.warn(`${LABEL} publish refused: ${page} (${locale}) uses ${hianyzo.length} type(s) the live layout lacks: ${hianyzo.join(', ')}`);
  return resolveCopy('studio.publishGate.newDesignNotLive', {}, lang);
}

// ══════════════════════════════════════════════════════════════════════════
// THE LIVE BUILD'S OWN ANSWER — `live-block-types` D2–D4
// ══════════════════════════════════════════════════════════════════════════

/** What the live build said about the asked types. */
export type LiveTypesResult =
  | { readonly outcome: 'answered'; readonly present: readonly string[] }
  | { readonly outcome: 'too-old' }
  | { readonly outcome: 'unreachable' };

/**
 * The probe's seat on a plan (design D3): the answers already got, keyed by the sorted type set, so one plan asks once
 * per distinct set. `fetchImpl` is for tests; production uses the global `fetch`.
 */
export type LiveProbe = { memo: Map<string, LiveTypesResult>; fetchImpl?: typeof fetch };

/** A probe seat with nothing asked yet. */
export const freshLiveProbe = (): LiveProbe => ({ memo: new Map() });

/** One attempt's time limit; an attempt that fails this way is retried once (design D2). */
export const LIVE_PROBE_TIMEOUT_MS = 3000;
/** The largest answer body read. A real answer to 20 names is under 2 KB. */
export const LIVE_PROBE_BODY_CAP = 16 * 1024;
const PROBE_PATH = '/api/block-types/';

const TOO_OLD: LiveTypesResult = { outcome: 'too-old' };
const UNREACHABLE: LiveTypesResult = { outcome: 'unreachable' };
const REDIRECTS: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);
/** A status that says "not now" rather than "no such route": the caller retries, and the sentence says try later. */
const notNow = (status: number): boolean => status >= 500 || status === 408 || status === 429;

/** The host without a leading `www.`: a custom domain's 308 may add or drop it, and nothing else. */
const bareHost = (host: string): string => host.toLowerCase().replace(/^www\./, '');

/**
 * The redirect target when it is the same resource over https on the same site (a custom domain's 308, which may add
 * or drop `www.`), else `null`. Another host is never followed: its answer would open the gate.
 */
function sameResourceOverHttps(asked: URL, location: string | null): URL | null {
  if (location === null || location === '') return null;
  let next: URL;
  try {
    next = new URL(location, asked);
  } catch {
    return null;
  }
  if (next.protocol !== 'https:' || next.username !== '' || next.password !== '') return null;
  if (bareHost(next.hostname) !== bareHost(asked.hostname)) return null;
  if (next.pathname !== asked.pathname) return null;
  const params = [...next.searchParams];
  if (params.length !== 1 || next.searchParams.get('types') !== asked.searchParams.get('types')) return null;
  return next;
}

/** The body as text, or `null` when it is larger than `cap`. */
async function cappedText(res: Response, cap: number): Promise<string | null> {
  const declared = Number(res.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > cap) {
    await res.body?.cancel().catch(() => undefined);
    return null;
  }
  if (res.body === null) return '';
  const reader = res.body.getReader();
  const bytes = new Uint8Array(cap);
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.byteLength > cap) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    bytes.set(value, size);
    size += value.byteLength;
  }
  return new TextDecoder().decode(bytes.subarray(0, size));
}

/** The closed shape `{ schema: 1, present: string[] }` with every name among the asked ones, else `null`. */
function parsePresence(text: string, asked: readonly string[]): string[] | null {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return null;
  }
  if (j === null || typeof j !== 'object' || Array.isArray(j)) return null;
  const o = j as Record<string, unknown>;
  if (Object.keys(o).length !== 2 || o.schema !== 1 || !Array.isArray(o.present)) return null;
  const askedSet = new Set(asked);
  const present: string[] = [];
  for (const n of o.present) {
    if (typeof n !== 'string' || !askedSet.has(n)) return null;
    if (!present.includes(n)) present.push(n);
  }
  return present;
}

/** One request for at most `MAX_ASKED_TYPES` names, with at most one followed redirect, inside one time limit. */
async function askOnce(siteUrl: string, names: readonly string[], fetchImpl: typeof fetch, timeoutMs: number): Promise<LiveTypesResult> {
  try {
    const url = new URL(`${PROBE_PATH}?types=${names.join(',')}`, siteUrl);
    const init: RequestInit = {
      method: 'GET',
      cache: 'no-store',
      redirect: 'manual',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    };
    let res = await fetchImpl(url.href, init);
    if (REDIRECTS.has(res.status)) {
      const next = sameResourceOverHttps(url, res.headers.get('location'));
      await res.body?.cancel().catch(() => undefined);
      if (next === null) return TOO_OLD;
      res = await fetchImpl(next.href, init);
    }
    if (notNow(res.status)) {
      await res.body?.cancel().catch(() => undefined);
      return UNREACHABLE;
    }
    if (res.status !== 200) {
      // a 404 (no such route), a second redirect, or anything else that is not this route's answer
      await res.body?.cancel().catch(() => undefined);
      return TOO_OLD;
    }
    const text = await cappedText(res, LIVE_PROBE_BODY_CAP);
    const present = text === null ? null : parsePresence(text, names);
    return present === null ? TOO_OLD : { outcome: 'answered', present };
  } catch {
    // no connection, a time-out, a body that broke off, or a site address that is no URL
    return UNREACHABLE;
  }
}

/**
 * Which of `names` (tenant block types, already mapped from the legacy spelling) the live build at `siteUrl` has.
 *
 * `GET <siteUrl>/api/block-types/?types=a,b` (slashed: the slash-less path answers 308), `cache: 'no-store'`,
 * `redirect: 'manual'` with at most one followed https redirect to the same path and query, a 16 KB body cap, a
 * closed-shape parse, and every returned name checked against the asked ones. An attempt that got no answer in time
 * (or a 5xx) is made once more. Never throws.
 *
 * A name the route would refuse (not `^tenant-[a-z0-9-]{1,60}$`) is not asked and is never reported present.
 */
export async function liveTypes(
  siteUrl: string,
  names: readonly string[],
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = LIVE_PROBE_TIMEOUT_MS,
): Promise<LiveTypesResult> {
  const askable = [...new Set(names)].filter((n) => ASKABLE_TYPE_NAME.test(n)).sort();
  const present: string[] = [];
  for (let i = 0; i < askable.length; i += MAX_ASKED_TYPES) {
    const chunk = askable.slice(i, i + MAX_ASKED_TYPES);
    let r = await askOnce(siteUrl, chunk, fetchImpl, timeoutMs);
    if (r.outcome === 'unreachable') r = await askOnce(siteUrl, chunk, fetchImpl, timeoutMs);
    if (r.outcome !== 'answered') return r;
    present.push(...r.present);
  }
  return { outcome: 'answered', present };
}

/** The refusal's sentence family; the self-host or hosted variant is chosen where the sentence is resolved. */
export type LiveGateKey = 'notLiveYet' | 'liveTooOld' | 'liveUnreachable' | 'newDesignNotLive';
export type LiveGateRefusal = { readonly missing: readonly string[]; readonly key: LiveGateKey };

/**
 * THE DECISION, pure (design D2). `pageTypes`: the block types of the document that would become public; `probe`: what
 * the live build said; `eloSet`: the types in `design/elo.json`, or `null` without the file.
 *
 * - `answered`: a tenant type the live build lacks refuses (`notLiveYet`); when it has them all, `design/elo.json`
 *   must pass too (`newDesignNotLive`, the pending design install).
 * - `too-old`, `unreachable`: only the types in `design/elo.json` count as live, none without the file. A type on an
 *   already published page does not count: the public read renders such a page without the block, so it proves nothing.
 * - No tenant type: `null`, whatever the probe said.
 */
export function liveGate(pageTypes: readonly string[], probe: LiveTypesResult, eloSet: ReadonlySet<string> | null): LiveGateRefusal | null {
  const tenant = [...new Set(pageTypes.filter(isTenantName))];
  if (tenant.length === 0) return null;
  const outsideDesign = eloSet === null ? [] : tenant.filter((t) => !eloSet.has(t));
  if (probe.outcome === 'answered') {
    const live = new Set(probe.present);
    const notLive = tenant.filter((t) => !live.has(t));
    if (notLive.length > 0) return { missing: notLive, key: 'notLiveYet' };
    return outsideDesign.length > 0 ? { missing: outsideDesign, key: 'newDesignNotLive' } : null;
  }
  const unconfirmed = eloSet === null ? tenant : outsideDesign;
  if (unconfirmed.length === 0) return null;
  return { missing: unconfirmed, key: probe.outcome === 'too-old' ? 'liveTooOld' : 'liveUnreachable' };
}

/**
 * The refusal's fixed sentence. `label`: the Studio label of the first missing type; `ownLine`: whether the site runs
 * on the person's own GitHub and Vercel (`sajatVonalon()`), which decides who the way out names.
 */
export function liveGateSentence(key: LiveGateKey, label: string, ownLine: boolean, lang: CopyLang = 'hu'): string {
  if (key === 'newDesignNotLive') return resolveCopy('studio.publishGate.newDesignNotLive', {}, lang);
  if (key === 'liveUnreachable') return resolveCopy('studio.publishGate.liveUnreachable', { label }, lang);
  return resolveCopy(`studio.publishGate.${key}${ownLine ? 'SelfHost' : 'Hosted'}`, { label }, lang);
}

/** The site's public address: the tenant's own, or the verified own domain (`STUDIO_SITE_URL`); the same as `SITE_URL`. */
let siteUrlMemo: string | undefined;
const liveSiteUrl = (): string => (siteUrlMemo ??= siteUrlFeloldas(process.env, berlo.azonossag.siteUrl));

/** The Studio label of a tenant type; a type this build does not declare is named by its own word. */
const typeLabel = (type: string): string => berloTipusCimkek()[type] ?? type.slice(TENANT_PREFIX.length);

/** What the live-type gate found: the door's fixed sentence, and the types the live build cannot be shown to have. */
export type LiveTypeFinding = { readonly sentence: string; readonly key: LiveGateKey; readonly missing: readonly string[] };

/**
 * THE GATE the publish builders call, with its data: the fixed refusal and the missing types when `doc` uses a tenant
 * block type the live build cannot be shown to have, otherwise `null`. Asks the live build at most once per distinct
 * type set of `liveProbe` (a document with core types only makes no request), then decides with `liveGate`. Never
 * skipped by environment.
 */
export async function liveTypeFinding(
  doc: PageDocument,
  elo: ReadonlySet<string> | null,
  page: string,
  locale: string,
  lang: CopyLang = 'hu',
  liveProbe: LiveProbe = freshLiveProbe(),
): Promise<LiveTypeFinding | null> {
  const tenant = [...new Set(doc.blocks.map((b) => b.type).filter(isTenantName))].sort();
  if (tenant.length === 0) return null;
  const memoKey = tenant.join(',');
  let probe = liveProbe.memo.get(memoKey);
  if (probe === undefined) {
    probe = await liveTypes(liveSiteUrl(), tenant, liveProbe.fetchImpl);
    liveProbe.memo.set(memoKey, probe);
  }
  const refusal = liveGate(tenant, probe, elo);
  if (refusal === null) return null;
  console.warn(
    `${LABEL} publish refused: ${page} (${locale}) live build ${probe.outcome}, ${refusal.key}, ${refusal.missing.length} type(s): ${refusal.missing.join(', ')}`,
  );
  return {
    sentence: liveGateSentence(refusal.key, typeLabel(refusal.missing[0]), sajatVonalon(), lang),
    key: refusal.key,
    missing: refusal.missing,
  };
}

/** The gate's sentence alone (`liveTypeFinding`), for the callers that only refuse. */
export async function liveTypeRefusal(
  doc: PageDocument,
  elo: ReadonlySet<string> | null,
  page: string,
  locale: string,
  lang: CopyLang = 'hu',
  liveProbe: LiveProbe = freshLiveProbe(),
): Promise<string | null> {
  return (await liveTypeFinding(doc, elo, page, locale, lang, liveProbe))?.sentence ?? null;
}
