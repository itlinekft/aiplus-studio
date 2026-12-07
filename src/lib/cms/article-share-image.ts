/**
 * THE ARTICLE'S OWN SHARE IMAGE (q291). A picture placed from the connector (`add_article_image`) is an `<img>` line in
 * the body, not the `heroImage` field, so an article with a picture was shared with the site's generic one.
 * The hero image, else the first picture of the body; `undefined` leaves the caller's fallback.
 */
import { deriveBlocks, isImageLine } from './blocks.ts';
import { imgProps } from './markdown.ts';

/** A site-relative or https raster picture: a vector figure, a data URL or a foreign scheme is no share image. */
// `canParse`: a malformed address would throw in the JSON-LD builder and take the whole article page with it.
const usable = (src: string): boolean =>
  /^(?:\/(?!\/)|https:\/\/)/.test(src) && URL.canParse(src, 'https://base.invalid') && !/\.svg(?:[?#]|$)/i.test(src);

export function articleShareImage(article: { readonly heroImage?: string; readonly body: string }): string | undefined {
  if (article.heroImage) return article.heroImage;
  for (const block of deriveBlocks(article.body)) {
    // A picture with a caption line under it is a paragraph block, and the renderer shows its first line as a picture.
    const line = block.text.trim().split('\n')[0].trim();
    if ((block.type !== 'image' && block.type !== 'paragraph') || !isImageLine(line)) continue;
    const src = /^!\[[^\]]*\]\(\s*([^)\s]+)/.exec(line)?.[1] ?? imgProps(line).src;
    if (src !== undefined && usable(src)) return src;
  }
  return undefined;
}
