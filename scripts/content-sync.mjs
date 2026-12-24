/**
 * A TÜKÖR FRISSÍTÉSE ÉS A SZINKRON-MANIFEST — `content-store-activation` 4.3.
 *
 * A 0.3 tulajdonosi döntés (2026-09-24): a kód-repó `content/`-je MEGMARAD olvasható
 * másolatnak. Ez a szkript tartja karban, és írja a manifestet, amire a
 * `check:content-mirror` kapu támaszkodik.
 *
 * ## ⚠ MIÉRT KELL EHHEZ ESZKÖZ, ÉS MIÉRT NEM ELÉG A FEGYELEM
 *
 * A referencián MÉRVE, hogy a másolat-ág elsodródik: a referencia-oldal kód-repója 126 fájlt
 * követ a `content/` alatt, a referencia-tár 156-ot, és a két `nav.hu.json`
 * KÜLÖNBÖZIK. Ez nem hanyagság — szerkezeti: a Studio a TÁRBA ír, a repóbeli
 * másolatot pedig semmi nem mozdítja vele együtt.
 *
 *   használat:  node scripts/content-sync.mjs [--check]
 *               npm run content:sync
 *
 * A tár helye: `STUDIO_CONTENT_STORE_PATH`, alapértelmezésben `../site-content`.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TAG = '[content:sync]';
const MANIFEST = join(ROOT, 'src', 'data', 'content-sync.generated.json');

export const STORE_PATH = () =>
  process.env.STUDIO_CONTENT_STORE_PATH ?? join(ROOT, '..', 'site-content');

/**
 * The content root of a store clone: `<clone>/content`. The one join the sync, `check:content-mirror`'s second layer
 * and `check:locale-content` read a clone through, so the three cannot drift (site-second-language-guided D5).
 */
export const storeContentRoot = (storePath) => join(storePath, 'content');

/**
 * A tükrözött fa: a tár `content/`-je.
 *
 * ⚠⚠ A CIKKEK 2026-09-25 ÓTA IDE TARTOZNAK — és ez nem bővítés, hanem egy INDOKLÁS
 * LEJÁRATA. A `content-store-activation` azért hagyta ki őket, mert LEMEZES fogyasztójuk
 * volt (`src/lib/articles.ts` `readFileSync`-kel olvasott). A `studio-native-articles`
 * 2.4-ben ez a fogyasztó megszűnt: a cikk-lap, a sitemap és az `llms.txt` a
 * tár-szerződésen olvas. Az indok tehát nem „is igaz még", hanem NEM LÉTEZIK.
 *
 * ⚠ A kettőt EGYÜTT kellett mozdítani a manifesttel: ha a lista bővül, de a manifest nem
 * frissül, a kapu FÖLÖS fájlokat jelent (hamis piros); ha a manifest frissül, de a lista
 * nem, a cikkek tükrözetlenül állnának, és a `check:content-mirror` zöldet adna egy
 * ELLENŐRIZETLEN fára (hamis zöld).
 */
// ⚠ 2026-09-30 (`sarokkartya` 3.1): a sarokkártya-dokumentumok és az oldal-alapértelmezés is
// KISZOLGÁLT tartalom — a lap-renderelő olvassa őket, tehát a tükörbe tartoznak (a lokális build a
// tükörből olvas).
export const MIRRORED = ['pages', 'articles', 'nav.hu.json', 'nav.en.json', 'sarokkartyak', 'sarokkartya.json', 'oldal.json'];

/**
 * ⚠ A DRAFT NEM HAGYJA EL A TÁRAT (`page-draft-layer` D9). A `pages-draft/` a mentett, NEM
 * közzétett változat: a tükörbe kerülve a build bemenete lenne. A `MIRRORED` `pages/`-re
 * illeszt (perjellel), tehát a `pages-draft/` ma sem tükröződne — ez a lista KIMONDJA, és a
 * `check:content-mirror` a tükörben álló draftra név szerint pirosra vált.
 */
/**
 * ⚠ AZ ARCHÍVUM SEM (`studio-destructive-ops` D5). A `pages-archive/` az ARCHIVÁLT lap: a tárban
 * él tovább, a tükörben nem — a repóbeli tükör a KISZOLGÁLT tartalomé. Tükrözve a `check:*`
 * kapuk és a build bemenete lenne, és egy archivált lap visszakerülhetne a leltárakba.
 *
 * ⚠ ÉS AZÉRT VAN ITT KIMONDVA, ÁMBÁR AZ ALLOWLIST ELEVE KIZÁRJA: az `alatt()` PERJELLEL
 * illeszt, tehát a `pages-archive/x.json` ma sem esik a `pages` alá. Ez a sor a JÖVŐBELI
 * prefix-illesztés ellen áll — egy `startsWith(m)` alakra egyszerűsített `alatt()` némán
 * behúzná az archívumot, és a kapu zöld maradna rá.
 */
// ⚠ A CIKK draftja és archívuma ugyanígy (`article-lifecycle` D3): a tükör a KISZOLGÁLT tartalomé.
export const NEVER_MIRRORED = ['pages-draft', 'pages-archive', 'articles-draft', 'articles-archive'];

export const sha = (p) => createHash('sha256').update(readFileSync(p, 'utf8').replace(/\r\n/g, '\n')).digest('hex');

