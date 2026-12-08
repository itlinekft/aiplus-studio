/**
 * THE FINDINGS OF A RED DESIGN JOB. A job that ends `hiba` / `kapu_piros` used to carry only the number of gate
 * findings, so the person's Claude could not tell what failed and could only send the person to somebody else. The
 * worker now parks the findings themselves beside the job, and `get_design_job` and the Studio's „Kinézet" section
 * read them from here.
 *
 * - **A document of its own**, `design/munkak/<id>/findings.json` (where the pack and its answer live), written by the
 *   worker through the GitHub API. The job record keeps its closed shape, so a tenant core released before this module
 *   still reads the job; it only does not show the findings.
 * - **Closed** (principle 12): a document with another field, a longer list or a longer text reads as absent, with a
 *   warning that carries the job id only.
 * - **No path of the worker's machine** (principle 3, 8): `findingFromGate` cuts the run's own folders out of every
 *   text, masks any other absolute path, and drops the pointer to a log file the reader cannot open.
 * - **The finding's text is data.** It is the gate's measured line and may quote the person's own design; it appears
 *   only in a tool result or in the person's Studio, never in a log.
 *
 * Pure and dependency-free: the worker (`services/provisioner/src/design-munka-findings.ts`) imports the mapper and the
 * shape from here.
 */
import { MUNKA_ID_RE, MUNKA_MAPPA, MUNKA_REPO_MAPPA } from './munka.ts';

export const findingsKey = (job: string) => `${MUNKA_MAPPA}/${job}/findings.json`;
/** The same document in the content repo (the worker writes it through the GitHub API). */
export const findingsRepoPath = (job: string) => `${MUNKA_REPO_MAPPA}/${job}/findings.json`;

/** The findings one document carries; `total` still says how many the gates found. */
export const FINDINGS_MAX = 20;
export const FINDING_MESSAGE_MAX = 500;
export const FINDING_DETAIL_LINES = 5;
export const FINDING_DETAIL_MAX = 300;
const FIELD_MAX = 200;

/**
 * Who can clear a finding:
 * - `design`: the built look or content differs from the design (a height, a colour, a text, a picture, a choice);
 * - `steps`: a file the person's Claude wrote in the job's steps broke a boundary, a contract or the build;
 * - `studio`: a check of the Studio's own code failed; neither the design nor the steps caused it;
 * - `unknown`: the gate cannot tell whose write it was (a boundary finding on a file the run's own merge also writes).
 */
export const FINDING_CAUSES = ['design', 'steps', 'studio', 'unknown'] as const;
export type FindingCause = (typeof FINDING_CAUSES)[number];

export type JobFinding = {
  /** The gate's code (`T6`). */
  readonly gate: string;
  /** The gate's measured line, with no path of the worker's machine. */
  readonly message: string;
  /** The page it concerns: a route of the site (`/kapcsolat`) or a page of the design (`Main.dc.html`). */
  readonly page: string | null;
  /** The section of that page, as the gate names it (`1. kartyak`: the design page's sections count from 0). */
  readonly section: string | null;
  /** The file it concerns: a file of the theme (`src/tenant/…`, `content/…`), else the design's file. */
  readonly file: string | null;
  readonly cause: FindingCause;
  /** Up to `FINDING_DETAIL_LINES` failing lines of the gate's own log (a compiler error, a failed check). */
  readonly detail: readonly string[];
};

export type JobFindings = {
  readonly v: 1;
  readonly job: string;
  /** How many findings the gates reported; `findings` holds at most `FINDINGS_MAX` of them. */
  readonly total: number;
  readonly findings: readonly JobFinding[];
  readonly written: string;
};

const obj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const only = (x: Record<string, unknown>, keys: readonly string[]) => Object.keys(x).every((k) => keys.includes(k));
const text = (x: unknown, max: number): x is string => typeof x === 'string' && x.length > 0 && x.length <= max;
const textOrNull = (x: unknown, max: number): x is string | null => x === null || text(x, max);
const GATE_RE = /^T\d{1,2}$/;

