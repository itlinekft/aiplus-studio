/**
 * A named snapshot of the whole site, and its two-phase restore — `r2-site-snapshot` (design D1–D7).
 *
 * A snapshot is a small record in the content repo (`site-snapshots/<id>.json`) that names the commit the site was at.
 * The content itself is the repo's own history (`ContentStore.history`); a store without one answers
 * `nincs_elozmeny_tar` and nothing is promised.
 *
 * The restore is TWO-PHASE (`terv.ts` `ketFazisu`): without a plan id it returns the plan and a warning written HERE,
 * from the catalogue (`ajto-terv.ts` D3: the agent shows it unchanged), and writes nothing; with the current plan id it
 * applies exactly that plan, after the person's yes (`studio-agent-live-boundary`). It changes the live site, so it
 * needs `content.publish`. Every document it brings back is validated first; the changes and an automatic
 * before-restore snapshot land in ONE commit, so the restore is undone by restoring that snapshot.
 *
 * ⚠ What „the whole site” is, is a CLOSED list (`SITE_SNAPSHOT_SCOPE`, D2). `editors.json` is never in it, whatever the
 * list says (`content-scope.ts`), and neither are the snapshot records themselves.
 *
 * ⚠ The imports are RELATIVE (the studio modules are loaded by Node tests).
 */
import { isPublished, type PageDocument } from '../blocks/block-model.ts';
import { validateStoredDocument } from '../blocks/read.ts';
import { validateArticle } from '../cms/article-document.ts';
import type { ArticleDocument } from '../cms/article-document.ts';
import { ContentHistoryTruncatedError, ContentStoreConflictError, type ContentStore, type ContentWrite } from '../content-store/contract.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { validateNavDocument } from '../nav/nav-model.ts';
import { validateKeret } from '../oldal-keret/keret.ts';
import { validateCeg } from '../oldal/ceg.ts';
import { validateBeallitas, validateSarokkartya } from '../sarokkartya/kartya.ts';
import { withAudit, type AuditContext } from './audit/index.ts';
import { MissingCapabilityError, requireCapability } from './authz.ts';
import { assertContentWriteScope, isDeniedForContentWrite } from './content-scope.ts';
import { formatServerTime } from './page-history-view.ts';
import { storeErrorSentence } from './store-error.ts';
import type { ApiHibaKod } from './error-codes.ts';
import { ketFazisu } from './terv.ts';
import type { Subject } from './types.ts';
import { mapPageValue } from '../blocks/parse-page.ts';

/** Where the snapshot records live (D1). Never in the scope, never mirrored (D8). */
export const SNAPSHOTS_PREFIX = 'site-snapshots/';
export const snapshotKey = (id: string): string => `${SNAPSHOTS_PREFIX}${id}.json`;

/** A name's bounds (D1). */
export const SNAPSHOT_NAME_MAX = 80;
/** The list's page size (D6): a product limit of one answer, the same for every company profile. */
export const SNAPSHOT_LIST_DEFAULT = 20;
export const SNAPSHOT_LIST_MAX = 50;
/**
 * At most this many changed documents per restore (D4). Its own limit, not the store's `COMPARE_FILE_CAP` (300, the
 * conflict classifier's): every listed document costs one read at plan time and one at apply time, inside one request.
 */
export const RESTORE_MAX_CHANGES = 100;
/** How many snapshot-side documents the apply reads at once (D5). */
const READ_CONCURRENCY = 8;

/** The kinds of document a snapshot covers (D2). */
export type SiteDocKind = 'page' | 'article' | 'menu' | 'company' | 'frame' | 'cornerCard' | 'image';

const PREFIX_KINDS: readonly (readonly [string, SiteDocKind])[] = [
  ['pages/', 'page'],
  ['pages-draft/', 'page'],
  ['pages-archive/', 'page'],
  ['articles/', 'article'],
  ['articles-draft/', 'article'],
  ['articles-archive/', 'article'],
  ['sarokkartyak/', 'cornerCard'],
  ['media/', 'image'],
];
const EXACT_KINDS: readonly (readonly [RegExp, SiteDocKind])[] = [
  [/^nav\.[a-z]{2}\.json$/, 'menu'],
  [/^ceg\.json$/, 'company'],
  [/^oldal-keret(?:-draft)?\.[a-z]{2}\.json$/, 'frame'],
  [/^sarokkartya\.json$/, 'cornerCard'],
];

