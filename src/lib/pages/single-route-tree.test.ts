import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';

import { siteMap } from '../site-map.ts';

// SELFTEST — `menu-and-page-lifecycle` 3.7, [REQ: Single source route tree].
//
// ─────────────────────────────────────────────────────────────────────────────
// ⚠ A TILTÁS TÁRGYA ELTŰNT, A KÖVETELMÉNY NEM
// ─────────────────────────────────────────────────────────────────────────────
// A régi `src/pages/en/` fa 2026-09-24-én fizikailag megszűnt (a teljes Astro-fa
// törölve). Ettől a szabály NEM lett tárgytalan — épp fordítva. A nyelvi változat
// bevezetése (3.5) PONTOSAN az a pont, ahol a kézi duplikálás kísértése visszatér:
// „csak ennek az egy lapnak kell angol változat, csinálok neki egy külön route-ot."
//
// Ez a selftest azt méri, hogy egy lap NYELVENKÉNT UGYANABBÓL a route-fájlból
// oldódik fel, és hogy a nyelvi változat a DOKUMENTUM LÉTEZÉSÉN áll (3.5), nem egy
// külön útvonalon.

const APP = join(process.cwd(), 'src', 'app');
const LOCALES = ['hu', 'en'];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const allFiles = walk(APP).map((f) => relative(APP, f).split(sep).join('/'));
const pageFiles = allFiles.filter((f) => f.endsWith('page.tsx'));

test('3.7 NINCS nyelv-nevű könyvtár a route-fában', () => {
  const localeDirs = allFiles
    .flatMap((f) => f.split('/').slice(0, -1))
    .filter((segment) => LOCALES.includes(segment));

  assert.deepEqual(
    [...new Set(localeDirs)],
    [],
    'nyelv-nevű route-könyvtár jelent meg — ez a kézi nyelvi fa visszatérése',
  );
});

test('3.7 a lap-route-ok a `[locale]` szegmens alatt élnek, EGY példányban', () => {
  const underLocale = pageFiles.filter((f) => f.startsWith('[locale]/'));
  const outside = pageFiles.filter((f) => !f.startsWith('[locale]/'));

  assert.ok(underLocale.length > 0, 'nincs egyetlen lokalizált route sem — a teszt vak');

  // Mérve 2026-09-24: 27 a `[locale]` alatt, 1 kívül (`articles/[slug]`).
  // ⚠ A kívüli route-ok NEM hiba: vannak szándékosan nyelv-független felszínek. A
  // hiba az volna, ha EGY lap kétszer szerepelne — egyszer nyelvenként.
  for (const f of outside) {
    const node = siteMap.find((n) => `${n.path.replace(/^\//, '')}/page.tsx` === f.replace(/^\//, ''));
    // A nyelv-független route-nak a siteMap-ben is annak kell látszania.
    if (node) {
      assert.equal(
        node.localeless ?? node.dynamic ?? false,
        true,
        `a(z) ${f} a [locale] szegmensen KÍVÜL van, de a csomópontja nem nyelv-független`,
      );
    }
  }
});

test('3.7 egyetlen route-fájl sem visz nyelv-jelölést a NEVÉBEN', () => {
  const suspicious = pageFiles.filter((f) =>
    /(^|\/|[.-])(hu|en)([.-]|\/|$)/.test(f.replace('[locale]/', '')),
  );
  assert.deepEqual(suspicious, [], 'nyelv-jelölt route-fájl — a duplikálás másik alakja');
});

test('3.7 a siteMap-ben NINCS nyelvi prefixszel kezdődő csomópont', () => {
  // Az `/en/...` alakú útvonal azt jelentené, hogy a nyelvet a ROUTE hordozza, nem a
  // `[locale]` szegmens — a `urlFor()` dolga a prefix, nem a nyilvántartásé.
  const prefixed = siteMap.filter((n) => LOCALES.some((l) => n.path.startsWith(`/${l}/`) || n.path === `/${l}`));
  assert.deepEqual(prefixed.map((n) => n.path), []);
});

test('3.7 minden lap-útvonal EGYSZER szerepel a siteMap-ben', () => {
  const paths = siteMap.map((n) => n.path);
  const dupes = paths.filter((p, i) => paths.indexOf(p) !== i);
  assert.deepEqual([...new Set(dupes)], [], 'duplikált csomópont-útvonal');
});

test('3.7 a nyelvi változat a DOKUMENTUM létezésén áll, nem külön route-on', () => {
  // Szerkezeti állítás a 3.5 viselkedési tesztje mellé: a lap-életciklus a nyelvi
  // változatot dokumentum-útvonalként kezeli (`documentPath(page, locale)`), és nem
  // hoz létre, nem is ismer route-fájlt. Ha valaki később route-generálást vezetne
  // be ide, ez pirosít.
  const src = readdirSync(join(process.cwd(), 'src/lib/pages'))
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .map((f) => readFileSync(join(process.cwd(), 'src/lib/pages', f), 'utf8'))
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

  assert.ok(!src.includes('page.tsx'), 'a lap-életciklus route-fájlra hivatkozik');
  assert.ok(!src.includes('src/app'), 'a lap-életciklus a route-fába nyúl');
  // Kontroll: a levágás nem ürítette ki a forrást.
  assert.ok(src.includes('documentPath'), 'a komment-levágás túl sokat vitt el');
});
