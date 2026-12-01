import { defineConfig } from '@playwright/test';

/**
 * AZ MCP-FELÜLETEK E2E KONFIGURÁCIÓJA — `studio-mcp-surface` 7.2.
 *
 * ⚠⚠ KÜLÖN CONFIG A STUDIO-ÉTÓL, ÉS AZ OK NEM ÍZLÉS: MÁS AZ ELŐFELTÉTELE.
 *
 * A `playwright.studio.config.ts` fejléce három előfeltételt sorol — `STUDIO_ENABLED`,
 * `STUDIO_SESSION_SECRET`, eldobható tartalom-tár —, és ezek NÉLKÜL az a futás nem
 * „piros", hanem értelmetlen. Az MCP nyilvános fele viszont SEMMIT nem igényel: se
 * flaget, se titkot, se belépőt. Ha a kettő egy configban ülne, a nyilvános felület
 * mérése egy Studio-titok hiányán bukna el — és a piros a konfigurációra mutatna, nem a
 * felületre. Ugyanaz az érv, amiért a Studio sem a vizuális baseline configjában fut.
 *
 * ⚠ A `tests/e2e/studio.spec.ts` ezt a configot NEM érdekli: a `testMatch` csak az
 * `mcp.spec.ts`-t engedi be. Fordítva a Studio configja tágabb (`**\/*.spec.ts`), tehát
 * ott az MCP-tesztek is lefutnak — ez rendben van, előfeltétel nélkül zöldek.
 *
 * Futtatás:
 *   npm run test:e2e:mcp
 *   npx playwright test --config playwright.mcp.config.ts --grep @smoke
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ ELŐFELTÉTEL — EGY FUTÓ PÉLDÁNY, TÁGÍTOTT RÁTA-FÉKKEL
 * ══════════════════════════════════════════════════════════════════════════
 *
 *   MCP_E2E_URL           a futó példány (alap: http://localhost:3000)
 *   PUBLIC_MCP_THROTTLE   a PÉLDÁNYON, pl. `memory:200:60`
 *
 * ⚠ A fék alapértelmezése SZŰK — `memory:5:300` (`login-throttle.ts` `DEFAULT_THROTTLE`)
 * —, és MÉRVE 2026-09-24: a mérő futás ezt a keretet túllépi. Az első változat pontosan
 * ezen bukott el, és a piros a FELÜLETRE mutatott („nem kínál toolt"), holott a fék
 * dolgozott helyesen. A futás ezért (a) a `tools/list`-et egyszer kéri le és
 * gyorsítótárazza, (b) egy 429-et NEVESÍTVE buktat (`helpers/mcp.ts`), (c) tágított
 * fékkel futtatandó. A fék KIKAPCSOLÁSÁT nem kérjük: a `memory` mód ilyenkor is él, csak
 * a küszöb kerül a mérés fölé.
 *
 * ⚠ Egyetlen teszt sem ír — a felület csak olvas, tehát éles példányra is futtatható.
 * ⚠⚠ ÉLESEN VISZONT NE TÁGÍTSD a féket a futás kedvéért: a küszöb ott védelem, és a
 * mérés nem ér annyit. Mérj eldobható példányon.
 */

const BASE_URL = process.env.MCP_E2E_URL ?? 'http://localhost:3000';

export default defineConfig({
  /*
   * ⚠⚠ ELŐFELTÉTEL-PRÓBA, mielőtt EGYETLEN teszt is futna — l. `mcp-global-setup.ts`.
   * A referencián MÉRVE 29 hamis piros keletkezett abból, hogy a suite egy
   * alkalmatlan, már futó szervert vett át némán. Ez a setup ezt NEVESÍTVE buktatja.
   */
  globalSetup: './tests/e2e/mcp-global-setup.ts',
  testDir: './tests/e2e',
  testMatch: '**/mcp.spec.ts',
  fullyParallel: false,
  /*
   * ⚠ EGY WORKER, és ez a ráta-fék miatt van. A nyilvános végpont IP-alapú korlátot
   * érvényesít; párhuzamos workerek ugyanarról az IP-ről ugyanabba a vödörbe esnének,
   * és a 429 a fék HELYES működését jelentené — egy piros, ami nem hibát mutat, a
   * legdrágább fajta.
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
