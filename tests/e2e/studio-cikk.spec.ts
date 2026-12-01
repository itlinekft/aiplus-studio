import { expect, test, type Page } from '@playwright/test';

import { studioToolHivas } from './helpers/mcp.ts';
import { beleptet, elonezetKeret, statuszJelzes, studioUrl, varjAjtora, tovabbiakHaKell } from './helpers/studio.ts';
import { proba } from './helpers/berlo.ts';

/**
 * A CIKK ÉLETCIKLUSA E2E — `article-lifecycle` 5.2, 5.3.
 *
 * A lánc: létrehozás MCP-n (rejtett) → cikk-nézet → Élesítés → 200 és sitemap → az élő cikk írása
 * a DRAFTBA (a nyilvános változatlan) → Publikálás… → az új szöveg → Elrejtés… → 404. Plusz
 * ugyanez az ajtón, archiválással és visszaállítással.
 *
 * ⚠ ÍR A TÁRBA — csak eldobható tárral futtasd (`playwright.studio.config.ts` fejléce). ⚠ A
 * GÉP-FIÓK TOKENJE kell hozzá (`STUDIO_E2E_WRITE_TOKEN` = a példány `STUDIO_WRITE_TOKEN`-je):
 * nélküle a spec SKIP-el, mert a létrehozás csak MCP-n létezik.
 */

const SZERKESZTO = process.env.STUDIO_E2E_EDITOR ?? 'e2e-szerkeszto';
const TOKEN = process.env.STUDIO_E2E_WRITE_TOKEN;
const FORRAS = process.env.STUDIO_E2E_LAP ?? proba.studioLap;
const REGI = 'Első bekezdés, az eredeti szöveg.';
const UJ = 'Második változat, a draftból publikálva.';

async function nyilvanos(page: Page, slug: string): Promise<{ status: number; html: string }> {
  const v = await page.request.get(`/articles/${slug}.html`, { maxRedirects: 0 });
  return { status: v.status(), html: await v.text() };
}

/** Létrehozás MCP-n; visszaadja az első bekezdés-blokk azonosítóját. */
async function letrehoz(page: Page, slug: string): Promise<string> {
  const v = await studioToolHivas(page.request, TOKEN!, 'cikk_letrehoz', {
    szlug: slug,
    cim: `E2E cikk ${slug}`,
    osszefoglalo: 'Egy E2E-mérés által írt, kitalált cikk.',
    torzs: `## Bevezetés\n\n${REGI}\n`,
  });
  expect(v.ok, JSON.stringify(v)).toBe(true);
  const blokk = (v.blocks as { id: string; type: string }[]).find((b) => b.type === 'paragraph');
  expect(blokk, 'nincs bekezdés-blokk a friss listában').toBeDefined();
  return blokk!.id;
}

/** Az élő cikk írása MCP-n — a válasznak ki kell mondania, hogy a DRAFTBA ment. */
async function irDraftba(page: Page, slug: string, blokk: string): Promise<void> {
  const v = await studioToolHivas(page.request, TOKEN!, 'cikk_blokk_ir', { szlug: slug, blokk, szoveg: UJ });
  expect(v.ok, JSON.stringify(v)).toBe(true);
  expect(v.draft, 'az MCP-válasz nem mondja ki, hogy a draftba írt').toBe(true);
}

/**
 * Egy leltár (sitemap, llms.txt) szövege. ⚠ POLLOZVA: a dev szerver a revalidálás UTÁNI első kérésre
 * egyszer 500-at adhat (a Next `loadManifest` félig írt manifestet olvas — mérve 2026-09-27, a
 * következő kérés 200). Egy egylövetű fetch ezt a dev-versenyt mérné, nem a leltárat.
 */
async function leltar(page: Page, ut: string): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const v = await page.request.get(ut);
    if (v.status() === 200) return v.text();
    await page.waitForTimeout(500);
  }
  // ⚠ DOB, nem üres szöveget ad: egy tartós hiba mellett a `not.toContain` vakon zöld volna.
  throw new Error(`${ut}: tartósan nem 200`);
}

