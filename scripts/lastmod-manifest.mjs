#!/usr/bin/env node
/**
 * lastmod-manifest — a sitemap `lastmod` mezőinek ELŐSZÁMÍTÁSA git-ből.
 *
 * MIÉRT KELL. Mérve 2026-09-23 éles oldalon: a sitemap 100 URL-jéből 94-nek
 * NINCS `lastmod`-ja. Nem hiba volt, hanem egy helyes elv rossz környezetben:
 * a `src/lib/lastModified.ts` git-ből vette a dátumot, és inkább elhagyta,
 * mint hogy hamisat írjon — a Vercel viszont SEKÉLY klónból buildel
 * (`--depth=1`), ott a `git log -1 -- <fájl>` minden útra ugyanazt adná, tehát
 * a modul helyesen semmit sem adott. Ugyanaz a build lokálisan, teljes klónon,
 * kiírta a dátumokat. A hiányzó `lastmod` pont azt a mezőt ejtette ki, aminek
 * az EGYETLEN dolga megmondani a keresőnek, mi változott.
 *
 *   npm run lastmod            # újraszámol és kiírja a manifestet
 *   npm run lastmod -- --check # csak ellenőriz (ezt hívja a check:lastmod)
 *
 * A MEGOLDÁS ALAKJA. A dátum ott készül, ahol a git teljes: a fejlesztő gépén.
 * Innen egy COMMITOLT manifestbe kerül (`src/data/lastmod.generated.json`), és
 * a build már csak azt olvassa. Így a lokális és az éles sitemap dátumai
 * definíció szerint egyeznek — nincs két külön forrás, ami elcsúszhat.
 *
 * ⚠ AMI EBBŐL KÖVETKEZIK, ÉS AMIT NEM HALLGATUNK EL: a manifest ELAVULHAT.
 * Ezért van hozzá kapu (`scripts/check-lastmod.mjs`): tiszta munkafán HIBA, ha
 * a manifest nem a HEAD-et tükrözi. A kapu nélkül ez a fájl egy hónap múlva
 * csendben hazudna, és az rosszabb volna a mai hiánynál.
 *
 * A SORREND, és miért ebben: előbb a tartalmat commitold, AZTÁN futtasd ezt,
 * és külön commitold a manifestet. Fordítva a `git log -1` még a commit ELŐTTI
 * dátumot látja. A manifest nem hivatkozik magára, tehát ez nem végtelen kör:
 * a második futás ugyanazt az eredményt adja.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

// `--root <dir>` lets the tests point the script at a fixture repo (an option, not an env row, so the env contract
// carries no test-only variable).
const ROOT_AT = process.argv.indexOf('--root');
const ROOT = ROOT_AT > 0 && process.argv[ROOT_AT + 1] ? resolve(process.argv[ROOT_AT + 1]) : join(import.meta.dirname, '..');
const OUT = join(ROOT, 'src/data/lastmod.generated.json');
const CHECK = process.argv.includes('--check');
const VERBOSE = process.argv.includes('--verbose');

const log = (level, msg) => console.log(`[lastmod] ${level} ${msg}`);

// ── git ──────────────────────────────────────────────────────────────────────

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

/** A sekély klón minden útra a klónozás dátumát adná — ott nincs mit számolni. */
function requireFullClone() {
  let shallow;
  try {
    shallow = git(['rev-parse', '--is-shallow-repository']);
  } catch {
    log('ERROR', 'nincs git (vagy nincs repo) — a manifestet teljes klónon kell generálni');
    process.exit(1);
  }
  if (shallow !== 'false') {
    log('ERROR', 'SEKÉLY klón: `git log` itt nem ad valódi fájl-történetet. Futtasd teljes klónon.');
    process.exit(1);
  }
}

const dateCache = new Map();

