import type { ReactNode } from 'react';
import type { Locale } from '@/i18n/routing';
import { urlFor } from '@/lib/site-map';

// The one piece of markup the search-facing copy knows: `[text](/path)` or
// `[text](https://…)`. `/path` is a siteMap path (locale-agnostic, no trailing
// slash, optional #fragment); urlFor() localises it. An https URL is a cited
// source and passes through unchanged. Not a markdown renderer — an unmatched
// bracket passes through as literal text rather than vanishing.
const LINK = /\[([^\]]+)\]\((\/[^)\s]*|https:\/\/[^)\s]+)\)/g;

function localise(href: string, locale: Locale): string {
  if (href.startsWith('https://')) return href;
  const [path, hash] = href.split('#');
  return `${urlFor(path, locale)}${hash ? `#${hash}` : ''}`;
}

export function richText(text: string, locale: Locale): ReactNode {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    out.push(
      <a
        key={i}
        href={localise(m[2], locale)}
        className="link-inline"
      >
        {m[1]}
      </a>,
    );
    last = i + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** The same string for machines: links reduced to their visible text. */
export function plainText(text: string): string {
  return text.replace(LINK, '$1');
}
