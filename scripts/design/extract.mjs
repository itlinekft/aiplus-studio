/**
 * What the comparison of the design recipe reads from a rendered page (selfhost-design-recipe D5), given to
 * `visual-diff.mjs`'s capture as its extraction hook.
 *
 * `readPage` runs inside the page and returns raw facts; `normalisePage` turns them into the closed shape the rows of
 * `compare.mjs` judge. Everything here is data about a page: a page's text is never run, followed or logged.
 *
 * - Text comes from the document body WITHOUT `script`, `style`, `template` and `noscript`: the pages carry their FAQ
 *   answers in JSON-LD too, and reading that would hide a lost answer. What an opening control hides is read too.
 * - A text is `visible` when it is drawn at this width, and `openable` when it is hidden behind an opening control (a
 *   closed `details`, a part named by `aria-controls`, a part right after an `aria-expanded` control, a tab panel).
 * - A picture is known by its stored asset name (the file's content hash, `?w=` variants folded), else by the hash of
 *   its bytes read inside the page, else by its address. CSS backgrounds are pictures too.
 */

/** Runs in the page. Self-contained: it may use nothing of this module. */
export async function readPage({ assetPattern }) {
  const SKIP = 'script,style,template,noscript,[data-design-preview-banner]';
  const viewport = window.innerWidth;
  const root = document.documentElement;
  const docWidth = Math.max(root.scrollWidth, viewport);
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });

  const visible = (el) => {
    if (!shown(el)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (r.right + window.scrollX <= 0 || r.left + window.scrollX >= docWidth || r.bottom + window.scrollY <= 0) return false;
    for (let a = el.parentElement; a && a !== root; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (!/hidden|clip/.test(s.overflowX + s.overflowY)) continue;
      const box = a.getBoundingClientRect();
      if (box.width < 2 || box.height < 2 || r.right <= box.left || r.left >= box.right || r.bottom <= box.top || r.top >= box.bottom) return false;
    }
    return true;
  };

  const controlled = new Set();
  for (const c of document.querySelectorAll('[aria-controls]')) for (const id of c.getAttribute('aria-controls').split(/\s+/)) if (id) controlled.add(id);
  const hasTabs = Boolean(document.querySelector('[role=tab]'));
  const opener = (el) => Boolean(el) && (el.matches('[aria-expanded]') || (/^H[1-6]$/.test(el.tagName) && el.children.length === 1 && el.firstElementChild.matches('[aria-expanded]')));
  const openable = (el) => {
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      if (a.tagName === 'DETAILS' && !a.open && el.closest('summary')?.parentElement !== a) return true;
      if (a.id && controlled.has(a.id)) return true;
      if (opener(a.previousElementSibling)) return true;
      if (hasTabs && a.getAttribute('role') === 'tabpanel') return true;
    }
    return false;
  };

  // ── text units: the text of each block-level box, in document order ──
  const blocks = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest(SKIP) || !node.nodeValue.trim()) continue;
    let block = parent;
    while (block !== document.body && /^(inline|contents)$/.test(getComputedStyle(block).display)) block = block.parentElement;
    if (!blocks.has(block)) blocks.set(block, []);
    blocks.get(block).push(node.nodeValue);
  }
  const units = [];
  for (const [el, parts] of blocks) {
    const text = parts.join('').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const style = getComputedStyle(el);
    const isVisible = visible(el);
    const heading = el.closest('h1,h2,h3');
    units.push({ text, visible: isVisible, openable: !isVisible && openable(el), heading: Boolean(heading), family: style.fontFamily, size: parseFloat(style.fontSize) || 0 });
  }

  // ── pictures: images, video posters, CSS backgrounds ──
  const pictures = [];
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  };
  for (const img of document.images) {
    if (img.closest(SKIP)) continue;
    const url = img.currentSrc || img.src;
    if (!url) continue;
    pictures.push({ url, kind: 'img', alt: img.getAttribute('alt'), ...box(img), loaded: img.complete && img.naturalWidth > 0, rendered: img.getClientRects().length > 0 });
  }
  for (const video of document.querySelectorAll('video[poster]')) pictures.push({ url: video.poster, kind: 'img', alt: null, ...box(video), loaded: true, rendered: true });
  const cssUrl = /url\("((?:[^"\\]|\\.)*)"\)/g;
  const pageBoxes = [];
  const colourCache = new Map();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ink = canvas.getContext('2d', { willReadFrequently: true });
  /** Any CSS colour as `[r, g, b, alpha]` in sRGB, through a canvas: computed styles keep `oklch()` and `color()`. */
  const rgba = (colour) => {
    if (!colourCache.has(colour)) {
      ink.clearRect(0, 0, 1, 1);
      ink.fillStyle = '#000';
      ink.fillStyle = colour;
      ink.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ink.getImageData(0, 0, 1, 1).data;
      // the canvas holds premultiplied values: a half-transparent colour is read back close enough for a share test
      colourCache.set(colour, [r, g, b, a / 255]);
    }
    return colourCache.get(colour);
  };
  const colourToken = /(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^()]*\)|#[0-9a-fA-F]{3,8}\b/g;
  let order = 0;
  for (const el of document.querySelectorAll('body, body *')) {
    order += 1;
    if (el.closest(SKIP)) continue;
    const style = getComputedStyle(el);
    for (const pseudo of [null, '::before', '::after']) {
      const image = pseudo ? getComputedStyle(el, pseudo).backgroundImage : style.backgroundImage;
      if (!image || !image.includes('url(')) continue;
      for (const m of image.matchAll(cssUrl)) pictures.push({ url: m[1].replace(/\\(.)/g, '$1'), kind: 'background', alt: null, ...box(el), loaded: true, rendered: true });
    }
    // ── large background colours, for the section order ──
    if (style.position === 'fixed' || style.position === 'sticky') continue;
    const r = el.getBoundingClientRect();
    if (r.width < viewport * 0.9 || r.height < 120 || !shown(el)) continue;
    let colour = null;
    const own = rgba(style.backgroundColor);
    if (own[3] >= 0.9) colour = own.slice(0, 3);
    const image = style.backgroundImage;
    if (image && image.includes('gradient(') && !image.includes('url(')) {
      const stops = (image.match(colourToken) ?? []).map(rgba).filter((c) => c[3] >= 0.5);
      if (stops.length) colour = [0, 1, 2].map((i) => Math.round(stops.reduce((sum, c) => sum + c[i], 0) / stops.length));
    }
    if (colour) pageBoxes.push({ top: Math.round(r.top + window.scrollY), bottom: Math.round(r.bottom + window.scrollY), colour, order });
  }
  const base = [root, document.body].map((el) => rgba(getComputedStyle(el).backgroundColor)).filter((c) => c[3] >= 0.9).pop();

  // A picture that is not a stored asset is known by its bytes: a design export keeps the uploaded file as it was.
  const stored = new RegExp(assetPattern);
  const hashes = {};
  const digest = async (url) => {
    try {
      if (!globalThis.crypto?.subtle) return null;
      const res = await fetch(url);
      if (!res.ok) return null;
      const bytes = await res.arrayBuffer();
      if (bytes.byteLength === 0 || bytes.byteLength > 40_000_000) return null;
      return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      return null;
    }
  };
  for (const url of new Set(pictures.map((p) => p.url))) {
    let decoded = url;
    try {
      decoded = decodeURIComponent(url);
    } catch {
      // an address that does not decode is matched as written
    }
    if (!stored.test(decoded)) hashes[url] = await digest(url);
  }

  const meta = (selector) => document.querySelector(selector)?.getAttribute('content') ?? '';
  return {
    base: document.baseURI,
    viewport,
    scrollWidth: root.scrollWidth,
    height: Math.max(root.scrollHeight, document.body.scrollHeight),
    units,
    links: [...document.querySelectorAll('a[href]')].filter((a) => !a.closest(SKIP)).map((a) => a.getAttribute('href')),
    pictures,
    hashes,
    head: { title: document.title, description: meta('meta[name="description"]'), share: meta('meta[property="og:image"]') },
    frames: [...document.querySelectorAll('iframe[src]')].map((f) => f.src),
    maps: [...document.querySelectorAll('[data-terkep-betolto]')].map((el) => el.getAttribute('data-terkep-betolto')),
    videos: [...document.querySelectorAll('[data-youtube-lejatszo]')].map((el) => el.getAttribute('data-youtube-lejatszo')),
    forms: [...document.querySelectorAll('form')].map((form) =>
      [...form.querySelectorAll('input, select, textarea')]
        .map((c) => ({ name: c.getAttribute('name') ?? '', type: c.tagName === 'INPUT' ? (c.getAttribute('type') ?? 'text').toLowerCase() : c.tagName.toLowerCase(), required: c.required }))
        .filter((c) => !['hidden', 'submit', 'button', 'reset', 'image'].includes(c.type)),
    ),
    boxes: pageBoxes,
    baseColour: base ? base.slice(0, 3) : [255, 255, 255],
  };
}

