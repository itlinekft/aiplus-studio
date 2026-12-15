#!/usr/bin/env node
/**
 * A VÁLASZTÓ ADATAI — `hosted-tenants` 5.10, design D23.
 *
 *   npm run tenant:catalogue          # mér: a `temak/katalogus.json` a `temak/`-ből generáltnak felel-e meg
 *   npm run tenant:catalogue -- --ir    # újraírja
 *
 * A `licensing-portal` regisztrációja EZT olvassa: a választható témák (név, ágazat, előnézet) és a
 * „Hamarosan" bemenetek (meglévő weboldal, Claude Design) egy helyen. A felállító (6.8) is ezt
 * olvassa: az aktiválási esemény `tema` mezője csak egy itt álló azonosító lehet.
 *
 * A fájl GENERÁLT: a forrás a témák `tema.json`-ja (`temaLista()`). Kézzel szerkesztett katalógus
 * csendben elcsúszna a telepíthető témáktól — ezért a `check:tenant` méri az egyezést.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

import { ROOT } from './leiro.mjs';
import { TEMAK, temaGyoker, temaLista } from './init.mjs';

export const KATALOGUS = join(TEMAK, 'katalogus.json');

/** A nem-téma bemenetek (D23): látszanak, de nem választhatók. Bekapcsoláskor `elerheto: true`. */
export const HAMAROSAN = [
  { id: 'meglevo-weboldal', nev: 'Meglévő weboldal', leiras: 'A mostani oldaladból indulunk: szöveg, képek, szerkezet.' },
  { id: 'claude-design', nev: 'Claude Design', leiras: 'A Claude Designban készült tervedből.' },
];

const TAG = '[tenant:catalogue]';

/**
 * A path inside the catalogue, with `/` on every OS: the file is committed once and read everywhere, and on Windows
 * `relative()` gives `temak\\…` (measured on a Windows test machine: the self-install's `site` step stopped on it).
 */
export const toPosixPath = (p) => p.replaceAll('\\', '/');

/**
 * Whether the catalogue on disk is the generated one. Line endings do not count: Git for Windows checks text out with
 * CRLF by default (`core.autocrlf=true` in its system config), and the committed bytes are LF.
 */
export const matchesCatalogue = (onDisk, generated) => onDisk !== null && onDisk.replace(/\r\n/g, '\n') === generated;

/**
 * A katalógus a témák leíróiból — a sorrend a `temaLista()`-é (az alap elöl). The tests pass the list without their
 * own `zz-*` fixtures: another test file creates one in `temak/` at the same time (measured: a release gate stopped on
 * a fixture with no preview, v0.10.11 and v0.10.12).
 */
export function katalogus(lista = temaLista()) {
  const temak = lista.map((t) => {
    const elonezet = join(temaGyoker(t.id), t.elonezet);
    if (!existsSync(elonezet)) throw new Error(`${TAG} ${t.id}: hiányzik az előnézet: ${toPosixPath(relative(ROOT, elonezet))}`);
    return { id: t.id, nev: t.nev, agazat: t.agazat, leiras: t.leiras, elonezet: toPosixPath(relative(ROOT, elonezet)) };
  });
  return {
    $comment: 'GENERÁLT a temak/*/tema.json-ból — npm run tenant:catalogue -- --ir. Kézzel ne szerkeszd.',
    schema: 1,
    temak,
    bemenetek: [
      { id: 'tema', nev: 'Téma', elerheto: true },
      ...HAMAROSAN.map((b) => ({ ...b, elerheto: false, jeloles: 'Hamarosan' })),
    ],
  };
}

export const szoveg = () => `${JSON.stringify(katalogus(), null, 2)}\n`;

function main() {
  const uj = szoveg();
  if (process.argv.includes('--ir')) {
    writeFileSync(KATALOGUS, uj);
    console.log(`${TAG} INFO megírva: ${relative(ROOT, KATALOGUS)} (${katalogus().temak.length} téma)`);
    return;
  }
  const van = existsSync(KATALOGUS) ? readFileSync(KATALOGUS, 'utf8') : null;
  if (!matchesCatalogue(van, uj)) {
    console.error(`${TAG} ERROR ${relative(ROOT, KATALOGUS)} ${van === null ? 'hiányzik' : 'elavult'} — futtasd: npm run tenant:catalogue -- --ir`);
    process.exit(1);
  }
  console.log(`${TAG} INFO a katalógus a témákkal egyezik (${katalogus().temak.length} téma, ${HAMAROSAN.length} „Hamarosan" bemenet)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
