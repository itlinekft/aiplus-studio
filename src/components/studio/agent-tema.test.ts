import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

// `studio-agent-view-light` 1.4 — the theme layer covers every colour the Studio uses, and its text stays readable.
//
// ⚠ The test reads the stylesheet itself: a value changed there is re-checked here, not trusted from the design note.

const CSS = readFileSync(new URL('./agent-tema.css', import.meta.url), 'utf8');
const GYOKEREK = ['src/components/studio', 'src/app/[locale]/(studio)'];

function blokk(tema: 'vilagos' | 'sotet'): Map<string, string> {
  const m = new RegExp(`\\[data-studio-tema='${tema}'\\]\\s*\\{([^}]*)\\}`).exec(CSS);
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

/** Text shades that are hints only (WCAG large-text / non-text level). */
const TIPP = new Set(['neutral-600']);
/** Dark-on-light text used only on an inverted fill (`bg-neutral-100 … text-neutral-950`), checked as a pair below. */
const CSAK_FORDITOTT = new Set(['neutral-900', 'neutral-950']);

for (const tema of ['vilagos', 'sotet'] as const) {
  test(`TEMA-CSS-03 (${tema}): every text shade is readable on the page and on the card`, () => {
    const hatterek = [ertek(tema, 'neutral-950'), ertek(tema, 'neutral-900')];
    const gyenge: string[] = [];
    for (const a of SZOVEGKENT) {
      if (CSAK_FORDITOTT.has(a)) continue;
      const kuszob = TIPP.has(a) ? 3 : 4.5;
      for (const h of hatterek) {
        const k = kontraszt(ertek(tema, a), h);
        if (k < kuszob) gyenge.push(`${a} on ${h}: ${k.toFixed(2)} < ${kuszob}`);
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

test('TEMA-CSS-05: the layer only applies under the theme attribute', () => {
  // Every rule's selector starts with the attribute: the full view and the public site are untouched.
  const szelektorok = [...CSS.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(^|\})\s*([^{}]+)\{/g)].map((m) => m[2].trim());
  const kivul = szelektorok.filter((s) => !s.replace(/\([^()]*\)/g, '()').split(',').every((r) => r.trim().startsWith('[data-studio-tema')));
  assert.deepEqual(kivul, []);
});
