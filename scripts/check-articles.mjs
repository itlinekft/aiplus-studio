#!/usr/bin/env node
// A CIKK-RÉTEG KAPUJA — `studio-native-articles` 6.1.
//
// Tézis: `openspec/changes/studio-native-articles/` 1. és 3. csoport.
//
// ⚠⚠ MIÉRT KELL EGYÁLTALÁN EGY ÚJABB KAPU. Mert a `src/lib/cms/` alatti selftesteket
// EGYETLEN meglévő kapu sem futtatná: a `check:authz` a `src/lib/studio/**`-ot gyűjti, a
// `check:mcp-leltar` a `src/lib/mcp/`-t, a `check:pages` a `src/lib/pages/`-t. Egy teszt,
// amit senki nem futtat, pontosan annyit ér, mint a hiánya — és kívülről egyformán néz ki:
// zöld a lánc. Ezt a réteget ez a kapu birtokolja.
//
// ⚠ AZ ÜRES HALMAZ NEM ZÖLD. Ha egyetlen selftest sincs, a kapu BUKIK — ugyanaz az elv,
// mint a `check:pages`-nél és a `check:mcp-leltar`-nál.
//
//   npm run check:articles
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIR = join(ROOT, 'src', 'lib', 'cms');
const TAG = '[check:articles]';

const info = (m) => console.log(`${TAG} INFO ${m}`);
const error = (m) => console.error(`${TAG} ERROR ${m}`);

// ── 0. Node-verzió. A type-stripping 22.18+ kell, és a PATH-on v18 ülhet. ────
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  error(`Ehhez a kapuhoz Node >= 22.18 kell (type-stripping), a futó: ${process.versions.node}.`);
  error('Javítás:  export PATH="$HOME/.nvm/versions/node/v24.15.0/bin:$PATH"');
  process.exit(1);
}

// ⚠⚠ A CIKK-RÉTEG KÉT KÖNYVTÁRBAN ÉL, ÉS EZ MÉRT KÉNYSZER.
//
// A tiszta cikk-logika a `src/lib/cms/` alatt van; a Studio-oldali fele
// (`cikk-audit`, `cikk-mentes`, `cikk-szerzodes`, `voice`, `iro-kontextus`) viszont a
// `src/lib/studio/` alatt, mert alanyt, naplót és képességet ismer — és mert a
// `cikk-audit.ts` nem lehetett `audit.ts` (a `studio/audit/` napló-barrel elvinné az
// importot; l. a modul fejlécét).
//
// ⚠ EZ A KAPU MINDKETTŐT FUTTATJA. A `check:authz` is futtatja a studio-oldali felét —
// az a JOGOSULTSÁGI réteget méri, és épp ezért nem tulajdonos: ha valaki a szűrőjét
// szűkíti, a cikk-selftestek NÉMÁN kiesnének a láncból. Egy teszt, amit senki nem
// futtat, pontosan annyit ér, mint a hiánya — és kívülről egyformán néz ki.
const STUDIO_MINTA = /^(cikk-|voice|iro-kontextus).*\.test\.ts$/;

function gyujt(dir, szuro) {
  try {
    return readdirSync(dir).filter(szuro).sort().map((f) => join(dir, f));
  } catch {
    error(`A ${dir} nem olvasható — a cikk-réteg még nem létezik?`);
    process.exit(1);
  }
}

const cmsTests = gyujt(DIR, (f) => f.endsWith('.test.ts'));
const studioTests = gyujt(join(ROOT, 'src', 'lib', 'studio'), (f) => STUDIO_MINTA.test(f));
const tests = [...cmsTests, ...studioTests];

if (cmsTests.length === 0) {
  error('Egyetlen selftest sincs a src/lib/cms/ alatt — a kapu nem mérne semmit.');
  process.exit(1);
}
if (studioTests.length === 0) {
  error('A studio-oldali cikk-selftestek (cikk-*, voice, iro-kontextus) ELTŰNTEK.');
  error('  ⚠ Az üres halmaz NEM zöld: a draft-fegyelem és a hangnem-kapu mérés nélkül maradt.');
  process.exit(1);
}

