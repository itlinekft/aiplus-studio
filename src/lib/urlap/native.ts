/**
 * THE FORM WITHOUT A SCRIPT — `form-steps-and-conditions` D6. A native post (`application/x-www-form-urlencoded`) is
 * read into the same body the script sends, and answered with a small page instead of JSON.
 *
 * ⚠ PURE MODULE: the route and the Node tests load it. Every value put into the page is escaped.
 */

/** 20 fields of 20 options and the hidden inputs, with room to spare. */
const PAIRS_MAX = 500;

/** The post as `urlapFogad`'s body. The hidden `_page`, `_locale`, `_block` name the form; a repeated key is a list. */
export function nativeBody(text: string, referer: string | null): Record<string, unknown> {
  const p = new URLSearchParams(text);
  const mezok: Record<string, string | string[]> = {};
  // one pass, capped: this runs before the rate limit, so it must stay linear
  let pairs = 0;
  for (const [key, value] of p) {
    if (++pairs > PAIRS_MAX) break;
    if (key.startsWith('_')) continue;
    const had = Object.hasOwn(mezok, key) ? mezok[key] : undefined;
    if (had === undefined) mezok[key] = value;
    else if (typeof had === 'string') mezok[key] = [had, value];
    else had.push(value);
  }
  const source = refererUrl(referer)?.searchParams.get('f');
  return {
    oldal: p.get('_page') ?? '',
    nyelv: p.get('_locale') ?? '',
    blokk: p.get('_block') ?? '',
    mezok,
    _csapda: p.get('_csapda') ?? '',
    ...(source ? { source } : {}),
  };
}

export function refererUrl(referer: string | null): URL | null {
  if (!referer) return null;
  try {
    return new URL(referer);
  } catch {
    return null;
  }
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The answer page. `back` is used only as a site path. */
export function nativePage(p: { locale: string; title: string; message: string; back: string; backLabel: string }): string {
  const back = /^\/(?![/\\])[^\s\\]*$/.test(p.back) ? p.back : '/';
  return `<!doctype html>
<html lang="${escape(p.locale)}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escape(p.title)}</title></head>
<body style="font-family:system-ui,sans-serif;line-height:1.6;max-width:36rem;margin:3rem auto;padding:0 1rem">
<p style="white-space:pre-line">${escape(p.message)}</p>
<p><a href="${escape(back)}">${escape(p.backLabel)}</a></p>
</body>
</html>
`;
}