/**
 * THE SCOPE (D2): which content-repo keys „the whole site” is. A closed list; everything else (editors, integrations,
 * settings, design state, brand kit, social posts, guidance, the snapshot records) is outside, on purpose.
 */
export const SITE_SNAPSHOT_SCOPE = {
  prefixes: PREFIX_KINDS.map(([p]) => p),
  exact: EXACT_KINDS.map(([r]) => r.source),
} as const;

/** The kind of an in-scope key, or `null` when the key is outside the scope. */
export function siteDocKind(key: string): SiteDocKind | null {
  if (!key.endsWith('.json') || key.startsWith(SNAPSHOTS_PREFIX) || isDeniedForContentWrite(key)) return null;
  for (const [prefix, kind] of PREFIX_KINDS) {
    // One level only for the media records and the cards; pages and articles are flat too (`pages/a__b.hu.json`).
    if (key.startsWith(prefix) && !key.slice(prefix.length).includes('/')) return kind;
  }
  for (const [re, kind] of EXACT_KINDS) if (re.test(key)) return kind;
  return null;
}
export const inSiteScope = (key: string): boolean => siteDocKind(key) !== null;

export type SnapshotKind = 'manual' | 'before-restore';

/** One snapshot record (D1). Closed shape (principle 12). */
export type SiteSnapshot = {
  readonly v: 1;
  readonly id: string;
  readonly name: string;
  readonly oid: string;
  readonly at: string;
  readonly kind: SnapshotKind;
  readonly restoredFrom?: string;
};

const ID_RE = /^\d{8}-\d{6}-[0-9a-f]{7}(?:-\d)?$/;
/** Whether a string has a snapshot id's shape: only such an id is named in an audit resource. */
export const isSnapshotId = (id: string): boolean => ID_RE.test(id);
const OID_RE = /^[0-9a-f]{7,64}$/i;

/** A record's bytes → the record, or `null` when it is not one (a malformed record is skipped, never trusted). */
export function parseSnapshot(bytes: Uint8Array): SiteSnapshot | null {
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const allowed = new Set(['v', 'id', 'name', 'oid', 'at', 'kind', 'restoredFrom']);
  if (Object.keys(r).some((k) => !allowed.has(k))) return null;
  if (r.v !== 1 || typeof r.id !== 'string' || !ID_RE.test(r.id)) return null;
  if (typeof r.name !== 'string' || nameProblem(r.name) !== null) return null;
  if (typeof r.oid !== 'string' || !OID_RE.test(r.oid)) return null;
  if (typeof r.at !== 'string' || Number.isNaN(Date.parse(r.at))) return null;
  if (r.kind !== 'manual' && r.kind !== 'before-restore') return null;
  if (r.restoredFrom !== undefined && (typeof r.restoredFrom !== 'string' || !ID_RE.test(r.restoredFrom))) return null;
  return {
    v: 1,
    id: r.id,
    name: r.name,
    oid: r.oid,
    at: r.at,
    kind: r.kind,
    ...(r.restoredFrom !== undefined ? { restoredFrom: r.restoredFrom as string } : {}),
  };
}

/** Why a name is refused, or `null` (D1): 1–80 characters after trimming, one line, no control character. */
function nameProblem(name: string): 'empty' | 'long' | 'control' | null {
  const n = name.trim();
  if (n.length === 0) return 'empty';
  if ([...n].length > SNAPSHOT_NAME_MAX) return 'long';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(n)) return 'control';
  return null;
}

/** The id (D1): UTC `yyyymmdd-hhmmss` + the commit's first 7 characters, sortable and free of person text. */
export function snapshotId(at: Date, oid: string, n = 0): string {
  const iso = at.toISOString();
  const stamp = `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}-${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}`;
  return `${stamp}-${oid.slice(0, 7).toLowerCase()}${n > 0 ? `-${n}` : ''}`;
}

type Lang = CopyLang | undefined;
const t = (key: string, vars: Record<string, string | number>, lang: Lang) => resolveCopy(`mcp.siteSnapshot.${key}`, vars, lang);

export type SnapshotRefusal = { readonly ok: false; readonly error: ApiHibaKod; readonly message: string };
const refuse = (error: ApiHibaKod, message: string): SnapshotRefusal => ({ ok: false, error, message });

