// SELFTEST — `marka-keszlet` D6: the brand kit into a web repo clone (`marka.mjs`) and the icon rules (`arculat.mjs`).
// No browser and no network: the images are skipped (`kepek: false`) and the image HTML is checked as text.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { aranyVb, ikonForras, kepek } from './arculat.mjs';
import { ROOT, ellenoriz } from './leiro.mjs';
import { akcentusAlapra, fontBlokkok, fontsTs, leiroKeszlettel, markaAlkalmaz } from './marka.mjs';

const PELDA = JSON.parse(readFileSync(join(ROOT, 'berlo-sablon', 'pelda.berlo.json'), 'utf8'));
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><rect width="120" height="40" fill="#1f5fbf"/></svg>\n';
const JEL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#1f5fbf"/></svg>\n';
const KIT = {
  v: 1,
  logo: { svg: `${'a'.repeat(64)}.svg`, jel: null },
  szinek: { accent: '#1f5fbf', accentOnDark: '#79b8ff', hatter: '#ffffff', tinta: '#1a1a1a' },
  betuk: { cim: 'Fraunces', torzs: 'Inter', mono: null },
  hang: { leiras: 'x', szabalyok: [], tilos: [], mintak: [] },
  kepStilus: null,
};
const HASH = 'ab12cd34ef56ab12';

function klon() {
  const d = mkdtempSync(join(tmpdir(), 'marka-teszt-'));
  writeFileSync(join(d, 'berlo.json'), `${JSON.stringify({ $schema: './berlo.schema.json', ...PELDA }, null, 2)}\n`);
  mkdirSync(join(d, 'src', 'tenant', 'layout', 'styles'), { recursive: true });
  cpSync(join(ROOT, 'preset', 'layout', 'styles', 'globals.css'), join(d, 'src', 'tenant', 'layout', 'styles', 'globals.css'));
  return d;
}

test('marka: the descriptor with the kit passes B1, and a wordmark kit drops the logo', () => {
  const uj = leiroKeszlettel(PELDA, KIT);
  assert.deepEqual(uj.brand, { accent: '#1f5fbf', accentOnDark: '#79b8ff', fonts: { sans: 'Inter', mono: PELDA.brand.fonts.mono } });
  assert.deepEqual(uj.logo, { svg: 'logo.svg' });
  assert.deepEqual(ellenoriz(uj, { olvasSvg: () => LOGO }), []);
  assert.equal(leiroKeszlettel({ ...PELDA, logo: { svg: 'regi.svg' } }, { ...KIT, logo: null }).logo, undefined);
});

test('marka: the accent that reaches 4.5:1 on the ground', () => {
  assert.equal(akcentusAlapra(KIT, '#16161c'), '#79b8ff');
  assert.equal(akcentusAlapra(KIT, '#ffffff'), '#1f5fbf');
});

test('marka: fonts.ts keeps a theme font a layout CSS still reads, and drops the rest', () => {
  const regi = `import { Hanken_Grotesk, Newsreader } from 'next/font/google';\n\nconst display = Newsreader({\n  subsets: ["latin", "latin-ext"],\n  variable: "--font-newsreader",\n  display: "swap",\n});\n\nconst sans = Hanken_Grotesk({\n  subsets: ["latin", "latin-ext"],\n  variable: "--font-hanken-grotesk",\n  display: "swap",\n});\n`;
  assert.equal(fontBlokkok(regi).length, 2);
  const f = fontsTs(KIT, { mono: 'Source Code Pro', regi, layoutCss: ['h1 { font-family: var(--font-newsreader), serif }'] });
  assert.equal(f.megtartott, 1);
  assert.match(f.szoveg, /import \{ Fraunces, Inter, Newsreader, Source_Code_Pro \} from 'next\/font\/google';/);
  assert.match(f.szoveg, /variable: "--font-inter"/);
  assert.match(f.szoveg, /variable: "--font-newsreader"/);
  assert.doesNotMatch(f.szoveg, /Hanken_Grotesk/);
  assert.match(f.szoveg, /export const htmlClassName = `\$\{b0\.variable\} \$\{b1\.variable\} \$\{b2\.variable\} \$\{m0\.variable\}`;/);
  // the same family for heading and body is imported once
  const egy = fontsTs({ ...KIT, betuk: { cim: 'Inter', torzs: 'Inter', mono: null } }, { mono: 'Inter' });
  assert.match(egy.szoveg, /import \{ Inter \}/);
});

