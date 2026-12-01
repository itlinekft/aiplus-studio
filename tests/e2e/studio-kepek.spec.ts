import { readFileSync } from 'node:fs';

import { expect, request as playwrightRequest, test, type Page } from '@playwright/test';

import { studioToolHivas } from './helpers/mcp.ts';
import { archivalSavon, beleptet, studioUrl, varjAjtora } from './helpers/studio.ts';
import { kepSlotosLap, ujLapUt } from './helpers/berlo.ts';

/**
 * A KÉP-ÚT E2E — `studio-images` 4.2.
 *
 * Két lánc, mindkettő egy saját, eldobható klónon (a forrás a bérlő egy kép-slotos lapja — `kepSlotosLap`):
 *   · MCP: `create_image_upload` → jegyes feltöltés → `set_block_image` → a draft-előnézetben a kép;
 *   · Studio: a mező-fa feltöltője (munkamenettel) → a tár → `ment()`.
 *
 * ⚠ ÍR A TÁRBA — csak eldobható tárral (`playwright.studio.config.ts` fejléce). A klónokat a teszt
 * archiválja, akkor is, ha elbukik.
 */

const FORRAS = kepSlotosLap();
const SZERKESZTO = process.env.STUDIO_E2E_EDITOR ?? 'e2e-szerkeszto';
const TOKEN = process.env.STUDIO_E2E_WRITE_TOKEN;
const PNG = readFileSync(new URL('./fixtures/13x7.png', import.meta.url));
const egyedi = ujLapUt;

async function klonoz(page: Page, ut: string): Promise<void> {
  await page.goto(studioUrl({ lap: FORRAS, mod: 'agent' }));
  await varjAjtora(page);
  const v = await page.evaluate((u) => window.itStudio!.lapKlonoz(u), ut);
  expect(v, JSON.stringify(v)).toMatchObject({ ok: true });
}

test.describe('REQ-STUDIO-IMG-001: Kép az MCP-n — jegy, feltöltés, elhelyezés a draftba', () => {
  test('create_image_upload → feltöltés jeggyel → set_block_image; a kép a draft-előnézetben, a jegy egyszer használható', async ({
    context,
    page,
    baseURL,
  }) => {
    test.skip(TOKEN === undefined, 'STUDIO_E2E_WRITE_TOKEN nélkül az MCP-lánc nem mérhető');
    test.setTimeout(120_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const ut = egyedi('e2e-kep-mcp');
    let letrejott = false;
    try {
      await klonoz(page, ut);
      letrejott = true;

      const jegy = await studioToolHivas(page.request, TOKEN!, 'create_image_upload', {});
      expect(jegy.ok, JSON.stringify(jegy)).toBe(true);
      // ⚠ Új kontextus süti NÉLKÜL: a feltöltést CSAK a jegy hitelesítheti, a munkamenet nem segíthet be.
      const ures = await playwrightRequest.newContext({ baseURL: baseURL! });
      const feltolt = () =>
        ures.post(String(jegy.uploadUrl), {
          headers: { authorization: `Bearer ${String(jegy.ticket)}` },
          multipart: { file: { name: 'kep.png', mimeType: 'image/png', buffer: PNG } },
          // ⚠ Átirányítás NÉLKÜL, mint a `curl` a `next` parancsban: egy 308-ra (perjel nélküli út) ott a
          // feltöltés elmarad — mérve dev-en 2026-09-29, a Playwright alapból követte, és zöld volt.
          maxRedirects: 0,
        });
      const f = await feltolt();
      expect(f.status(), await f.text()).toBe(200);
      const asset = ((await f.json()) as { asset: { url: string; name: string } }).asset;
      expect((await feltolt()).status(), 'az elköltött jegy újra átment').toBe(401);

      const kiszolgalt = await ures.get(asset.url);
      expect(kiszolgalt.status()).toBe(200);
      expect(kiszolgalt.headers()['content-type']).toBe('image/png');
      expect(kiszolgalt.headers()['cache-control']).toContain('immutable');
      expect((await ures.get(`/api/assets/${'0'.repeat(64)}.png`)).status()).toBe(404);
      await ures.dispose();

      const elrendezes = await studioToolHivas(page.request, TOKEN!, 'get_page_layout', { path: ut });
      const slot = (elrendezes.imageSlots as { ut: string; blokkTipus: string }[]).find((s) => s.blokkTipus === 'solution-prose');
      expect(slot, JSON.stringify(elrendezes.imageSlots)).toBeDefined();

      const hely = await studioToolHivas(page.request, TOKEN!, 'set_block_image', {
        path: ut,
        field: slot!.ut,
        imageUrl: asset.url,
        alt: 'E2E: piros téglalap',
      });
      expect(hely, JSON.stringify(hely)).toMatchObject({ ok: true, savedTo: 'draft', pendingPublish: true, live: false, width: 13, height: 7 });

      // A draft-előnézetben a kép a SAJÁT címéről, a mért mérettel és az alt-tal.
      await page.goto(studioUrl({ lap: ut, mod: 'agent' }));
      const keret = page.frameLocator('iframe[data-studio-elonezet]');
      const img = keret.locator(`[data-kep-blokk] img[src="${asset.url}"]`);
      await expect(img).toHaveAttribute('alt', 'E2E: piros téglalap', { timeout: 15_000 });
      await expect(img).toHaveAttribute('width', '13');
    } finally {
      if (letrejott) await archivalSavon(page, ut).catch(() => undefined);
    }
  });
});

test.describe('REQ-STUDIO-IMG-002: Kép a Studióban — a mező-fa feltöltője, alt nélkül nem', () => {
  test('a feltöltő a képet a tárba teszi (mentetlenül), a ment() a draftba viszi; alt nélkül a gomb inaktív', async ({
    context,
    page,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const ut = egyedi('e2e-kep-ui');
    let letrejott = false;
    try {
      await klonoz(page, ut);
      letrejott = true;
      // ⚠ A `mod=teljes` KIMONDVA: az előző agent-nézet sütije különben agent-nézetben nyitná (ott a mező-fa rejtett).
      await page.goto(`${studioUrl({ lap: ut, tab: 'lapok' })}&mod=teljes`);
      await varjAjtora(page);
      const feltolto = page.locator('[data-kep-feltolto]:visible').first();
      await feltolto.locator('[data-kep-fajl]').setInputFiles({ name: 'kep.png', mimeType: 'image/png', buffer: PNG });
      await feltolto.locator('[data-kep-alt]').fill('   ');
      await expect(feltolto.locator('[data-kep-gomb]')).toBeDisabled();
      await feltolto.locator('[data-kep-alt]').fill('E2E: feltöltött kép');
      await feltolto.locator('[data-kep-gomb]').click();
      await expect(feltolto.locator('[data-kep-allapot]')).toHaveText(/Beállítva/, { timeout: 30_000 });

      const allapot = await page.evaluate(() => window.itStudio!.allapot());
      expect(allapot.ok && allapot.allapot.mentetlen).toBe(true);
      const kepek = allapot.ok ? allapot.allapot.blokkok.flatMap((b) => b.kepek ?? []) : [];
      expect(kepek.some((k) => k.van && k.alt === 'E2E: feltöltött kép'), JSON.stringify(kepek)).toBe(true);

      const m = await page.evaluate(() => window.itStudio!.ment());
      expect(m.ok, JSON.stringify(m)).toBe(true);
    } finally {
      if (letrejott) await archivalSavon(page, ut).catch(() => undefined);
    }
  });
});
