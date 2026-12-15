#!/usr/bin/env node
// BLOKK-MODELL KAPU — a lap-dokumentumok betöltéskori ellenőrzése, plusz a modul
// saját selftestje.
//
// Tézis: `openspec/changes/block-model-foundation/` — 4.1, 4.2.
//
// Két dolgot mér, és mindkettőt ki is mondja:
//   1. a `src/lib/blocks/*.test.ts` selftestek zölden futnak-e;
//   2. minden `content/pages/**/*.json` átmegy-e a `validatePage`-en.
//
// ⚠ AZ ÜRES HALMAZ ZÖLD — DE NEM NÉMA. Ma NULLA lap-dokumentum létezik (az elsőt
// a `solution-page-blocks` írja). Egy üres halmaz fölött minden állítás
// triviálisan igaz, tehát a kapu ilyenkor SEMMIT nem mér a dokumentumokról. Ezt
// a jelentés kimondja, mert a csendes zöld pontosan az a hibaosztály, ami ellen
// a projekt `check:*` kapui születtek: a `linemark.contract` kapuja 2026-08-19-ig
// azért volt vak, mert egyetlen mérhető lépték futott a lapon, és „minden köz
// egyforma" EGY elemre triviálisan teljesül.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DOCS_DIR = join(ROOT, 'content', 'pages');
const TAG = '[check:blocks]';

const info = (m) => console.log(`${TAG} INFO ${m}`);
const warn = (m) => console.log(`${TAG} WARNING ${m}`);
const error = (m) => console.error(`${TAG} ERROR ${m}`);

// ── 0. Node-verzió. A type-stripping 22.18+ kell, és a PATH-on v18 ül. ───────
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  error(
    `Ehhez a kapuhoz Node >= 22.18 kell (TypeScript type-stripping), ` +
      `a futó verzió: ${process.versions.node}.`,
  );
  error(`Javítás:  export PATH="$HOME/.nvm/versions/node/v24.15.0/bin:$PATH"`);
  process.exit(1);
}

// ── 1. Selftestek ───────────────────────────────────────────────────────────
function listTestFiles() {
  const dir = join(ROOT, 'src', 'lib', 'blocks');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.test.ts'))
    .map((f) => join(dir, f));
}

const tests = listTestFiles();
if (tests.length === 0) {
  error(`Egyetlen selftest sem található a src/lib/blocks/ alatt — a kapu így nem mérne semmit.`);
  process.exit(1);
}

