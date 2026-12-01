import { defineConfig } from '@playwright/test';

/**
 * A CIKK-FELÜLET E2E KONFIGURÁCIÓJA — `studio-native-articles` 6.2.
 *
 * ⚠ KÜLÖN CONFIG, és az ok ugyanaz, ami az MCP-ét külön tette a Studióétól: MÁS AZ
 * ELŐFELTÉTELE. A Studio configja flaget és session-titkot kíván; a cikk-felület
 * nyilvános, tehát SEMMIT — se flaget, se belépőt, se tárat. Egy közös configban a
 * cikk-mérés egy Studio-titok hiányán bukna el, és a piros a konfigurációra mutatna.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ AZ EGYETLEN ELŐFELTÉTEL: A PÉLDÁNY A TÁR UTÁN ÉPÜLJÖN
 * ══════════════════════════════════════════════════════════════════════════
 *
 *   ARTICLES_E2E_URL   a futó példány (alap: http://localhost:3000)
 *
 * A cikk-route SSG (`dynamicParams = false`), és a listája a TÁRBÓL áll elő, BUILD
 * IDŐBEN. Egy build, ami a dokumentumok feltöltése ELŐTT futott, üres listát kapott — a
 * hat cikk 404 marad, akkor is, ha a tár azóta rendben van.
 *
 * ⚠ MÉRVE 2026-09-25: pontosan ez adott 25 percnyi 404-et a deven. A sorrend tehát:
 *     (1) git -C ../site-content push origin main
 *     (2) és csak UTÁNA: build/deploy
 *
 * ⚠ LOKÁLISAN EZ NEM LÁTSZIK: ott az alapértelmezett backend a repó `content/` TÜKRÉT
 * olvassa, és a tükör NEM forrás. Egy zöld lokális futás tehát NEM jelzi előre a devet.
 * A `articles-global-setup.ts` ezért NEVESÍTVE buktat, ha a lap 404.
 *
 * Futtatás:
 *   npm run test:e2e:articles
 *   npx playwright test --config playwright.articles.config.ts --grep @smoke
 *
 * ⚠ Egyetlen teszt sem ír — se a tárba, se a repóba. Éles példányra is futtatható.
 */

const BASE_URL = process.env.ARTICLES_E2E_URL ?? 'http://localhost:3000';

export default defineConfig({
  globalSetup: './tests/e2e/articles-global-setup.ts',
  testDir: './tests/e2e',
  // A bérlő-kötött fele (`articles.berlo.spec.ts`) is — a studio-core-ban nincs ilyen fájl.
  testMatch: ['**/articles.spec.ts', '**/articles.berlo.spec.ts'],
  fullyParallel: false,
  /*
   * ⚠ EGY WORKER. Nem ráta-fék miatt (itt nincs), hanem mert a suite ugyanazt a néhány
   * statikus lapot járja: párhuzamosan futtatva a mérés ideje nem csökkenne érdemben, a
   * hibák sorrendje viszont futásonként változna.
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
