import { defineConfig } from '@playwright/test';

/**
 * A TÁR-ROUTE E2E — `store-page-catch-all` 6.1.
 *
 * ⚠ ELŐFELTÉTELEK — ezek NÉLKÜL a futás nem „piros", hanem ÉRTELMETLEN:
 *   STORE_E2E_URL   egy `next build && next start` példány (NEM `next dev`: a dev mindent
 *                   kérésre renderel, ott a „build UTÁN keletkezett lap" nem mérhető)
 *   STORE_E2E_DIR   a példány fájl-backendes tára (`STUDIO_CONTENT_BACKEND=file`,
 *                   `STUDIO_CONTENT_DIR`) — a teszt ide ír, és a végén visszatakarít
 *   STORE_E2E_WEBHOOK_SECRET  a példány `STUDIO_TAR_WEBHOOK_SECRET`-je — a teszt aláírt pusht küld
 *
 * ⚠ A teszt a tárba ÍR: eldobható könyvtárra futtasd, soha ne a valódi tárra.
 */
const hiany = ['STORE_E2E_URL', 'STORE_E2E_DIR', 'STORE_E2E_WEBHOOK_SECRET'].filter((k) => !process.env[k]);
if (hiany.length > 0) throw new Error(`[store-pages] hiányzik: ${hiany.join(', ')} — l. a config fejlécét.`);

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/store-pages.spec.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: process.env.STORE_E2E_URL, trace: 'retain-on-failure' },
});
