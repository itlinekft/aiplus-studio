import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { beleptet, keepFiles, studioUrl } from './helpers/studio.ts';
import { posztIdk, posztSeed, posztTakarit, socialKartya } from './helpers/social.ts';

/**
 * A request that gets no answer (connection lost, server restarted) keeps what the person typed and says so
 * (screen audit 2026-12-24, studio-content S2), and a partly refused frame save says what was written.
 *
 * ⚠ WRITES into the running instance's throwaway store (`npm run studio:dev`).
 */
const EDITOR = process.env.STUDIO_E2E_EDITOR ?? 'dev-publikalo';
const NO_ANSWER = (JSON.parse(readFileSync('messages/mag/hu.json', 'utf8')) as { studio: { requestFailed: string } }).studio.requestFailed;

// the first case of a run waits for `next dev` to compile the Studio
test.describe.configure({ timeout: 90_000 });

async function open(page: Page, tab: string): Promise<void> {
  expect((await page.goto(studioUrl({ tab })))?.status()).toBe(200);
  await page.waitForLoadState('networkidle');
}

test.beforeEach(async ({ context, baseURL }) => {
  await beleptet(context, { editorId: EDITOR, baseURL: baseURL! });
});

test('OFFLINE-CEG: the company details keep the typed text', async ({ page, context }) => {
  await open(page, 'ceg');
  await page.locator('[data-ceg-mezo="telefon"]').fill('+36 1 555 0111');
  await context.setOffline(true);
  await page.locator('[data-ceg-mentes]').click();
  await expect(page.locator('[data-ceg-panel]')).toContainText(NO_ANSWER);
  await expect(page.locator('[data-ceg-mezo="telefon"]')).toHaveValue('+36 1 555 0111');
  await context.setOffline(false);
});

test('OFFLINE-KERET: the site frame keeps the typed text', async ({ page, context }) => {
  await open(page, 'keret');
  await page.locator('[data-keret-mezo="savbar.szoveg"]').fill('E2E sáv kapcsolat nélkül');
  await context.setOffline(true);
  await page.locator('[data-keret-mentes]').click();
  await expect(page.getByText(NO_ANSWER)).toBeVisible();
  await expect(page.locator('[data-keret-mezo="savbar.szoveg"]')).toHaveValue('E2E sáv kapcsolat nélkül');
  await context.setOffline(false);
});

