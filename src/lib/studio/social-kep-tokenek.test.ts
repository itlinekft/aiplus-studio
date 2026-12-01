import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ALAP_TOKENEK,
  cssDeklaraciok,
  elsoCsalad,
  feloldVar,
  KEP_CSS_UTAK,
  kepTokenek,
  kontraszt,
  szinHex,
  tokenTerkep,
} from './social-kep-tokenek.ts';

// SELFTEST — `kozossegi-kep` D2: the site's tokens read from its CSS, the colour conversion Satori needs, the font
// family pick, the fallbacks, and the tracing line that ships the CSS to production.

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

test('TK-01 only top-level token blocks count; comments, media queries and selectors do not', () => {
  const css = `@import "tailwindcss";
/* --color-accent: #000; in a comment */
@theme { --color-accent: #2E9E8F; --font-sans: 'Inter', sans-serif; }
@media (prefers-color-scheme: dark) { :root { --color-accent: #ff0000; } }
.cikk { --color-accent: #00ff00; }
:root { --font-display: var(--font-newsreader), 'Newsreader', serif; }`;
  assert.deepEqual(cssDeklaraciok(css), [
    ['--color-accent', '#2E9E8F'],
    ['--font-sans', "'Inter', sans-serif"],
    ['--font-display', "var(--font-newsreader), 'Newsreader', serif"],
  ]);
});

test('TK-02 the cascade: a later file wins; var() resolves, with its fallback', () => {
  const t = tokenTerkep(['@theme { --a: #111111; --b: var(--a); }', '@theme { --a: #222222; }']);
  assert.equal(feloldVar(t.get('--b')!, t), '#222222');
  assert.equal(feloldVar('var(--nincs, #333333)', t), '#333333');
  assert.equal(feloldVar('var(--nincs)', t), 'var(--nincs)');
});

test('TK-03 colours: hex, rgb, hsl and oklch to #rrggbb; an unread function → null', () => {
  assert.equal(szinHex('#2E9E8F'), '#2e9e8f');
  assert.equal(szinHex('#abc'), '#aabbcc');
  assert.equal(szinHex('#16161cff'), '#16161c');
  assert.equal(szinHex('rgb(255 0 0)'), '#ff0000');
  assert.equal(szinHex('rgba(0, 128, 255, 0.5)'), '#0080ff');
  assert.equal(szinHex('hsl(120 100% 25%)'), '#008000');
  // reference values: OKLCH white, black, and sRGB red (0.6279 0.2577 29.23)
  assert.equal(szinHex('oklch(1 0 0)'), '#ffffff');
  assert.equal(szinHex('oklch(0 0 0)'), '#000000');
  assert.equal(szinHex('oklch(0.6279 0.2577 29.23)'), '#ff0000');
  assert.equal(szinHex('oklch(62.79% 0.2577 29.23 / 0.9)'), '#ff0000');
  assert.equal(szinHex('color-mix(in oklch, red, blue)'), null);
});

test('TK-04 contrast: WCAG ratio of two colours', () => {
  assert.equal(Math.round(kontraszt('#ffffff', '#000000')), 21);
  assert.ok(Math.abs(kontraszt('#f0f0f0', '#16161c') - 15.8) < 0.2);
});

test('TK-05 the font family: the first real name, past var() and generics', () => {
  assert.equal(elsoCsalad("var(--font-hanken-grotesk), 'Hanken Grotesk', ui-sans-serif, system-ui"), 'Hanken Grotesk');
  assert.equal(elsoCsalad('"Newsreader", Charter, serif'), 'Newsreader');
  assert.equal(elsoCsalad('ui-sans-serif, system-ui, sans-serif'), null);
  // a family given as a var() fallback counts (measured 2026-11-19: a theme skin wrote its fonts this way)
  assert.equal(elsoCsalad("var(--font-dm-sans, 'DM Sans'), ui-sans-serif, system-ui, sans-serif"), 'DM Sans');
  assert.equal(elsoCsalad('var(--font-sans)'), null);
  // a name the font loader would not accept is not picked
  assert.equal(elsoCsalad("'Evil</style>', sans-serif"), null);
});

