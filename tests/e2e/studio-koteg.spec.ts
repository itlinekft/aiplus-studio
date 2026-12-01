import { expect, test, type Page } from '@playwright/test';

import { beleptet, menuKivetelAjton, seotIrDraftba, studioUrl, varjAjtora } from './helpers/studio.ts';
import { proba, ujLapUt } from './helpers/berlo.ts';

/**
 * A KÖTEGES ÉLETCIKLUS ÉS A MEZŐ MEGMUTATÁSA AZ AJTÓN — `batch-lifecycle-mezomutat` 4.1.
 *
 * ⚠ ÍR A TÁRBA — csak eldobható tárral futtasd (`playwright.studio.config.ts` fejléce). A köteg-teszt a
 * saját klónjait archiválja, akkor is, ha közben elbukik (`finally`).
 */

const FORRAS = process.env.STUDIO_E2E_LAP ?? proba.studioLap;
const SZERKESZTO = process.env.STUDIO_E2E_EDITOR ?? 'e2e-szerkeszto';
const egyedi = (elotag: string, i: number) => ujLapUt(`${elotag}-${i}`);

async function nyilvanos(page: Page, ut: string): Promise<number> {
  return (await page.request.get(`/${ut}/`, { maxRedirects: 0 })).status();
}

test.describe('REQ-STUDIO-BATCH-001: Két lap publikálása + élesítése EGY tervvel, EGY igennel', () => {
  test('draftPublikalEsElesit két lapra: a terv nem ír, az alkalmazás után MINDKETTŐ él; lapokArchival kötegben viszi le', async ({
    context,
    page,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const utak = [egyedi('e2e-koteg', 1), egyedi('e2e-koteg', 2)];
    const letrejott: string[] = [];
    try {
      await page.goto(studioUrl({ lap: FORRAS, mod: 'agent' }));
      await varjAjtora(page);
      for (const ut of utak) {
        const v = await page.evaluate((u) => window.itStudio!.lapKlonoz(u), ut);
        expect(v, JSON.stringify(v)).toMatchObject({ ok: true });
        letrejott.push(ut);
      }
      for (const ut of utak) await seotIrDraftba(page, ut);
      // `publish-menu-placement`: a klónok nincsenek a menüben — kivétel nélkül a köteg `menu_hely_kell`.
      for (const ut of utak) await menuKivetelAjton(page, ut);
      await page.goto(studioUrl({ lap: FORRAS, mod: 'agent' }));
      await varjAjtora(page);

      const terv = await page.evaluate((u) => window.itStudio!.draftPublikalEsElesit(u), utak);
      expect(terv.ok && terv.fazis, JSON.stringify(terv)).toBe('terv');
      if (!terv.ok || terv.fazis !== 'terv') return;
      expect(terv.terv.lapok.map((l) => l.ut)).toEqual(utak);
      for (const ut of utak) expect(terv.terv.figyelmeztetes).toContain(`/${ut}`);
      // A terv NEM írt: mindkét lap még rejtett.
      for (const ut of utak) expect(await nyilvanos(page, ut), `${ut} a terv után él`).toBe(404);

      const a = await page.evaluate(([u, t]) => window.itStudio!.draftPublikalEsElesit(u as string[], { tervAzonosito: t as string }), [
        utak,
        terv.terv.tervAzonosito,
      ] as const);
      expect(a.ok && a.fazis, JSON.stringify(a)).toBe('alkalmazva');
      for (const ut of utak) await expect.poll(() => nyilvanos(page, ut), { timeout: 30_000 }).toBe(200);

      // Takarítás UGYANAZON az úton: a köteges archiválás, kétfázisúan — és ez is mérve.
      const at = await page.evaluate((u) => window.itStudio!.lapokArchival(u), utak);
      expect(at.ok && at.fazis, JSON.stringify(at)).toBe('terv');
      if (!at.ok || at.fazis !== 'terv') return;
      const aa = await page.evaluate(([u, t]) => window.itStudio!.lapokArchival(u as string[], { tervAzonosito: t as string }), [
        utak,
        at.terv.tervAzonosito,
      ] as const);
      expect(aa.ok && aa.fazis, JSON.stringify(aa)).toBe('alkalmazva');
      letrejott.length = 0;
      for (const ut of utak) await expect.poll(() => nyilvanos(page, ut), { timeout: 30_000 }).toBe(404);
    } finally {
      if (letrejott.length > 0) {
        await page
          .evaluate(async (u) => {
            const t = await window.itStudio!.lapokArchival(u);
            if (t.ok && t.fazis === 'terv') await window.itStudio!.lapokArchival(u, { tervAzonosito: t.terv.tervAzonosito });
          }, letrejott)
          .catch(() => undefined);
      }
    }
  });
});

test.describe('REQ-STUDIO-SHOW-001: A mező megmutatása agent-nézetben — mért eredménnyel', () => {
  test('mezoMutat a lap alján lévő mezőre: a szülő görget, a mező látszik; a mező-fa őszintén false; nem létező mező false', async ({
    context,
    page,
    baseURL,
  }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: FORRAS, mod: 'agent' }));
    await varjAjtora(page);
    const keret = page.frameLocator('iframe[data-studio-elonezet]');
    await expect(keret.locator('main')).toBeVisible({ timeout: 15_000 });
    // A keret a lap teljes magasságára nő — a viewportnál magasabbra, különben nincs mit görgetni.
    // ⚠ A küszöb a VIEWPORT, nem egy lapmagasság-szám: a bérlő próbalapja rövidebb is lehet (a seed az).
    const viewport = page.viewportSize()!.height;
    await expect
      .poll(() => page.locator('iframe[data-studio-elonezet]').evaluate((el) => parseFloat((el as HTMLIFrameElement).style.height)))
      .toBeGreaterThan(viewport);

    // Az UTOLSÓ horgony a keretben — a lap alján. A mérés előfeltétele, hogy görgetés nélkül NE látsszon.
    const utolso = keret.locator('[data-blokk-id][data-mezo-ut]').last();
    const cel = await utolso.evaluate((el) => ({
      b: el.getAttribute('data-blokk-id')!,
      ut: el.getAttribute('data-mezo-ut')!,
    }));
    const doboz = await utolso.boundingBox();
    expect(doboz?.y ?? 0, 'a cél görgetés nélkül is látszik — a mérésnek nincs tárgya').toBeGreaterThan(viewport);
    const gorgetes = () => page.evaluate(() => Math.max(window.scrollY, ...[...document.querySelectorAll('*')].map((e) => e.scrollTop)));
    expect(await gorgetes()).toBe(0);

    const v = await page.evaluate(([b, u]) => window.itStudio!.mezoMutat(b, u), [cel.b, cel.ut] as const);
    expect(v, JSON.stringify(v)).toEqual({ ok: true, szerkeszto: false, elonezet: true });
    expect(await gorgetes(), 'a szülő nem görgetett').toBeGreaterThan(0);
    await expect(keret.locator('[data-studio-mutatva]')).toHaveCount(1);

    const nincs = await page.evaluate((b) => window.itStudio!.mezoMutat(b, 'nincs/ilyen', 'elonezet'), cel.b);
    expect(nincs).toEqual({ ok: true, szerkeszto: null, elonezet: false });
    const rossz = await page.evaluate(() => window.itStudio!.mezoMutat('nincs-ilyen-blokk', 'x'));
    expect(!rossz.ok && rossz.hiba).toBe('ismeretlen_blokk');
  });
});