test('KERET-PARTLY: a refused link keeps its boxes, the rest is saved, and the next save goes through', async ({ page }) => {
  await open(page, 'keret');
  const text = page.locator('[data-keret-mezo="savbar.szoveg"]');
  const label = page.locator('[data-keret-mezo="savbar.link.cimke"]');
  const href = page.locator('[data-keret-mezo="savbar.link.href"]');
  const button = page.locator('[data-keret-mezo="fejlec.gomb"]');
  await text.fill('E2E részben mentett sáv');
  await label.fill('Rossz link');
  await href.fill('javascript:alert(1)');
  await button.fill('E2E gomb');
  await page.locator('[data-keret-mentes]').click();
  await expect(page.getByText('Elmentve a piszkozatba')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(label).toHaveValue('Rossz link');
  await expect(href).toHaveValue('javascript:alert(1)');
  await expect(button).toHaveValue('E2E gomb');

  await href.fill('/kapcsolat');
  await page.locator('[data-keret-mentes]').click();
  await expect(page.getByText('A piszkozatba mentve.')).toBeVisible();
});

test('OFFLINE-MENU: the menu keeps the edit and its buttons come back', async ({ page, context }) => {
  await open(page, 'menu');
  const field = page.locator('[data-nav-pont] input').first();
  await field.fill('E2E menüpont');
  await field.blur();
  const save = page.locator('[data-menu-save-bar] button').first();
  await expect(save).toBeEnabled();
  await context.setOffline(true);
  await save.click();
  await expect(page.locator('[data-menu-save-bar]')).toContainText(NO_ANSWER);
  await expect(save).toBeEnabled();
  await expect(field).toHaveValue('E2E menüpont');
  await context.setOffline(false);
});

test.describe('the social card', () => {
  let before: Set<string>;
  test.beforeEach(() => {
    before = posztIdk();
  });
  test.afterEach(() => posztTakarit(before));

  test('OFFLINE-SOCIAL: the rewrite note stays', async ({ page, context }) => {
    const id = await posztSeed({ szoveg: 'E2E: kapcsolat nélkül.', jovahagyva: true });
    const card = await socialKartya(page, id, 'jovahagyva');
    await card.locator('[data-social-atiras]').click();
    await card.locator('[data-social-atiras-szoveg]').fill('Rövidebben, kérlek.');
    await context.setOffline(true);
    await card.locator('[data-social-atiras-igen]').click();
    await expect(page.getByText(NO_ANSWER)).toBeVisible();
    await expect(card.locator('[data-social-atiras-szoveg]')).toHaveValue('Rövidebben, kérlek.');
    await context.setOffline(false);
  });
});

test.describe('a design waiting on the preview', () => {
  const DIR = process.env.STUDIO_CONTENT_DIR ?? '';
  const AT = '2026-12-24T10:00:00.000Z';
  const RECORDS: Record<string, unknown> = {
    'design/munkak/dm-20261224-e2e001.json': { v: 1, id: 'dm-20261224-e2e001', verzio: 1, allapot: 'elonezeten', kerte: 'dev-admin', kerve: AT, frissitve: AT, lepesek: [{ allapot: 'varakozik', ido: AT }, { allapot: 'elonezeten', ido: AT }], elonezet: 'https://preview.example', futas: null, hiba: null, atvetel: null, elesites: null, elesitve: null },
    'marka/marka-draft.json': { v: 1, logo: null, szinek: { accent: '#1f5fbf', accentOnDark: '#79b8ff', hatter: '#ffffff', tinta: '#1a1a1a' }, betuk: { cim: 'Fraunces', torzs: 'Inter', mono: null }, hang: { leiras: 'Közvetlen.', szabalyok: [], tilos: [], mintak: [] }, kepStilus: null },
    'marka/munka.json': { v: 1, allapot: 'elonezeten', hash: 'a'.repeat(16), kerte: 'dev-admin', kerve: AT, frissitve: AT, lepesek: [{ allapot: 'varakozik', ido: AT }, { allapot: 'elonezeten', ido: AT }], elonezet: 'https://preview.example', hiba: null, elesites: null, elesitve: null },
  };

  test.skip(DIR === '', 'needs STUDIO_CONTENT_DIR of the running instance');
  let restore = () => {};
  test.beforeEach(() => {
    restore = keepFiles(DIR, Object.keys(RECORDS));
    for (const [key, record] of Object.entries(RECORDS)) {
      mkdirSync(dirname(join(DIR, key)), { recursive: true });
      writeFileSync(join(DIR, key), `${JSON.stringify(record, null, 2)}\n`);
    }
  });
  test.afterEach(() => restore());

  for (const [name, card] of [['OFFLINE-APPEARANCE', 'kinezet'], ['OFFLINE-BRAND', 'marka']] as const) {
    test(`${name}: the go-live press says it got no answer and can be pressed again`, async ({ page, context }) => {
      expect((await page.goto(studioUrl({ mod: 'agent' })))?.status()).toBe(200);
      await page.waitForLoadState('networkidle');
      const panel = page.locator(`[data-${card}]`).first();
      const goLive = panel.locator(`[data-${card}-elesites]`);
      await expect(goLive).toBeEnabled();
      await context.setOffline(true);
      await goLive.click();
      await expect(panel.getByRole('status')).toHaveText(NO_ANSWER);
      await expect(goLive).toBeEnabled();
      await context.setOffline(false);
    });
  }
});
