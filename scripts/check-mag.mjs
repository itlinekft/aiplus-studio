#!/usr/bin/env node
/**
 * A MAG HATÁRA — `tenant-seams` 7.3 (design D5).
 *
 *   npm run check:mag
 *
 * Az `ownership.json` (a `mag.json` utódja, `studio-packaging` 3.1) sorolja a mag fájljait
 * (globokkal). Ami ott áll, az minden bérlőnél ugyanaz — a `studio-packaging` ebből a listából
 * emeli ki a `studio-core`-t. A kapu a FORRÁS-REPÓ FÁJÁN mér, nem egy generált másolaton: ha a határ
 * itt tart, a kiemelés nem visz át márkát. Az M1–M3 a `core` (a mag KÓDJA) listán mér; a
 * `coreOther` (scriptek, e2e, konfiguráció) márka-mentességét a studio-core `check:marka`-ja méri.
 *
 * - `ERROR M1 <fájl> → <út>`  mag-fájl a magon és a bérlő-belépőkön kívüli `src/` utat importál
 * - `ERROR M2 <fájl> → <út>`  mag-fájl a `src/tenant/` olyan fájljára mutat, ami nem belépő
 *                             (a FELOLDOTT cél számít, a specifikátor alakja nem)
 * - `ERROR M3 <fájl>:<sor>`   márka-literál a magban — kódban, kommentben, tesztben is (the list: `brand` in
 *                             `scripts/studio-core/brand.json`, a private file of the source repo; outside the source
 *                             repo M3, M9, M12 and the baseline are skipped with one note — `studio-open-licence` D7);
 *                             kivétel csak az `ownership.json` `m3Exceptions`-ében, soronként, indokkal
 * - `ERROR M4 <glob>`         a `core` / `coreOther` egy bejegyzése semmire nem illeszkedik (elavult lista)
 * - `ERROR M5 <fájl>`         egy fájl egyszerre mag- és bérlő-tulajdonú
 * - `ERROR M6 <sor>`          a `.gitattributes` nem pontosan a `tenant` lista `merge=ours` vetülete
 *                             (a bérlő-fájlt egy mag-merge felülírná; D5)
 * - `ERROR M7 <csomag>`       a `dependencies.core` olyan csomagot sorol, ami nincs a package.json-ban
 * - `ERROR M9 <fájl>:<sor>`   márka-literál a presetben vagy egy témában (`preset/**`, `temak/**`), kivétel nélkül
 * - `ERROR M10 <fájl>`        a preset / egy téma nem hordozza a bérlő egy layout-belépőjét
 * - `ERROR M11 <belépő>`      a bérlő-belépőnek nincs sablonja a `berlo-sablon/`-ban
 * - `ERROR M12 <fájl>:<sor>`  márka-literál a mag nem-kód fájljaiban (`coreOther`), a csak-fogyó bázison túl
 * - `ERROR M13 <fájl> → <út>`  `coreOther`-kód nem-mag, nem-belépő `src/` fájlt importál
 * - `ERROR M14 <fájl> → <út>`  mag- vagy `coreOther`-kód a repó nem-kiadott részét (`services/` …) importálja
 * - `ERROR M15 <fájl> → <út>`  tenant code (the `tenant` list, plus the themes projected into the tenant) imports
 *                             the core outside the tenant API (`src/lib/tenant-api/**`, v0.14 also
 *                             `src/lib/berlo-api/**`) and the contract modules
 *                             (`tenantApi.contract`); a deep import from the layout (`src/tenant/layout/**`) is only
 *                             a warning (`WARN M15`, summed up; `--verbose` per line) when the module is not in
 *                             `tenantApi.themeApi` / `layoutLegacy` — and an ERROR for a theme the core ships
 *                             (`preset/`, `temak/*`) — except into the core's
 *                             internal machinery (`tenantApi.internal`: Studio, store) — an error from anywhere
 *                             (`tenant-extension-points`, task 3.4, D3)
 * - `WARN M18 <file> → <import>`  tenant code (as M15, plus the old homes a tree carries until it migrates) imports the
 *                             v0.14 compatibility path `src/lib/berlo-api` (removed in v0.15) in any spelling: `@/lib/berlo-api…`,
 *                             a relative path, or a gate's `new URL('…/src/lib/berlo-api/kapu.ts', import.meta.url)`; names
 *                             `npm run tenant:migrate-names`. Checked before M15 skips the surface (english-public-names D5)
 * - `ERROR M17 docs/theme-api.md`  the generated theme API page is stale (`public-theme-api` D4)
 * - `ERROR M16 <fájl>:<sor> <category>`  the release's own patterns (`release-lib.mjs`: decision and board ids, quoted
 *                             dictation in code and style comments, the brand file's `brand` and `private` entries)
 *                             in a core file; only in the source repo and only with `"m16": true` in the brand file
 *                             (`studio-open-licence` D5); the text is never printed
 * - `ERROR BRAND <message>`   the source repo (`services/provisioner/package.json`) without a usable brand file
 * - `ERROR M8 <csomag>`       egy mag-tulajdonú fájl olyan csomagot importál, ami nincs a
 *                             `dependencies.core`-ban (a studio-core e nélkül nem épülne). Ami nincs
 *                             a core-listán, az a bérlőé — bérlőnként más, ezért nincs listája.
 *
 * A `generatedFiles` (a lastmod- és a content-sync-manifest) importálható: a mag scriptjei
 * állítják elő, bérlőnként újra — a tartalmuk a bérlő repójáé, a szerkezetük a magé.
 *
 * ⚠ A kivétel is elavulhat: egy `m3Exceptions` sor, ami már nem illeszkedik, szintén M4.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { brandPattern, loadBrand, m16Hits } from './check-mag-brand.mjs';
import { PAGE as THEME_API_PAGE, pageFor as themeApiPage } from './theme-api-doc.mjs';

const ROOT = resolve(import.meta.dirname, '..');
// ⚠ A címke darabokból áll, SZÁNDÉKOSAN: a Tailwind automatikus forrás-felismerése a
// `scripts/`-et is olvassa, és a szögletes zárójeles `kulcs:érték` alakból CSS-szabályt gyárt
// (mérve 2026-09-28: `.\[check\:mag\]{check:mag}` jelent meg a lefordított CSS-ben).
const TAG = `[${'check'}:mag]`;
let hibak = 0;
const hiba = (kod, uzenet) => {
  console.error(`ERROR ${kod} ${uzenet}`);
  hibak++;
};
const rel = (p) => relative(ROOT, p).split(sep).join('/');

const ownership = JSON.parse(readFileSync(join(ROOT, 'ownership.json'), 'utf8'));

// The brand list (M3, M9, M12) is read from the source repo's private brand file; outside the source repo the brand
// checks and the baseline comparison are skipped (`studio-open-licence` D7). An empty list never builds a pattern.
const BRAND = loadBrand(ROOT);
if (BRAND.mode === 'error') hiba('BRAND', BRAND.message);
const MARKA = BRAND.mode === 'source' ? brandPattern(BRAND.brand) : null;
if (BRAND.mode === 'outside') console.log(`${TAG} NOTE not the source repo: the brand checks (M3, M9, M12) and the brand baseline are skipped`);

// ── a glob → reguláris kifejezés (csak a `**`, `*` és `{a,b}` alakot ismeri) ─────────────
function globRe(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      re += glob[i + 2] === '/' ? '(?:.*/)?' : '.*';
      i += glob[i + 2] === '/' ? 2 : 1;
    } else if (c === '*') re += '[^/]*';
    else if (c === '{') {
      const zar = glob.indexOf('}', i);
      re += `(?:${glob.slice(i + 1, zar).split(',').map((x) => x.replace(/[.+^$()|[\]\\]/g, '\\$&')).join('|')})`;
      i = zar;
    } else re += c.replace(/[.+?^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

function* bejar(d) {
  for (const n of readdirSync(d)) {
    if (n === 'node_modules' || n === '.next') continue;
    const ut = join(d, n);
    if (statSync(ut).isDirectory()) yield* bejar(ut);
    else yield rel(ut);
  }
}

const osszes = [...bejar(join(ROOT, 'src')), ...bejar(join(ROOT, 'scripts')), 'next.config.ts'];
const magMinta = ownership.core.map((g) => ({ g, re: globRe(g), talalt: 0 }));
// `uresLehet`: a kizárás egy BÉRLŐ-mintát ír le, ami a friss bérlőnél (a studio-core-ban) üres —
// ott a nulla találat nem elavult bejegyzés, hanem az alapállapot. Csak a `coreExceptions`-en értelmes.
const kizarMinta = (ownership.coreExceptions ?? []).map((k) => ({ g: k.glob, re: globRe(k.glob), talalt: 0, uresLehet: k.mayBeEmpty === true }));
const magFajlok = new Set();
for (const f of osszes) {
  const m = magMinta.find((x) => x.re.test(f));
  if (!m) continue;
  m.talalt++;
  const kiz = kizarMinta.find((x) => x.re.test(f));
  if (kiz) {
    kiz.talalt++;
    continue;
  }
  magFajlok.add(f);
}
for (const m of magMinta) if (m.talalt === 0) hiba('M4', `${m.g}: egyetlen fájlra sem illeszkedik`);

// ── M4/M5 a teljes fán: a `coreOther` és a `tenant` lista ─────────────────────────────────
const fa = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);
const egyebMinta = (ownership.coreOther ?? []).map((g) => ({ g, re: globRe(g), talalt: 0 }));
const berloMinta = (ownership.tenant ?? []).map((g) => ({ g, re: globRe(g) }));
for (const f of fa) {
  const egyeb = egyebMinta.find((x) => x.re.test(f));
  if (egyeb) {
    egyeb.talalt++;
    // A `coreExceptions` a `coreOther`-ra is hat (`tests/e2e/**/*.berlo.spec.ts`, hosted-tenants 2.1): a
    // kiemelés nem viszi, tehát az M12/M13 sem méri — a találatot itt számoljuk.
    const kiz = kizarMinta.find((x) => x.re.test(f));
    if (kiz) kiz.talalt++;
  }
  const berlo = berloMinta.find((x) => x.re.test(f));
  // A file matching `coreExceptions` is not core: that is how a tenant home sits UNDER a core glob (`src/app/api/tenant/**`
  // inside `src/app/api/**`, `scripts/tenant-gates/**` inside `scripts/berlo/**`; tenant-extension-points 3.2).
  const kivet = kizarMinta.some((x) => x.re.test(f));
  if (berlo && !kivet && (egyeb || magMinta.some((x) => x.re.test(f)))) hiba('M5', `${f}: mag-tulajdonú ÉS bérlő-tulajdonú (${berlo.g})`);
}
for (const m of egyebMinta) if (m.talalt === 0) hiba('M4', `coreOther ${m.g}: egyetlen fájlra sem illeszkedik`);
for (const m of kizarMinta) if (m.talalt === 0 && !m.uresLehet) hiba('M4', `${m.g}: egyetlen fájlra sem illeszkedik`);

// ── M6: a .gitattributes a `tenant` lista vetülete ────────────────────────────────────────
// A bérlő-utakon TÚL a repónként újraépülő fájlok is `merge=ours`: a generáltakat (lastmod, content-sync,
// statikus utak) és a lockfile-t a frissítés a merge UTÁN újraépíti (`npm install`, a mag scriptjei) —
// háromutas merge-ük csak ütközést ad, tartalmat nem (mérve 2026-10-04, a v0.1.3 kör-próbáján).
export const UJRAEPULO = ['package-lock.json'];
/**
 * An `ownership.json` glob in git's pattern language (wildmatch). ⚠ `[` and `]` form a character class there:
 * `src/app/[locale]/(tenant)/**` does NOT match the REAL `[locale]` directory (it matches a one-letter `l`, `o`, …
 * directory) — measured 2026-11-01 with `git check-attr`. So it goes into .gitattributes escaped.
 */
export const gitMinta = (g) => g.replace(/[[\]]/g, '\\$&');
export const gitattributesSorok = (berlo, generalt = []) => [...berlo, ...generalt, ...UJRAEPULO].map((g) => `${gitMinta(g)} merge=ours`);
const attrUt = join(ROOT, '.gitattributes');
const attr = existsSync(attrUt) ? readFileSync(attrUt, 'utf8').replace(/\r\n/g, '\n').split('\n').filter((x) => x.trim() && !x.startsWith('#')) : [];
const vart = gitattributesSorok(ownership.tenant ?? [], ownership.generatedFiles ?? []);
// ⚠ A git mintanyelve (wildmatch) a `{a,b}` alakot NEM ismeri: egy ilyen sor a .gitattributes-ban
// semmire nem hat, a bérlő-fájlt egy mag-merge felülírná (mérve 2026-10-04, git check-attr).
for (const g of ownership.tenant ?? []) if (/[{}]/.test(g)) hiba('M6', `a tenant lista „${g}" mintája kapcsos zárójeles — a .gitattributes nem érti, sorold külön`);
for (const v of vart) if (!attr.includes(v)) hiba('M6', `hiányzik a .gitattributes-ból: ${v}`);
for (const a of attr) if (/merge=ours/.test(a) && !vart.includes(a)) hiba('M6', `a .gitattributes merge=ours sora nincs a tenant listában (sem a generált/újraépülő fájlok közt): ${a}`);

const BELEPOK = new Set(ownership.tenantEntryPoints);
const GENERALT = new Set(ownership.generatedFiles ?? []);
const KODFAJL = /\.(tsx?|mjs|js)$/;

// ── M7, M8: a függőségek tulajdonosa ─────────────────────────────────────────────────────
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const csomagok = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})];
const fMag = new Set(ownership.dependencies?.core ?? []);
for (const c of fMag) if (!csomagok.includes(c)) hiba('M7', `${c}: a dependencies.core sorolja, a package.json nem`);
// A node: és a relatív importok nem csomagok; a Next belső al-útjai (`next/font/google`) a `next`-hez tartoznak.
const BEEPITETT = /^(node:|\.|@\/|#)/;
const magTulajdonu = [...egyebMinta, ...magMinta].map((x) => x.re);
const CSOMAG_IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\(\s*|@import\s+|@plugin\s+)(['"])([^'"\n]+)\1/g;
const csomagNev = (spec) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]);
for (const f of fa.filter((x) => /\.(tsx?|mjs|cjs|js|css)$/.test(x) && magTulajdonu.some((re) => re.test(x)))) {
  let kod;
  try {
    kod = kommentNelkulKorai(readFileSync(join(ROOT, f), 'utf8'));
  } catch {
    continue;
  }
  for (const m of kod.matchAll(CSOMAG_IMPORT)) {
    if (BEEPITETT.test(m[2]) || !/^[@a-z]/.test(m[2])) continue;
    const c = csomagNev(m[2]);
    if (!fMag.has(c) && csomagok.includes(c)) hiba('M8', `${c}: ${f} importálja (mag-tulajdonú), de nincs a dependencies.core listán`);
  }
}

// ── M1, M2: az importok, FELOLDVA ────────────────────────────────────────────────────────
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"\n]+)\1/g;
function feloldas(importalo, spec) {
  let alap;
  if (spec.startsWith('@/')) alap = join(ROOT, 'src', spec.slice(2));
  else if (spec.startsWith('.')) alap = resolve(dirname(join(ROOT, importalo)), spec);
  else return null; // csomag
  for (const j of [alap, `${alap}.ts`, `${alap}.tsx`, `${alap}.css`, join(alap, 'index.ts')]) {
    if (existsSync(j) && statSync(j).isFile()) return rel(j);
  }
  return rel(alap);
}
function kommentNelkulKorai(s) {
  return s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/.*$/gm, '$1');
}
const kommentNelkul = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/.*$/gm, '$1');