async function varjMuveletre(page: Page): Promise<void> {
  await statuszJelzes(page).first().waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector('[data-muvelet-fut]'), undefined, { timeout: 60_000 });
}

/** Két lépés az ajtón: terv, majd azonosítóval alkalmazás. */
async function ketLepesAjton(page: Page, hivas: string, ...args: string[]): Promise<void> {
  const v = await page.evaluate(
    async ([h, a]) => {
      const fn = (window.itStudio as unknown as Record<string, (...x: unknown[]) => Promise<Record<string, unknown>>>)[h as string];
      const terv = await fn(...(a as string[]));
      if (!terv.ok || terv.fazis !== 'terv') return terv;
      return fn(...(a as string[]), (terv.terv as { tervAzonosito: string }).tervAzonosito);
    },
    [hivas, args] as const,
  );
  expect(v.fazis, JSON.stringify(v)).toBe('alkalmazva');
}

/** Takarítás — sosem dob: egy elbukó takarítás ne takarja el a teszt valódi hibáját. */
async function takarit(page: Page, slug: string): Promise<void> {
  await page.goto(studioUrl({ cikk: slug, mod: 'agent' })).catch(() => undefined);
  await page
    .evaluate(async () => {
      if (window.itStudio === undefined) return;
      const t = await window.itStudio.lapArchival();
      if (t.ok && t.fazis === 'terv') await window.itStudio.lapArchival(t.terv.tervAzonosito);
    })
    .catch(() => undefined);
}

