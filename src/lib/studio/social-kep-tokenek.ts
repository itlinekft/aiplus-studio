/**
 * THE TENANT'S DESIGN TOKENS FOR A SOCIAL IMAGE — `kozossegi-kep` D2.
 *
 * The site's look lives in its CSS custom properties: the core's `@theme` in `src/tenant/layout/styles/globals.css`,
 * the brand overrides in `src/tenant/brand.css`, and a theme's `:root` in `src/tenant/layout/styles/tema.css`. A design
 * job or a theme rewrites those files, so they are the one source: this module reads the declarations, resolves
 * `var()`, converts the colour to hex (Satori parses no `oklch()`) and picks the first real family name of a font
 * token. A value it cannot read falls back to the core's default token, with a warning the answer carries
 * (principle 2: a missing token only costs the look, never the person's text).
 *
 * ⚠ PURE (strings in, values out). Imports are RELATIVE.
 */
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';

/**
 * The token files in cascade order: the core's `@theme`, the brand overrides, a theme's `:root`. Read at render time
 * from the working directory (`social-kep-szerver.ts`); `next.config.ts` traces `src/tenant/**\/*.css` into the
 * Studio API routes, and `social-kep-tokenek.test.ts` measures that every path here is covered by it.
 */
export const KEP_CSS_UTAK = ['src/tenant/layout/styles/globals.css', 'src/tenant/brand.css', 'src/tenant/layout/styles/tema.css'] as const;

/** The core's defaults (`src/tenant/layout/styles/globals.css` of the preset), used where a tenant token is unreadable. */
export const ALAP_TOKENEK = {
  hatter: '#16161c',
  szoveg: '#f0f0f0',
  szoveg2: '#a9a9bc',
  halvany: '#7e7e91',
  akcentus: '#ff2b2b',
  betuCim: 'Source Sans 3',
  betuTorzs: 'Source Sans 3',
  betuMarka: 'Source Code Pro',
} as const;

export type KepTokenek = {
  readonly hatter: string;
  readonly szoveg: string;
  readonly szoveg2: string;
  readonly halvany: string;
  readonly akcentus: string;
  /** Heading font family (`--font-display`, else `--font-sans`). */
  readonly betuCim: string;
  readonly betuTorzs: string;
  /** The wordmark's family (`--font-mono`, as the core's `Logo` sets it; else the heading font). */
  readonly betuMarka: string;
};

export type TokenOlvasas = { readonly tokenek: KepTokenek; readonly figyelmeztetesek: readonly string[] };

/* ══════════════════════════════════════════════════════════════════════════
   CSS — the declarations of the top-level token blocks
   ══════════════════════════════════════════════════════════════════════════ */

/** A token block's prelude: `@theme`, `@theme inline`, `:root`, `html`, `:root, :host`. Anything else is scoped. */
const TOKEN_BLOKK = /^(@theme(\s+[a-z-]+)*|:root(\s*,\s*:host)?|html)$/;

/**
 * Every `--name: value` declared directly in a top-level token block, in source order. Declarations inside a media
 * query, a selector or a nested block are skipped: a dark-mode or section override is not the site's ground.
 */
export function cssDeklaraciok(css: string): Array<[string, string]> {
  const s = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const ki: Array<[string, string]> = [];
  // one entry per open brace: is this block a top-level token block?
  const verem: boolean[] = [];
  let puffer = '';
  for (const c of s) {
    if (c === '{') {
      verem.push(verem.length === 0 && TOKEN_BLOKK.test(puffer.trim()));
      puffer = '';
    } else if (c === '}') {
      if (verem[verem.length - 1]) deklaral(puffer, ki);
      verem.pop();
      puffer = '';
    } else if (c === ';') {
      if (verem[verem.length - 1]) deklaral(puffer, ki);
      puffer = '';
    } else {
      puffer += c;
    }
  }
  return ki;
}

function deklaral(sor: string, ki: Array<[string, string]>): void {
  const m = /^\s*(--[A-Za-z0-9_-]+)\s*:\s*([\s\S]*?)\s*$/.exec(sor);
  if (m && m[2]!.length > 0) ki.push([m[1]!, m[2]!.replace(/\s*!important$/, '')]);
}

/** The cascade of the files in order: a later declaration wins. */
export function tokenTerkep(cssek: readonly string[]): Map<string, string> {
  const t = new Map<string, string>();
  for (const css of cssek) for (const [k, v] of cssDeklaraciok(css)) t.set(k, v);
  return t;
}

