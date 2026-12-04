/**
 * The site-wide default title and description (the root layout's metadata, which every page without its own — the 404
 * page among them — shows). `tenant:init` writes sample lines there („MINTA: <név> kezdőlap"); a sample never reaches
 * a visitor or a crawler, on a demo company either (measured 2026-11-07 on a demo tenant: the 404 page's title was the
 * sample). The site's name stands in for a sample title; a sample description becomes empty.
 *
 * ⚠ Imports are RELATIVE with extensions: Node tests load this module.
 */
import { mintaErtek } from './valodi-ertek.ts';

export function defaultMetadata(o: { readonly title: string; readonly description: string; readonly siteName: string }): { title: string; description: string } {
  return {
    title: mintaErtek(o.title) || o.title.trim() === '' ? o.siteName : o.title,
    description: mintaErtek(o.description) ? '' : o.description,
  };
}