/** A stored picture's address: the name is the content hash of the uploaded file (`src/app/api/assets`). */
export const ASSET_PATTERN = '/api/assets/([a-f0-9]{64})\\.[a-z0-9]{2,5}';
const ASSET_RE = new RegExp(ASSET_PATTERN);
/** A background section shorter than this is not a section; a picture smaller than this on both sides is an icon. */
export const MIN_BAND = 120;
const ICON = 32;

/** The extraction hook for `capture`: `options.extract = extractHook`. */
export const extractHook = (page) => page.evaluate(readPage, { assetPattern: ASSET_PATTERN });

/**
 * The comparable form of a text: letters and digits only, lower case, joined by single spaces. White space, letter
 * case, punctuation, soft hyphens and how the words are split over elements do not matter; a changed digit does.
 */
export function words(text) {
  const clean = String(text ?? '').normalize('NFKC').replace(/[­​-‍⁠﻿]/g, '').toLowerCase();
  return (clean.match(/[\p{L}\p{N}]+/gu) ?? []).join(' ');
}

/** The word stream of some units: every needle is looked up between spaces, so a word never matches half a word. */
export const stream = (units) => ` ${units.map((u) => u.words).filter(Boolean).join(' ')} `;

/** How many times `needle` (a `words()` value) stands in a stream, as whole words, not overlapping. */
export function occurrences(haystack, needle) {
  if (!needle) return 0;
  const padded = ` ${needle} `;
  let count = 0;
  for (let at = haystack.indexOf(padded); at !== -1; at = haystack.indexOf(padded, at + padded.length - 1)) count += 1;
  return count;
}