/** Minden `.json` a megadott gyökér alatt, POSIX-relatív úttal, rendezve. */
export function walkJson(root) {
  const out = [];
  const visit = (dir) => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, e.name);
      if (e.isDirectory()) visit(full);
      else if (e.isFile() && e.name.endsWith('.json'))
        out.push(relative(root, full).split(sep).join(posix.sep));
    }
  };
  visit(root);
  return out.sort();
}

/**
 * EGY ÚT TÜKRÖZENDŐ-E — ⚠ KÜLÖN exportált PREDIKÁTUM, nem a `mirroredFiles`-ba zárt lambda.
 *
 * MÉRVE 2026-09-27: a `check:content-mirror` szűrő-ága (1d) ELŐSZÖR a saját, beleírt másolatával
 * illesztett, és két mutáció (az `alatt()` prefix-illesztésre egyszerűsítése, a `pages-archive`
 * kivétele a `NEVER_MIRRORED`-ből) ZÖLDEN átment: a kapu a MAGA szűrőjét mérte, nem ezt. Amíg a
 * predikátum nem külön nevet kapott, a kapu-ág „a szűrő helyes"-t állított anélkül, hogy a
 * szűrőhöz hozzáért volna.
 */
export function tukrozendo(p) {
  const alatt = (q, m) => q === m || q.startsWith(`${m}/`);
  return MIRRORED.some((m) => alatt(p, m)) && !NEVER_MIRRORED.some((m) => alatt(p, m));
}

/** A tükrözött halmaz egy tartalom-gyökér alatt. */
export function mirroredFiles(contentRoot) {
  return walkJson(contentRoot).filter(tukrozendo);
}

/**
 * The served set of one content root, copied byte for byte into another (site-second-language-guided D5): the files
 * `mirroredFiles` lists, so `MIRRORED` by the `tukrozendo` predicate and never `NEVER_MIRRORED`. Nothing else of a
 * store clone travels with it: no `editors.json`, no `audit/`, no draft or archive folder. The hosted rollout hands
 * this reduced copy to a gate run that may leave the machine. Returns the copied paths, relative and sorted.
 */
export function copyServedSet(fromContentRoot, toContentRoot) {
  const files = mirroredFiles(fromContentRoot);
  for (const rel of files) {
    const to = join(toContentRoot, rel);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(fromContentRoot, rel), to);
  }
  return files;
}

/**
 * A tükör ELAVULT fájljai: a repóban megvannak, a tárban már nincsenek (archivált, átnevezett lap).
 *
 * ⚠ Éjszakai E2E, 2026-09-27: a Studio archivált egy lapot a tárban, a `check:content-mirror`
 * pirosra vált, és a saját javítását („`npm run content:sync`") ajánlotta — de a szinkron csak
 * MÁSOLT, törölni nem tudott, tehát a kapu a tanácsa után is piros maradt. Körbe vitt.
 * Tiszta függvény: a két út-halmaz különbsége, a tükrözési szűrőn belül.
 */
export function elavultTukor(tarFajlok, repoFajlok) {
  const tar = new Set(tarFajlok);
  return repoFajlok.filter((rel) => tukrozendo(rel) && !tar.has(rel));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const store = STORE_PATH();
  const storeContent = storeContentRoot(store);
  if (!existsSync(storeContent)) {
    console.error(`${TAG} ERROR nincs tár-klón itt: ${storeContent}`);
    console.error(`${TAG}       klónozd, vagy add meg: STUDIO_CONTENT_STORE_PATH=<út>`);
    process.exit(1);
  }

  const repoContent = join(ROOT, 'content');
  let copied = 0;
  for (const rel of mirroredFiles(storeContent)) {
    const src = join(storeContent, rel);
    const dst = join(repoContent, rel);
    if (!existsSync(dst) || sha(src) !== sha(dst)) {
      mkdirSync(dirname(dst), { recursive: true });
      copyFileSync(src, dst);
      copied += 1;
      console.log(`${TAG} INFO frissítve: ${rel}`);
    }
  }

  // A tárból KIKERÜLT fájlok a tükörből is kikerülnek — egyenként, NÉVVEL naplózva.
  let removed = 0;
  for (const rel of elavultTukor(mirroredFiles(storeContent), mirroredFiles(repoContent))) {
    rmSync(join(repoContent, rel));
    removed += 1;
    console.log(`${TAG} INFO törölve (a tárban már nincs): ${rel}`);
  }

  // ⚠ A manifest NEM a `content/` alá megy: az a fa TÜKRÖZŐDIK a tárba, tehát egy
  // ottani manifest a TARTALOM része lenne, és önmagát hitelesítené.
  const entries = Object.fromEntries(
    mirroredFiles(repoContent).map((rel) => [rel, sha(join(repoContent, rel))]),
  );
  const head = (() => {
    try {
      return readFileSync(join(store, '.git', 'refs', 'heads', 'main'), 'utf8').trim();
    } catch {
      return null;
    }
  })();
  writeFileSync(
    MANIFEST,
    `${JSON.stringify(
      {
        note: 'Generated by scripts/content-sync.mjs — do not edit by hand.',
        storeHead: head,
        syncedAt: new Date().toISOString(),
        files: entries,
      },
      null,
      2,
    )}\n`,
  );
  console.log(`${TAG} INFO ${copied} fájl frissítve, ${removed} törölve, ${Object.keys(entries).length} a manifestben`);
}
