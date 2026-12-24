import { expect, test, type Browser, type Page } from '@playwright/test';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { archivalSavon, beleptet, keepFiles, seotIrDraftba, studioUrl, varjAjtora } from './helpers/studio.ts';
import { proba, ujLapUt } from './helpers/berlo.ts';

/**
 * The three data-loss findings of the 2026-12-24 screen audit (studio-content S1), clicked through the real screens.
 *
 * ⚠ WRITES into the running instance's throwaway store (`npm run studio:dev`, `STUDIO_CONTENT_DIR`).
 */
const DIR = process.env.STUDIO_CONTENT_DIR ?? '';
const read = (key: string) => JSON.parse(readFileSync(join(DIR, key), 'utf8'));
const MESSAGES = JSON.parse(readFileSync('messages/mag/hu.json', 'utf8'));
const STALE: string = MESSAGES.studio.companySettings.conflictForm;
const SAVED: string = MESSAGES.studio.company.saved;

test.skip(DIR === '', 'needs STUDIO_CONTENT_DIR of the running instance');

let restoreCompany = () => {};
test.beforeAll(() => {
  if (DIR !== '') restoreCompany = keepFiles(DIR, ['ceg.json']);
});
test.afterAll(() => restoreCompany());

async function companyForm(browser: Browser, baseURL: string, editorId: string): Promise<Page> {
  const context = await browser.newContext({ baseURL });
  await beleptet(context, { editorId, baseURL });
  const page = await context.newPage();
  expect((await page.goto(studioUrl({ tab: 'ceg' })))?.status()).toBe(200);
  await page.waitForLoadState('networkidle');
  return page;
}

const save = (page: Page) => page.locator('[data-ceg-mentes]').click();
const status = (page: Page) => page.locator('[data-ceg-panel] [role="status"]');

test('S1-TWO-EDITORS: a save from a form opened before the colleague saved is refused', async ({ browser, baseURL }) => {
  rmSync(join(DIR, 'ceg.json'), { force: true });
  const a = await companyForm(browser, baseURL!, 'dev-publikalo');
  const b = await companyForm(browser, baseURL!, 'dev-admin');
  await a.locator('[data-ceg-mezo="telefon"]').fill('+36 1 555 0101');
  await save(a);
  await expect(status(a)).toHaveText(SAVED);
  await b.locator('[data-ceg-mezo="email"]').fill('masodik@kavezo.example');
  await save(b);
  await expect(status(b)).toHaveText(STALE);
  expect(read('ceg.json')).toEqual({ v: 1, telefon: '+36 1 555 0101' });
  // the same editor saves again from their own form: not read as a colleague's change
  await a.locator('[data-ceg-mezo="email"]').fill('elso@kavezo.example');
  await save(a);
  await expect.poll(() => read('ceg.json').email).toBe('elso@kavezo.example');
  await a.context().close();
  await b.context().close();
});

test('S1-DESCRIPTION: emptying the Hungarian description keeps the English one', async ({ browser, baseURL }) => {
  rmSync(join(DIR, 'ceg.json'), { force: true });
  const page = await companyForm(browser, baseURL!, 'dev-publikalo');
  const hu = page.locator('[data-ceg-mezo="leiras"]');
  const en = page.locator('[data-ceg-mezo="leiras-en"]');
  test.skip((await en.count()) === 0, 'a Hungarian-only site has no English description');
  await hu.fill('Kávépörkölő.');
  await en.fill('A coffee roaster.');
  await save(page);
  await expect(status(page)).toHaveText(SAVED);
  await hu.fill('');
  await save(page);
  await expect.poll(() => read('ceg.json').leiras).toEqual({ en: 'A coffee roaster.' });
  await page.reload();
  await expect(en).toHaveValue('A coffee roaster.');
  await expect(hu).toHaveValue('');
  await page.context().close();
});

test('S1-ARCHIVE: archive, restore, archive again keeps the draft, and the restored draft opens', async ({ context, page, baseURL }) => {
  await beleptet(context, { editorId: 'dev-publikalo', baseURL: baseURL! });
  const path = ujLapUt('e2e-s1');
  const base = path.replaceAll('/', '__');
  const draftKey = `pages-draft/${base}.hu.json`;
  const archived = `pages-archive/${base}.hu.saved-draft.json`;

  await page.goto(studioUrl({ lap: proba.studioLap, tab: 'lapok' }));
  await varjAjtora(page);
  expect(await page.evaluate((u) => window.itStudio!.lapKlonoz(u), path)).toMatchObject({ ok: true });
  await seotIrDraftba(page, path, ['hu']);
  await expect.poll(() => existsSync(join(DIR, draftKey))).toBe(true);
  const draft = read(draftKey);

  await archivalSavon(page, path);
  await expect.poll(() => existsSync(join(DIR, archived))).toBe(true);
  expect(existsSync(join(DIR, draftKey))).toBe(false);

  await page.goto(studioUrl({ tab: 'lapok' }));
  await page.locator(`[data-archivum-visszaallit="${path}"]`).click();
  await page.locator('[data-torles-igen]').click();
  await expect.poll(() => existsSync(join(DIR, draftKey)), { timeout: 60_000 }).toBe(true);
  expect(read(draftKey)).toEqual(draft);
  expect(read(`pages/${base}.hu.json`).publishAt).toBe(null);

  // the restored draft opens: the Studio shows the draft's search title
  await page.goto(studioUrl({ lap: path, tab: 'seo' }));
  await expect.poll(() => page.locator('input, textarea').evaluateAll((els, title) => els.some((e) => (e as HTMLInputElement).value === title), draft.seo.title)).toBe(true);

  await archivalSavon(page, path);
  await expect.poll(() => existsSync(join(DIR, archived))).toBe(true);
  expect(read(archived)).toEqual(draft);
  expect(existsSync(join(DIR, draftKey))).toBe(false);
});