/** `var(--x)` / `var(--x, fallback)` resolved against the map, at most five levels deep. */
export function feloldVar(ertek: string, t: ReadonlyMap<string, string>, melyseg = 0): string {
  if (melyseg > 5) return ertek;
  return ertek.replace(/var\(\s*(--[A-Za-z0-9_-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g, (_m, nev: string, tartalek?: string) => {
    const v = t.get(nev);
    if (v !== undefined) return feloldVar(v, t, melyseg + 1);
    return tartalek !== undefined ? feloldVar(tartalek.trim(), t, melyseg + 1) : `var(${nev})`;
  });
}

/* ══════════════════════════════════════════════════════════════════════════
   COLOUR — CSS colour → `#rrggbb`
   ══════════════════════════════════════════════════════════════════════════ */

const hex2 = (x: number) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0');
const rgbHex = (r: number, g: number, b: number) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;
const gamma = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);

function szam(s: string, szazalekAlap = 1): number | null {
  const m = /^(-?[\d.]+)(%|deg)?$/.exec(s.trim());
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  return m[2] === '%' ? (n / 100) * szazalekAlap : n;
}

/** The function's arguments, alpha dropped: `oklch(0.42 0.09 50 / 0.8)` → `['0.42','0.09','50']`. */
function argumentumok(belso: string): string[] {
  return belso.split('/')[0]!.trim().split(/[\s,]+/).filter(Boolean);
}

function oklabHex(L: number, a: number, b: number): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return rgbHex(gamma(r) * 255, gamma(g) * 255, gamma(bl) * 255);
}

function hslHex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbHex(f(0) * 255, f(8) * 255, f(4) * 255);
}

/** A CSS colour as `#rrggbb`, or `null` for what this module does not read (`color-mix()`, a named colour, …). */
export function szinHex(ertek: string): string | null {
  const v = ertek.trim().toLowerCase();
  if (v === 'white') return '#ffffff';
  if (v === 'black') return '#000000';
  let m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(v);
  if (m) {
    const h = m[1]!;
    return h.length <= 4 ? `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}` : `#${h.slice(0, 6)}`;
  }
  m = /^([a-z]+)\((.*)\)$/.exec(v);
  if (!m) return null;
  const a = argumentumok(m[2]!);
  if (a.length < 3) return null;
  switch (m[1]) {
    case 'rgb':
    case 'rgba': {
      const [r, g, b] = a.map((x) => szam(x, 255));
      return r == null || g == null || b == null ? null : rgbHex(r, g, b);
    }
    case 'hsl':
    case 'hsla': {
      const h = szam(a[0]!);
      const s = szam(a[1]!);
      const l = szam(a[2]!);
      return h == null || s == null || l == null ? null : hslHex(((h % 360) + 360) % 360, s, l);
    }
    case 'oklch': {
      const L = szam(a[0]!);
      const C = szam(a[1]!, 0.4);
      const H = szam(a[2]!);
      if (L == null || C == null || H == null) return null;
      const r = (H * Math.PI) / 180;
      return oklabHex(L, C * Math.cos(r), C * Math.sin(r));
    }
    case 'oklab': {
      const L = szam(a[0]!);
      const A = szam(a[1]!, 0.4);
      const B = szam(a[2]!, 0.4);
      return L == null || A == null || B == null ? null : oklabHex(L, A, B);
    }
    default:
      return null;
  }
}

/** WCAG 2 relative luminance contrast of two `#rrggbb` colours. */
export function kontraszt(x: string, y: string): number {
  const lum = (h: string) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((u) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  };
  const [a, b] = [lum(x), lum(y)].sort((p, q) => q - p);
  return (a! + 0.05) / (b! + 0.05);
}

/* ══════════════════════════════════════════════════════════════════════════
   FONT — the first real family of a token
   ══════════════════════════════════════════════════════════════════════════ */

const GENERIKUS = new Set([
  'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace',
  'ui-rounded', '-apple-system', 'blinkmacsystemfont', 'segoe ui', 'roboto', 'helvetica', 'helvetica neue', 'arial',
  'georgia', 'cambria', 'charter', 'bitstream charter', 'times new roman', 'menlo', 'monaco', 'consolas', 'courier new',
  'emoji', 'math', 'inherit', 'initial',
]);