/**
 * ⚠ A MECHANIKUS COMMIT NEM TARTALOM-VÁLTOZÁS. Egy fájl-mozgatás vagy import-átírás
 * (`tenant-seams`: a `siteMap.ts` szétválasztása átírta az `/mcp` lap import-sorát) a
 * lap dátumát a mai napra vinné, pedig a lapon egy bájt sem változott — és a sitemap pont
 * azt hazudná a keresőnek, amit ez a modul el akar kerülni.
 *
 * Ezért a `Lastmod: mechanikus` trailert hordozó commitokat a dátumozás átugorja: a fájl
 * dátuma a legutolsó NEM mechanikus commité. ⚠ A trailer ÁLLÍTÁS, nem kényelem: csak olyan
 * commit kaphatja, aminek a `check:azonossag`-a 0 eltérés (a kimenet bájtra azonos), és a
 * commit-üzenet ezt idézi.
 */
//
// ⚠ A MOZGATOTT fájl története a régi nevén él. A `git log --follow` átlép rajta — de CSAK
// ha a mozgató commitot is látja: egy `--invert-grep` szűrő épp azt dobná ki, és a fájl
// dátum NÉLKÜL maradna (mérve 2026-09-28: `src/tenant/services.ts` → üres). Ezért a
// szűrés a trailer ÉRTÉKÉN, a `--follow`-os lista UTÁN történik.
const MECHANIKUS = 'mechanikus';
// `Lastmod: release` marks a commit `public-release.mjs` built (design D4); see `standsOnPublicLine`.
const RELEASE = 'release';
const TRAILER_FORMAT = '%cI%x09%(trailers:key=Lastmod,valueonly,separator=%x2C)';

/** The file's last non-mechanical commit: `{ date, release }`, or undefined. */
function lastCommit(relPath) {
  if (dateCache.has(relPath)) return dateCache.get(relPath);
  let out;
  try {
    const sorok = git(['log', '--follow', `--format=${TRAILER_FORMAT}`, '--', relPath]);
    const hit = sorok
      .split('\n')
      .map((sor) => sor.split('\t'))
      .find(([datum, trailer]) => datum && (trailer ?? '').trim() !== MECHANIKUS);
    if (hit) out = { date: hit[0], release: (hit[1] ?? '').trim() === RELEASE };
  } catch {
    out = undefined;
  }
  dateCache.set(relPath, out);
  return out;
}

const instant = (iso) => Date.parse(iso);

/** The newest of several `{ date, release }` by instant (offsets differ, so not by string). */
function newest(commits) {
  let best;
  for (const c of commits) if (c && (!best || instant(c.date) > instant(best.date))) best = c;
  return best;
}