// ⚠ TAP-riporter, nem az alapértelmezett. Az alapértelmezett `spec` riporter
// `ℹ pass N`-t ír, és a sor alakja verzióról verzióra mozdulhat; a TAP `# pass N`
// szerződés. Enélkül a darabszám némán NaN lenne, és a kapu „3 állítást" jelentene,
// amikor 24-et futtatott — vagyis a jelentés hazudna a saját lefedettségéről.
const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...tests], {
  cwd: ROOT,
  encoding: 'utf8',
});
const passed = Number(/^# pass (\d+)$/m.exec(run.stdout ?? '')?.[1] ?? NaN);
const failed = Number(/^# fail (\d+)$/m.exec(run.stdout ?? '')?.[1] ?? NaN);

if (Number.isNaN(passed)) {
  error(`A selftest-riport nem értelmezhető: nem találtam "# pass N" sort a TAP kimenetben.`);
  error(`Ez NEM zöld eredmény — a kapu nem tudja, futott-e bármi. Node: ${process.versions.node}`);
  process.stdout.write(run.stdout ?? '');
  process.exit(1);
}

if (run.status !== 0) {
  error(`A blokk-modell selftestjei BUKTAK (${failed} hiba).`);
  process.stdout.write(run.stdout ?? '');
  process.stderr.write(run.stderr ?? '');
  process.exit(1);
}
info(`selftest zöld — ${passed} állítás, ${tests.length} fájl`);

// ---------------------------------------------------------------------------
// 1/b. TÍPUS → KOMPONENS FEDÉS
// ---------------------------------------------------------------------------
// ⚠ MIÉRT ITT, ÉS NEM SELFTESTBEN. A `BLOCK_COMPONENTS` tábla `.tsx`-ben áll; a
// `node --test` a típusokat lefejti, a JSX-et NEM tudja értelmezni, tehát egy
// selftest nem is tudná importálni. A `satisfies BlockComponentMap` fordítási
// időben ezt már állítja — DE az `npm run check` nem futtat `tsc`-t, csak a
// build. Ez a lépés ezért SZÖVEGESEN méri ugyanazt, hogy a kapu, amit tényleg
// futtatunk, ne engedje át a hiányzó komponenst.
//
// Amit ez NEM mér: a prop-típusok egyezését. Azt csak a `tsc` tudja.
{
  const registrySrc = readFileSync(join(ROOT, 'src', 'lib', 'blocks', 'registry.ts'), 'utf8');
  const mapPath = join(ROOT, 'src', 'components', 'blocks', 'solutionBlocks.tsx');

  if (!existsSync(mapPath)) {
    warn(`nincs ${relative(ROOT, mapPath)} — a típus→komponens fedés NEM mérve.`);
    warn(`Ez a várt állapot, amíg a solution-page-blocks 2.x meg nem írja a táblát.`);
  } else {
    const mapSrc = readFileSync(mapPath, 'utf8');
    // ⚠ A TÍPUS-TENGELY 2026-09-24 ÓTA `BlockPropsByType` + `KNOWN_TYPES`, nem
    // `export const REGISTRY`. A fantom-mezős burkolót tulajdonosi döntés vette ki
    // (l. `registry.ts` fejléc); a kulcsokat innentől a `BlockPropsByType` SORAI adják.
    const typeMapStart = registrySrc.indexOf('export type BlockPropsByType');
    if (typeMapStart < 0) {
      error('nincs `export type BlockPropsByType` a registry.ts-ben — a fedés NEM mérhető.');
      process.exit(1);
    }
    const typeMapBody = registrySrc.slice(
      typeMapStart,
      registrySrc.indexOf('};', typeMapStart),
    );
    const mapBody = mapSrc.slice(mapSrc.indexOf('export const BLOCK_COMPONENTS'));

    const keysOf = (body) => [
      ...new Set([...body.matchAll(/^\s*'([a-z0-9-]+)'\s*:/gm)].map((m) => m[1])),
    ];
    const types = keysOf(typeMapBody);
    const mapped = keysOf(mapBody);

    // ⚠ A `KNOWN_TYPES` a FUTÁSIDEJŰ névlista; ha szétcsúszik a típus-térképtől, a
    // `tsc` elkapja (kimerítőség-őrök), DE az `npm run check` nem futtat `tsc`-t.
    // Ezért itt is mérjük — különben a szétcsúszás csak a buildben derülne ki.
    const knownStart = registrySrc.indexOf('export const KNOWN_TYPES');
    const knownBody = registrySrc.slice(knownStart, registrySrc.indexOf('] as const', knownStart));
    const known = [...new Set([...knownBody.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]))];
    const knownMissing = types.filter((t) => !known.includes(t));
    const knownExtra = known.filter((t) => !types.includes(t));
    if (knownMissing.length > 0 || knownExtra.length > 0) {
      if (knownMissing.length > 0)
        error(`${knownMissing.length} típus HIÁNYZIK a KNOWN_TYPES-ból: ${knownMissing.join(', ')}.`);
      if (knownExtra.length > 0)
        error(`${knownExtra.length} FÖLÖS név a KNOWN_TYPES-ban: ${knownExtra.join(', ')}.`);
      error('A futásidejű névlista és a BlockPropsByType szétcsúszott (src/lib/blocks/registry.ts).');
      process.exit(1);
    }
    info(`típus-térkép ↔ KNOWN_TYPES: ${known.length}/${types.length} név egyezik`);

    const missing = types.filter((t) => !mapped.includes(t));
    const extra = mapped.filter((t) => !types.includes(t));

    if (missing.length > 0) {
      error(`${missing.length} regisztrált típusnak NINCS komponense: ${missing.join(', ')}.`);
      error(`A renderelő ezeket ÜRESEN hagyná — vedd fel a BLOCK_COMPONENTS táblába.`);
      process.exit(1);
    }
    if (extra.length > 0) {
      error(`${extra.length} komponens NEM regisztrált típusra hivatkozik: ${extra.join(', ')}.`);
      error(`Vedd fel a típust a BlockPropsByType-ba ÉS a KNOWN_TYPES-ba, vagy javítsd a tábla kulcsát.`);
      process.exit(1);
    }
    info(`típus→komponens fedés: ${types.length}/${types.length} típusnak van komponense`);
  }
}

// ── 2. Lap-dokumentumok ─────────────────────────────────────────────────────
function jsonFilesUnder(dir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    if (e.code === 'ENOENT') return null; // a könyvtár maga sincs meg
    throw e;
  }
  const out = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(jsonFilesUnder(full) ?? []));
    else if (entry.name.endsWith('.json') && statSync(full).isFile()) out.push(full);
  }
  return out;
}

const files = jsonFilesUnder(DOCS_DIR);

if (files === null || files.length === 0) {
  // ⚠ Az üres halmaz ZÖLD, de nem néma — lásd a fájl fejlécét.
  warn(
    files === null
      ? `a content/pages/ könyvtár nem létezik — NULLA lap-dokumentum ellenőrizve.`
      : `a content/pages/ üres — NULLA lap-dokumentum ellenőrizve.`,
  );
  warn(
    `A kapu ilyenkor a dokumentumokról SEMMIT nem állít. Ez a várt állapot, amíg a ` +
      `solution-page-blocks meg nem írja az elsőt — utána ennek a sornak el kell tűnnie.`,
  );
  info(`kész — selftest zöld, dokumentum nincs`);
  process.exit(0);
}