for (const f of [...magFajlok].filter((x) => KODFAJL.test(x))) {
  const kod = kommentNelkul(readFileSync(join(ROOT, f), 'utf8'));
  for (const m of kod.matchAll(IMPORT)) {
    const cel = feloldas(f, m[2]);
    if (cel === null || !cel.startsWith('src/')) continue;
    if (cel.startsWith('src/tenant/')) {
      if (!BELEPOK.has(cel)) hiba('M2', `${f} → ${cel} (belépők: ${[...BELEPOK].join(', ')})`);
      continue;
    }
    if (GENERALT.has(cel)) continue; // a mag scriptjei generálják, bérlőnként újra (lastmod, content-sync)
    if (!magFajlok.has(cel)) hiba('M1', `${f} → ${cel}`);
  }
}

// ── M3: márka-literál ────────────────────────────────────────────────────────────────────
const kivetelek = (ownership.m3Exceptions ?? []).map((k) => ({ ...k, talalt: 0 }));
// ⚠ A generált fájlok (lastmod, content-sync, statikus utak) a BÉRLŐ adatát tükrözik — a mag
// scriptje írja őket bérlőnként újra, tehát a márka-szó bennük nem a mag hibája.
for (const f of MARKA ? [...magFajlok].filter((x) => !/\.(png|ico|jpg|jpeg|webp|woff2?)$/.test(x) && !GENERALT.has(x)) : []) {
  const sorok = readFileSync(join(ROOT, f), 'utf8').split('\n');
  sorok.forEach((sor, i) => {
    if (!MARKA.test(sor)) return;
    const k = kivetelek.find((x) => x.file === f && sor.includes(x.contains));
    if (k) {
      k.talalt++;
      return;
    }
    hiba('M3', `${f}:${i + 1}: ${sor.trim().slice(0, 140)}`);
  });
}
for (const k of MARKA ? kivetelek : []) {
  if (!k.reason) hiba('M4', `m3Exceptions: ${k.file} „${k.contains}": indok nélkül`);
  // ⚠ A darabszám rögzített: egy új sor, ami véletlenül ugyanarra a mintára illik, NEM bújhat
  // el egy meglévő kivétel mögött — és egy megszűnt sor elavulttá teszi a kivételt.
  if (k.talalt !== (k.count ?? 1)) hiba('M4', `m3Exceptions: ${k.file} „${k.contains}": ${k.talalt} sor illeszkedik, ${k.count ?? 1} a rögzített`);
}

