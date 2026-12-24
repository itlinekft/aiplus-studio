/**
 * A FILL-IN PLACEHOLDER DOES NOT GO PUBLIC (rule of 2026-11-07: no made-up text goes live).
 *
 * The design brief (`plugin/tervezesi-brief/brief.md` §2) has the designer write `[[KITÖLTENDŐ]]` (or
 * `[KITÖLTENDŐ: what is needed]`) wherever a fact did not come from the client. Such a text is a question, not a fact:
 * a page that still holds one is refused at publish, and the go-live check names it. The refusal is a fixed sentence
 * that names the fields, never their text (principle 6).
 *
 * ⚠ Imports are RELATIVE with extensions: Node tests load this module.
 */
import type { PageDocument } from '../blocks/block-model.ts';
import type { ArticleDocument } from '../cms/article-document.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

const LABEL = '[studio:placeholder-gate]';

/** `[KITÖLTENDŐ`, `[[KITÖLTENDŐ`, accents optional, any case. */
export const FILL_IN_RE = /\[\[?\s*KIT[ÖO]LTEND[ŐÖO]/i;

/** Where in a value placeholders sit: dotted paths of the string fields that hold one. */
export function placeholderFields(v: unknown, path = ''): string[] {
  if (typeof v === 'string') return FILL_IN_RE.test(v) ? [path || '(text)'] : [];
  if (Array.isArray(v)) return v.flatMap((x, i) => placeholderFields(x, `${path}[${i}]`));
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => placeholderFields(x, path ? `${path}.${k}` : k));
  return [];
}

/** The fields of a page document that hold a placeholder: the header's, the SEO's, then each block's under its id. */
export function pagePlaceholderFields(doc: PageDocument): string[] {
  const { header, seo, blocks } = doc as unknown as { header?: unknown; seo?: unknown; blocks?: { id?: string; props?: unknown }[] };
  return [
    ...placeholderFields(header, 'header'),
    ...placeholderFields(seo, 'seo'),
    ...(blocks ?? []).flatMap((b, i) => placeholderFields(b.props, `${b.id ?? `block ${i + 1}`}`)),
  ];
}

/** The Hungarian refusal sentence (`studio.publishGate.placeholder`), kept for the callers and tests that compare. */
export const PLACEHOLDER_SENTENCE = resolveCopy('studio.publishGate.placeholder', {}, 'hu');

/** The fixed refusal when a page document still holds a fill-in placeholder, otherwise `null`. */
export function placeholderRefusal(doc: PageDocument, page: string, locale: string, lang: CopyLang = 'hu'): string | null {
  const fields = pagePlaceholderFields(doc);
  if (fields.length === 0) return null;
  console.warn(`${LABEL} publish refused: ${page} (${locale}) has ${fields.length} placeholder field(s): ${fields.slice(0, 8).join(', ')}`);
  const sentence = resolveCopy('studio.publishGate.placeholder', {}, lang);
  const named = resolveCopy('studio.publishGate.fields', { mezok: fields.slice(0, 8).join(', ') }, lang);
  const more = fields.length > 8 ? resolveCopy('studio.publishGate.more', { szam: fields.length - 8 }, lang) : '';
  return `${sentence} ${named}${more}.`;
}

/** The fixed refusal when an article document still holds a fill-in placeholder, otherwise `null`. */
export function articlePlaceholderRefusal(doc: ArticleDocument, slug: string, lang: CopyLang = 'hu'): string | null {
  const fields = [
    ...placeholderFields(doc.title, 'title'),
    ...placeholderFields(doc.summary, 'summary'),
    ...placeholderFields(doc.body, 'body'),
    ...placeholderFields(doc.tags, 'tags'),
  ];
  if (fields.length === 0) return null;
  console.warn(`${LABEL} article publish refused: articles/${slug} has ${fields.length} placeholder field(s): ${fields.slice(0, 8).join(', ')}`);
  const sentence = resolveCopy('studio.publishGate.placeholder', {}, lang);
  const named = resolveCopy('studio.publishGate.fields', { mezok: fields.slice(0, 8).join(', ') }, lang);
  const more = fields.length > 8 ? resolveCopy('studio.publishGate.more', { szam: fields.length - 8 }, lang) : '';
  return `${sentence} ${named}${more}.`;
}
