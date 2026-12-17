import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

// `studio-agent-view-light` 1.4 — the theme layer covers every colour the Studio uses, and its text stays readable.
// `studio-calm-ui` 2.3 — the shared role classes exist, and their tints, the focus ring and the current tab are checked.
//
// ⚠ The test reads the stylesheet itself: a value changed there is re-checked here, not trusted from the design note.

const CSS = readFileSync(new URL('./agent-tema.css', import.meta.url), 'utf8');
const GYOKEREK = ['src/components/studio', 'src/app/[locale]/(studio)'];

/** The token block of a theme. The dark one also serves the full view, so its selector may be a list. */
function blokk(tema: 'vilagos' | 'sotet'): Map<string, string> {
  const m = new RegExp(`(?:^|\\n)\\[data-studio-tema='${tema}'\\](?:,\\s*\\[data-studio-look='full'\\])?\\s*\\{([^}]*)\\}`).exec(CSS);
  assert.ok(m, `no ${tema} block in agent-tema.css`);
  const valtozok = new Map<string, string>();
  for (const [, nev, ertek] of m[1].matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) valtozok.set(nev, ertek.trim().toLowerCase());
  return valtozok;
}

function forrasok(): string[] {
  const ki: string[] = [];
  const jar = (dir: string) => {
    for (const nev of readdirSync(dir)) {
      const ut = join(dir, nev);
      if (statSync(ut).isDirectory()) jar(ut);
      else if (/\.tsx?$/.test(nev) && !/\.test\.tsx?$/.test(nev)) ki.push(readFileSync(ut, 'utf8'));
    }
  };
  for (const g of GYOKEREK) jar(g);
  return ki;
}

const SZINCSALADOK = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const HASZNALT = new Set<string>();
const SZOVEGKENT = new Set<string>();
for (const forras of forrasok()) {
  for (const [, elotag, arnyalat] of forras.matchAll(
    new RegExp(`\\b(text|bg|border|ring|divide|outline|from|to|via|placeholder|decoration|fill|stroke)-((?:${SZINCSALADOK})-\\d{2,3})\\b`, 'g'),
  )) {
    HASZNALT.add(arnyalat);
    if (elotag === 'text') SZOVEGKENT.add(arnyalat);
  }
}

/** Shades left at Tailwind's value on purpose: borders, dots and tints, never text on the light page. */
const SZANDEKOSAN_MARAD = new Set(['amber-500', 'emerald-500', 'emerald-600', 'red-500', 'sky-500', 'sky-600', 'violet-600']);

test('TEMA-CSS-01: every colour shade the Studio uses is mapped in the light block, or kept on purpose', () => {
  const vilagos = blokk('vilagos');
  const hianyzik = [...HASZNALT].filter((a) => !vilagos.has(`--color-${a}`) && !SZANDEKOSAN_MARAD.has(a));
  assert.deepEqual(hianyzik, [], `unmapped shades: ${hianyzik.join(', ')} — map them in agent-tema.css`);
  // A kept shade is never used as text: it would stay a dark-theme colour on the light page.
  const szovegkentMarad = [...SZANDEKOSAN_MARAD].filter((a) => SZOVEGKENT.has(a));
  assert.deepEqual(szovegkentMarad, [], `kept shades used as text: ${szovegkentMarad.join(', ')}`);
});