function readFinding(x: unknown): JobFinding | null {
  if (!obj(x) || !only(x, ['gate', 'message', 'page', 'section', 'file', 'cause', 'detail'])) return null;
  if (typeof x.gate !== 'string' || !GATE_RE.test(x.gate) || !text(x.message, FINDING_MESSAGE_MAX)) return null;
  if (!textOrNull(x.page, FIELD_MAX) || !textOrNull(x.section, FIELD_MAX) || !textOrNull(x.file, FIELD_MAX)) return null;
  if (!(FINDING_CAUSES as readonly string[]).includes(String(x.cause))) return null;
  if (!Array.isArray(x.detail) || x.detail.length > FINDING_DETAIL_LINES || !x.detail.every((d) => text(d, FINDING_DETAIL_MAX))) return null;
  // a text that still carries a machine path was not written by `findingFromGate`: the whole document is refused
  if ([x.message, x.page, x.section, x.file, ...x.detail].some((s) => typeof s === 'string' && MACHINE_PATH_RE.test(s))) return null;
  return { gate: x.gate, message: x.message, page: x.page, section: x.section, file: x.file, cause: x.cause as FindingCause, detail: [...(x.detail as string[])] };
}

/** The checked document, or `null` (logged with the id only) when it is not exactly the closed shape. */
export function readFindings(job: string, x: unknown): JobFindings | null {
  const bad = (why: string) => {
    console.warn(`[design-findings] ${job}: the stored findings are not the closed shape (${why}) — treated as absent`);
    return null;
  };
  if (!obj(x) || !only(x, ['v', 'job', 'total', 'findings', 'written'])) return bad('not the object');
  if (x.v !== 1 || x.job !== job || !MUNKA_ID_RE.test(job)) return bad('v or job');
  if (typeof x.total !== 'number' || !Number.isInteger(x.total) || x.total < 0) return bad('total');
  if (typeof x.written !== 'string' || Number.isNaN(Date.parse(x.written))) return bad('written');
  if (!Array.isArray(x.findings) || x.findings.length > FINDINGS_MAX || x.findings.length > x.total) return bad('findings');
  const findings = x.findings.map(readFinding);
  if (findings.some((f) => f === null)) return bad('a finding');
  return { v: 1, job, total: x.total, findings: findings as JobFinding[], written: x.written };
}

/* ══════════════════════════════════════════════════════════════════════════
   FROM A GATE'S LINE TO A FINDING — pure; the worker calls it per finding
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * An absolute path of a machine: a home, temp, cache, mount, build or system folder (also reached by `../` steps), a
 * `~/` path, or a Windows drive path. The
 * look-behind keeps a path inside the theme (`src/data/x.ts`) and a web address (`https://host/home/x`) whole. A site
 * route under one of these words (`/home/akcio`) is masked too: the protected reading (principle 2).
 */
const MACHINE_PATH_SRC = String.raw`(?<![\w.~-])(?:(?:(?:\.\.[\\/])+|(?:[A-Za-z]:)?[\\/])(?:home|Users|root|tmp|var|data|mnt|opt|srv|private|usr|etc|Windows|Volumes|run|nix|workspace|workspaces|builds|app|media|snap)[\\/][^\s'"“”„)\]]*|~[\\/][^\s'"“”„)\]]+|[A-Za-z]:\\[^\s'"“”„)\]]+)`;
const MACHINE_PATH_RE = new RegExp(MACHINE_PATH_SRC);
/** A pointer to a file of the run's own log folder: the reader cannot open it, the `detail` lines carry its content. */
const LOG_POINTER_RE = /\s*[—–-]\s*\.tema\/naplo\/[\w.-]+/g;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A gate's text with no path of the worker's machine: the run's own folders (`roots`) are cut off, so a file reads as
 * its path inside the theme (`src/tenant/…`); any other absolute path keeps only its last segment.
 */
export function withoutMachinePaths(s: string, roots: readonly string[] = []): string {
  let out = s;
  for (const r of [...roots].filter((x) => x.length > 1).sort((a, b) => b.length - a.length)) out = out.replace(new RegExp(`${escapeRe(r.replace(/[\\/]+$/, ''))}[\\\\/]?`, 'g'), '');
  return out.replace(new RegExp(MACHINE_PATH_SRC, 'g'), (p) => `…/${p.split(/[\\/]/).filter(Boolean).at(-1) ?? ''}`);
}

const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);