// ── M9, M10: a preset és a témák (`preset/`, `temak/<id>/`, hosted-tenants M1.3, 5.9) ────────
// A preset (az `alap` téma) és minden téma mag-tulajdonú: a `tenant:init --tema` másolja a bérlőbe.
// M9: márka-literál egy témában — ugyanaz a lista, mint az M3-é, KIVÉTEL NÉLKÜL (a téma új bérlőnek
// készül; egy márka-tartalék ott semmit nem olvas; a minta-tartalom sem viheti a referencia-bérlő
// nevét). M10: a téma hordozza a bérlő minden layout-belépőjét (`tenantEntryPoints` a `src/tenant/layout/`
// alatt) — különben a friss bérlő nem fordul.
const TEMA_GYOKEREK = ['preset', ...(existsSync(join(ROOT, 'temak')) ? readdirSync(join(ROOT, 'temak')).filter((n) => statSync(join(ROOT, 'temak', n)).isDirectory()).map((n) => `temak/${n}`) : [])];
for (const gy of TEMA_GYOKEREK) {
  const temaFajlok = [...bejar(join(ROOT, gy))];
  for (const f of temaFajlok.filter((x) => !/\.(png|ico|jpg|jpeg|webp|svg|woff2?)$/.test(x))) {
    readFileSync(join(ROOT, f), 'utf8').split('\n').forEach((sor, i) => {
      if (MARKA?.test(sor)) hiba('M9', `${f}:${i + 1}: ${sor.trim().slice(0, 140)}`);
    });
  }
  for (const b of ownership.tenantEntryPoints.filter((x) => x.startsWith('src/tenant/layout/'))) {
    const p = `${gy}/layout/` + b.slice('src/tenant/layout/'.length);
    if (!temaFajlok.includes(p)) hiba('M10', `${p}: a(z) ${gy} nem hordozza a(z) ${b} belépőt`);
  }
}