test('TEMA-CSS-02: no hard-coded colour utility the layer cannot remap', () => {
  const talalat = forrasok().flatMap((f) => [...f.matchAll(/\b(?:text|bg|border|ring|fill|stroke)-\[(?:#|rgb|hsl)[^\]]*\]/g)].map((m) => m[0]));
  assert.deepEqual(talalat, []);
});

// ── WCAG 2 contrast ──────────────────────────────────────────────────────────

function fenyesseg(hex: string): number {
  const h = hex.replace('#', '');
  const csat = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const [r, g, b] = csat.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function kontraszt(a: string, b: string): number {
  const [x, y] = [fenyesseg(a), fenyesseg(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Tailwind's own values (the hex of its palette) for shades the dark block leaves alone. */
const TAILWIND: Record<string, string> = {
  'neutral-50': '#fafafa', 'neutral-100': '#f5f5f5', 'neutral-200': '#e5e5e5', 'neutral-300': '#d4d4d4',
  'neutral-400': '#a3a3a3', 'neutral-500': '#737373', 'neutral-600': '#525252', 'neutral-900': '#171717',
  'neutral-950': '#0a0a0a',
  'amber-100': '#fef3c7', 'amber-200': '#fde68a', 'amber-300': '#fcd34d', 'amber-400': '#fbbf24',
  'red-100': '#fee2e2', 'red-200': '#fecaca', 'red-300': '#fca5a5', 'red-400': '#f87171',
  'emerald-100': '#d1fae5', 'emerald-200': '#a7f3d0', 'emerald-300': '#6ee7b7', 'emerald-400': '#34d399',
  'sky-100': '#e0f2fe', 'sky-300': '#7dd3fc', 'violet-200': '#ddd6fe',
};

function ertek(tema: 'vilagos' | 'sotet', arnyalat: string): string {
  const sajat = blokk(tema).get(`--color-${arnyalat}`);
  const v = sajat ?? TAILWIND[arnyalat];
  assert.ok(v && /^#[0-9a-f]{6}$/.test(v), `no hex value for ${arnyalat} in the ${tema} theme`);
  return v;
}

/** Dark-on-light text used only on an inverted fill (`bg-neutral-100 … text-neutral-950`), checked as a pair below. */
const CSAK_FORDITOTT = new Set(['neutral-900', 'neutral-950']);

for (const tema of ['vilagos', 'sotet'] as const) {
  test(`TEMA-CSS-03 (${tema}): every text shade is readable on the page and on the card`, () => {
    const hatterek = [ertek(tema, 'neutral-950'), ertek(tema, 'neutral-900')];
    const gyenge: string[] = [];
    for (const a of SZOVEGKENT) {
      if (CSAK_FORDITOTT.has(a)) continue;
      for (const h of hatterek) {
        const k = kontraszt(ertek(tema, a), h);
        if (k < 4.5) gyenge.push(`${a} on ${h}: ${k.toFixed(2)} < 4.5`);
      }
    }
    assert.deepEqual(gyenge, []);
  });

  test(`TEMA-CSS-04 (${tema}): the primary button, the inverted buttons and the changes list stay readable`, () => {
    const v = blokk(tema);
    const kartya = v.get('--studio-kartya')!;
    const parok: [string, string, string][] = [
      ['primary label', v.get('--studio-elsodleges-szoveg')!, v.get('--studio-elsodleges')!],
      ['inverted button', ertek(tema, 'neutral-950'), ertek(tema, 'neutral-100')],
      ['inverted button (900)', ertek(tema, 'neutral-900'), ertek(tema, 'neutral-100')],
      ['removed text (accent)', v.get('--color-accent')!, kartya],
      ['added text (success)', v.get('--color-success')!, kartya],
    ];
    const gyenge = parok
      .map(([nev, e, h]) => [nev, kontraszt(e, h)] as const)
      .filter(([, k]) => k < 4.5)
      .map(([nev, k]) => `${nev}: ${k.toFixed(2)}`);
    assert.deepEqual(gyenge, []);
  });
}

// ── The rules (`studio-calm-ui` D1, D2, D4b) ─────────────────────────────────

const ROOT = ':is([data-studio-tema], [data-studio-look])';
type Rule = { selectors: string[]; decls: Map<string, string>; media: string | null };

/** Splits a selector list on its top-level commas, so an `:is(a, b)` stays whole. */
function splitSelectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i += 1) {
    if (list[i] === '(') depth += 1;
    else if (list[i] === ')') depth -= 1;
    else if (list[i] === ',' && depth === 0) {
      out.push(list.slice(start, i));
      start = i + 1;
    }
  }
  return [...out, list.slice(start)].map((s) => s.trim().replace(/\s+/g, ' '));
}

/** Every style rule of the file, also those inside an at-rule. */
function parseRules(css: string, media: string | null = null): Rule[] {
  const out: Rule[] = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) {
      assert.equal(css.slice(i).trim(), '', 'text after the last rule');
      break;
    }
    const prelude = css.slice(i, open).trim();
    let depth = 1;
    let end = open + 1;
    for (; end < css.length && depth > 0; end += 1) depth += css[end] === '{' ? 1 : css[end] === '}' ? -1 : 0;
    assert.equal(depth, 0, `unclosed rule: ${prelude}`);
    const body = css.slice(open + 1, end - 1);
    if (prelude.startsWith('@')) out.push(...parseRules(body, prelude));
    else {
      const decls = new Map([...body.matchAll(/([a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()] as const));
      out.push({ selectors: splitSelectors(prelude), decls, media });
    }
    i = end;
  }
  return out;
}

const RULES = parseRules(CSS.replace(/\/\*[\s\S]*?\*\//g, ''));

test('TEMA-CSS-05: the layer only applies under the frame\'s own hooks', () => {
  // Every selector starts at one of the frame's hooks: the agent view's theme attribute, the full view's look
  // attribute, or either of them. The sign-in pages, the public site and the draft preview carry none of these.
  const roots = ["[data-studio-tema='vilagos']", "[data-studio-tema='sotet']", "[data-studio-look='full']", ROOT];
  const scoped = (s: string) => roots.some((r) => s === r || s.startsWith(`${r} `));
  assert.ok(RULES.length > 10, 'the rule parser found almost nothing');
  assert.deepEqual(RULES.flatMap((r) => r.selectors).filter((s) => !scoped(s)), []);
});

test('TEMA-CSS-06: the full view stands on the dark tokens, and only on those', () => {
  const full = RULES.filter((r) => r.selectors.includes("[data-studio-look='full']"));
  assert.deepEqual(full.map((r) => r.selectors), [["[data-studio-tema='sotet']", "[data-studio-look='full']"]]);
});

test('TEMA-CSS-07: every shared role class, variant and badge state exists, for both views', () => {
  const selectors = RULES.filter((r) => r.media === null).flatMap((r) => r.selectors).filter((s) => s.startsWith(`${ROOT} `));
  const roles = [
    '.studio-kartya', '.studio-box', '.studio-heading', '.studio-label', '.studio-field', '.studio-button', '.studio-elsodleges',
    '.studio-jelveny', '.studio-row', '.studio-empty',
    ...['primary', 'quiet', 'danger', 'publish'].map((v) => `.studio-button[data-variant='${v}']`),
    ...['ok', 'figyelem', 'draft', 'error'].map((v) => `.studio-jelveny[data-jelveny='${v}']`),
  ];
  const styled = (role: string) => {
    const name = new RegExp(`${role.replace(/[.[\]]/g, '\\$&')}(?![\\w-])`);
    return selectors.some((s) => name.test(s));
  };
  assert.deepEqual(roles.filter((r) => !styled(r)), []);
});

test('TEMA-CSS-08: below 640 px the D4b controls are at least 40 px high', () => {
  const floor = RULES.filter((r) => r.media === '@media (max-width: 639.98px)' && ['min-height', 'height'].some((p) => r.decls.get(p) === '40px'));
  const selectors = floor.flatMap((r) => r.selectors).join(' ');
  const controls = ['.studio-button', '.studio-row .studio-button', '.studio-field', "[role='tab']", '.studio-pane-tab', '[data-studio-kiut]', '[data-ui-lang]', '[data-tema-valto]'];
  assert.deepEqual(controls.filter((c) => !selectors.includes(c)), []);
});

/** `X` at `share` percent over an opaque surface, composited in sRGB the way the browser paints it. */
function over(tint: string, share: number, surface: string): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  const mix = (i: number) => Math.round(channel(tint, i) * (share / 100) + channel(surface, i) * (1 - share / 100));
  return `#${[0, 1, 2].map((i) => mix(i).toString(16).padStart(2, '0')).join('')}`;
}

/** The hex of a `var(--…)` in a theme's block: a role rule takes its colours from the tokens, never inline. */
function token(theme: 'vilagos' | 'sotet', value: string): string {
  const name = /^var\((--[a-z0-9-]+)\)$/.exec(value)?.[1];
  const hex = name === undefined ? undefined : blokk(theme).get(name);
  assert.ok(hex !== undefined && /^#[0-9a-f]{6}$/.test(hex), `${value} is not a hex token of the ${theme} block`);
  return hex;
}

// `color-mix(in oklab, X N%, transparent)` is X at N% alpha: mixing with `transparent` changes the alpha, not the hue.
const TINT = /^color-mix\(in oklab, (var\(--[a-z0-9-]+\)) (\d+)%, transparent\)$/;

for (const theme of ['vilagos', 'sotet'] as const) {
  const surfaces = () => [token(theme, 'var(--color-neutral-950)'), token(theme, 'var(--studio-kartya)')];

  test(`TEMA-CSS-09 (${theme}): the text of every role class is readable on its own surface, tinted ones with a margin`, () => {
    const weak: string[] = [];
    let tinted = 0;
    for (const { selectors, decls } of RULES) {
      const text = decls.get('color');
      const background = decls.get('background');
      const tint = background === undefined ? null : TINT.exec(background);
      if (tint !== null) tinted += 1;
      // A tint without its own text colour could not be judged here, so the rule has to name one.
      if (tint !== null) assert.ok(text, `${selectors.join(', ')}: a tinted surface names its text colour`);
      if (text === undefined) continue;
      const grounds =
        tint !== null
          ? surfaces().map((s) => over(token(theme, tint[1]), Number(tint[2]), s))
          : background === undefined || background === 'transparent'
            ? surfaces()
            : [token(theme, background)];
      // The composite is rounded to 8 bits and the browser's own rounding may differ: hence the 0.1 margin.
      const floor = tint === null ? 4.5 : 4.6;
      for (const g of grounds) {
        const c = kontraszt(token(theme, text), g);
        if (c < floor) weak.push(`${selectors.join(', ')} on ${g}: ${c.toFixed(2)} < ${floor}`);
      }
    }
    assert.ok(tinted >= 7, `only ${tinted} tinted rules found: the pattern is out of date`);
    assert.deepEqual(weak, []);
  });

  test(`TEMA-CSS-10 (${theme}): the focus ring, the current tab and a field's border reach 3:1 on page and card`, () => {
    const weak: string[] = [];
    for (const name of ['--studio-focus', '--studio-current', '--studio-field-line']) {
      for (const s of surfaces()) {
        const c = kontraszt(token(theme, `var(${name})`), s);
        if (c < 3) weak.push(`${name} on ${s}: ${c.toFixed(2)} < 3`);
      }
    }
    assert.deepEqual(weak, []);
  });
}

test('TEMA-CSS-11: the focus ring and the current tab use those tokens, and the tab is not told by colour alone', () => {
  const ring = RULES.find((r) => r.selectors.some((s) => s.includes('button') && s.endsWith(':focus-visible')) && r.decls.has('outline'));
  assert.equal(ring?.decls.get('outline'), '2px solid var(--studio-focus)');
  assert.equal(RULES.some((r) => r.decls.get('outline') === 'none'), false, 'an outline is removed somewhere');
  const current = RULES.find((r) => r.selectors.includes(`${ROOT} [role='tab'][aria-selected='true']`));
  assert.match(current?.decls.get('box-shadow') ?? '', /var\(--studio-current\)/);
  assert.equal(current?.decls.get('font-weight'), '600');
  // the agent view's tab row (`studio-agent-pane-layout` D1) shares the same current-tab rule
  assert.ok(current?.selectors.includes(`${ROOT} .studio-pane-tab[aria-current='page']`), 'the pane tab row has no current pill');
});

// ── The literals outside the colour families (`studio-calm-ui` 7.1) ───────────
//
// The theme layer remaps the colour families, not `white` and `black`. A `text-white` or a `bg-black/70` keeps its
// value in both themes, so the sweep above (TEMA-CSS-03) cannot see it. This one reads each such literal where it
// stands: a text literal is checked against a `bg-*` literal in the same string, otherwise on the page and the card.

/**
 * Files the sweep leaves out, each with its reason.
 * `elonezet-sav.tsx` is the source bar of the standalone preview routes: it renders outside the Studio frame, where
 * no token applies (`studio-calm-ui` D4), so its literals never sit on a Studio surface.
 */
const SWEEP_EXCLUDED: Record<string, string> = {
  'elonezet-sav.tsx': 'renders outside the Studio frame (D4)',
};

/**
 * A literal the rule cannot judge (text over a photo with no background of its own), with its file and reason. Empty on
 * purpose: the two overlay badges in `social-poszt-elonezet.tsx` carry `bg-black/70`, so they are judged against the
 * worst backdrop below, and `marka-panel.tsx:69` and `elonezet.tsx:199` set a white background but no text.
 */
const SWEEP_KEEP: Record<string, string> = {};

function sourceFiles(): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push({ file: name, text: readFileSync(path, 'utf8') });
    }
  };
  for (const root of GYOKEREK) walk(root);
  return out;
}

type Literal = { file: string; line: number; text: string[]; background: string[] };
const COLOUR = `(?:white|black|(?:${SZINCSALADOK})-\\d{2,3})(?:/\\d{1,3})?`;
const WHITE_OR_BLACK = /(?<![\w:-])(?:text|bg)-(?:white|black)(?:\/\d{1,3})?(?![\w-])/;

/** Every string a white or black colour utility sits in: the run of text around it with no quote in it. */
function literalsOutsideFamilies(): Literal[] {
  const found: Literal[] = [];
  for (const { file, text } of sourceFiles()) {
    if (file in SWEEP_EXCLUDED) continue;
    text.split('\n').forEach((line, index) => {
      if (!WHITE_OR_BLACK.test(line)) return;
      for (const run of line.match(/[^"'`]+/g) ?? []) {
        if (!WHITE_OR_BLACK.test(run)) continue;
        const pick = (prefix: string) =>
          [...run.matchAll(new RegExp(`(?<![\\w:-])${prefix}-(${COLOUR})(?![\\w-])`, 'g'))].map((m) => m[1]);
        // `text-[12px]` and `text-center` are not colours: only a colour token matches COLOUR.
        found.push({ file, line: index + 1, text: pick('text'), background: pick('bg') });
      }
    });
  }
  return found;
}

/** Hex of `white`, `black` or a family shade in a theme, with the alpha of a `/N` suffix split off. */
function literalColour(theme: 'vilagos' | 'sotet', value: string): { hex: string; alpha: number } {
  const [name, percent] = value.split('/');
  const alpha = percent === undefined ? 100 : Number(percent);
  const hex = name === 'white' ? '#ffffff' : name === 'black' ? '#000000' : ertek(theme, name);
  return { hex, alpha };
}

test('TEMA-CSS-12: the sweep of white and black literals finds the ones in the source', () => {
  const found = literalsOutsideFamilies();
  const files = new Set(found.map((l) => l.file));
  assert.ok(files.has('social-poszt-elonezet.tsx'), 'the sweep lost the overlay badges of social-poszt-elonezet.tsx');
  assert.ok(found.length >= 3, `only ${found.length} literals found: the pattern is out of date`);
  assert.equal(files.has('elonezet-sav.tsx'), false, 'an excluded file is swept');
  for (const [file, reason] of Object.entries({ ...SWEEP_EXCLUDED, ...SWEEP_KEEP })) assert.ok(reason.length > 10, `${file} has no reason`);
});

for (const theme of ['vilagos', 'sotet'] as const) {
  test(`TEMA-CSS-13 (${theme}): a white or black text literal is readable on the background in its string, or on page and card`, () => {
    const weak: string[] = [];
    for (const { file, line, text, background } of literalsOutsideFamilies()) {
      if (`${file}:${line}` in SWEEP_KEEP || file in SWEEP_KEEP) continue;
      if (text.length === 0) continue;
      const surfaces = [token(theme, 'var(--color-neutral-950)'), token(theme, 'var(--studio-kartya)')];
      // With a background of its own the string brings its ground. Where that background is translucent, it may sit on
      // anything (a photo), so the worst backdrops, pure white and pure black, are judged as well.
      const grounds = background.length === 0 ? surfaces : background.flatMap((b) => {
        const { hex, alpha } = literalColour(theme, b);
        return alpha === 100 ? [hex] : [...surfaces, '#ffffff', '#000000'].map((s) => over(hex, alpha, s));
      });
      for (const t of text) {
        const { hex, alpha } = literalColour(theme, t);
        for (const g of grounds) {
          const ink = alpha === 100 ? hex : over(hex, alpha, g);
          const c = kontraszt(ink, g);
          if (c < 4.5) weak.push(`${file}:${line} text-${t} on ${g}: ${c.toFixed(2)} < 4.5`);
        }
      }
    }
    assert.deepEqual(weak, []);
  });
}