const { validatePage } = await import(pathToFileURL(join(ROOT, 'src', 'lib', 'blocks', 'block-model.ts')).href);
// A mag + a bérlő-saját típusai (`hosted-tenants` 5.4a): a bérlő lapjain állhat bérlő-blokk.
const { osszesBlokkTipus } = await import(pathToFileURL(join(ROOT, 'src', 'lib', 'blocks', 'berlo-tipusok.ts')).href);
// The one parse helper of the read path (english-public-names D4): a stored pre-v0.14 `berlo-` name reads as `tenant-`,
// so a content mirror synced from a store that still holds the old names checks as the site renders it.
const { parsePageDocument } = await import(pathToFileURL(join(ROOT, 'src', 'lib', 'blocks', 'parse-page.ts')).href);

let broken = 0;
for (const file of files) {
  const where = relative(ROOT, file);
  let doc;
  try {
    doc = parsePageDocument(await readFile(file, 'utf8'));
  } catch (e) {
    error(`${where}: nem értelmezhető JSON — ${e.message}`);
    broken += 1;
    continue;
  }
  try {
    validatePage(doc, osszesBlokkTipus());
  } catch (e) {
    error(`${where}: ${e.message}`);
    broken += 1;
  }
}

if (broken > 0) {
  error(`${broken} hibás lap-dokumentum a ${files.length}-ból.`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// 3. NYELVI PARITÁS
// ---------------------------------------------------------------------------
// ⚠ MIÉRT VAN EZ A LÉPÉS, ÉS MIÉRT PONT MOST. Tulajdonosi döntés 2026-09-23:
// a lap-dokumentum NYELVENKÉNT KÜLÖN FÁJL (a referencia-tár konvenciója). Ennek
// EGY ára van, és ez az: a két fájl SZERKEZETE elcsúszhat. Egy bilingvis
// dokumentumban ez lehetetlen volna — ott egy blokk-tömb van, a nyelv a levélben.
//
// Külön fájlban viszont a `hu` kaphat egy blokkot, amit az `en` nem, és semmi nem
// szól: mindkét fájl ÖNMAGÁBAN érvényes, a `validatePage` mindkettőt átengedi. Az
// angol lap csak RÖVIDEBB lesz — ami pontosan úgy néz ki, mint egy szándékosan
// rövidebb fordítás.
//
// Ez a lépés tehát nem extra óvatosság: ez a döntés kísérő kapuja. Amit mér: a
// blokkok SZÁMA, SORRENDJE, `id`-je és `type`-ja nyelvenként egyezik-e. Amit NEM
// mér: a szöveget — az a fordítás dolga, nem a szerkezeté.
{
  const byPage = new Map();
  for (const file of files) {
    const name = file.split('/').pop();
    const m = /^(.+)\.([a-z]{2})\.json$/.exec(name);
    if (!m) {
      warn(`a fájlnév nem <lap>.<nyelv>.json alakú: ${name} — a nyelvi paritás ezt KIHAGYJA.`);
      continue;
    }
    const [, page, locale] = m;
    if (!byPage.has(page)) byPage.set(page, new Map());
    byPage.get(page).set(locale, parsePageDocument(readFileSync(file, 'utf8')));
  }

  let mismatches = 0;
  for (const [page, locales] of [...byPage].sort()) {
    const names = [...locales.keys()].sort();
    if (names.length < 2) {
      warn(`${page}: csak ${names.join(', ')} nyelven van dokumentum — a paritás nem mérhető.`);
      continue;
    }
    const [base, ...rest] = names;
    const spine = (doc) => (doc.blocks ?? []).map((b) => `${b.id}:${b.type}`);
    const expected = spine(locales.get(base));
    for (const other of rest) {
      const actual = spine(locales.get(other));
      if (expected.join('|') !== actual.join('|')) {
        mismatches += 1;
        error(`${page}: a blokk-gerinc ELTÉR ${base} és ${other} között.`);
        error(`    ${base}: ${expected.join(', ')}`);
        error(`    ${other}: ${actual.join(', ')}`);
      }
    }
  }
  if (mismatches > 0) {
    error('');
    error(`${mismatches} lapon elcsúszott a nyelvek szerkezete. A dokumentumok egyenként`);
    error(`érvényesek, tehát ezt CSAK ez a kapu látja. Futtasd újra a migrációt:`);
    error(`  node scripts/migrate-solution-pages.mjs`);
    process.exit(1);
  }
  info(`nyelvi paritás: ${byPage.size} lap × nyelvek — a blokk-gerinc mindenhol egyezik`);
}

info(`${files.length} lap-dokumentum ellenőrizve — minden szabály teljesül`);
