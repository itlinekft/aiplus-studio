/**
 * WHAT THE VISITOR SEES A TEXT FIELD AS, for the openings of a page. A field's key does not say it:
 * the `landing-hero`'s `h1` is drawn as the small line ABOVE the headline, and the headline is `tagline1` + `tagline2`.
 * `get_page_layout` carries this as `shownAs`, so „rewrite the title" reaches the large text.
 *
 * Declared from each block's renderer (`Hero.tsx`, `MaterialsGrid.tsx`, the page templates' headers, the kit's
 * `KitHead`), never derived from a key's name. A new opening shape adds its row here. The renderers under `src/tenant/`
 * belong to each tenant: one that redraws its opening differently is not seen from here.
 */
import type { MaterialsGridProps } from './explainer-blocks.ts';
import type { LandingHeroProps } from './landing-blocks.ts';

/** `headline`: the large title (every field marked so, together). `eyebrow`: the small line above it. `lead`: the intro under it. */
export type ShownAs = 'headline' | 'eyebrow' | 'lead';

type Roles<P> = Partial<Record<keyof P & string, ShownAs>>;

const KIT_HERO: Readonly<Record<string, ShownAs>> = { kicker: 'eyebrow', title: 'headline', text: 'lead' };

const BLOCKS: Readonly<Record<string, Readonly<Record<string, ShownAs>>>> = {
  'landing-hero': { h1: 'eyebrow', tagline1: 'headline', tagline2: 'headline', subtitle: 'lead' } satisfies Roles<LandingHeroProps>,
  'materials-grid': { heading: 'headline', headingAccent: 'headline', tagline: 'lead' } satisfies Roles<MaterialsGridProps>,
  // The kit's opening, under both spellings of a tenant tree.
  'tenant-hero': KIT_HERO,
  'berlo-hero': KIT_HERO,
};

export function blockShownAs(blockType: string, field: string): ShownAs | undefined {
  return Object.hasOwn(BLOCKS, blockType) && Object.hasOwn(BLOCKS[blockType], field) ? BLOCKS[blockType][field] : undefined;
}

/**
 * A page header's fields (content, solution and explainer templates). `keywordTitle` is the small line above `title`;
 * on a header without a `title` it is the page's only heading, so it is the headline.
 */
export function headerShownAs(header: Readonly<Record<string, unknown>>, field: string): ShownAs | undefined {
  if (field === 'title') return 'headline';
  if (field === 'keywordTitle') return typeof header.title === 'string' && header.title !== '' ? 'eyebrow' : 'headline';
  if (field === 'eyebrow' || field === 'branchName') return 'eyebrow';
  if (field === 'lede') return 'lead';
  return undefined;
}
