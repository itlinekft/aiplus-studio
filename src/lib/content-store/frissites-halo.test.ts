import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

// A tár-webhook melletti BIZTONSÁGI HÁLÓ (2026-09-28): a sitemap és az `llms.txt` a webhook
// nélkül is legfeljebb a tár-fej TTL-jéig (10 s) lehet régi (korábban 10 perc). MÉRT eset: a
// `megoldasok/adps` élesítése után a dev sitemapja nélküle ragadt be, miközben az `llms.txt` felvette.
//
// ⚠ A forrást olvassa, nem a modult: a Next a `revalidate`-et STATIKUSAN olvassa, tehát csak
// literál hat — egy importált konstans vagy számított érték csendben semmit sem állítana be.

const GYOKER = join(import.meta.dirname, '..', '..', '..');
// The store head's TTL (`l2-cache.ts`). Measured 2026-11-19: a sitemap built while the site was still
// „épül” kept its literal 600 s, and on Vercel that prerender never refreshed after the go-live, while the routes
// that inherited the head's 10 s did. So the literal is never longer than the head's TTL.
const HALO_MP = 10;

// The sitemap is not ISR any more: Vercel never marked its ISR entry stale. It is rendered per request
// and cached by the CDN for at most the head's TTL; this pins both halves.
test('SITEMAP: force-dynamic, CDN cache at most 10 s', () => {
  const forras = readFileSync(join(GYOKER, 'src/app/sitemap.xml/route.ts'), 'utf8');
  assert.match(forras, /^export const dynamic = 'force-dynamic';$/m, 'SITEMAP-ISR: the sitemap went back to ISR, which Vercel never refreshes');
  assert.doesNotMatch(forras, /^export const revalidate\b/m, 'SITEMAP-ISR: a `revalidate` export makes the route ISR again');
  const m = /SITEMAP_CACHE_CONTROL = 'public, s-maxage=(\d+), stale-while-revalidate=\d+'/.exec(forras);
  assert.ok(m && Number(m[1]) > 0 && Number(m[1]) <= HALO_MP, `SITEMAP-CACHE: s-maxage must be 1..${HALO_MP} s`);
  assert.match(forras, /'Cache-Control': SITEMAP_CACHE_CONTROL/, 'SITEMAP-CACHE: the response does not send the CDN cache header');
});

for (const fajl of ['src/app/llms.txt/route.ts']) {
  test(`HALÓ ${fajl}: literál \`revalidate\`, legfeljebb ${HALO_MP} s`, () => {
    const forras = readFileSync(join(GYOKER, fajl), 'utf8');
    const m = /^export const revalidate = (\d+);$/m.exec(forras);
    assert.ok(m, `HALÓ-HIÁNY ${fajl}: nincs literál \`export const revalidate = <szám>;\` — a webhook-kihagyás után a lap örökre régi maradhat`);
    const mp = Number(m[1]);
    assert.ok(mp > 0 && mp <= HALO_MP, `HALÓ-TÚL-HOSSZÚ ${fajl}: ${mp} s — a felső korlát ${HALO_MP} s (0 = minden kérés generál)`);
  });
}

// A LÁTHATÓSÁG-VÁLTOZÁS A MENÜT IS ÉRINTI (2026-10-04): a fejléc csak publikált tár-lapra mutató
// menüpontot renderel, minden statikus lapon. Az `ai-fejlesztes` élesítése után ezért egyetlen
// menüben sem látszott: a Studio-akció csak a lap saját útját frissítette.
test('MENÜ-FRISSÍTÉS: a Studio láthatóság-változása a teljes layoutot érvényteleníti', () => {
  const forras = readFileSync(join(GYOKER, 'src/app/[locale]/(studio)/studio/actions.ts'), 'utf8');
  const m = /function frissitLapot\([^)]*\)[^{]*\{([\s\S]*?)\n\}/.exec(forras);
  assert.ok(m, 'MENÜ-FRISSÍTÉS-HIÁNY: nincs `frissitLapot` az actions.ts-ben — a teszt nem mérne semmit');
  const tagsag = /if \(tagsag\) \{([\s\S]*?)\n  \}/.exec(m[1]);
  assert.ok(tagsag, 'MENÜ-FRISSÍTÉS-HIÁNY: a `frissitLapot`-ban nincs `if (tagsag) { … }` ág');
  assert.match(
    tagsag[1],
    /revalidatePath\('\/', 'layout'\)/,
    "MENÜ-FRISSÍTÉS-HIÁNY: láthatóság-változáskor nincs `revalidatePath('/', 'layout')` — a többi lap menüje régi marad",
  );
});

// MÉRVE 2026-10-28 (egy tesztbérlőn): a `sitemap.ts` metadata-route-ot a Vercel statikus fájlként szolgálta ki, és sem a
// webhook, sem a `revalidate` nem frissítette; az ugyanígy épített `llms.txt` route-handler frissült. A sitemap
// ezért route-handler, és a metadata-alak nem jöhet vissza mellé (a kettő ütközne is).
test('the sitemap is a force-static route handler, never the `sitemap.ts` metadata route', () => {
  assert.ok(!existsSync(join(GYOKER, 'src/app/sitemap.ts')), 'src/app/sitemap.ts megjelent: a Vercel ezt nem frissíti — a sitemap a src/app/sitemap.xml/route.ts');
  // The sitemap is not ISR any more: Vercel never marked its ISR entry stale. It is rendered per request
// and cached by the CDN for at most the head's TTL; this pins both halves.
test('SITEMAP: force-dynamic, CDN cache at most 10 s', () => {
  const forras = readFileSync(join(GYOKER, 'src/app/sitemap.xml/route.ts'), 'utf8');
  assert.match(forras, /^export const dynamic = 'force-dynamic';$/m, 'SITEMAP-ISR: the sitemap went back to ISR, which Vercel never refreshes');
  assert.doesNotMatch(forras, /^export const revalidate\b/m, 'SITEMAP-ISR: a `revalidate` export makes the route ISR again');
  const m = /SITEMAP_CACHE_CONTROL = 'public, s-maxage=(\d+), stale-while-revalidate=\d+'/.exec(forras);
  assert.ok(m && Number(m[1]) > 0 && Number(m[1]) <= HALO_MP, `SITEMAP-CACHE: s-maxage must be 1..${HALO_MP} s`);
  assert.match(forras, /'Cache-Control': SITEMAP_CACHE_CONTROL/, 'SITEMAP-CACHE: the response does not send the CDN cache header');
});

for (const fajl of ['src/app/llms.txt/route.ts']) {
    assert.match(readFileSync(join(GYOKER, fajl), 'utf8'), /^export const dynamic = 'force-static';$/m, fajl);
  }
});
