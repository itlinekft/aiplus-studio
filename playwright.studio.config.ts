import { defineConfig } from '@playwright/test';

/**
 * A STUDIO E2E KONFIGURÁCIÓJA — `studio-ui` 6.2.
 *
 * ⚠ KÜLÖN config, nem a `playwright.config.ts` bővítése. Az a fájl a VIZUÁLIS baseline
 * harness: éles URL-re méri a `*.visual.spec.ts`-eket, `reducedMotion: 'reduce'`-szal és
 * pixel-tűréssel. A Studio E2E egy FUTÓ, BEKAPCSOLT példányon mér funkciót — a két
 * futtatás se célpontban, se beállításban nem ugyanaz, és egy közös configban az egyik
 * beállításai némán rontanák a másikat.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ ELŐFELTÉTELEK — ezek NÉLKÜL a futás nem „piros", hanem ÉRTELMETLEN
 * ══════════════════════════════════════════════════════════════════════════
 *   STUDIO_E2E_URL           a futó példány (alap: http://localhost:3000)
 *   STUDIO_ENABLED=true      a példányon — enélkül az egész fa 404
 *   STUDIO_SESSION_SECRET    a példányon ÉS a teszt-futtatóban, UGYANAZ az érték —
 *                            a teszt ezzel írja alá a session-cookie-t
 *   STUDIO_E2E_LAP           a szerkesztendő lap útvonala (alap: megoldasok/gyartoszoftver)
 *   ⚠⚠ STUDIO_E2E_EDITOR    a szerkesztő azonosítója — ALAPÉRTELMEZÉSE `e2e-szerkeszto`,
 *                           ami a `npm run studio:dev` seedjében NINCS BENNE (az `dev-admin`-t
 *                           hoz létre). MÉRVE 2026-09-25, a suite ELSŐ tényleges futásán:
 *                           a nem létező szerkesztőre a munkamenet érvényes ALÁÍRÁSSAL is
 *                           elutasításra kerül — helyesen —, és a felület sosem írja ki, hogy
 *                           „Belépve:", tehát NYOLC teszt bukik úgy, mintha a Studio lenne rossz.
 *                           → `STUDIO_E2E_EDITOR=dev-admin`, vagy seedelj `e2e-szerkeszto`-t.
 *
 * A MÉRT, ZÖLD FUTÁS PARANCSA (10/10, 2026-09-25):
 *   STUDIO_E2E_URL=http://localhost:3000 STUDIO_ENABLED=true \
 *   STUDIO_SESSION_SECRET=<a példányé> STUDIO_E2E_EDITOR=dev-admin \
 *   npx playwright test -c playwright.studio.config.ts -g "REQ-STUDIO"
 *
 * ⚠ A `REQ-STUDIO-004` ÍR A TÁRBA. Ne éles tárra futtasd: állítsd a példányt
 * `STUDIO_CONTENT_BACKEND=file`-ra egy eldobható könyvtárral, vagy egy külön ág-tárra.
 * Ezt a config nem tudja kikényszeríteni — az üzemeltető felelőssége, és ezért áll itt.
 *
 * Futtatás:
 *   npx playwright test --config playwright.studio.config.ts
 *   npx playwright test --config playwright.studio.config.ts --grep @smoke
 */

const BASE_URL = process.env.STUDIO_E2E_URL ?? 'http://localhost:3000';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  /*
   * ⚠ NEM párhuzamos, és ez nem óvatosság. A `REQ-STUDIO-004` UGYANARRA a lapra ír, és
   * a tár compare-and-set-tel véd: két párhuzamos teszt közül az egyik `konfliktus`-t
   * kapna, és a piros a CAS helyes működését jelentené, nem hibát.
   */
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
  },
});