test('TK-06 the preset and a theme give the site’s own look; nothing readable gives the core defaults with a warning', () => {
  const olvas = (utak: string[]) => utak.filter((u) => existsSync(join(ROOT, u))).map((u) => readFileSync(join(ROOT, u), 'utf8'));
  // ⚠ `src/tenant/` is the SITE's own look: the core preset here, the tenant's look in a tenant tree (a test
  // tenant: background #f6f4ef). This test runs in every tenant's release gate (check:authz runs src/lib/studio), so it asserts
  // only what holds for any site: every token read, no fallback warning, readable text, real font names. Measured
  // 2026-11-06: the exact preset values here stopped the v0.10.5 rollout at a test tenant.
  const sajat = kepTokenek(olvas([...KEP_CSS_UTAK]));
  // A weak accent on the site's background is a theme fact, not a fallback: the wordmark's accent is then drawn in
  // the text colour and a note says so (measured 2026-11-07: a demo tenant's theme run stopped on it at T3).
  assert.deepEqual(sajat.figyelmeztetesek.filter((f) => !/akcentusszín/i.test(f)), []);
  assert.match(sajat.tokenek.hatter, /^#[0-9a-f]{6}$/);
  assert.ok(kontraszt(sajat.tokenek.szoveg, sajat.tokenek.hatter) >= 4.5);
  assert.ok(sajat.tokenek.betuTorzs && sajat.tokenek.betuMarka);
  const tema = kepTokenek(olvas(['temak/asztalos/layout/styles/globals.css', 'temak/asztalos/tenant/brand.css', 'temak/asztalos/layout/styles/tema.css']));
  assert.equal(tema.tokenek.betuCim, 'Newsreader');
  assert.equal(tema.tokenek.betuTorzs, 'Hanken Grotesk');
  assert.ok(kontraszt(tema.tokenek.szoveg, tema.tokenek.hatter) >= 4.5);
  const ures = kepTokenek([]);
  assert.equal(ures.tokenek.hatter, ALAP_TOKENEK.hatter);
  assert.equal(ures.figyelmeztetesek.length, 1);
});

test('TK-07 an unreadable pair is made readable: low text contrast → black or white, low accent → the text colour', () => {
  const r = kepTokenek(['@theme { --color-bg-primary: #777777; --color-text-primary: #888888; --color-accent: #7a7a7a; --font-sans: Inter; }']);
  assert.ok(kontraszt(r.tokenek.szoveg, r.tokenek.hatter) >= 4.5);
  assert.equal(r.tokenek.akcentus, r.tokenek.szoveg);
  assert.equal(r.figyelmeztetesek.length >= 2, true);
});

test('TK-08 every token file is shipped to the Studio API routes (next.config.ts outputFileTracingIncludes)', () => {
  const config = readFileSync(join(ROOT, 'next.config.ts'), 'utf8');
  assert.match(config, /'\/api\/studio\/\*\*':\s*\['\.\/src\/tenant\/\*\*\/\*\.css'\]/);
  for (const ut of KEP_CSS_UTAK) assert.match(ut, /^src\/tenant\/.+\.css$/);
});

test('SOCIAL-TOKEN-EN: the image warnings are English with lang en, and the Hungarian is pinned byte for byte', () => {
  const hu = kepTokenek([]);
  assert.deepEqual(hu.figyelmeztetesek, ['A weboldal stílusfájljaiban nincs olvasható token, ezért a kép a Studio alapszíneivel készült.']);
  const en = kepTokenek([], 'en');
  assert.deepEqual(en.figyelmeztetesek, ["No readable tokens were found in the site's style files, so the image uses the Studio's default colours."]);
  const rossz = ':root { --color-bg-primary: nem-szin; --color-text-primary: #888888; --color-text-secondary: #999999; --color-text-muted: #aaaaaa; --color-accent: #bbbbbb; --font-sans: ; }';
  const huRossz = kepTokenek([rossz]).figyelmeztetesek;
  const enRossz = kepTokenek([rossz], 'en').figyelmeztetesek;
  assert.ok(huRossz.some((m) => m.startsWith('A --color-bg-primary színt nem tudtam kiolvasni, helyette a Studio alapszíne áll a képen.')), huRossz.join('|'));
  assert.ok(enRossz.some((m) => m.startsWith('The --color-bg-primary colour could not be read')), enRossz.join('|'));
  for (const m of enRossz) assert.doesNotMatch(m, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, m);
});
