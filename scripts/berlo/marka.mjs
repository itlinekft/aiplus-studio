#!/usr/bin/env node
/**
 * A MÁRKAKÉSZLET A BÉRLŐ WEB-REPÓJÁBA — `marka-keszlet` D6.
 *
 *   node scripts/berlo/marka.mjs --cel <web-repó klón> --marka <marka.json> --hash <16 hex> [--logo <svg>] [--jel <svg>] [--kepek-nelkul]
 *
 * The provisioner's worker (`services/provisioner/src/marka-munka.ts`) runs it from the operator's checkout on a clone
 * of the tenant's `dev` branch. It writes, after checking everything first:
 * - `berlo.json` `brand` (accent, accentOnDark, fonts) and `logo`, plus `logo.svg` — checked by the descriptor's own
 *   validator (B1) BEFORE any file is written: a kit that would make `check:tenant` red never lands;
 * - `src/tenant/szomarka.ts` from the template (the logo in `logoSvg`), its first line the marker with the kit's hash
 *   (the worker reads it on `main` to see that a design go-live took the brand along);
 * - `src/tenant/brand.css`: the accent that reaches 4.5:1 on the layout's measured ground (else `accentOnDark`), the
 *   body, heading and label fonts;
 * - `src/tenant/fonts.ts`: the kit's families with `latin-ext`; a family the old file loaded whose variable a layout
 *   CSS file still reads is kept, so a themed tenant's own font does not break;
 * - the icons, share images and JSON-LD logo from the logo (`arculat.mjs` `arculatIr`), unless `--kepek-nelkul`.
 *
 * Logs name files and counts only, never the kit's text.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { arculatIr } from './arculat.mjs';
import { SABLON, betuOpciok, kebab, renderel, szarmaztat } from './init.mjs';
import { ellenoriz } from './leiro.mjs';
import { keszletOlvas } from '../../src/lib/marka/keszlet.ts';
import { markaJelolo } from '../../src/lib/marka/munka.ts';
import { KEP_CSS_UTAK, kepTokenek, kontraszt } from '../../src/lib/studio/social-kep-tokenek.ts';
import { tamogatottBetu } from '../../src/lib/marka/betuk.ts';

const TAG = '[berlo:marka]';
const AA = 4.5;

/** The kit applied to the descriptor: brand colours, fonts and the logo file name. */
export function leiroKeszlettel(leiro, keszlet) {
  const { logo, ...tobbi } = leiro;
  return {
    ...tobbi,
    brand: {
      accent: keszlet.szinek.accent,
      accentOnDark: keszlet.szinek.accentOnDark,
      fonts: { sans: keszlet.betuk.torzs, mono: keszlet.betuk.mono ?? leiro.brand.fonts.mono },
    },
    ...(keszlet.logo ? { logo: { svg: 'logo.svg' } } : {}),
  };
}

const fajta = (nev) => {
  const t = tamogatottBetu(nev);
  if (t?.fajta === 'mono') return 'mono';
  if (t?.fajta === 'serif' || /Serif|Playfair/.test(nev)) return 'serif';
  return 'sans';
};
const TARTALEK = { sans: "ui-sans-serif, system-ui, sans-serif", serif: 'Georgia, serif', mono: 'ui-monospace, monospace' };
const valtozo = (nev) => `--font-${kebab(nev)}`;
const tokenErtek = (nev) => `var(${valtozo(nev)}), '${nev}', ${TARTALEK[fajta(nev)]}`;

/** The accent written to `brand.css`: the kit's `accent` when it reaches 4.5:1 on the ground, else `accentOnDark`. */
export function akcentusAlapra(keszlet, alap) {
  return kontraszt(keszlet.szinek.accent, alap) >= AA ? keszlet.szinek.accent : keszlet.szinek.accentOnDark;
}

export function brandCss(keszlet, { hash, alap, mono }) {
  const a = akcentusAlapra(keszlet, alap);
  return `${markaJelolo(hash)}
/* A bérlő márka-tokenjei — a Studio márkakészletéből (scripts/berlo/marka.mjs). A mag @theme-je UTÁN töltődik, és
 * felülírja az akcentust, a varratot és a betű-családokat. Az akcentus a layout mért alapján (${alap}) ${kontraszt(a, alap).toFixed(1).replace('.', ',')}:1. */
@theme {
  --color-accent: ${a};
  --color-accent-hover: ${a};
  --font-sans: ${tokenErtek(keszlet.betuk.torzs)};
  --font-display: ${tokenErtek(keszlet.betuk.cim)};
  --font-heading: ${tokenErtek(keszlet.betuk.cim)};
  --font-mono: ${tokenErtek(mono)};
  --color-seam: ${a};
}
`;
}