// ⚠ TAP-riporter, nem az alapértelmezett: a `# pass N` sor szerződés, a `spec` riporter
// kimenete verzióról verzióra mozdulhat. Enélkül a darabszám némán NaN lenne, és a kapu
// hazudna a saját lefedettségéről.
//
// ⚠⚠ ÉS EZ NEM ELMÉLETI: a `studio-mcp-surface` második körében egy mutáció-mérés épp
// azért látszott zöldnek, mert az alapértelmezett riporter kimenetére `grep '^not ok'`
// futott, ami sosem illeszkedett.
const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...tests], {
  cwd: ROOT,
  encoding: 'utf8',
});
const passed = Number(/^# pass (\d+)$/m.exec(run.stdout ?? '')?.[1] ?? NaN);
const failed = Number(/^# fail (\d+)$/m.exec(run.stdout ?? '')?.[1] ?? NaN);

if (Number.isNaN(passed)) {
  error('A selftest-riport nem értelmezhető: nincs "# pass N" sor a TAP kimenetben.');
  error(`Ez NEM zöld — a kapu nem tudja, futott-e bármi. Node: ${process.versions.node}`);
  process.stdout.write(run.stdout ?? '');
  process.exit(1);
}
if (run.status !== 0 || failed > 0) {
  error(`A cikk-réteg selftestjei BUKTAK (${failed} hiba).`);
  process.stdout.write(run.stdout ?? '');
  process.stderr.write(run.stderr ?? '');
  process.exit(1);
}
if (passed === 0) {
  error('A selftest NULLA állítást futtatott — a zöld itt semmit nem jelent.');
  process.exit(1);
}

info(`cikk-réteg selftest zöld — ${passed} állítás, ${cmsTests.length} cms + ${studioTests.length} studio fájl`);

// ── 1. MINDEN CIKK-MODULT MÉR VALAMELYIK SELFTEST (6.1) ─────────────────────
//
// ⚠⚠ A DARABSZÁM NEM MÉRÉS. Egy zöld lánc „120 állítással" attól még hagyhat egy modult
// teljesen mérés nélkül — és pont az a modul lesz az, amit senki nem mer átírni. Mérve
// 2026-09-25: a `figures.ts` PONTOSAN ilyen volt. A fidelitás-teszt maga olvasta az
// ábrákat a lemezről, tehát a modult megkerülte; a migráció óta egyetlen állítás sem
// érintette.
//
// A szabály ezért IMPORT-ALAPÚ, nem fájlnév-alapú: a `voice-lista.ts`-nek nincs saját
// tesztfájlja, de a `voice.test.ts` importálja — az MÉRVE van. Egy `<modul>.test.ts`
// párosítási szabály itt kivétel-listát kívánna, és a kivétel-lista pont azt a modult
// engedné ki, amelyik a legrégebben méretlen.
const modulok = [
  ...gyujt(DIR, (f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map((f) => ['cms', f]),
  ...gyujt(join(ROOT, 'src', 'lib', 'studio'), (f) =>
    /^(cikk-|voice|iro-kontextus)/.test(f) && f.endsWith('.ts') && !f.endsWith('.test.ts'),
  ).map((f) => ['studio', f]),
];
const tesztForrasok = tests.map((t) => readFileSync(t, 'utf8')).join('\n');
const meretlen = modulok
  .map(([, f]) => f)
  .filter((f) => !tesztForrasok.includes(`/${basename(f, '.ts')}.ts'`));

if (meretlen.length > 0) {
  error(`${meretlen.length} cikk-modult EGYETLEN selftest sem importál:`);
  for (const f of meretlen) error(`  ${relative(ROOT, f)}`);
  error('  ⚠ Ez nem formai kifogás: egy modul, amit semmi nem mér, kívülről ugyanúgy néz');
  error('    ki, mint a mért — és a lánc zöld marad, amikor eltörik.');
  process.exit(1);
}
info(`${modulok.length} cikk-modul — mindet importálja legalább egy selftest`);

// ── 1. A CIKK-ÚTVONALAK `lastmod`-ja (6.4) ──────────────────────────────────
//
// ⚠⚠ A CIKKEK DÁTUMA NEM A GIT-BŐL JÖN, és ezért nem is a `check:lastmod` méri: a
// forrásuk a DOKUMENTUM (`updatedAt`, és csak utána `publishAt`), ami a TÁRBAN él. Egy
// git-alapú mérés itt azt állítaná, hogy a cikk akkor változott, amikor a repóbeli
// TÜKRÖT frissítettük — az pedig a szinkron dátuma, nem a szerkesztésé.
//
// ⚠ A szabály EGY helyen áll (`articleLastModified`), és ez a kapu azt méri, hogy a
// sitemap TÉNYLEG onnan veszi. Egy második, kézzel írt `publishAt.slice(0, 10)` a
// sitemapben ugyanúgy működne — csak épp a javított cikkeket mutatná változatlannak.
const sitemap = readFileSync(join(ROOT, 'src/app/sitemap.xml/route.ts'), 'utf8');
if (!sitemap.includes('articleLastModified(')) {
  error('A sitemap nem a `articleLastModified()`-ből veszi a cikkek dátumát.');
  error('  ⚠ Enélkül egy JAVÍTOTT cikk változatlannak látszik a keresőnek — némán.');
  process.exit(1);
}

const articlesDir = join(ROOT, 'content', 'articles');
const cikkek = existsSync(articlesDir) ? readdirSync(articlesDir).filter((f) => f.endsWith('.json')) : [];
// A tenant with no article is valid (measured 2026-10-31: a client tenant after its setup-day sample article was
// archived). The mirror's completeness is `check:content-mirror`'s job; here there is simply nothing to date.
if (cikkek.length === 0) {
  info('nincs cikk-dokumentum a tükörben — a cikkek dátum-mérése kimarad (nincs mit mérni)');
  process.exit(0);
}
const datumtalan = [];
for (const f of cikkek) {
  const doc = JSON.parse(readFileSync(join(articlesDir, f), 'utf8'));
  const lastmod = (doc.updatedAt ?? doc.publishAt ?? '').slice(0, 10);
  // ⚠ A DRAFT jogosan dátumtalan — de a tükörben ma minden cikk publikált, és ha egy
  // draft odakerülne, azt látni akarjuk: a sitemapból ki kell maradnia.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lastmod)) datumtalan.push(f.replace(/\.json$/, ''));
}
if (datumtalan.length > 0) {
  info(`dátum nélküli (draft) cikk: ${datumtalan.join(', ')} — a sitemapból KIMARAD`);
}
info(`${cikkek.length} cikk-útvonal dátuma a DOKUMENTUMBÓL — nem a git-ből (6.4)`);

