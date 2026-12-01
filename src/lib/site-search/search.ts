/**
 * THE VISITOR'S SITE SEARCH — `site-search` 2.1, design D2/D3. Pure: the route gathers the entries (the visible pages and
 * the published articles of one language), this module walks, matches, ranks and cuts the excerpts. The query is never
 * logged here or anywhere (principle 8).
 *
 * ⚠ The imports are RELATIVE (loaded by Node tests).
 */

/** Product limits, the same for every company profile (design D2). */
export const MAX_QUERY = 100;
export const MAX_RESULTS = 20;
export const MIN_WORD = 2;
export const EXCERPT = 160;

export type SearchEntry = { readonly url: string; readonly title: string; readonly description: string; readonly text: string };
export type SearchHit = { readonly url: string; readonly title: string; readonly excerpt: string };

export type SearchAnswer =
  | { readonly code: 'empty' }
  | { readonly code: 'too_short' }
  | { readonly code: 'none'; readonly query: string }
  | { readonly code: 'hits'; readonly query: string; readonly hits: readonly SearchHit[] }
  | { readonly code: 'too_many'; readonly query: string; readonly hits: readonly SearchHit[] };

/**
 * Keys whose string values are not reading text (design D2: a closed list). A link target, an id, an image or icon
 * reference, a style or layout switch is skipped; everything else that is a string is the page's text.
 */
export const SKIP_KEYS: ReadonlySet<string> = new Set([
  'id', 'key', 'type', 'url', 'href', 'src', 'kep', 'image', 'ikon', 'icon', 'logo', 'forras', 'variant', 'valtozat',
  'layout', 'elrendezes', 'szin', 'color', 'anchor', 'horgony', 'slug', 'path', 'ut', 'locale', 'nyelv', 'fajta',
]);

/** Lower case, accents dropped, whitespace collapsed: the form both the query and the texts are compared in. */
export function normalise(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Every reading string under a value, in document order (design D2), for one language of a localised value. */
export function textOf(value: unknown, locale: string, out: string[] = []): string[] {
  if (typeof value === 'string') {
    if (value.trim() !== '') out.push(value);
  } else if (Array.isArray(value)) {
    for (const v of value) textOf(v, locale, out);
  } else if (value !== null && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    // A localised value `{ hu, en }`: only the request's language.
    const keys = Object.keys(o);
    if (keys.length > 0 && keys.every((k) => /^[a-z]{2}$/.test(k))) {
      if (locale in o) textOf(o[locale], locale, out);
      return out;
    }
    for (const k of keys) if (!SKIP_KEYS.has(k)) textOf(o[k], locale, out);
  }
  return out;
}

/** The query's words, or `null` when none is long enough. */
export function queryWords(q: string): string[] | null {
  const words = normalise(q.slice(0, MAX_QUERY))
    .split(' ')
    .filter((w) => w.length >= MIN_WORD);
  return words.length > 0 ? [...new Set(words)] : null;
}

/** Up to `EXCERPT` characters of the original text around the first hit, cut on word boundaries. */
export function excerpt(text: string, words: readonly string[]): string {
  // NFC first, so every accented letter is ONE code unit; then NFD + mark removal keeps one character per letter and
  // the hit index found in `norm` is the same index in `flat` (the review's offset finding, `site-search` 1.2).
  const flat = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  const norm = flat.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const at = Math.min(...words.map((w) => norm.indexOf(w)).filter((i) => i >= 0));
  if (!Number.isFinite(at)) return flat.length <= EXCERPT ? flat : `${flat.slice(0, flat.lastIndexOf(' ', EXCERPT) > 0 ? flat.lastIndexOf(' ', EXCERPT) : EXCERPT)}…`;
  let start = Math.max(0, at - Math.floor(EXCERPT / 3));
  if (start > 0) {
    const sp = flat.indexOf(' ', start);
    start = sp >= 0 && sp < at ? sp + 1 : start;
  }
  let end = Math.min(flat.length, start + EXCERPT);
  if (end < flat.length) {
    const sp = flat.lastIndexOf(' ', end);
    end = sp > at ? sp : end;
  }
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`;
}

/** The search (design D2/D3). */
export function searchSite(entries: readonly SearchEntry[], q: string | undefined | null): SearchAnswer {
  const raw = (q ?? '').trim();
  if (raw === '') return { code: 'empty' };
  const words = queryWords(raw);
  if (words === null) return { code: 'too_short' };
  const query = raw.slice(0, MAX_QUERY);

  const scored: { e: SearchEntry; score: number }[] = [];
  for (const e of entries) {
    const t = normalise(e.title);
    const d = normalise(e.description);
    const x = normalise(e.text);
    let score = 0;
    let all = true;
    for (const w of words) {
      const s = (t.includes(w) ? 3 : 0) + (d.includes(w) ? 2 : 0) + (x.includes(w) ? 1 : 0);
      if (s === 0) {
        all = false;
        break;
      }
      score += s;
    }
    if (all) scored.push({ e, score });
  }
  if (scored.length === 0) return { code: 'none', query };
  scored.sort((a, b) => b.score - a.score || a.e.title.localeCompare(b.e.title, 'hu'));
  const hits = scored.slice(0, MAX_RESULTS).map(({ e }) => ({
    url: e.url,
    title: e.title,
    excerpt: excerpt(e.text || e.description, words),
  }));
  return scored.length > MAX_RESULTS ? { code: 'too_many', query, hits } : { code: 'hits', query, hits };
}