// ── M11: minden bérlő-belépőnek van sablonja ─────────────────────────────────────────────
// A mag egy belépőn át importál; a friss bérlő (`tenant:init`, a kiemelés) a belépőt a
// `berlo-sablon/`-ból kapja, a layoutét a presetből (M10). Mérve 2026-10-04: a `hosztok.ts`
// belépő sablon nélkül került be, és a kiemelt studio-core buildje ezen állt meg.
for (const b of ownership.tenantEntryPoints.filter((x) => !x.startsWith('src/tenant/layout/'))) {
  if (!existsSync(join(ROOT, 'berlo-sablon', `${b}.sablon`))) hiba('M11', `${b}: a belépőnek nincs sablonja (berlo-sablon/${b}.sablon)`);
}

// ── M12, M13: a mag NEM-kód fájlai (`coreOther`: scriptek, e2e, fixtúrák, konfiguráció) ──────
// `hosted-tenants` 2.2 (a `studio-packaging` K1/K2-je). Ezek is a studio-core-ba mennek, de az M1–M3
// csak a `mag` KÓDJÁT méri. Mérve 2026-10-04: 80 márka-sor 41 fájlban, 2 tiltott import.
// M12: márka-literál — a bázis (`scripts/marka-alap.json`) fájlonkénti darabszáma CSAK FOGYHAT:
//   több sor = új szivárgás (piros); kevesebb = a bázist szűkíteni kell (`--marka-alap`), különben a
//   javítás nyoma eltűnne. M13: `coreOther`-kód olyan `src/` fájlt importál, ami se nem mag, se nem
//   belépő, se nem generált — a studio-core-ban ez a fájl nem létezik.
// A `package.json` NEM tárgya az M12-nek: a kiemelés szűrve, bérlőnként újraírja (a `name` a bérlőé), így
// a bázisa a bérlőtől függne — és a bázis maga mag-fájl, ami a `check:upstream` U1 szerint bájtra egyezik.
const MARKA_ALAP = join(ROOT, 'scripts', 'marka-alap.json');
const markaAlap = existsSync(MARKA_ALAP) ? JSON.parse(readFileSync(MARKA_ALAP, 'utf8')) : { fajlok: {} };
const BINARIS = /\.(png|ico|jpg|jpeg|webp|gif|woff2?|ttf|otf|mp4|webm|mp3|wav|pdf|zip)$/;
const egyebFajlok = fa.filter(
  (f) => egyebMinta.some((x) => x.re.test(f)) && !kizarMinta.some((x) => x.re.test(f)) && !f.startsWith('preset/') && !f.startsWith('temak/') && !BINARIS.test(f) && !GENERALT.has(f) && f !== 'package.json' && existsSync(join(ROOT, f)),
);
// A lockfile's integrity line is a random base64 hash: a brand match there is chance, not a name.
const INTEGRITY_LINE = /^\s*"integrity": "sha(256|384|512)-[A-Za-z0-9+/=]+",?$/;
const markaSor = (sor) => MARKA.test(sor) && !INTEGRITY_LINE.test(sor);
const markaDb = {};
for (const f of MARKA ? egyebFajlok : []) {
  const db = readFileSync(join(ROOT, f), 'utf8').split('\n').filter(markaSor).length;
  if (db) markaDb[f] = db;
}
if (process.argv.includes('--marka-alap')) {
  // Narrowing needs the brand list: without it every count would read 0 and the whole baseline would be dropped.
  if (!MARKA) {
    console.error(`${TAG} ERROR --marka-alap needs the source repo and its brand file (${BRAND.message ?? 'not the source repo'})`);
    process.exit(1);
  }
  const uj = {};
  for (const [f, v] of Object.entries(markaAlap.fajlok)) {
    const most = markaDb[f] ?? 0;
    if (most > 0) uj[f] = { ...v, db: Math.min(v.db, most) };
  }
  writeFileSync(MARKA_ALAP, `${JSON.stringify({ ...markaAlap, fajlok: uj }, null, 2)}\n`);
  console.log(`${TAG} INFO márka-bázis szűkítve: ${Object.keys(markaAlap.fajlok).length} → ${Object.keys(uj).length} fájl (hozzá nem ad)`);
  process.exit(0);
}
for (const [f, db] of MARKA ? Object.entries(markaDb) : []) {
  const alap = markaAlap.fajlok[f]?.db ?? 0;
  if (db > alap) {
    readFileSync(join(ROOT, f), 'utf8').split('\n').forEach((sor, i) => {
      if (markaSor(sor)) hiba('M12', `${f}:${i + 1}: ${sor.trim().slice(0, 140)} (a bázis ${alap} sort enged, most ${db})`);
    });
  }
}
for (const [f, v] of MARKA ? Object.entries(markaAlap.fajlok) : []) {
  if (!v.indok) hiba('M4', `marka-alap: ${f}: indok nélkül`);
  if ((markaDb[f] ?? 0) < v.db) hiba('M12', `${f}: a bázis ${v.db} sort ír, most ${markaDb[f] ?? 0} — szűkíts: node scripts/check-mag.mjs --marka-alap`);
}
const M13_KIVETEL = new Map(ownership.m13Exceptions?.map((k) => [k.file, k.reason]) ?? []);
for (const f of egyebFajlok.filter((x) => KODFAJL.test(x) && !M13_KIVETEL.has(x))) {
  const kod = kommentNelkul(readFileSync(join(ROOT, f), 'utf8'));
  for (const m of kod.matchAll(IMPORT)) {
    const cel = feloldas(f, m[2]);
    if (cel === null || !cel.startsWith('src/') || magFajlok.has(cel) || BELEPOK.has(cel) || GENERALT.has(cel)) continue;
    if (!existsSync(join(ROOT, cel))) continue;
    hiba('M13', `${f} → ${cel} (se nem mag, se nem belépő — a studio-core-ban nincs ilyen fájl)`);
  }
}
for (const [f, indok] of M13_KIVETEL) if (!indok) hiba('M4', `m13Exceptions: ${f}: indok nélkül`);