/** HEAD's `{ date, release }`; undefined without a commit. */
function headCommit() {
  try {
    const [date, trailer] = git(['log', '-1', `--format=${TRAILER_FORMAT}`]).split('\t');
    return date ? { date, release: (trailer ?? '').trim() === RELEASE } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Does the manifest's date stand against the date git computes? (design D4)
 * - equal as instants: yes (the private line's whole rule);
 * - on a release commit: a manifest date not later than that commit's date;
 * - when HEAD is a release commit too: a manifest date not later than HEAD's date (a file changed in a
 *   skipped version and changed back dates from an older release commit, the manifest from the change back).
 */
function standsOnPublicLine(manifestDate, computed, head) {
  if (manifestDate === undefined || computed === undefined) return manifestDate === computed?.date;
  const m = instant(manifestDate);
  if (m === instant(computed.date)) return true;
  if (!computed.release) return false;
  if (m <= instant(computed.date)) return true;
  return Boolean(head?.release) && m <= instant(head.date);
}

// ── a route tartalom-fájljai ─────────────────────────────────────────────────

const IMPORT_RE = /(?:^|\n)\s*(?:import|export)[\s\S]*?from\s+['"]([^'"]+)['"]/g;
const EXTS = ['.tsx', '.ts', '.mjs', '.js', '.json', '.css'];

/** `@/x` → `src/x`, `./x` → a fájlhoz képest. Csak a PROJEKTEN BELÜLI utak. */
function resolveImport(spec, fromFile) {
  let base;
  if (spec.startsWith('@/')) base = join(ROOT, 'src', spec.slice(2));
  else if (spec.startsWith('.')) base = resolve(dirname(join(ROOT, fromFile)), spec);
  else return undefined; // csomag (next, react, next-intl…) — nem a mi tartalmunk
  for (const candidate of [base, ...EXTS.map((e) => base + e), ...EXTS.map((e) => join(base, 'index' + e))]) {
    if (existsSync(candidate) && !candidate.endsWith('/')) {
      const rel = relative(ROOT, candidate);
      if (!rel.startsWith('..')) return rel;
    }
  }
  return undefined;
}

/** Egy fájlból elérhető összes projektbeli fájl, tranzitívan. */
function closureOf(entry, seen = new Set()) {
  if (!entry || seen.has(entry) || !existsSync(join(ROOT, entry))) return seen;
  seen.add(entry);
  let src;
  try {
    src = readFileSync(join(ROOT, entry), 'utf8');
  } catch {
    return seen;
  }
  for (const m of src.matchAll(IMPORT_RE)) {
    const dep = resolveImport(m[1], entry);
    if (dep) closureOf(dep, seen);
  }
  return seen;
}

function pageFileFor(nodePath) {
  const segment = nodePath === '/' ? '' : nodePath;
  const sajat = `src/app/[locale]${segment}/page.tsx`;
  // ⚠ A TÁRBELI LAPNAK nincs saját route-fájlja (`store-page-catch-all`): a tár-route rendereli.
  // Annak a lezártja (a renderelők) számít — különben egy renderelő-változás egyetlen tárbeli
  // lap dátumát sem mozdítaná, és a dátum csak a dokumentumból jönne.
  if (!existsSync(join(ROOT, sajat)) && documentFilesFor(nodePath).length > 0) return STORE_ROUTE;
  return sajat;
}
const STORE_ROUTE = 'src/app/[locale]/[...rest]/page.tsx';

// A LAP-DOKUMENTUMOK, mint dátum-forrás.
//
// ⚠ NÉMA ROMLÁS, mérve 2026-09-23: a `pageFileFor()` egy ÚTVONALBÓL képez
// fájlnevet, és a `[slug]` route-on az az útvonal nem létezik. A lezárt ilyenkor
// üres, a route a `routesWithoutOwnFiles`-ba esik — `lastmod` NÉLKÜL ship-el —, a
// kapu pedig ZÖLD MARAD, mert amit egyik oldal sem állít, azon nincs mit
// elavulni. Az öt ág-lap `page.tsx`-ét elmozdítva 22 helyett 17 route kapott
// dátumot, `check:lastmod` exit 0.
//
// A család tartalma nem a route-fájlban van, hanem a dokumentumban, aminek
// valódi git-története van: a dátum onnan jön, ahonnan a szöveg. A fájlnév a
// a referencia-tár konvenciója (`<szülő>__<slug>.<nyelv>.json`), a nyelv-listát
// azért NEM írjuk ide, mert egy harmadik nyelv felvételekor az némán kimaradna:
// a könyvtárat olvassuk, és minden nyelv fájlja számít.
const DOC_DIR = 'content/pages';
const docDir = existsSync(join(ROOT, DOC_DIR)) ? readdirSync(join(ROOT, DOC_DIR)) : [];

function documentFilesFor(nodePath) {
  // A főlap 2026-09-26 óta dokumentum-hátterű, de a `__`-konvenció nem képez rá nevet: a
  // dokumentuma `landing.<nyelv>.json` (`landing-page-blocks`, `publicPathOf` fordítottja).
  const prefix = nodePath === '/' ? 'landing.' : nodePath.slice(1).split('/').join('__') + '.';
  return docDir.filter((f) => f.startsWith(prefix) && f.endsWith('.json')).map((f) => `${DOC_DIR}/${f}`);
}

// ── fő ───────────────────────────────────────────────────────────────────────

requireFullClone();

const { indexableStaticNodes } = await import(pathToFileURL(join(ROOT, 'src/lib/site-map.ts')).href);

// 1. Minden route tranzitív lezártja.
const perRoute = new Map();
for (const node of indexableStaticNodes) {
  const page = pageFileFor(node.path);
  const files = closureOf(page);
  for (const extra of node.contentPaths ?? []) closureOf(extra, files);
  // A dokumentum nem importál semmit, tehát nem a lezártján, hanem magán számít.
  for (const doc of documentFilesFor(node.path)) files.add(doc);
  perRoute.set(node.path, files);
}

// 2. A KÖZÖS VÁZ kiszűrése, mérve, nem szemre.
//
// ⚠ EZ A FÁJL LEGVITATHATÓBB DÖNTÉSE, ezért írjuk le, mit vesztünk vele. Ha a
// lezártat nyersen használnánk, a `Footer.tsx` egyetlen sorának változása
// MIND A 22 route dátumát a mai napra vinné — és egy sitemap, amiben minden
// deploy után minden dátum a mai nap, pontosan az a semmitmondó mező, ami elől
// a `lastModified.ts` eredetileg inkább elhagyta a `lastmod`-ot.
//
// A szabály tehát: ami a route-ok TÖBB MINT FELÉNEK a lezártjában benne van,
// az nem ennek a lapnak a tartalma, hanem az oldal váza (fejléc, lábléc,
// design tokenek, i18n-routing). Kihagyjuk minden lap dátumából, és a kihagyott
// listát BEÍRJUK a manifestbe, hogy auditálható legyen, ne hiedelem.
//
// ⛔ ÁRA, kimondva: egy tisztán váz-szintű tartalmi változás (mint a 2026-09-23-i
// lábléc-földrajz) EGYETLEN lap `lastmod`-ját sem mozdítja. Ilyenkor a
// kereshetoseg.md §8 kézi „Request indexing" lépése a jó eszköz, nem az, hogy
// az egész sitemapet hamisan frissnek jelentjük.
const useCount = new Map();
for (const files of perRoute.values()) for (const f of files) useCount.set(f, (useCount.get(f) ?? 0) + 1);
const threshold = indexableStaticNodes.length / 2;
const shell = [...useCount.entries()].filter(([, n]) => n > threshold).map(([f]) => f).sort();
const shellSet = new Set(shell);

// 3. Dátum route-onként: a saját (nem váz) fájljainak legfrissebb commitja.
const routes = {};
const routeCommits = {};
const empty = [];
for (const node of indexableStaticNodes) {
  const own = [...perRoute.get(node.path)].filter((f) => !shellSet.has(f)).sort();
  const best = newest(own.map(lastCommit));
  if (!best) {
    // Nincs saját fájlja a vázon kívül. Jelentjük, nem pótoljuk kitalált
    // dátummal — ez ugyanaz az elv, ami az egész modult vezérli.
    empty.push(node.path);
    continue;
  }
  routes[node.path] = best.date;
  routeCommits[node.path] = best;
  if (VERBOSE) log('INFO', `${node.path} ← ${own.length} fájl → ${routes[node.path]}`);
}

// 4. A FÁJL-HÁTTERŰ GYŰJTEMÉNYEK. A sitemap nem csak route-okból áll: 46
// hírlevél, 2 prezentáció és a kamara-lapok is benne vannak, és 2026-09-23-ig
// MIND `lastmod` nélkül — pedig mindegyik mögött valódi fájl és valódi git-
// történet van. Egy statikus HTML dátuma pont az a commit, amikor bekerült.
//
// A kamara-lapok a `[slug]` route-ból generálódnak, tehát nincs per-slug
// fájljuk: a forrásuk a data-modul és a lap együtt, és ezért mind ugyanazt a
// dátumot kapja. Ez nem pontatlanság, hanem a szerkezet leképezése.
const files = {};
const fileCommits = {};
function dateFiles(paths) {
  for (const f of paths) {
    const c = lastCommit(f);
    if (c) {
      files[f] = c.date;
      fileCommits[f] = c;
    }
  }
}
// ⚠ A `public/newsletter/` bérlő-tartalom (egy hosztolt bérlőé): ahol nincs, ott nincs mit dátumozni.
// Mérve 2026-10-04: a studio-core kiemelésekor a hiányzó könyvtár a manifest-írást ENOENT-tel ölte meg.
const HIRLEVEL = join(ROOT, 'public/newsletter');
dateFiles(
  (existsSync(HIRLEVEL) ? readdirSync(HIRLEVEL) : [])
    .filter((f) => f.endsWith('.html'))
    .map((f) => `public/newsletter/${f}`),
);
dateFiles([
  'public/presentations/set-overview-30min/hu/index.html',
  'public/presentations/set-overview-30min/en/index.html',
]);
const kamaraSources = ['src/data/kamara.ts', 'src/app/[locale]/kamara/[slug]/page.tsx'];
dateFiles(kamaraSources);
const kamaraCommit = newest(kamaraSources.map((f) => fileCommits[f]));
const kamara = kamaraCommit?.date;

const manifest = {
  // Ez NEM dokumentáció, hanem a kapu bemenete: ebből tudja a
  // `check-lastmod.mjs`, hogy a manifest melyik commithoz készült.
  head: git(['rev-parse', 'HEAD']),
  generated: new Date().toISOString(),
  note: 'Generated by scripts/lastmod-manifest.mjs — do not edit by hand. See that file for why.',
  shellExcluded: shell,
  routesWithoutOwnFiles: empty,
  routes,
  /** Statikus fájlok saját dátuma — hírlevelek, prezentációk. */
  files,
  /** A kamara-lapok közös dátuma (a data-modul + a [slug] route együtt). */
  kamara,
};

const serialised = JSON.stringify(manifest, null, 2) + '\n';

if (CHECK) {
  if (!existsSync(OUT)) {
    log('ERROR', 'nincs manifest — futtasd: npm run lastmod');
    process.exit(1);
  }
  const current = JSON.parse(readFileSync(OUT, 'utf8'));
  const head = headCommit();
  const drifted = [
    ...Object.keys({ ...current.routes, ...routes }).filter((p) => !standsOnPublicLine(current.routes[p], routeCommits[p], head)),
    ...Object.keys({ ...current.files, ...files }).filter((f) => !standsOnPublicLine(current.files?.[f], fileCommits[f], head)),
    ...(!standsOnPublicLine(current.kamara, kamaraCommit, head) ? ['kamara'] : []),
  ];
  if (drifted.length) {
    log('ERROR', `${drifted.length} route dátuma elavult: ${drifted.join(', ')}`);
    log('ERROR', 'futtasd: npm run lastmod, és commitold a manifestet');
    process.exit(1);
  }
  log('INFO', `${Object.keys(routes).length} route dátuma naprakész`);
  log('INFO', `váz-fájl kihagyva: ${shell.length}`);
  process.exit(0);
}

writeFileSync(OUT, serialised);
log('INFO', `${Object.keys(routes).length} route + ${Object.keys(files).length} fájl dátuma kiírva → src/data/lastmod.generated.json`);
log('INFO', `közös váz (${shell.length} fájl, >${Math.floor(threshold)} route használja) kihagyva`);
if (empty.length) log('WARN', `váz-on kívüli saját fájl nélkül, lastmod nélkül marad: ${empty.join(', ')}`);
if (VERBOSE) for (const f of shell) log('INFO', `  váz: ${f} (${useCount.get(f)} route)`);
