/**
 * THE LEAN KIT'S BLOCK SAMPLES — `block-type-sample` D2.
 *
 * The door adds a block by cloning a sample of its type (`minta-propok.ts`), and the site's own instances are the only
 * other source. A lean-kit tenant declares every kit type its run used (`src/tenant/tema.ts`, renderer
 * `…/kitBlocks.tsx`), but a type may stand on no page: then it had no sample and could not be added (measured on the
 * demo tenant 2026-11-29: `berlo-image`, `berlo-quotes`, `berlo-stats`, `berlo-table`).
 *
 * ⚠ WHY THE TABLE IS IN THE CORE: the kit itself lives in the design worker (`services/design/src/tema/lean/kit/`),
 * which a tenant tree does not carry. The design worker's `kit.test.ts` checks this table against the kit's props
 * type, so a kit change that renames a field fails there, not on a tenant (D6).
 *
 * ⚠ ONLY LONG-STANDING FIELDS: a tenant tree keeps the `kitBlocks.tsx` copy of its design run, so this table uses no
 * field added later. The one exception is the picture block's empty `embed` (map slot), added by `withKitSamples`: an old kit copy ignores it. Texts are empty: nothing made up goes live. A list type carries one keyed item, so a
 * further row can be cloned from it. No sample carries a picture: the slots come from the tenant's `kepMintak`.
 *
 * ⚠ Imports are RELATIVE with extensions: Node tests load this module.
 */

/** The file name of the kit's renderer, as the lean run declares it (`renderer`). */
export const KIT_RENDERER_FILE = 'kitBlocks.tsx';

/** Whether a declared renderer path is the lean kit's. */
export function isKitRenderer(renderer: string | undefined): boolean {
  return typeof renderer === 'string' && (renderer === KIT_RENDERER_FILE || renderer.endsWith(`/${KIT_RENDERER_FILE}`));
}

const item = (fields: Record<string, string>): Record<string, unknown> => ({ key: 'elem-1', ...fields });

/**
 * One neutral sample per kit type. The design worker's `KIT_TYPES` spell the `tenant-` prefix since v0.14; this table's
 * keys keep the old spelling, and `withKitSamples` reads a declared `tenant-x` under either one.
 */
export const KIT_BLOCK_SAMPLES: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  'berlo-hero': { kicker: '', title: '', text: '', items: [item({ title: '' })] },
  'berlo-cards': { title: '', text: '', items: [item({ title: '', text: '' })] },
  'berlo-steps': { title: '', text: '', items: [item({ title: '', text: '' })] },
  'berlo-stats': { title: '', items: [item({ value: '', title: '' })] },
  'berlo-faq': { title: '', items: [item({ title: '', text: '' })] },
  'berlo-callout': { title: '', text: '', buttons: [{ key: 'gomb-1', label: '', href: '/' }] },
  'berlo-quotes': { title: '', items: [item({ text: '', title: '', subtitle: '' })] },
  'berlo-gallery': { title: '', items: [item({ title: '' })] },
  'berlo-text': { kicker: '', title: '', text: '', paragraphs: [''] },
  'berlo-image': { title: '', text: '' },
  'berlo-table': { title: '', items: [item({ title: '', value: '' })] },
};