/** The dependencies of every snapshot operation; the same three as a save's, plus an injectable clock. */
export type SnapshotDeps = {
  readonly store: ContentStore;
  readonly subject: Subject;
  readonly audit: AuditContext;
  readonly lang?: CopyLang;
  readonly now?: () => Date;
};

/** A thrown capability, conflict or store-host error → its named refusal; anything else stays thrown. */
function refusalOf(err: unknown, lang: Lang): SnapshotRefusal {
  if (err instanceof MissingCapabilityError) return refuse('nincs_jogosultsag', err.message);
  if (err instanceof ContentStoreConflictError) return refuse('draft_conflict', t('conflict', {}, lang));
  const sentence = storeErrorSentence(err, lang);
  if (sentence !== null) return refuse('iras_sikertelen', sentence);
  throw err;
}

const shortOid = (oid: string) => oid.slice(0, 7);

/** The view of a record in an answer: never more than the person needs. */
const view = (s: SiteSnapshot) => ({ id: s.id, name: s.name, at: s.at, kind: s.kind, oid: shortOid(s.oid) });

// ── Create (D1) ────────────────────────────────────────────────────────────────────────────────────────────────────

export async function createSiteSnapshot(
  f: SnapshotDeps,
  k: { name: string },
): Promise<{ ok: true; snapshot: ReturnType<typeof view>; message: string } | SnapshotRefusal> {
  const lang = f.lang;
  if (f.store.history === undefined) return refuse('nincs_elozmeny_tar', t('noHistoryStore', {}, lang));
  const problem = nameProblem(k.name);
  if (problem !== null) return refuse('snapshot_name_invalid', t('nameInvalid', { max: SNAPSHOT_NAME_MAX }, lang));
  const name = k.name.trim();
  try {
    requireCapability(f.subject, 'content.write');
    const at = (f.now ?? (() => new Date()))();
    // The anchor first: the record names the head the person saw, and the commit is CAS-anchored on it.
    const anchor = await f.store.head();
    let id = snapshotId(at, anchor.oid);
    for (let n = 2; (await f.store.read(snapshotKey(id))) !== null; n += 1) {
      if (n > 9) throw new Error('[site-snapshot] ten snapshots of one commit in one second');
      id = snapshotId(at, anchor.oid, n);
    }
    const record: SiteSnapshot = { v: 1, id, name, oid: anchor.oid, at: at.toISOString(), kind: 'manual' };
    const key = snapshotKey(id);
    assertContentWriteScope([key]);
    await withAudit(f.subject, { action: 'site.snapshot', resource: key }, f.audit, () =>
      f.store.commit([{ op: 'put', path: key, bytes: encodeRecord(record) }], {
        message: `studio: mentés az oldalról — „${name}”`,
        expectedVersion: anchor,
      }),
    );
    return { ok: true, snapshot: view(record), message: t('created', { name, at: formatServerTime(record.at) }, lang) };
  } catch (err) {
    return refusalOf(err, lang);
  }
}

const encodeRecord = (r: SiteSnapshot) => new TextEncoder().encode(`${JSON.stringify(r, null, 2)}\n`);

// ── List (D6) ──────────────────────────────────────────────────────────────────────────────────────────────────────

async function readAllSnapshots(store: ContentStore): Promise<{ snapshots: SiteSnapshot[]; skipped: number }> {
  const keys = await store.list(SNAPSHOTS_PREFIX);
  const snapshots: SiteSnapshot[] = [];
  let skipped = 0;
  // Read a few at a time: the records only grow (every restore adds one).
  const docs: (Awaited<ReturnType<ContentStore['read']>>)[] = [];
  for (let i = 0; i < keys.length; i += READ_CONCURRENCY) {
    docs.push(...(await Promise.all(keys.slice(i, i + READ_CONCURRENCY).map((k) => store.read(k)))));
  }
  for (const [i, key] of keys.entries()) {
    const doc = docs[i]!;
    const s = doc === null ? null : parseSnapshot(doc.bytes);
    // A record whose id is not its file name is not trusted either: the id is how a restore finds it.
    if (s === null || snapshotKey(s.id) !== key) skipped += 1;
    else snapshots.push(s);
  }
  snapshots.sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  return { snapshots, skipped };
}

export async function listSiteSnapshots(
  store: ContentStore,
  k: { limit?: number; page?: number },
  lang?: CopyLang,
): Promise<
  | { ok: true; snapshots: ReturnType<typeof view>[]; page: number; more: boolean; skipped: number; message: string }
  | SnapshotRefusal
