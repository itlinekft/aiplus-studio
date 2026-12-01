/**
 * A PUBLISH MUST NOT BREAK THE NEXT ROLLOUT ON A FIELD LIMIT.
 *
 * The tenant's `npm run check:iranymutatas` (run by every core rollout) measures every published page against the
 * tenant's field limits (`src/tenant/tartalmi-iranymutatas.ts`, the design run writes them) and stops on any finding
 * not in the tenant's baseline. No tenant has a baseline (measured 2026-11-09: 9 of 9 web repos without
 * `tartalmi-iranymutatas-alap.json`), so one over-long field on a published page stops that tenant's rollout. Measured
 * twice on 2026-11-07: an installer-written page passed the Studio publish and halted the next rollout.
 *
 * So the publish refuses a field-limit finding the draft would ADD to the published page, measured with the same
 * function (`lapLeletei`). A finding the published page already has is not the person's new act, and is not refused
 * (it is what `szovegKapu` does for the copy rules). The writers still only warn: a draft may be over the limit while
 * it is being worked on; only the publish stops.
 *
 * The refusal is a fixed sentence plus the field paths and numbers, never the text (principle 6).
 *
 * ⚠ Imports are RELATIVE with extensions: Node tests load this module.
 */
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { lapLeletei, type IranymutatasLap, type IranymutatasTabla, type MezoLelet } from '../tartalmi-iranymutatas.ts';

const LABEL = '[studio:guidance-gate]';
const SHOWN = 8;

const findingKey = (l: MezoLelet) => `${l.blokkId}/${l.mezo}:${l.szabaly}`;

/** The field-limit findings on `next` that `published` does not already have. */
export function newGuidanceFindings(
  table: IranymutatasTabla,
  next: IranymutatasLap,
  published: IranymutatasLap | null,
): MezoLelet[] {
  const known = new Set(published ? lapLeletei(table, published).leletek.map(findingKey) : []);
  return lapLeletei(table, next).leletek.filter((l) => !known.has(findingKey(l)));
}

/** The catalogue key of each rule's unit word; an unknown rule is shown by its own name. */
const RULE_KEY: Record<string, string> = {
  maxKarakter: 'studio.publishGate.ruleMaxKarakter',
  maxSor: 'studio.publishGate.ruleMaxSor',
  sortores: 'studio.publishGate.ruleSortores',
};

/** The Hungarian refusal sentence (`studio.publishGate.guidance`), kept for the callers and tests that compare. */
export const GUIDANCE_SENTENCE = resolveCopy('studio.publishGate.guidance', {}, 'hu');

/** The fixed refusal when the draft adds a field-limit finding to the published page, otherwise `null`. */
export function guidanceRefusal(
  table: IranymutatasTabla,
  next: IranymutatasLap,
  published: IranymutatasLap | null,
  page: string,
  locale: string,
  lang: CopyLang = 'hu',
): string | null {
  const found = newGuidanceFindings(table, next, published);
  if (found.length === 0) return null;
  const lines = found
    .slice(0, SHOWN)
    .map((l) => {
      const key = RULE_KEY[l.szabaly];
      return `${l.blokkId}/${l.mezo} (${l.mert}/${l.hatar} ${key ? resolveCopy(key, {}, lang) : l.szabaly})`;
    });
  console.warn(
    `${LABEL} publish refused: ${page} (${locale}) adds ${found.length} field-limit finding(s): ${found
      .slice(0, SHOWN)
      .map((l) => `${findingKey(l)} ${l.mert}/${l.hatar}`)
      .join(', ')}`,
  );
  const sentence = resolveCopy('studio.publishGate.guidance', {}, lang);
  const named = resolveCopy('studio.publishGate.fields', { mezok: lines.join(', ') }, lang);
  const more = found.length > SHOWN ? resolveCopy('studio.publishGate.more', { szam: found.length - SHOWN }, lang) : '';
  return `${sentence} ${named}${more}.`;
}
