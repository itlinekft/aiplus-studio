/**
 * THE ARTICLE FRAME'S OPTIONAL PARTS — studio-self-host-setup D5. `tenant:init` renders the frame with no
 * related links and no company line; the tenant fills them later in `src/tenant/cikk-keret.ts`. Every `ArticleShell`
 * copy (`preset/`, `temak/*`, the reference tenant's) asks this helper whether the related box shows and what follows
 * the company name, so an empty value renders no `<nav>` and no „ — " separator (C3.1).
 *
 * The untouched template sample counts as empty (`go-live-person-way-outs`): a related box whose title and every link
 * label are samples, and a sample company line, are never a fact, so no article shows them. A half-filled box is shown,
 * and its sample blocks the go-live, so real text never disappears silently.
 *
 * Pure, no JSX, no imports at run time: plain Node (`--experimental-strip-types`) loads it.
 */
import type { BerloCikkKeret } from '../tenant-szerzodes.ts';

export type ArticleFrameParts = {
  /** Whether the related box (`<nav className="related">`) is rendered: only with at least one link. */
  readonly showRelated: boolean;
  /** The text after the company name, separator included, or `null` for an empty company line. */
  readonly companySuffix: string | null;
};

/** Anchored, as `mintaErtek` (`valodi-ertek.ts`): a real line that merely holds the word is never hidden. Inlined:
 * this file imports nothing at run time. */
const SAMPLE_RE = /^\s*(?:MINTA|SAMPLE)\s*:/i;

export function articleFrameParts(frame: Pick<BerloCikkKeret, 'kapcsolodo' | 'kolofon'>): ArticleFrameParts {
  const line = frame.kolofon.cegLeiras.trim();
  const { cim, linkek } = frame.kapcsolodo;
  const untouchedBox = SAMPLE_RE.test(cim) && linkek.every((l) => SAMPLE_RE.test(l.cimke));
  return {
    showRelated: linkek.length > 0 && !untouchedBox,
    companySuffix: line === '' || SAMPLE_RE.test(line) ? null : ` — ${frame.kolofon.cegLeiras}`,
  };
}
