/**
 * WHAT A RED DESIGN JOB'S FINDINGS SAY TO THE PERSON. The „Kinézet" section shows, per place on the site, what kind of
 * problem the check found; the person's Claude reads the findings themselves from `get_design_job`.
 *
 * A row carries codes and a site route only: never the gate's code, its measured line, a section, a file or a detail
 * line. The page builds the rows on the server, so those do not reach the browser either.
 *
 * Pure and client-safe: the types only come from `findings.ts`.
 */
import type { FindingCause, JobFinding } from './findings.ts';

export type FindingLine = {
  /** A route of the site, a page of the design, or neither (a build check names no page). */
  readonly where: 'route' | 'design' | 'none';
  /** The site's route; only with `where: 'route'`. */
  readonly path?: string;
  readonly kind: 'overflow' | 'colour' | FindingCause;
};

/** The render gate's two overflow lines (a page, an article). */
const OVERFLOW_RE = /vízszintes túlcsordulás|horizontal overflow/;
/** The comparison gate's background colour line. */
const COLOUR_RE = /: a háttér .+ a terv .+ helyett/;

/** The gate decides first; its line only tells that gate's own kind apart from its other findings. */
function kindOf(f: JobFinding): FindingLine['kind'] {
  if (f.gate === 'T5' && OVERFLOW_RE.test(f.message)) return 'overflow';
  if (f.gate === 'T6' && COLOUR_RE.test(f.message)) return 'colour';
  return f.cause;
}

function lineOf(f: JobFinding): FindingLine {
  const kind = kindOf(f);
  if (f.page === null) return { where: 'none', kind };
  return f.page.startsWith('/') ? { where: 'route', path: f.page, kind } : { where: 'design', kind };
}

/** One row per (where, path, kind), in the order the findings came. */
export function findingSummary(findings: readonly JobFinding[]): FindingLine[] {
  const rows = new Map<string, FindingLine>();
  for (const f of findings) {
    const line = lineOf(f);
    const id = `${line.where} ${line.path ?? ''} ${line.kind}`;
    if (!rows.has(id)) rows.set(id, line);
  }
  return [...rows.values()];
}