/** A file of the theme a text names (`src/…`, `content/…`), without a trailing `:line:col` or `(line,col)`. */
const THEME_FILE_RE = /(?:^|[\s'"“„(])((?:src|content)\/[\w./@[\]-]+\.[A-Za-z]{1,5})/;
/** A file the person's Claude writes in the job's steps: the tenant layer and the content. */
const STEP_FILE_RE = /(?:^|[\s'"“„(])(src\/tenant\/[\w./@[\]-]+|content\/[\w./@[\]-]+)/;
/** A page of the design (`Main.dc.html`). */
const DESIGN_PAGE_RE = /(?:^|[\s'"“„(])([\w.-]+\.html?)(?=[\s:#,)]|$)/;
/** `<design page> <n>. <role>:` — the comparison's section label. */
const SECTION_RE = /^[\w.-]+\.html? (\d+\. [\w:-]+):/;
/** `<route> @<width>:` — the render gate's page. */
const ROUTE_RE = /^(\/[\w/.-]*) @\d+:/;

/** The gates whose own line says nothing without their log: the cause is read from the log's failing lines. */
const BUILD_GATES: ReadonlySet<string> = new Set(['T2', 'T3', 'T4']);
/**
 * The gates that compare the built theme with the design: its layout, tokens, texts, pictures and choices, and (T17) a
 * picture of the built page that does not load.
 */
const DESIGN_GATES: ReadonlySet<string> = new Set(['T6', 'T7', 'T9', 'T10', 'T11', 'T17']);

/** T1's line: `határon kívüli módosítás: <file>` (the gate's own, pinned text). */
const T1_FILE_RE = /^határon kívüli módosítás: (\S.*)$/;
/**
 * The files the run's own field-label merge writes (the same two as `LABEL_FILES` in `services/design/src/tema/kapuk.ts`;
 * a test keeps them equal). A boundary finding on one of them is either the merge's or the person's Claude's output: T1
 * cannot tell. On any other file the run writes nothing, so the finding is the steps' output.
 */
export const RUN_MERGE_FILES: readonly string[] = ['messages/tenant/hu.json', 'messages/tenant/en.json'];

function causeOf(gate: string, texts: readonly string[], boundaryFile: string | null): FindingCause {
  if (gate === 'T1' && boundaryFile !== null) return RUN_MERGE_FILES.includes(boundaryFile) ? 'unknown' : 'steps';
  if (DESIGN_GATES.has(gate)) return 'design';
  // A build gate is the steps' when a failing line names a file the steps write; with no such line the Studio's own
  // code or the worker's setup failed, and nothing in the design or the steps would change it.
  if (BUILD_GATES.has(gate)) return texts.some((t) => STEP_FILE_RE.test(t)) ? 'steps' : 'studio';
  return 'steps';
}

/**
 * One gate finding (`{ kapu, uzenet }` of `.tema/EREDMENY.json`) as the closed record. `roots` are the worker's
 * folders to cut out of every text; `detail` the failing lines of the gate's log, if the worker read any.
 */
export function findingFromGate(raw: { readonly kapu: string; readonly uzenet: string }, o: { readonly roots?: readonly string[]; readonly detail?: readonly string[] } = {}): JobFinding {
  const gate = GATE_RE.test(raw.kapu) ? raw.kapu : 'T0';
  const clean = (s: string) => withoutMachinePaths(s, o.roots).replace(/\s+/g, ' ').trim();
  const message = clip(clean(raw.uzenet.replace(LOG_POINTER_RE, '')) || gate, FINDING_MESSAGE_MAX);
  const detail = [...new Set((o.detail ?? []).map((d) => clip(clean(d), FINDING_DETAIL_MAX)).filter((d) => d.length > 0))].slice(0, FINDING_DETAIL_LINES);
  const texts = [message, ...detail];
  const first = (re: RegExp) => {
    for (const t of texts) {
      const m = re.exec(t);
      if (m) return clip(m[1]!, FIELD_MAX);
    }
    return null;
  };
  const designPage = first(DESIGN_PAGE_RE);
  const boundaryFile = gate === 'T1' ? clip(T1_FILE_RE.exec(message)?.[1] ?? '', FIELD_MAX) || null : null;
  return {
    gate,
    message,
    page: ROUTE_RE.exec(message)?.[1] ?? designPage,
    section: SECTION_RE.exec(message)?.[1] ?? null,
    file: boundaryFile ?? first(THEME_FILE_RE) ?? designPage,
    cause: causeOf(gate, texts, boundaryFile),
    detail,
  };
}

/** The document the worker writes for a red run: at most `FINDINGS_MAX` findings, `total` the gates' count. */
export function findingsDocument(job: string, findings: readonly JobFinding[], now: Date): JobFindings {
  return { v: 1, job, total: findings.length, findings: findings.slice(0, FINDINGS_MAX), written: now.toISOString() };
}

export const findingsJson = (d: JobFindings) => `${JSON.stringify(d, null, 2)}\n`;
