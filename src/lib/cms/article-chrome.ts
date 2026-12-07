/**
 * THE ARTICLE PAGE'S LANGUAGE AND CHROME (q291). The shells wrote „Article”, „read”, „Written by” and „Feedback:” into
 * their markup, so a Hungarian article read as English. The words come from the catalogue (`article.*`) in the
 * article's own language, else the tenant's article language (`CIKK_NYELV`).
 */
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { CIKK_NYELV } from './cikk-nyelv.ts';

export const articleLang = (lang: string | undefined): CopyLang => (lang === 'hu' || lang === 'en' ? lang : CIKK_NYELV);

export type ArticleChrome = {
  readonly kicker: string;
  /** The reading time with its word, or `null` for an article without a duration. */
  readonly readTime: string | null;
  readonly writtenBy: string;
  readonly feedback: string;
};

export function articleChrome(article: { readonly lang?: string; readonly duration?: string }): ArticleChrome {
  const lang = articleLang(article.lang);
  return {
    kicker: resolveCopy('article.kicker', {}, lang),
    readTime: article.duration ? resolveCopy('article.readTime', { duration: article.duration }, lang) : null,
    writtenBy: resolveCopy('article.writtenBy', {}, lang),
    feedback: resolveCopy('article.feedback', {}, lang),
  };
}