const bareHost = (host) => host.replace(/^www\./, '');
const trimSlash = (path) => (path.length > 1 ? path.replace(/\/+$/, '') : path) || '/';

/**
 * A link target in comparable form, or `null` for a link that goes nowhere (`#`, `javascript:`). A link to the page's
 * own origin or to one of the site's hosts is a path; `pathMap` (the look run) turns a design screen's file into the
 * page it is paired with. Anything else is the full address.
 */
export function linkTarget(raw, base, ownHosts = [], pathMap = null) {
  const value = String(raw ?? '').trim();
  if (value === '' || /^#!?$/.test(value) || /^javascript:/i.test(value)) return null;
  let url;
  try {
    url = new URL(value, base);
  } catch {
    return value;
  }
  if (url.protocol === 'mailto:') return `mailto:${url.pathname.toLowerCase()}`;
  if (url.protocol === 'tel:') return `tel:${url.pathname.replace(/[^\d+]/g, '')}`;
  if (!/^https?:$/.test(url.protocol)) return url.href;
  const own = url.host === new URL(base).host || ownHosts.includes(bareHost(url.host));
  if (!own) return url.href;
  let path = trimSlash(decodeSafe(url.pathname));
  if (pathMap?.has(path)) path = pathMap.get(path);
  const hash = url.hash.length > 1 ? url.hash : '';
  return `${path}${url.search}${hash}`;
}

function decodeSafe(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** How a picture is known: `asset:<hash>` from a stored address or from its bytes, else `url:<address>`. */
export function pictureId(url, hashes = {}, base = 'http://localhost/', ownHosts = []) {
  const stored = ASSET_RE.exec(decodeSafe(String(url)));
  if (stored) return `asset:${stored[1]}`;
  if (hashes[url]) return `asset:${hashes[url]}`;
  if (/^(data|blob):/.test(url)) return `url:${String(url).slice(0, 5)}${String(url).length}`;
  try {
    const u = new URL(url, base);
    const own = u.host === new URL(base).host || ownHosts.includes(bareHost(u.host));
    return `url:${own ? u.pathname : `${bareHost(u.host)}${u.pathname}`}`;
  } catch {
    return `url:${url}`;
  }
}

/** A short name of a picture for the sheet: never the bytes of a `data:` address. */
export function pictureLabel(url) {
  const text = String(url);
  if (/^(data|blob):/.test(text)) return `${text.slice(0, 5)}…`;
  try {
    const u = new URL(text, 'http://localhost/');
    const inner = u.searchParams.get('url');
    return decodeSafe(inner ?? u.pathname).slice(-80);
  } catch {
    return text.slice(-80);
  }
}

/** An embed in comparable form: `video:youtube:<id>`, `map:<provider>`, else `frame:<host><path>`. */
export function embedOf(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  const host = bareHost(url.host);
  const video = /^(?:youtube\.com|youtube-nocookie\.com)$/.test(host) && /^\/embed\/([\w-]+)/.exec(url.pathname);
  if (video) return `video:youtube:${video[1]}`;
  if (/^player\.vimeo\.com$/.test(host)) return `video:vimeo:${url.pathname.split('/').filter(Boolean).pop() ?? ''}`;
  if (/(^|\.)google\.[a-z.]+$/.test(host) && url.pathname.startsWith('/maps')) return 'map:google';
  if (/(^|\.)openstreetmap\.org$/.test(host)) return 'map:openstreetmap';
  return `frame:${host}${url.pathname}`;
}

/** The kind of an embed, for the look run: a design's sample map stands for any map. */
export const embedKind = (embed) => (embed.startsWith('frame:') ? `frame:${embed.slice(6).split('/')[0]}` : embed.split(':')[0]);

/** A font family name as the person knows it: the first of the list, without quotes and `next/font`'s generated dress. */
export function familyName(list) {
  const first = String(list ?? '').split(',')[0].trim().replace(/^["']|["']$/g, '');
  const generated = /^__(.+?)(?:_Fallback)?_[0-9a-f]{6}$/.exec(first);
  return (generated ? generated[1].replace(/_/g, ' ') : first).toLowerCase();
}

const hex = (rgb) => `#${rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`;

/**
 * The page's background colours from top to bottom: at every height the colour of the last large box that covers it
 * (document order: a nested section paints over its parent), runs shorter than `MIN_BAND` dropped, equal neighbours
 * merged. Returns `[{ top, bottom, colour: '#rrggbb' }]`.
 */
export function colourBands(boxes, baseColour, height) {
  const end = Math.max(height, ...boxes.map((b) => b.bottom), 0);
  const edges = [...new Set([0, end, ...boxes.flatMap((b) => [b.top, b.bottom])])].filter((y) => y >= 0 && y <= end).sort((a, b) => a - b);
  const runs = [];
  for (let i = 0; i + 1 < edges.length; i += 1) {
    const [top, bottom] = [edges[i], edges[i + 1]];
    let cover = null;
    for (const b of boxes) if (b.top <= top && b.bottom >= bottom && (!cover || b.order > cover.order)) cover = b;
    const colour = hex(cover ? cover.colour : baseColour);
    const last = runs.at(-1);
    if (last && last.colour === colour) last.bottom = bottom;
    else runs.push({ top, bottom, colour });
  }
  const bands = [];
  for (const run of runs.filter((r) => r.bottom - r.top >= MIN_BAND)) {
    const last = bands.at(-1);
    if (last && last.colour === run.colour) last.bottom = run.bottom;
    else bands.push({ ...run });
  }
  return bands;
}

/** The family most of the text is set in (`pick` chooses the units), by length of text. */
function mainFamily(units, pick) {
  const weight = new Map();
  for (const u of units) if (u.visible && pick(u)) weight.set(u.family, (weight.get(u.family) ?? 0) + u.text.length);
  return [...weight.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * The closed, comparable shape of one captured page. `shot` is what `capture` returned (`status`, `error`,
 * `extracted`); `ownHosts` are the site's hosts without `www.`; `pathMap` is given on the design side only.
 */
export function normalisePage(shot, { ownHosts = [], pathMap = null } = {}) {
  if (!shot || shot.error || !shot.extracted) return { status: shot?.status ?? 0, error: shot?.error ?? 'nothing was read', ok: false };
  const raw = shot.extracted;
  const units = raw.units.map((u) => ({ text: u.text, words: words(u.text), visible: u.visible, openable: u.openable, heading: u.heading, family: familyName(u.family), size: u.size })).filter((u) => u.words);
  const pictures = raw.pictures.map((p) => ({
    id: pictureId(p.url, raw.hashes, raw.base, ownHosts),
    label: pictureLabel(p.url),
    kind: p.kind,
    alt: p.alt,
    icon: p.w > 0 && p.h > 0 && p.w < ICON && p.h < ICON,
    loaded: p.loaded,
    rendered: p.rendered,
  }));
  const headings = units.filter((u) => u.heading);
  const largest = [...units].filter((u) => u.visible).sort((a, b) => b.size - a.size)[0];
  const embeds = [...raw.frames.map(embedOf).filter(Boolean), ...raw.maps.map((p) => `map:${p}`), ...raw.videos.map((id) => `video:youtube:${id}`)];
  return {
    status: shot.status,
    ok: shot.status === 200,
    units,
    links: [...new Set(raw.links.map((l) => linkTarget(l, raw.base, ownHosts, pathMap)).filter(Boolean))],
    pictures,
    head: { title: raw.head.title.replace(/\s+/g, ' ').trim(), description: raw.head.description.replace(/\s+/g, ' ').trim(), share: raw.head.share ? pictureId(raw.head.share, {}, raw.base, ownHosts) : '' },
    embeds,
    forms: raw.forms.filter((f) => f.length > 0),
    fonts: { heading: headings.length ? mainFamily(headings, () => true) ?? headings[0].family : largest?.family ?? null, body: mainFamily(units, (u) => !u.heading) },
    bands: colourBands(raw.boxes, raw.baseColour, raw.height),
    overflow: raw.scrollWidth > raw.viewport + 1 ? { scrollWidth: raw.scrollWidth, viewport: raw.viewport } : null,
    unloaded: pictures.filter((p) => p.kind === 'img' && p.rendered && !p.loaded).map((p) => p.label),
    height: raw.height,
  };
}