/** A family name the font loader accepts: letters, digits, spaces. */
export const CSALAD_RE = /^[A-Za-z0-9][A-Za-z0-9 ]{0,63}$/;

/** `var(--font-x), 'Hanken Grotesk', ui-sans-serif` → `Hanken Grotesk`; `null` when only generics or vars remain. */
export function elsoCsalad(ertek: string): string | null {
  // A family given as a var() fallback (`var(--font-dm-sans, 'DM Sans')`) counts: the browser uses it when the variable
  // is unset. Measured 2026-11-19: a theme's skin wrote its fonts that way and TK-06 found no family.
  const sima = ertek.replace(/var\(\s*--[\w-]+\s*(?:,\s*([^()]*?))?\s*\)/g, (_m, tartalek: string | undefined) => tartalek ?? '');
  for (const resz of sima.split(',')) {
    const r = resz.trim();
    if (r === '' || r.startsWith('var(')) continue;
    const nev = r.replace(/^["']|["']$/g, '').trim();
    if (GENERIKUS.has(nev.toLowerCase())) continue;
    if (CSALAD_RE.test(nev)) return nev;
  }
  return null;
}

/* ══════════════════════════════════════════════════════════════════════════
   THE TOKENS OF AN IMAGE
   ══════════════════════════════════════════════════════════════════════════ */

const SZIN_TOKENEK = {
  hatter: '--color-bg-primary',
  szoveg: '--color-text-primary',
  szoveg2: '--color-text-secondary',
  halvany: '--color-text-muted',
  akcentus: '--color-accent',
} as const;

/** The image's tokens from the site's CSS files (in cascade order). */
export function kepTokenek(cssek: readonly string[], lang: CopyLang = 'hu'): TokenOlvasas {
  const t = tokenTerkep(cssek);
  const m = (key: string, vars: Record<string, string | number> = {}) => resolveCopy(`mcp.socialToken.${key}`, vars, lang);
  const figy: string[] = [];
  if (t.size === 0) figy.push(m('noTokens'));

  const szin = (kulcs: keyof typeof SZIN_TOKENEK): string => {
    const nyers = t.get(SZIN_TOKENEK[kulcs]);
    const hex = nyers === undefined ? null : szinHex(feloldVar(nyers, t));
    if (hex === null && t.size > 0) figy.push(m('colorUnreadable', { token: SZIN_TOKENEK[kulcs] }));
    return hex ?? ALAP_TOKENEK[kulcs];
  };
  const csalad = (nevek: readonly string[]): string | null => {
    for (const n of nevek) {
      const v = t.get(n);
      const c = v === undefined ? null : elsoCsalad(v);
      if (c !== null) return c;
    }
    return null;
  };

  const hatter = szin('hatter');
  let szoveg = szin('szoveg');
  // The site's tokens pass AA by contract; a broken pair still must not give an unreadable image.
  if (kontraszt(szoveg, hatter) < 4.5) {
    const jobb = kontraszt('#ffffff', hatter) >= kontraszt('#000000', hatter) ? '#ffffff' : '#000000';
    figy.push(m('lowContrast'));
    szoveg = jobb;
  }
  let szoveg2 = szin('szoveg2');
  if (kontraszt(szoveg2, hatter) < 4.5) szoveg2 = szoveg;
  let halvany = szin('halvany');
  if (kontraszt(halvany, hatter) < 3) halvany = szoveg2;
  let akcentus = szin('akcentus');
  if (kontraszt(akcentus, hatter) < 3) {
    figy.push(m('accentLowContrast'));
    akcentus = szoveg;
  }

  const torzs = csalad(['--font-sans']);
  const cim = csalad(['--font-display', '--font-sans']);
  const marka = csalad(['--font-mono', '--font-display', '--font-sans']);
  if (torzs === null && t.size > 0) figy.push(m('fontUnreadable'));
  return {
    tokenek: {
      hatter,
      szoveg,
      szoveg2,
      halvany,
      akcentus,
      betuTorzs: torzs ?? ALAP_TOKENEK.betuTorzs,
      betuCim: cim ?? torzs ?? ALAP_TOKENEK.betuCim,
      betuMarka: marka ?? cim ?? torzs ?? ALAP_TOKENEK.betuMarka,
    },
    figyelmeztetesek: figy,
  };
}