> {
  if (store.history === undefined) return refuse('nincs_elozmeny_tar', t('noHistoryStore', {}, lang));
  const limit = Math.min(Math.max(Math.trunc(k.limit ?? SNAPSHOT_LIST_DEFAULT), 1), SNAPSHOT_LIST_MAX);
  const page = Math.max(Math.trunc(k.page ?? 1), 1);
  const { snapshots, skipped } = await readAllSnapshots(store);
  const slice = snapshots.slice((page - 1) * limit, page * limit);
  return {
    ok: true,
    snapshots: slice.map(view),
    page,
    more: snapshots.length > page * limit,
    skipped,
    message: snapshots.length === 0 ? t('listEmpty', {}, lang) : t('listed', { count: snapshots.length }, lang),
  };
}

// ── Restore: plan (D4) and apply (D5) ──────────────────────────────────────────────────────────────────────────────

export type SiteChange = {
  readonly key: string;
  readonly kind: SiteDocKind;
  readonly change: 'restore' | 'addBack' | 'remove';
  /**
   * Which layer the document is: `live` is what visitors are served (or the shared menu, company, frame, corner cards,
   * image notes), `draft` an editor's unpublished draft, `archive` an archived page or article. Without it Claude read a
   * published heading's restore as „taken out of the draft”.
   */
  readonly layer: SiteDocLayer;
  /** A published page or article whose visibility to visitors flips with the restore (D4, the Sonnet pass). */
  readonly visibility?: 'goesLive' | 'goesHidden';
};

/** Whether a published page or article document is visible to a visitor now (`isPublished`); unreadable → hidden. */
function visibleNow(bytes: Uint8Array | null, now: Date): boolean {
  if (bytes === null) return false;
  try {
    const doc = JSON.parse(new TextDecoder().decode(bytes)) as { publishAt?: string | null };
    return isPublished({ publishAt: doc.publishAt } as PageDocument, now);
  } catch {
    return false;
  }
}

/** Only the served layer decides what a visitor sees: `pages/` and `articles/`, not drafts or the archive. */
const servedLayer = (key: string) => key.startsWith('pages/') || key.startsWith('articles/');

/** Marks each served page or article whose visibility flips: a hidden page coming back, a schedule passed since … */
async function withVisibility(
  history: NonNullable<ContentStore['history']>,
  todayOid: string,
  oid: string,
  changes: readonly SiteChange[],
  now: Date,
): Promise<SiteChange[]> {
  const out = [...changes];
  const idx = out.map((c, i) => (servedLayer(c.key) ? i : -1)).filter((i) => i >= 0);
  for (let s = 0; s < idx.length; s += READ_CONCURRENCY) {
    await Promise.all(
      idx.slice(s, s + READ_CONCURRENCY).map(async (i) => {
        const c = out[i]!;
        const today = c.change === 'addBack' ? null : await history.readAt(c.key, todayOid);
        const then = c.change === 'remove' ? null : await history.readAt(c.key, oid);
        const before = visibleNow(today, now);
        const after = visibleNow(then, now);
        if (before !== after) out[i] = { ...c, visibility: after ? 'goesLive' : 'goesHidden' };
      }),
    );
  }
  return out;
}

/** The operation a plan id stands for. Sorted, so the same diff always hashes the same. */
type RestoreOperation = {
  readonly op: 'site-restore';
  readonly id: string;
  readonly oid: string;
  readonly restore: readonly string[];
  readonly addBack: readonly string[];
  readonly remove: readonly string[];
};

export type SiteDocLayer = 'live' | 'draft' | 'archive';

