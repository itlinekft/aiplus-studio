import { expect, test, type Page } from '@playwright/test';

import { archivalAjton, beleptet, seotIrEsPublikal, studioUrl, varjAjtora } from './helpers/studio.ts';
import { menuPontFelirat, proba, ujLapUt } from './helpers/berlo.ts';

/**
 * AZ ÉLESÍTÉS MENÜ-KAPUJA A FELÜLETEN — `publish-menu-placement` 4.4.
 *
 * ⚠ ÍR A TÁRBA — csak eldobható tárral futtasd (`playwright.studio.config.ts` fejléce). A tesztek a saját
 * klónjukat és a saját menüpontjukat takarítják, akkor is, ha közben elbuknak (`finally`).
 */

const FORRAS = process.env.STUDIO_E2E_LAP ?? proba.studioLap;
const SZERKESZTO = process.env.STUDIO_E2E_EDITOR ?? 'e2e-szerkeszto';
const egyedi = ujLapUt;

async function nyilvanos(page: Page, ut: string): Promise<number> {
  return (await page.request.get(`/${ut}/`, { maxRedirects: 0 })).status();
}

/** Egy elhelyezetlen, SEO-val ellátott klón — az Élesítés előtti állapot. */
async function klonozz(page: Page, ut: string): Promise<void> {
  await page.goto(studioUrl({ lap: FORRAS, mod: 'agent' }));
  await varjAjtora(page);
  expect(await page.evaluate((u) => window.itStudio!.lapKlonoz(u), ut)).toMatchObject({ ok: true });
  await seotIrEsPublikal(page, ut);
}

/** Takarítás: a klón menüpontja (ha van) és maga a klón — az ajtón, kétfázisúan, sosem dob. */
async function takarit(page: Page, ut: string): Promise<void> {
  await page.goto(studioUrl({ lap: ut, mod: 'agent' })).catch(() => undefined);
  // ⚠ Az ajtóra VÁRNI kell: nélküle a `menuSzerkeszt` hívás némán elszáll (a `catch` elnyeli), a menüpont
  // a már archivált lapra mutatva MARAD, és a következő menü-mentés minden tesztben elbukik (mérve 2026-10-04).
  await varjAjtora(page).catch(() => undefined);
  await page
    .evaluate(async (u) => {
      const m = [{ fajta: 'torol', cel: `/${u}` }];
      const t = await window.itStudio!.menuSzerkeszt(m);
      // ⚠ A menü-terv azonosítója a válasz TETEJÉN áll (`AjtoMenuValasz`), nem a `terv` alatt.
      if (t.ok && t.fazis === 'terv') await window.itStudio!.menuSzerkeszt(m, { tervAzonosito: t.tervAzonosito });
    }, ut)
    .catch(() => undefined);
  await archivalAjton(page);
}

test.describe('REQ-STUDIO-MENUHELY-001: Az Élesítés elhelyezetlen lapon a Menü panelre visz, és onnan élesít', () => {
  test('Élesítés → Menü fül a lapra célozva → szülő választása → Mentés és élesítés → a lap él és a menüben látszik', async ({
    context,
    page,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const ut = egyedi('e2e-menuhely');
    try {
      await klonozz(page, ut);
      // A TELJES nézet: a klónozás agent-módot hagyott a sütiben, és ott Menü fül nincs (D5).
      // ⚠ A `studioUrl` az alap-módot elhagyja, és a süti az agent-módot hozná vissza: a KIMONDOTT
      // `?mod=teljes` a kilépés útja (`mod.ts` `modSutiSor`).
      await page.goto(`${studioUrl({ lap: ut, tab: 'lapok' })}&mod=teljes`);
      await page.getByRole('button', { name: 'Élesítés' }).click();

      // A Studio a Menü fülre vált, A LAPRA CÉLOZVA — és a lap még rejtett.
      await page.waitForURL((u) => u.searchParams.get('tab') === 'menu' && u.searchParams.get('elhelyez') === ut, { timeout: 30_000 });
      await expect(page.locator(`[data-menu-cel="/${ut}"]`)).toContainText('nincs a menüben');
      expect(await nyilvanos(page, ut), 'a bukott élesítés élesített').toBe(404);
      await expect(page.getByLabel('Az új menüpont lapja')).toHaveValue(`/${ut}`);

      await page.getByLabel('Az új menüpont szülője').selectOption({ label: menuPontFelirat().hu });
      await page.getByLabel('Az új menüpont magyar felirata').fill('E2E menühely');
      await page.getByLabel('Az új menüpont angol felirata').fill('E2E menu place');
      await page.getByRole('button', { name: '+ Felvétel' }).click();
      await page.getByRole('button', { name: 'Mentés és élesítés' }).click();

      await expect.poll(() => nyilvanos(page, ut), { timeout: 60_000 }).toBe(200);
      const fooldal = await (await page.request.get('/')).text();
      expect(fooldal, 'a menüpont nem jelent meg a fejlécben').toContain(`href="/${ut}/"`);
    } finally {
      await takarit(page, ut);
    }
  });
});

test.describe('REQ-STUDIO-MENUHELY-002: A kampány-kivétel kimondott, és menü nélkül élesít', () => {
  test('Élesítés → Menü fül → „Menü nélkül élesítem" + megerősítés → a lap él, a menüben nincs', async ({ context, page, baseURL }) => {
    test.setTimeout(180_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const ut = egyedi('e2e-kampany');
    try {
      await klonozz(page, ut);
      // A TELJES nézet: a klónozás agent-módot hagyott a sütiben, és ott Menü fül nincs (D5).
      // ⚠ A `studioUrl` az alap-módot elhagyja, és a süti az agent-módot hozná vissza: a KIMONDOTT
      // `?mod=teljes` a kilépés útja (`mod.ts` `modSutiSor`).
      await page.goto(`${studioUrl({ lap: ut, tab: 'lapok' })}&mod=teljes`);
      await page.getByRole('button', { name: 'Élesítés' }).click();
      await page.waitForURL((u) => u.searchParams.get('elhelyez') === ut, { timeout: 30_000 });

      await page.locator('[data-kampany]').click();
      // A megerősítés NÉLKÜL nem történik semmi.
      expect(await nyilvanos(page, ut)).toBe(404);
      await page.locator('[data-kampany-igen]').click();

      await expect.poll(() => nyilvanos(page, ut), { timeout: 60_000 }).toBe(200);
      const fooldal = await (await page.request.get('/')).text();
      expect(fooldal, 'a kampány-lap a menübe került').not.toContain(`href="/${ut}/"`);
    } finally {
      await takarit(page, ut);
    }
  });
});