// ── M14: a mag bármely kódja a repó NEM-kiadott részét importálja (`services/`, `docs/` …) ───────────
// Az M1/M13 csak a `src/` célokat méri. Mérve 2026-10-28: egy e2e-segéd a konzol (`services/ops-console`) modulját
// importálta, a fa zöld volt, és csak a kiemelt studio-core `tsc`-je bukott el (a kiadás K2 lépése).
const kiadott = new Set([...magFajlok, ...egyebFajlok]);
for (const f of [...kiadott].filter((x) => KODFAJL.test(x))) {
  const kod = kommentNelkul(readFileSync(join(ROOT, f), 'utf8'));
  for (const m of kod.matchAll(IMPORT)) {
    const cel = feloldas(f, m[2]);
    if (cel === null || cel.startsWith('src/') || cel.startsWith('..') || kiadott.has(cel) || GENERALT.has(cel)) continue;
    // a bérlő-tulajdonú fájlt (`messages/tenant/*` …) a kiemelés a sablonból rendereli, tehát ott lesz
    if (berloMinta.some((x) => x.re.test(cel)) || !existsSync(join(ROOT, cel))) continue;
    hiba('M14', `${f} → ${cel} (a studio-core nem viszi — a kiemelésben ez az import törik)`);
  }
}

