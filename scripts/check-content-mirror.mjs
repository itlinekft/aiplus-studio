/**
 * KAPU — A REPÓBELI `content/` MINT TÜKÖR.
 *
 * A 0.3 tulajdonosi döntés (2026-09-24): a kód-repó `content/`-je MEGMARAD olvasható
 * másolatnak. ⚠ Ez az ág az, amelyikről MÉRVE tudjuk, hogy elsodródik — a
 * referencia-oldal kód-repója 126 fájlt követ a `content/` alatt, a referencia-tár 156-ot, és a
 * két `nav.hu.json` KÜLÖNBÖZIK (`nyitott-dontesek.md` 14.). A döntés tehát csak ezzel a
 * kapuval együtt teljes: másolat GARANCIA NÉLKÜL azt jelentené, hogy a `check:blocks`
 * és a `check:nav` egy HALOTT FÁT minősít zöldnek.
 *
 * ## KÉT RÉTEG, mert két különböző elsodródás van
 *
 *   1. **HELYI SZERKESZTÉS** — valaki kézzel átír egy dokumentumot a repóban. Ezt a
 *      manifest fogja el, és MINDIG mérhető, hálózat és klón nélkül.
 *   2. **STUDIO-ÍRÁS** — a Studio a TÁRBA ír, a repóbeli másolatot semmi nem mozdítja
 *      vele. Ezt csak a tárral összevetve lehet látni, tehát KLÓN kell hozzá.
 *
 * ## ⚠⚠ A 2. RÉTEG HIÁNYA FIGYELMEZTET, NEM HALLGAT
 *
 * Ha nincs elérhető klón, a kapu NEM megy át némán: kimondja, hogy a tükör
 * ELLENŐRIZETLEN. Egy kapu, ami a mérés hiányát zöldnek mutatja, rosszabb, mint ha
 * nem lenne — mert azt állítja, hogy megnézte.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { MIRRORED, NEVER_MIRRORED, STORE_PATH, elavultTukor, mirroredFiles, sha, storeContentRoot, tukrozendo, walkJson } from './content-sync.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TAG = '[check:content-mirror]';
const info = (m) => console.log(`${TAG} INFO ${m}`);
const warn = (m) => console.warn(`${TAG} WARN ${m}`);
const error = (m) => console.error(`${TAG} ERROR ${m}`);

const MANIFEST = join(ROOT, 'src', 'data', 'content-sync.generated.json');
const repoContent = join(ROOT, 'content');

let failed = false;

/* ── 1. RÉTEG — a repóbeli másolat a manifesthez képest ────────────────────── */
if (!existsSync(MANIFEST)) {
  error(`nincs szinkron-manifest (${'src/data/content-sync.generated.json'}). Futtasd: npm run content:sync`);
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
const onDisk = mirroredFiles(repoContent);

const missing = Object.keys(manifest.files).filter((f) => !onDisk.includes(f));
const extra = onDisk.filter((f) => !(f in manifest.files));
const changed = onDisk.filter(
  (f) => f in manifest.files && sha(join(repoContent, f)) !== manifest.files[f],
);

if (missing.length || extra.length || changed.length) {
  if (missing.length) error(`${missing.length} fájl HIÁNYZIK a repóból: ${missing.join(', ')}`);
  if (extra.length) error(`${extra.length} FÖLÖS fájl a repóban: ${extra.join(', ')}`);
  if (changed.length) error(`${changed.length} fájl MEGVÁLTOZOTT a szinkron óta: ${changed.join(', ')}`);
  error('A tükör kézzel lett módosítva. A tartalom forrása a TÁR — ott szerkeszd, majd:');
  error('  npm run content:sync   (és commitold a manifestet is)');
  failed = true;
} else {
  info(`${onDisk.length} tükrözött fájl egyezik a manifesttel (tár-fej: ${manifest.storeHead?.slice(0, 7) ?? '?'})`);
}

/* ── 1b. A DRAFT NEM LEHET A TÜKÖRBEN — `page-draft-layer` 1.4, D9 ─────────────────────── */
// ⚠ A tükör fáját NYERSEN járjuk be, nem a `mirroredFiles`-szal: az épp kiszűrné a draftot,
// és a kapu azt mérné, amit a szűrő enged — a tükörbe bármi más úton került draftot soha.
// ⚠ Saját literál, NEM a `content-sync` `NEVER_MIRRORED`-je: a kapu ne ossza a listát azzal, amit mér.
const draftTukorben = walkJson(repoContent).filter((f) => f.startsWith('pages-draft/') || f.startsWith('articles-draft/'));
if (draftTukorben.length > 0) {
  error(`DRAFT A TÜKÖRBEN — ${draftTukorben.length} fájl: ${draftTukorben.join(', ')}. A draft nem hagyhatja el a tárat: a build bemenete lenne.`);
  failed = true;
} else {
  info('draft a tükörben: nincs');
}

/* ── 1c. AZ ARCHÍVUM SEM LEHET A TÜKÖRBEN — `studio-destructive-ops` D5 ────────────────── */
// ⚠ Ugyanaz az érv, mint a draftnál, és ugyanígy NYERSEN járjuk be a fát.
const archivTukorben = walkJson(repoContent).filter((f) => f.startsWith('pages-archive/') || f.startsWith('articles-archive/'));
if (archivTukorben.length > 0) {
  error(
    `ARCHÍVUM A TÜKÖRBEN — ${archivTukorben.length} fájl: ${archivTukorben.join(', ')}. ` +
      'Az archivált lap a tárban él tovább, a tükörben nem: a tükör a KISZOLGÁLT tartalomé.',
  );
  failed = true;
} else {
  info('archívum a tükörben: nincs');
}

/* ── 1d. A KIZÁRÁS SZERKEZETI, NEM VÉLETLEN — a szűrő MÉRVE hagyja ki a két előtagot ───── */
//
// ⚠⚠ EZ A KAPU EGYETLEN ÁGA, AMI NEM A FÁT MÉRI, HANEM A SZŰRŐT. Az 1b és az 1c csak akkor
// szólal meg, ha a tükörben TÉNYLEGESEN áll ilyen fájl — egy üres fán mindkettő zöld, és attól
// még lehet, hogy a szűrő behúzná őket. A valódi kockázat pedig épp ez: az `alatt()` ma
// perjellel illeszt; egy `startsWith(m)`-re egyszerűsített változat NÉMÁN behúzná a
// `pages-archive/`-ot és a `pages-draft/`-ot is, mert mindkettő a `pages` szóval kezdődik.
//
// Ezért a szűrőt PRÓBA-ÚTLISTÁN mérjük, a lemez nélkül — és A VALÓDI PREDIKÁTUMMAL.
//
// ⚠⚠ MÉRVE 2026-09-27: az ág ELSŐ változata a szűrőt IDE ÍRTA BE újra, és két mutáció (az
// `alatt()` prefix-illesztésre egyszerűsítése, a `pages-archive` kivétele a `NEVER_MIRRORED`-ből)
// ZÖLDEN ÁTMENT — a kapu a saját másolatát mérte, nem a szűrőt. Ezért hívja most a
// `tukrozendo()`-t: az újraírt szűrőt mérő kapu-ág rosszabb a hiányzónál, mert azt a látszatot
// kelti, hogy a kizárás mérve van.
{
  // ⚠ A cikk draftja és archívuma is (`article-lifecycle` D3) — az `articles` szóval kezdődnek.
  const proba = [
    'pages/a.hu.json',
    'pages-draft/a.hu.json',
    'pages-archive/a.hu.json',
    'nav.hu.json',
    'articles/x.json',
    'articles-draft/x.json',
    'articles-archive/x.json',
  ];
  const atmegy = proba.filter(tukrozendo);
  const vart = ['pages/a.hu.json', 'nav.hu.json', 'articles/x.json'];
  if (atmegy.join('|') !== vart.join('|')) {
    error(`A TÜKRÖZÉSI SZŰRŐ nem a várt halmazt engedi át: [${atmegy.join(', ')}], várt: [${vart.join(', ')}]`);
    error('A draft és az archívum kizárása SZERKEZETI kikötés (D9, D5) — nem a fa véletlenén áll.');
    failed = true;
  } else {
    info('a tükrözési szűrő MÉRVE kizárja a lap és a cikk draftját és archívumát');
  }
}

// ── A SZINKRON TÖRÖLNI IS TUD — éjszakai E2E, 2026-09-27 ─────────────────────
// A kapu „`npm run content:sync`"-et ajánl a repó-csak fájlokra; ha a szinkron csak másol, a
// tanács nem javít semmit, és a szerkesztő körbe jár. Az `elavultTukor()` a VALÓDI függvény.
{
  const tar = ['pages/a.hu.json', 'nav.hu.json'];
  const repo = ['pages/a.hu.json', 'pages/archivalt.hu.json', 'nav.hu.json', 'pages-draft/x.hu.json', 'README.md'];
  const kap = elavultTukor(tar, repo);
  if (kap.join('|') !== 'pages/archivalt.hu.json') {
    error(`A SZINKRON TÖRLÉS-HALMAZA rossz: [${kap.join(', ')}], várt: [pages/archivalt.hu.json]`);
    error('A tárból kikerült lapot a szinkronnak törölnie kell — különben ennek a kapunak a tanácsa hazudik.');
    failed = true;
  } else {
    info('a szinkron MÉRVE törli a tárból kikerült tükör-fájlt, és csak azt');
  }
}

/* ── 2. RÉTEG — a másolat a TÁRHOZ képest ─────────────────────────────────── */
const storeContent = storeContentRoot(STORE_PATH());
if (!existsSync(storeContent)) {
  warn('A TÜKÖR A TÁRHOZ KÉPEST ELLENŐRIZETLEN — nincs elérhető tár-klón.');
  warn(`  vártam itt: ${storeContent}`);
  warn('  klónozd a tartalom-tárat, vagy: STUDIO_CONTENT_STORE_PATH=<út>');
  warn('  ⚠ Ez NEM azt jelenti, hogy a tükör friss — azt jelenti, hogy nem tudjuk.');
  warn('  A Studio a TÁRBA ír; a repóbeli másolatot semmi nem mozdítja vele együtt.');
} else {
  const storeFiles = mirroredFiles(storeContent);
  const onlyStore = storeFiles.filter((f) => !onDisk.includes(f));
  const onlyRepo = onDisk.filter((f) => !storeFiles.includes(f));
  const differ = storeFiles.filter(
    (f) => onDisk.includes(f) && sha(join(storeContent, f)) !== sha(join(repoContent, f)),
  );
  if (onlyStore.length || onlyRepo.length || differ.length) {
    if (onlyStore.length) error(`${onlyStore.length} fájl CSAK a tárban van: ${onlyStore.join(', ')}`);
    if (onlyRepo.length) error(`${onlyRepo.length} fájl CSAK a repóban van: ${onlyRepo.join(', ')}`);
    if (differ.length) error(`${differ.length} fájl TARTALMA eltér: ${differ.join(', ')}`);
    error('A tükör ELSODRÓDOTT a tártól. `git -C <tár> pull`, majd: npm run content:sync');
    failed = true;
  } else {
    info(`a tükör EGYEZIK a tárral — ${storeFiles.length} fájl, hash-szinten`);
  }
}

// ⚠ A cikkek 2026-09-25 óta BENNE vannak: a „lemezes fogyasztójuk van" indok a
// `studio-native-articles` 2.4-gyel megszűnt, nem gyengült. L. `content-sync.mjs`.
info(
  `tükrözött halmaz: ${MIRRORED.join(', ')} (a cikkek is — a lemezes olvasó megszűnt); ` +
    `SOHA NEM tükrözött: ${NEVER_MIRRORED.join(', ')}`,
);
if (failed) process.exit(1);