test.describe('REQ-STUDIO-ARTICLE-001: A cikk életciklusa a Studio gombjaival', () => {
  test('MCP-n létrehozva rejtett → Élesítés → 200 → draft-írás → Publikálás… → Elrejtés… → 404', async ({
    context,
    page,
    baseURL,
  }) => {
    test.skip(TOKEN === undefined, 'STUDIO_E2E_WRITE_TOKEN nélkül a létrehozás (MCP) nem mérhető');
    test.setTimeout(180_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const slug = `e2e-cikk-${Date.now().toString(36)}`;
    try {
      const blokk = await letrehoz(page, slug);
      expect((await nyilvanos(page, slug)).status, 'az új cikk nem rejtett').toBe(404);

      // A Tartalmak fül cikk-sorának Szerkesztés-linkje a cikk-nézetbe visz.
      await page.goto(studioUrl({ tab: 'cikkek' }));
      await page.locator(`[data-jegyzek-cikk-szerkesztes="${slug}"]`).first().click();
      await page.waitForURL((u) => u.searchParams.get('cikk') === slug, { timeout: 30_000 });
      await expect(page.locator(`[data-cikk-nezet="${slug}"]`)).toBeVisible();

      await page.getByRole('button', { name: 'Élesítés' }).click();
      await varjMuveletre(page);
      const elo = await nyilvanos(page, slug);
      expect(elo.status).toBe(200);
      expect(elo.html).toContain(REGI);
      for (const ut of ['/sitemap.xml', '/llms.txt']) {
        await expect.poll(() => leltar(page, ut), { timeout: 30_000 }).toContain(`/articles/${slug}.html`);
      }

      // Az ÉLŐ cikk írása a draftba megy — a látogató a régit látja.
      await irDraftba(page, slug, blokk);
      const utana = await nyilvanos(page, slug);
      expect(utana.html).toContain(REGI);
      expect(utana.html).not.toContain(UJ);

      // A cikk-nézet a DRAFTOT mutatja, megjelölve (AC-1).
      await page.goto(studioUrl({ cikk: slug, tab: 'lapok' }));
      await expect(elonezetKeret(page).locator('[data-studio-elonezet-forras="draft"]')).toBeVisible({ timeout: 30_000 });
      await expect(elonezetKeret(page).getByText(UJ)).toBeVisible();
      await page.getByRole('button', { name: 'Publikálás…' }).click();
      await expect(page.getByText(UJ).first()).toBeVisible({ timeout: 30_000 });
      await page.getByRole('button', { name: 'Publikálom' }).click();
      await varjMuveletre(page);
      const publikalt = await nyilvanos(page, slug);
      expect(publikalt.html).toContain(UJ);

      await page.goto(studioUrl({ cikk: slug, tab: 'lapok' }));
      await tovabbiakHaKell(page);
      await page.getByRole('button', { name: 'Elrejtés…' }).click();
      await page.getByRole('button', { name: 'Igen, elrejtem' }).click();
      await varjMuveletre(page);
      expect((await nyilvanos(page, slug)).status).toBe(404);
      for (const ut of ['/sitemap.xml', '/llms.txt']) {
        await expect.poll(() => leltar(page, ut), { timeout: 30_000 }).not.toContain(`/articles/${slug}.html`);
      }
    } finally {
      await takarit(page, slug);
    }
  });
});

test.describe('REQ-STUDIO-ARTICLE-002: A cikk életciklusa az ajtón, archiválással és visszaállítással', () => {
  test('ajtó: lathatova → kozzetetel → lapArchival → Archívum → lapVisszaallit (rejtetten)', async ({
    context,
    page,
    baseURL,
  }) => {
    test.skip(TOKEN === undefined, 'STUDIO_E2E_WRITE_TOKEN nélkül a létrehozás (MCP) nem mérhető');
    test.setTimeout(180_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const slug = `e2e-cikk-ajto-${Date.now().toString(36)}`;
    try {
      const blokk = await letrehoz(page, slug);
      await page.goto(studioUrl({ cikk: slug, mod: 'agent' }));
      await varjAjtora(page);
      const allapot = await page.evaluate(() => window.itStudio!.allapot());
      expect(allapot.ok && allapot.allapot.tipus).toBe('cikk');
      // A szöveg-író nevesítve elutasít, és a helyes utat nevezi meg.
      const mezo = await page.evaluate(() => window.itStudio!.fejIr('title', 'x'));
      expect(!mezo.ok && mezo.hiba).toBe('nem_tamogatott');

      await ketLepesAjton(page, 'lathatova');
      expect((await nyilvanos(page, slug)).status).toBe(200);

      await irDraftba(page, slug, blokk);
      await page.goto(studioUrl({ cikk: slug, mod: 'agent' }));
      await varjAjtora(page);
      await ketLepesAjton(page, 'kozzetetel');
      expect((await nyilvanos(page, slug)).html).toContain(UJ);

      await ketLepesAjton(page, 'lapArchival');
      expect((await nyilvanos(page, slug)).status).toBe(404);

      // Az Archívum-lista (a Studio főlapján) és az ajtó `archivum()`-a is sorolja.
      await page.goto(studioUrl({ mod: 'agent' }));
      await expect(page.locator(`[data-archivum-sor="articles/${slug}"]`)).toBeVisible();

      // A visszaállítás az ÚTTAL — bármelyik szerkesztő-nézetből; itt egy lapéból.
      await page.goto(studioUrl({ lap: FORRAS, mod: 'agent' }));
      await varjAjtora(page);
      const archivum = await page.evaluate(() => window.itStudio!.archivum());
      expect(archivum.ok && archivum.lapok.some((l) => l.lap === `articles/${slug}`)).toBe(true);
      await ketLepesAjton(page, 'lapVisszaallit', `articles/${slug}`);
      expect((await nyilvanos(page, slug)).status, 'a visszaállított cikk azonnal látható lett').toBe(404);

      await page.goto(studioUrl({ cikk: slug, mod: 'agent' }));
      await varjAjtora(page);
      const vissza = await page.evaluate(() => window.itStudio!.allapot());
      expect(vissza.ok && vissza.allapot.cikk?.allapot).toBe('rejtett');
    } finally {
      await takarit(page, slug);
    }
  });
});
