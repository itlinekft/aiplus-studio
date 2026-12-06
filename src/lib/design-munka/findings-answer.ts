/**
 * THE FINDINGS IN THE JOB ANSWER. `get_design_job` on a job that ended `hiba` / `kapu_piros` hands the person's Claude
 * what the gates found and what it can do about each finding, so it fixes the design or starts the job again by itself.
 *
 * - `jobFindings`: the job's parked findings (`findings.ts`), read from the store; `null` for any other job, or when
 *   the worker parked none (a job that ended before this module, or a failed write). Read-only, never gated.
 * - `withFindings`: the job answer with `hiba.findings` and a `nextStep` that tells the reader to act on them. The
 *   field is additive: a plugin that does not know it still reads `hiba.kod`, `hiba.leletek` and `nextStep`.
 * - What to do per finding comes from the catalogue (`mcp.next.designJob.finding.<key>`, the key from `findingTextKey`, hu and en); the finding's
 *   own line is the gate's measured text and stays as the gate wrote it.
 *
 * ⚠ Imports are RELATIVE (Node tests load this module).
 */
import type { ContentStore } from '../content-store/contract.ts';
import type { AiSurfaceLanguage } from '../studio/ai-surface-language.ts';
import { mcpNext } from '../studio/mcp-copy.ts';
import { findingsKey, readFindings, type JobFinding, type JobFindings } from './findings.ts';
import type { DesignMunka } from './munka.ts';

/** Whether the job ended red on the gates: the only end that has findings. */
export const endedOnGates = (m: DesignMunka): boolean => m.allapot === 'hiba' && m.hiba?.kod === 'kapu_piros';

export async function jobFindings(store: ContentStore, m: DesignMunka): Promise<JobFindings | null> {
  if (!endedOnGates(m)) return null;
  const d = await store.read(findingsKey(m.id));
  if (!d) return null;
  let x: unknown;
  try {
    x = JSON.parse(new TextDecoder().decode(d.bytes));
  } catch {
    console.warn(`[design-findings] ${m.id}: the stored findings are not JSON — treated as absent`);
    return null;
  }
  return readFindings(m.id, x);
}

/** T6's pair-ratio line (`osszevetes.ts`): `<page>: a terv N szakaszából M talál párt (P% < 80%)…`. */
const LAYOUT_MATCH_RE = /^\S+: a terv \d+ szakaszából \d+ talál párt \(/;

/** The catalogue key of a finding's advice: a boundary finding (T1) has its own texts, the rest follow the cause. */
export function findingTextKey(f: JobFinding): string {
  if (f.gate === 'T6' && LAYOUT_MATCH_RE.test(f.message)) return 'layoutMatch';
  if (f.cause === 'unknown') return 'boundaryUnclear';
  return f.gate === 'T1' && f.cause === 'steps' ? 'boundary' : f.cause;
}

export type FindingOut = JobFinding & { readonly whatToDo: string };

/** One finding as the answer carries it: the stored record plus what the reader can do about it. */
export function findingOut(f: JobFinding, lang?: AiSurfaceLanguage): FindingOut {
  return { ...f, detail: [...f.detail], whatToDo: mcpNext(`designJob.finding.${findingTextKey(f)}`, null, lang) };
}

/**
 * The job answer (`munkaValaszKi`) of a job that ended red on the gates, with its findings. Any other job's answer
 * comes back unchanged. With no parked findings the `nextStep` says so and names the step that still works.
 */
export function withFindings(answer: Record<string, unknown>, m: DesignMunka, doc: JobFindings | null, lang?: AiSurfaceLanguage): Record<string, unknown> {
  if (!endedOnGates(m)) return answer;
  if (!doc || doc.findings.length === 0) return { ...answer, nextStep: mcpNext('designJob.redEndNoFindings', null, lang) };
  const shown = doc.findings.length;
  const hiba = (answer.hiba ?? {}) as Record<string, unknown>;
  return {
    ...answer,
    hiba: { ...hiba, findings: doc.findings.map((f) => findingOut(f, lang)) },
    nextStep:
      mcpNext('designJob.redEnd', { total: doc.total }, lang) + (shown < doc.total ? ` ${mcpNext('designJob.redEndPartial', { shown, total: doc.total }, lang)}` : ''),
  };
}
