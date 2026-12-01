/**
 * ARTICLE TAGS (`article-tags` D1, D3). Pure: the rule a tag list must meet, the normalisation that reuses the site's
 * existing spelling, the by-tag filter of the search page (D4), and the tag row the article page appends to the
 * body's node tree. Every tenant's `ArticleBody` renders a generic `{ tag, props, children }` tree (measured
 * 2026-11-27), so the row needs no component of the tenant's.
 */
import type { MdNode } from './markdown.ts';

export const MAX_TAGS = 8;
export const MAX_TAG_LENGTH = 40;

export type TagReason = 'too_many' | 'too_long' | 'bad_character';

/** `merged`: the input spellings dropped as a duplicate of an earlier tag of the same list (case and spaces ignored). */
export type TagResult = { ok: true; tags: string[]; merged: string[] } | { ok: false; reason: TagReason; tag?: string };

const fold = (s: string): string => s.toLocaleLowerCase('hu');

/** Trimmed, inner whitespace runs as one space, empty and duplicate tags dropped, existing spellings reused, order kept. */
export function normalizeTags(input: readonly string[], existing: readonly string[] = []): TagResult {
  const known = new Map<string, string>();
  for (const e of existing) {
    const t = e.trim().replace(/\s+/g, ' ');
    if (t !== '' && !known.has(fold(t))) known.set(fold(t), t);
  }
  const out: string[] = [];
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    if (/[\r\n#]/.test(raw)) return { ok: false, reason: 'bad_character', tag: raw.trim() };
    const t = raw.trim().replace(/\s+/g, ' ');
    if (t === '') continue;
    if ([...t].length > MAX_TAG_LENGTH) return { ok: false, reason: 'too_long', tag: t };
    const k = fold(t);
    if (seen.has(k)) {
      merged.push(t);
      continue;
    }
    seen.add(k);
    out.push(known.get(k) ?? t);
  }
  if (out.length > MAX_TAGS) return { ok: false, reason: 'too_many' };
  return { ok: true, tags: out, merged };
}

/**
 * The stored-document check (`validateArticle`): only the SHAPE (a list of strings). `validateArticle` runs on every
 * read, and a read is never gated (principle 7): an older or imported list that breaks the rule is still shown. The
 * rule itself (`normalizeTags`) binds every write.
 */
export function tagListShapeProblem(tags: unknown): string | null {
  if (tags === undefined) return null;
  return Array.isArray(tags) && tags.every((t) => typeof t === 'string') ? null : 'the "tags" field must be a list of strings';
}

/** Does the article carry this tag (case-insensitive, whitespace-normalised)? */
export function hasTag(tags: readonly string[] | undefined, tag: string): boolean {
  const k = fold(tag.trim().replace(/\s+/g, ' '));
  return k !== '' && (tags ?? []).some((t) => fold(t) === k);
}

/** The search page's tag link for one tag, under the article language's prefix (`urlFor`'s rule: `hu` has none). */
export function tagHref(tag: string, locale: string): string {
  const prefix = locale === 'hu' ? '' : `/${locale}`;
  return `${prefix}/kereses/?cimke=${encodeURIComponent(tag)}`;
}

/**
 * The tag links' language (D3, plan review): the language the search page's list filters by (the article's `lang`,
 * else the tenant's article language), clamped to the tenant's locales; outside them, the default locale's list.
 */
export function tagLinkLocale(articleLang: string, locales: readonly string[], defaultLocale: string): string {
  return locales.includes(articleLang) ? articleLang : defaultLocale;
}

/** The tag row as one body node, or `null` without tags. No `html` field: no raw HTML travels. */
export function articleTagNode(tags: readonly string[] | undefined, locale: string, label: string): MdNode | null {
  if (!tags?.length) return null;
  return {
    tag: 'nav',
    props: { 'aria-label': label, 'data-article-tags': '', className: 'article-tags' },
    children: tags.map((t): MdNode => ({ tag: 'a', props: { href: tagHref(t, locale), rel: 'tag' }, children: [t] })),
  };
}

export const MAX_TAG_LIST = 50;

export type TaggedArticle = {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly publishAt: string | null;
  readonly lang?: string;
  readonly tags?: readonly string[];
};

/** The tag parameter of the search page: the first value, trimmed, 1–`MAX_TAG_LENGTH` characters; anything else is no filter. */
export function tagParam(value: string | string[] | undefined): string | null {
  const v = (Array.isArray(value) ? value[0] : value)?.trim().replace(/\s+/g, ' ') ?? '';
  return v === '' || [...v].length > MAX_TAG_LENGTH ? null : v;
}

/**
 * The search page's list for one tag (D4): the published articles of this locale that carry it, newest `publishAt`
 * first, at most `MAX_TAG_LIST`. The caller passes published articles only; the order is re-applied here so the rule
 * does not hang on the reader's order.
 */
export function articlesWithTag<T extends TaggedArticle>(articles: readonly T[], tag: string, locale: string, defaultLang: string): T[] {
  return articles
    .filter((a) => (a.lang ?? defaultLang) === locale && hasTag(a.tags, tag))
    .sort((a, b) => (b.publishAt ?? '').localeCompare(a.publishAt ?? ''))
    .slice(0, MAX_TAG_LIST);
}
