/**
 * DEFAULT EMPTY SKELETON PROPS FOR CORE BLOCK TYPES — `BH-26` (2026-12-16).
 *
 * `create_page_template` (`sablon-muvelet.ts`) previously required every added block to be cloned from an existing
 * page (`mintaUt` + `mintaBlokkId`), leaving `l4-content` blocks (`content-table`, `content-cards`, `content-items`,
 * `content-section`) and unused `l1-landing` blocks unreachable on fresh self-installed sites that ship only 3 seed
 * pages. This pure table supplies minimal, valid, empty-text skeletons with stable `key` fields so Claude can create
 * any core block type on a matching template and populate its fields with `studio_set_page_fields`.
 *
 * ⚠ PURE MODULE: relative imports with extensions (loaded by Node tests).
 */
import type { BlockPropsByType, BlockType } from './registry.ts';

type SkeletonMap = {
  readonly [K in BlockType]?: () => BlockPropsByType[K];
};

const CORE_SKELETONS: SkeletonMap = {
  // ── `l4-content` general blocks ────────────────────────────────────────────
  'content-section': () => ({
    title: '',
    body: [{ key: 'p-1', kind: 'p', tone: 'body', text: '' }],
  }),
  'content-cards': () => ({
    title: '',
    accent: 'accent',
    cards: [{ key: 'card-1', href: '/', title: '', summary: '' }],
  }),
  'content-items': () => ({
    title: '',
    items: [{ key: 'item-1', name: '', body: '' }],
  }),
  'content-table': () => ({
    label: '',
    columns: ['', ''],
    rows: [{ key: 'row-1', name: '', what: '' }],
  }),
  // ── `l1-landing` blocks ────────────────────────────────────────────────────
  'landing-hero': () => ({
    h1: '',
    tagline1: '',
    tagline2: '',
    subtitle: '',
    beliefs: [{ key: 'b-1', text: '' }],
    cta: '',
  }),
  'landing-metrics': () => ({
    heading: '',
    tagline: '',
    items: [{ key: 'm-1', value: '0', suffix: '', label: '' }],
  }),
  'landing-solutions': () => ({
    heading: '',
    cards: [{ key: 'c-1', href: '/', situation: '', build: '', name: '' }],
  }),
  'landing-not-for-you': () => ({
    heading: '',
    lede: '',
    items: [{ key: 'n-1', heading: '' }],
    moreLink: '',
  }),
  'landing-faq': () => ({
    heading: '',
    items: [{ key: 'q-1', q: '', a: '' }],
  }),
  'landing-about': () => ({
    heading: '',
    lead: '',
    body: '',
    claim: '',
    partners: '',
    timelineHeading: '',
    timeline: [{ key: 't-1', label: '', title: '', source: '' }],
  }),
  'landing-contact': () => ({
    heading: '',
  }),
  // ── `l2-solution` / `l3-index` blocks ──────────────────────────────────────
  'solution-definition': () => ({
    def: { serviceName: '', text: '' },
  }),
  'solution-situation': () => ({
    title: '',
    paragraphs: [''],
  }),
  'solution-why-separate': () => ({
    title: '',
    text: '',
  }),
  'solution-build': () => ({
    title: '',
    items: [''],
  }),
  'solution-modules': () => ({
    title: '',
    items: [''],
  }),
  'solution-prose': () => ({
    title: '',
    paragraphs: [''],
  }),
  'solution-not-included': () => ({
    title: '',
    items: [''],
  }),
  'solution-faq': () => ({
    title: '',
    items: [{ key: 'q-1', q: '', a: '' }],
  }),
  'solution-cta': () => ({
    text: '',
  }),
  'solution-branch-cards': () => ({
    cards: [{ key: 'c-1', path: '/', situation: '', name: '', summary: '' }],
  }),
  // ── `l5-explainer` blocks ──────────────────────────────────────────────────
  'explainer-section': () => ({
    title: '',
    anchor: 'section-1',
    paragraphs: [''],
  }),
  'explainer-cta': () => ({
    lead: '',
    label: '',
    href: '/#kapcsolat',
  }),
  'contact-section': () => ({
    heading: '',
  }),
};

/**
 * Fresh default props for a core block type, or `null` when that type requires an existing sample block
 * (e.g. a tenant-specific block or a complex diagram/grid block).
 */
export function defaultBlockProps(type: string): Record<string, unknown> | null {
  const fn = CORE_SKELETONS[type as BlockType];
  return fn ? (fn() as unknown as Record<string, unknown>) : null;
}

/** Core block types that `create_page_template` can instantiate without an existing sample page. */
export const SKELETON_BLOCK_TYPES: readonly string[] = Object.keys(CORE_SKELETONS);