/** The `const <id> = <Family>({…});` blocks of a generated `fonts.ts`, with their variable. */
export function fontBlokkok(fontsTs) {
  const ki = [];
  for (const m of (fontsTs ?? '').matchAll(/const\s+(\w+)\s*=\s*(\w+)\(\{([\s\S]*?)\}\);/g)) {
    const v = /variable:\s*["'](--font-[a-z0-9-]+)["']/.exec(m[3]);
    if (v) ki.push({ nev: m[1], csalad: m[2], torzs: m[3], valtozo: v[1] });
  }
  return ki;
}

/** Every `var(--font-…)` a layout CSS file reads. */
export function cssValtozok(cssek) {
  return new Set(cssek.flatMap((c) => [...c.matchAll(/var\(\s*(--font-[a-z0-9-]+)/g)].map((m) => m[1])));
}

export function fontsTs(keszlet, { mono, regi = null, layoutCss = [] }) {
  const csaladok = [...new Set([keszlet.betuk.torzs, keszlet.betuk.cim, mono])];
  const sajat = new Set(csaladok.map(valtozo));
  const olvasott = cssValtozok(layoutCss);
  const megtartott = fontBlokkok(regi).filter((b) => olvasott.has(b.valtozo) && !sajat.has(b.valtozo));
  const azon = (n) => n.replace(/ /g, '_');
  const importok = [...new Set([...csaladok.map(azon), ...megtartott.map((b) => b.csalad)])].sort();
  const blokkok = csaladok.map((n, i) => `const b${i} = ${azon(n)}(${betuOpciok(n, valtozo(n))});`);
  megtartott.forEach((b, i) => blokkok.push(`// kept: a layout CSS file still reads ${b.valtozo}\nconst m${i} = ${b.csalad}({${b.torzs}});`));
  const nevek = [...csaladok.map((_, i) => `b${i}`), ...megtartott.map((_, i) => `m${i}`)];
  return {
    szoveg: `/**
 * A bérlő betűi — a Studio márkakészletéből (scripts/berlo/marka.mjs). A \`next/font\` hívás modul-szintű, literál opciókkal.
 * A változó-nevek a \`brand.css\` betű-tokenjeit táplálják.
 */
import { ${importok.join(', ')} } from 'next/font/google';

${blokkok.join('\n\n')}

/** A \`<html>\` elem osztálya: a betű-változók. */
export const htmlClassName = \`${nevek.map((n) => `\${${n}.variable}`).join(' ')}\`;
`,
    megtartott: megtartott.length,
  };
}

function* cssFajlok(d) {
  if (!existsSync(d)) return;
  for (const n of readdirSync(d)) {
    const u = join(d, n);
    if (statSync(u).isDirectory()) yield* cssFajlok(u);
    else if (n.endsWith('.css')) yield u;
  }
}

/** The layout's ground (`--color-bg-primary` as the social image reader resolves it). */
export function layoutAlap(cel) {
  const olvas = (u) => (existsSync(join(cel, u)) ? readFileSync(join(cel, u), 'utf8') : '');
  return kepTokenek(KEP_CSS_UTAK.filter((u) => u !== 'src/tenant/brand.css').map(olvas)).tokenek.hatter;
}

/** Everything, checked first. Returns the written paths (relative to `cel`). */
export async function markaAlkalmaz({ cel, keszlet, hash, logoSvg = null, jelSvg = null, kepek = true }) {
  const leiroUt = join(cel, 'berlo.json');
  const leiro = JSON.parse(readFileSync(leiroUt, 'utf8'));
  const uj = leiroKeszlettel(leiro, keszlet);
  if (keszlet.logo && !logoSvg) throw new Error(`${TAG} the kit names a logo, but no --logo file was given`);
  const hibak = ellenoriz(uj, { alap: cel, olvasSvg: (p) => (p === join(cel, 'logo.svg') ? logoSvg : existsSync(p) ? readFileSync(p, 'utf8') : null) });
  if (hibak.length) throw new Error(`${TAG} the descriptor with the kit fails B1 (${hibak.length}): ${hibak.map((h) => h.split(':')[0]).join(', ')}`);

  const irt = [];
  const ir = (u, t) => {
    writeFileSync(join(cel, u), t);
    irt.push(u);
  };
  if (logoSvg) ir('logo.svg', logoSvg);
  ir('berlo.json', `${JSON.stringify(uj, null, 2)}\n`);
  const adat = szarmaztat(uj, { alap: cel });
  ir('src/tenant/szomarka.ts', `${markaJelolo(hash)}\n${renderel(readFileSync(join(SABLON, 'src/tenant/szomarka.ts.sablon'), 'utf8'), adat, 'szomarka.ts.sablon')}`);
  const mono = uj.brand.fonts.mono;
  const alap = layoutAlap(cel);
  ir('src/tenant/brand.css', brandCss(keszlet, { hash, alap, mono }));
  const regiFonts = existsSync(join(cel, 'src/tenant/fonts.ts')) ? readFileSync(join(cel, 'src/tenant/fonts.ts'), 'utf8') : null;
  const layoutCss = [...cssFajlok(join(cel, 'src/tenant/layout'))].map((f) => readFileSync(f, 'utf8'));
  const f = fontsTs(keszlet, { mono, regi: regiFonts, layoutCss });
  ir('src/tenant/fonts.ts', f.szoveg);
  console.log(`${TAG} INFO ${hash}: ${irt.length} file(s), ground ${alap}, ${f.megtartott} theme font(s) kept`);
  if (kepek) await arculatIr(uj, cel, { keszlet, logoSvg, jelSvg });
  return irt;
}

async function main() {
  const arg = (n) => {
    const i = process.argv.indexOf(`--${n}`);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const cel = arg('cel');
  const markaUt = arg('marka');
  const hash = arg('hash');
  if (!cel || !markaUt || !/^[a-f0-9]{16}$/.test(hash ?? '')) {
    console.error('használat: node scripts/berlo/marka.mjs --cel <klón> --marka <marka.json> --hash <16 hex> [--logo <svg>] [--jel <svg>] [--kepek-nelkul]');
    process.exit(2);
  }
  const keszlet = keszletOlvas(JSON.parse(readFileSync(resolve(markaUt), 'utf8')), relative(process.cwd(), resolve(markaUt)));
  if (!keszlet) {
    console.error(`${TAG} ERROR the brand kit is not the closed shape`);
    process.exit(1);
  }
  const olvas = (n) => (arg(n) ? readFileSync(resolve(arg(n)), 'utf8') : null);
  try {
    await markaAlkalmaz({ cel: resolve(cel), keszlet, hash, logoSvg: olvas('logo'), jelSvg: olvas('jel'), kepek: !process.argv.includes('--kepek-nelkul') });
  } catch (e) {
    console.error(`${TAG} ERROR ${e.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