test('marka: the apply writes the five files, the marker first, and B1 holds on the written descriptor', async () => {
  const d = klon();
  try {
    const irt = await markaAlkalmaz({ cel: d, keszlet: KIT, hash: HASH, logoSvg: LOGO, kepek: false });
    assert.deepEqual(irt.sort(), ['berlo.json', 'logo.svg', 'src/tenant/brand.css', 'src/tenant/fonts.ts', 'src/tenant/szomarka.ts']);
    const sz = readFileSync(join(d, 'src/tenant/szomarka.ts'), 'utf8');
    assert.ok(sz.startsWith(`/* marka-keszlet: ${HASH} `));
    assert.match(sz, /export const logoSvg: string \| null = ".*viewBox/);
    const css = readFileSync(join(d, 'src/tenant/brand.css'), 'utf8');
    assert.match(css, /--color-accent: #79b8ff;/, 'the preset ground is dark: accentOnDark');
    assert.match(css, /--font-display: var\(--font-fraunces\), 'Fraunces', Georgia, serif;/);
    assert.match(css, /--font-sans: var\(--font-inter\), 'Inter'/);
    const leiro = JSON.parse(readFileSync(join(d, 'berlo.json'), 'utf8'));
    assert.equal(leiro.$schema, PELDA.$schema ?? './berlo.schema.json', 'the descriptor keeps its own fields');
    assert.deepEqual(ellenoriz(leiro, { alap: d }), []);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('marka: a kit that would fail B1 writes nothing', async () => {
  const d = klon();
  try {
    const elotte = readFileSync(join(d, 'berlo.json'), 'utf8');
    await assert.rejects(markaAlkalmaz({ cel: d, keszlet: KIT, hash: HASH, logoSvg: '<svg viewBox="0 0 1 1"><script/></svg>', kepek: false }), /B1/);
    assert.equal(readFileSync(join(d, 'berlo.json'), 'utf8'), elotte);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('arculat: the icon source — the mark, a near-square logo, else the monogram in the kit colours', () => {
  assert.equal(aranyVb(LOGO), 3);
  assert.equal(ikonForras(PELDA, { keszlet: KIT, logoSvg: LOGO, jelSvg: JEL }).mod, 'jel');
  assert.equal(ikonForras(PELDA, { keszlet: KIT, logoSvg: JEL, jelSvg: null }).mod, 'logo');
  const m = ikonForras(PELDA, { keszlet: KIT, logoSvg: LOGO, jelSvg: null });
  assert.equal(m.mod, 'monogram');
  assert.match(m.svg(6), /fill="#ffffff"/);
  assert.match(m.svg(6), /fill="#1f5fbf">/);
  assert.equal(ikonForras(PELDA, null).mod, 'monogram');
});

test('arculat: the share images show the logo on the kit background; without a kit they are unchanged', () => {
  const k = kepek(PELDA, { keszlet: KIT, logoSvg: LOGO, jelSvg: null });
  assert.equal(k.length, 3);
  assert.match(k[0].html, /background:#ffffff/);
  assert.match(k[0].html, /data:image\/svg\+xml/);
  assert.match(k[0].html, /family=Fraunces&family=Inter/);
  assert.deepEqual(k[2].betuk, []);
  const regi = kepek(PELDA);
  assert.match(regi[0].html, /background:#16161c/);
  assert.match(regi[2].html, new RegExp(`family=${PELDA.brand.fonts.sans.replace(/ /g, '\\+')}:wght@600`));
});
