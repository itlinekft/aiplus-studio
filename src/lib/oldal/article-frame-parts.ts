/**
 * THE ARTICLE FRAME'S OPTIONAL PARTS — studio-self-host-setup D5. `tenant:init` renders the frame with no
 * related links and no company line; the tenant fills them later in `src/tenant/cikk-keret.ts`. Every `ArticleShell`
 * copy (`preset/`, `temak/*`, the reference tenant's) asks this helper whether the related box shows and what follows
 * the company name, so an empty value renders no `<nav>` and no „ — " separator (C3.1).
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

export function articleFrameParts(frame: Pick<BerloCikkKeret, 'kapcsolodo' | 'kolofon'>): ArticleFrameParts {
  const line = frame.kolofon.cegLeiras.trim();
  return {
    showRelated: frame.kapcsolodo.linkek.length > 0,
    companySuffix: line === '' ? null : ` — ${frame.kolofon.cegLeiras}`,
  };
}