// ── M15: tenant code reaches the core through the tenant API (`tenant-extension-points`, task 3.4, D3) ──
// Tenant code: the code files of the `berlo` list, PLUS the themes (`preset/`, `temak/<id>/`) projected into the
// tenant (`layout/` → `src/tenant/layout/`, `tenant/` → `src/tenant/`) — a theme becomes tenant code, so the same
// rule applies. Allowed targets: the tenant API (`tenantApi.surface`, v0.14 also the `src/lib/berlo-api/**` compatibility path), the contract modules (`tenantApi.contract`:
// the entry points load them from Node by relative path), and anything that is not core (the tenant's own files,
// packages).
// ⚠ The LAYOUT (`tenantApi.layout`) is a COPY of the preset/theme: it renders the core's block model, and existing
// tenants' layouts (merge=ours) import deeply — so a deep import there is a WARNING, not an error (otherwise every
// existing tenant's `check:mag` would turn red on its next core merge). The core's INTERNAL machinery
// (`tenantApi.internal`: Studio, store) is an error from there too: tenant code must never reach it.
const API = ownership.tenantApi;
const VERBOSE = process.argv.includes('--verbose');
const m15Figy = new Map(); // root → { importok, fajlok:Set, modulok:Set }
if (API) {
  const feluletRe = (API.surface ?? []).map(globRe);
  const szerzodes = new Set(API.contract ?? []);
  const belsoRe = (API.internal ?? []).map(globRe);
  const layoutRe = globRe(API.layout ?? 'src/tenant/layout/**');
  for (const sz of szerzodes) if (!magFajlok.has(sz)) hiba('M4', `tenantApi.contract ${sz}: not a core file (stale list)`);
  for (const g of API.surface ?? []) if (![...magFajlok].some((f) => globRe(g).test(f))) hiba('M4', `tenantApi.surface ${g}: matches no core file`);
  // The public theme API and the frozen legacy list (`public-theme-api` D1, D3): explicit core paths, disjoint, and
  // neither a contract, surface nor internal module (one meaning per module).
  const themeApi = new Set(API.themeApi ?? []);
  const layoutLegacy = new Set(API.layoutLegacy ?? []);
  for (const [name, list] of [['themeApi', themeApi], ['layoutLegacy', layoutLegacy]]) {
    for (const p of list) {
      if (!magFajlok.has(p)) hiba('M4', `tenantApi.${name} ${p}: not a core file (stale list)`);
      if (name === 'layoutLegacy' && themeApi.has(p)) hiba('M4', `tenantApi.layoutLegacy ${p}: also in themeApi (a module is promised or tolerated, not both)`);
      if (szerzodes.has(p) || feluletRe.some((re) => re.test(p)) || belsoRe.some((re) => re.test(p))) {
        hiba('M4', `tenantApi.${name} ${p}: already a contract, surface or internal module (one meaning per module)`);
      }
    }
  }
  for (const [name, list] of [['themeApi', API.themeApi ?? []], ['layoutLegacy', API.layoutLegacy ?? []]]) {
    for (const p of new Set(list.filter((x, i) => list.indexOf(x) !== i))) hiba('M4', `tenantApi.${name} ${p}: listed twice`);
  }
  const legacyUsed = new Set();
  /** [{ forras, cel, gyoker }] — the source on disk, the target its place in the tenant (relative imports resolve from there). */
  const vizsgalt = fa
    .filter((f) => KODFAJL.test(f) && berloMinta.some((x) => x.re.test(f)) && existsSync(join(ROOT, f)))
    .map((f) => ({ forras: f, cel: f, gyoker: 'bérlő' }));
  for (const gy of TEMA_GYOKEREK) {
    for (const f of bejar(join(ROOT, gy))) {
      if (!KODFAJL.test(f)) continue;
      const belul = f.slice(gy.length + 1);
      const cel = belul.startsWith('layout/') ? `src/tenant/${belul}` : belul.startsWith('tenant/') ? `src/tenant/${belul.slice('tenant/'.length)}` : null;
      if (cel) vizsgalt.push({ forras: f, cel, gyoker: gy });
    }
  }
  // M18: the v0.14 compatibility path of the tenant API, before M15 lets the surface through. The old homes count as
  // tenant code here too, so an unmigrated gate (`scripts/berlo/kapuk/`) is reported as well.
  const namesTable = join(ROOT, 'scripts', 'berlo', 'english-names.json');
  const oldHomes = existsSync(namesTable)
    ? JSON.parse(readFileSync(namesTable, 'utf8')).paths.map((p) => p.old).filter((o) => !o.startsWith('src/lib/') && !o.startsWith('src/tenant/') && !o.includes('.'))
    : [];
  const m18Files = [
    ...vizsgalt,
    ...fa.filter((f) => KODFAJL.test(f) && oldHomes.some((o) => f.startsWith(`${o}/`)) && existsSync(join(ROOT, f))).map((f) => ({ forras: f, cel: f })),
  ];
  const M18_SPEC = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\bnew\s+URL\s*\(\s*)(['"])([^'"\n]+)\1/g;
  for (const { forras, cel } of m18Files) {
    const kod = kommentNelkul(readFileSync(join(ROOT, forras), 'utf8'));
    for (const m of kod.matchAll(M18_SPEC)) {
      const c = feloldas(cel, m[2]);
      if (c !== null && (c === 'src/lib/berlo-api' || c.startsWith('src/lib/berlo-api/'))) {
        console.warn(`${TAG} WARN M18 ${forras} → ${m[2]} (the v0.14 compatibility path of the tenant API, removed in v0.15: run npm run tenant:migrate-names)`);
      }
    }
  }
  for (const { forras, cel, gyoker } of vizsgalt) {
    const kod = kommentNelkul(readFileSync(join(ROOT, forras), 'utf8'));
    for (const m of kod.matchAll(IMPORT)) {
      const c = feloldas(cel, m[2]);
      if (c === null || !magFajlok.has(c) || szerzodes.has(c) || feluletRe.some((re) => re.test(c))) continue;
      const belso = belsoRe.some((re) => re.test(c));
      if (layoutRe.test(cel) && !belso) {
        if (themeApi.has(c)) continue;
        if (layoutLegacy.has(c)) {
          legacyUsed.add(c);
          continue;
        }
        // Unlisted: an error in a theme the core ships, a counted warning in a tenant's own layout (`public-theme-api` D2).
        if (gyoker !== 'bérlő') {
          hiba('M15', `${forras} → ${c} (a shipped theme imports the core through the tenant API or the theme API only: add the module to tenantApi.themeApi (a reviewed, promised addition) or stop importing it)`);
          continue;
        }
        const sor = m15Figy.get(gyoker) ?? { importok: 0, fajlok: new Set(), modulok: new Set() };
        sor.importok++;
        sor.fajlok.add(forras);
        sor.modulok.add(c);
        m15Figy.set(gyoker, sor);
        if (VERBOSE) console.warn(`${TAG} WARN M15 ${forras} → ${c} (layout: a deep core import; stable through the tenant API)`);
        continue;
      }
      hiba('M15', `${forras} → ${c} (tenant code imports the core only through the tenant API: src/lib/tenant-api${belso ? '; the core internals are forbidden from tenant code' : ''})`);
    }
  }
  for (const [gy, v] of m15Figy) {
    const eleje = [...v.modulok].slice(0, 5).join(', ');
    console.warn(`${TAG} WARN M15 ${gy}: the layout makes ${v.importok} deep core imports outside the theme API (${v.fajlok.size} files, ${v.modulok.size} modules: ${eleje}${v.modulok.size > 5 ? ', …' : ''}); per line: --verbose`);
  }
  for (const p of layoutLegacy) if (!legacyUsed.has(p)) console.warn(`${TAG} WARN M15 layoutLegacy ${p}: no layout imports it any more — remove it`);
}

// ── M17: the generated theme API page matches the manifest (`public-theme-api` D4) ───────────────────────
if (existsSync(join(ROOT, THEME_API_PAGE)) && readFileSync(join(ROOT, THEME_API_PAGE), 'utf8').replace(/\r\n/g, '\n') !== themeApiPage(ROOT)) {
  hiba('M17', `${THEME_API_PAGE} is stale (regenerate: node scripts/theme-api-doc.mjs --write)`);
}

// ── M16: the release's own patterns over the core files (`studio-open-licence` D5) ─────────────────────────
// The files `kiemel.mjs` step 1 takes (`core` + `coreOther`, without `coreExceptions`, the generated files and
// `package.json`), text only. `release-lib.mjs` does not ship: `m16Hits` imports it by a computed path, and only in
// the source repo with the brand file's switch on. A hit names the path, the line and the category, never the text.
const m16Files = fa.filter(
  (f) => (magMinta.some((x) => x.re.test(f)) || egyebMinta.some((x) => x.re.test(f))) && !kizarMinta.some((x) => x.re.test(f)) && !GENERALT.has(f) && f !== 'package.json' && !BINARIS.test(f) && existsSync(join(ROOT, f)),
);
const M16 = await m16Hits(ROOT, m16Files);
if (M16.mode === 'error' && BRAND.mode !== 'error') hiba('BRAND', M16.message);
if (M16.mode === 'off') console.log(`${TAG} NOTE M16 is off (no "m16": true in scripts/studio-core/brand.json)`);
for (const h of M16.hits) hiba('M16', `${h.path}:${h.line} ${h.category} (reword the line: no id, no quoted dictation, no brand-file entry in a core file)`);

// selfhost-update-path D3: a site's edits to core files, as warnings that never change this check's verdict. Called
// here, not as its own link of the `check` chain, so the release adds no edit to the person's `check` line.
// Loaded by path and skipped when absent: a warning must never break this gate (a minimal tree, a partial copy).
try {
  const { report } = await import(new URL('./check-core-edits.mjs', import.meta.url).href);
  for (const sor of await report(ROOT)) console.warn(sor);
} catch {
  /* no core-edit warning in this tree */
}

if (hibak > 0) {
  console.error(`${TAG} ${hibak} hiba — ${magFajlok.size} mag-fájl`);
  process.exit(1);
}
console.log(`${TAG} INFO a mag határa tart: ${magFajlok.size} mag-fájl, ${kivetelek.reduce((n, k) => n + (k.db ?? 1), 0)} sor ${kivetelek.length} indokolt M3-kivételben`);