/** The layer of an in-scope key: the `-draft` and `-archive` folders and the frame draft; everything else is live. */
export function siteDocLayer(key: string): SiteDocLayer {
  if (/^(?:pages|articles)-draft\//.test(key) || /^oldal-keret-draft\./.test(key)) return 'draft';
  if (/^(?:pages|articles)-archive\//.test(key)) return 'archive';
  return 'live';
}

/**
 * The applied restore's change list, rebuilt from the plan's keys, each with its `layer`. A v0.13.24 Cowork run: the
 * applied answer had no list, and Claude called a published heading a draft from its memory of the conversation.
 */
function appliedChanges(op: RestoreOperation): SiteChange[] {
  const out: SiteChange[] = [];
  const add = (keys: readonly string[], change: SiteChange['change']) => {
    for (const key of keys) {
      const kind = siteDocKind(key);
      if (kind !== null) out.push({ key, kind, change, layer: siteDocLayer(key) });
    }
  };
  add(op.restore, 'restore');
  add(op.addBack, 'addBack');
  add(op.remove, 'remove');
  return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** Two trees' in-scope difference by blob id (D4). */
export function diffSiteTrees(today: ReadonlyMap<string, string>, then: ReadonlyMap<string, string>): SiteChange[] {
  const out: SiteChange[] = [];
  for (const [key, blob] of then) {
    const kind = siteDocKind(key);
    if (kind === null) continue;
    const now = today.get(key);
    if (now === undefined) out.push({ key, kind, change: 'addBack', layer: siteDocLayer(key) });
    else if (now !== blob) out.push({ key, kind, change: 'restore', layer: siteDocLayer(key) });
  }
  for (const key of today.keys()) {
    const kind = siteDocKind(key);
    if (kind !== null && !then.has(key)) out.push({ key, kind, change: 'remove', layer: siteDocLayer(key) });
  }
  return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** Validates one document the restore brings back, by its kind (D5). Throws, naming nothing but the key's kind. */
export function validateSiteDocument(key: string, bytes: Uint8Array): void {
  const kind = siteDocKind(key);
  if (kind === null) throw new Error(`[site-snapshot] ${key} is outside the scope`);
  const raw: unknown = JSON.parse(new TextDecoder().decode(bytes));
  switch (kind) {
    case 'page': {
      const m = /^pages(?:-draft|-archive)?\/(.+)\.([a-z]{2})(?:\.draft)?\.json$/.exec(key);
      if (!m) throw new Error(`[site-snapshot] not a page key: ${key}`);
      validateStoredDocument(mapPageValue(raw), m[1]!.replaceAll('__', '/'), m[2]!);
      return;
    }
    case 'article':
      validateArticle(raw as ArticleDocument);
      return;
    case 'menu':
      // A stored menu: tolerant, so a snapshot of a menu saved deeper earlier still works (depth is a write-path check).
      validateNavDocument(raw, key, { tolerant: true });
      return;
    case 'company':
      validateCeg(raw, key);
      return;
    case 'frame':
      validateKeret(raw, key);
      return;
    case 'cornerCard': {
      if (key === 'sarokkartya.json') {
        validateBeallitas(raw, key);
        return;
      }
      const m = /^sarokkartyak\/(.+)\.([a-z]{2})\.json$/.exec(key);
      if (!m) throw new Error(`[site-snapshot] not a corner card key: ${key}`);
      validateSarokkartya(raw, m[1]!, key);
      return;
    }
    case 'image':
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`[site-snapshot] ${key} is not an object`);
      return;
  }
}

const countByKind = (changes: readonly SiteChange[]) => {
  const out: Partial<Record<SiteDocKind, number>> = {};
  for (const c of changes) out[c.kind] = (out[c.kind] ?? 0) + 1;
  return out;
};

export type RestorePlanAnswer = {
  readonly ok: true;
  readonly phase: 'plan';
  readonly planId: string;
  readonly snapshot: ReturnType<typeof view>;
  readonly changes: readonly SiteChange[];
  readonly counts: {
    readonly restore: number;
    readonly addBack: number;
    readonly remove: number;
    readonly goesLive: number;
    readonly goesHidden: number;
    readonly byKind: Partial<Record<SiteDocKind, number>>;
  };
  /** ⚠ The server's sentence: shown to the person unchanged (`ajto-terv.ts` D3). */
  readonly warning: string;
  readonly message: string;
};

export type RestoreAnswer =
  | RestorePlanAnswer
  | { readonly ok: true; readonly phase: 'unchanged'; readonly snapshot: ReturnType<typeof view>; readonly message: string }
  | {
      readonly ok: true;
      readonly phase: 'applied';
      readonly snapshot: ReturnType<typeof view>;
      readonly counts: { readonly restore: number; readonly addBack: number; readonly remove: number };
      /** What changed, each with its `layer`: the measured state Claude names, not its memory of the conversation. */
      readonly changes: readonly SiteChange[];
      readonly beforeRestore: ReturnType<typeof view>;
      readonly message: string;
    }
  | (SnapshotRefusal & { readonly plan?: RestorePlanAnswer });

/**
 * The restore (D4, D5). Without `planId` it plans and writes nothing; with the current one it applies that plan.
 */
export async function restoreSiteSnapshot(f: SnapshotDeps, k: { id: string; planId?: string }): Promise<RestoreAnswer> {
  const lang = f.lang;
  const { store } = f;
  const history = store.history;
  if (history === undefined) return refuse('nincs_elozmeny_tar', t('noHistoryStore', {}, lang));
  // The refusal never echoes the request (principle 6): the sentence names the way out, not the id.
  if (!ID_RE.test(k.id)) return refuse('snapshot_not_found', t('notFound', {}, lang));
  // The plan already needs what the apply needs (D5): an editor who cannot publish is told now, not after the yes.
  try {
    requireCapability(f.subject, 'content.publish');
  } catch (err) {
    return refusalOf(err, lang);
  }
  const recordDoc = await store.read(snapshotKey(k.id));
  const snapshot = recordDoc === null ? null : parseSnapshot(recordDoc.bytes);
  if (snapshot === null || snapshot.id !== k.id) return refuse('snapshot_not_found', t('notFound', {}, lang));

  // The anchor BEFORE the reads (`terv.ts` `keszitsTerv`): if anything lands meanwhile, the CAS fails conservatively.
  const anchor = await store.head();
  let today: ReadonlyMap<string, string>;
  try {
    today = await history.treeAt(anchor.oid);
  } catch (err) {
    // Today's tree could not be read WHOLE (truncated): a site this large is restored by hand. Any other failure (the
    // network, a token) is not „too large”: it stays thrown, and nothing is written.
    if (err instanceof ContentHistoryTruncatedError) {
      return refuse('snapshot_too_large', t('treeTooLarge', {}, lang));
    }
    throw err;
  }
  let then: ReadonlyMap<string, string>;
  try {
    then = await history.treeAt(snapshot.oid);
  } catch (err) {
    // The snapshot's tree is there but too large to read whole: the same way out as today's tree, not „unreachable”.
    if (err instanceof ContentHistoryTruncatedError) return refuse('snapshot_too_large', t('treeTooLarge', {}, lang));
    return refuse('snapshot_unreachable', t('unreachable', { name: snapshot.name }, lang));
  }

  const diff = diffSiteTrees(today, then);
  if (diff.length === 0) return { ok: true, phase: 'unchanged', snapshot: view(snapshot), message: t('unchanged', { name: snapshot.name }, lang) };
  if (diff.length > RESTORE_MAX_CHANGES) {
    return refuse('snapshot_too_large', t('tooLarge', { count: diff.length, max: RESTORE_MAX_CHANGES }, lang));
  }
  let changes: SiteChange[];
  try {
    changes = await withVisibility(history, anchor.oid, snapshot.oid, diff, (f.now ?? (() => new Date()))());
  } catch {
    return refuse('snapshot_unreachable', t('unreachable', { name: snapshot.name }, lang));
  }

  const keysOf = (c: SiteChange['change']) => changes.filter((x) => x.change === c).map((x) => x.key);
  const operation: RestoreOperation = {
    op: 'site-restore',
    id: snapshot.id,
    oid: snapshot.oid,
    restore: keysOf('restore'),
    addBack: keysOf('addBack'),
    remove: keysOf('remove'),
  };
  const counts = { restore: operation.restore.length, addBack: operation.addBack.length, remove: operation.remove.length };
  const goesLive = changes.filter((c) => c.visibility === 'goesLive').length;
  const goesHidden = changes.filter((c) => c.visibility === 'goesHidden').length;
  const planOf = (planId: string): RestorePlanAnswer => ({
    ok: true,
    phase: 'plan',
    planId,
    snapshot: view(snapshot),
    changes,
    counts: { ...counts, goesLive, goesHidden, byKind: countByKind(changes) },
    warning: t('warning', { name: snapshot.name, at: formatServerTime(snapshot.at), ...counts, goesLive, goesHidden }, lang),
    message: t('planned', { name: snapshot.name, total: changes.length }, lang),
  });

  try {
    const result = await ketFazisu(
      store,
      {
        muvelet: operation,
        erintettUtak: [...changes.map((c) => c.key), snapshotKey(snapshot.id)],
        ...(k.planId !== undefined ? { tervAzonosito: k.planId } : {}),
      },
      async (terv) => applyRestore(f, snapshot, operation, anchor, today, terv.id),
      lang,
    );
    if (result.fazis === 'terv') return planOf(result.terv.id);
    if (result.fazis === 'elavult') {
      return { ...refuse('elavult-terv', t('stale', {}, lang)), plan: planOf(result.ujTerv.id) };
    }
    return result.eredmeny;
  } catch (err) {
    return refusalOf(err, lang);
  }
}

async function applyRestore(
  f: SnapshotDeps,
  snapshot: SiteSnapshot,
  op: RestoreOperation,
  anchor: { readonly oid: string },
  today: ReadonlyMap<string, string>,
  planId: string,
): Promise<RestoreAnswer> {
  const lang = f.lang;
  const history = f.store.history!;
  // A restore changes published pages: it needs what a publish needs (and a write lock refuses it here).
  requireCapability(f.subject, 'content.publish');

  // Every document comes back VALIDATED, before anything is written (D5). One failure refuses the whole restore.
  // The snapshot-side reads run a few at a time (the breaker's major: up to the cap, one GitHub call each).
  const wanted = [...op.restore, ...op.addBack];
  const read: (Uint8Array | null)[] = new Array(wanted.length);
  for (let i = 0; i < wanted.length; i += READ_CONCURRENCY) {
    const chunk = wanted.slice(i, i + READ_CONCURRENCY);
    let got: (Uint8Array | null)[];
    try {
      got = await Promise.all(chunk.map((key) => history.readAt(key, snapshot.oid)));
    } catch {
      return refuse('snapshot_unreachable', t('unreachable', { name: snapshot.name }, lang));
    }
    got.forEach((b, j) => (read[i + j] = b));
  }
  const writes: ContentWrite[] = [];
  for (const [i, key] of wanted.entries()) {
    const bytes = read[i]!;
    if (bytes === null) return refuse('snapshot_unreachable', t('unreachable', { name: snapshot.name }, lang));
    try {
      validateSiteDocument(key, bytes);
    } catch {
      // The key comes from the snapshot's tree: capped, so a long free-text name cannot fill the sentence.
      return refuse('snapshot_invalid_document', t('invalidDocument', { key: [...key].slice(0, 120).join('') }, lang));
    }
    writes.push({ op: 'put', path: key, bytes });
  }
  for (const key of op.remove) writes.push({ op: 'delete', path: key });

  // The automatic before-restore snapshot, in the SAME commit (D5): the restore is undone by restoring it.
  const at = (f.now ?? (() => new Date()))();
  let beforeId = snapshotId(at, anchor.oid);
  for (let n = 2; (await f.store.read(snapshotKey(beforeId))) !== null; n += 1) {
    if (n > 9) throw new Error('[site-snapshot] ten snapshots of one commit in one second');
    beforeId = snapshotId(at, anchor.oid, n);
  }
  // Cut by code points, the unit `nameProblem` counts: a UTF-16 cut could split a character in half.
  const beforeName = [...t('beforeRestoreName', { name: snapshot.name }, lang)].slice(0, SNAPSHOT_NAME_MAX).join('').trim();
  const before: SiteSnapshot = {
    v: 1,
    id: beforeId,
    name: beforeName,
    oid: anchor.oid,
    at: at.toISOString(),
    kind: 'before-restore',
    restoredFrom: snapshot.id,
  };
  writes.push({ op: 'put', path: snapshotKey(beforeId), bytes: encodeRecord(before) });

  // Every in-scope key of today's tree is protected: a change anywhere in the site since the plan is a conflict.
  const dependentPaths = [...today.keys()].filter(inSiteScope);
  assertContentWriteScope([...writes.map((w) => w.path), ...dependentPaths]);

  await withAudit(f.subject, { action: 'site.restore', resource: snapshotKey(snapshot.id), tervAzonosito: planId }, f.audit, () =>
    f.store.commit(writes, {
      message: `studio: oldal visszaállítva — „${snapshot.name}” (${shortOid(snapshot.oid)})`,
      expectedVersion: anchor,
      dependentPaths,
      // A document CREATED since the anchor has no name to protect: any movement of the head is a conflict.
      strict: true,
    }),
  );

  return {
    ok: true,
    phase: 'applied',
    snapshot: view(snapshot),
    counts: { restore: op.restore.length, addBack: op.addBack.length, remove: op.remove.length },
    changes: appliedChanges(op),
    beforeRestore: view(before),
    message: t('restored', { name: snapshot.name, beforeName }, lang),
  };
}
