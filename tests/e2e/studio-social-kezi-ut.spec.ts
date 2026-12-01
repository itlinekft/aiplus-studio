import { expect, test } from '@playwright/test';

import { beleptet } from './helpers/studio.ts';
import { posztFajl, posztIdk, posztSeed, posztTakarit, socialKartya } from './helpers/social.ts';

/**
 * THE SOCIAL MANUAL PATH — `kozossegi-kezi-ut` 2.6. The person's buttons on the Közösségi tab, pressed in the browser
 * against a running Studio, with the stored post read back from the throwaway file store.
 *
 * | REQ-ID          | requirement (openspec/changes/kozossegi-kezi-ut/specs/studio-social-drafts/spec.md) |
 * |-----------------|------------------------------------------------------------------------------------|
 * | REQ-SOCIAL-101  | An approved post can go back to draft                                              |
 * | REQ-SOCIAL-102  | A rework note returns the post to draft and reaches the agent                      |
 * | REQ-SOCIAL-103  | An overdue approved post is shown, never stored                                    |
 * | REQ-SOCIAL-104  | A post can be duplicated as a new draft                                            |
 * | REQ-SOCIAL-105  | Each image may carry an alt text, and it travels with the post                     |
 *
 * The sixth requirement (the reminder at the planned time) has no Studio surface: it is the editor skill's, rehearsed
 * in Cowork (task 4.3) and pinned by `services/provisioner/src/editor-patches.test.ts`.
 *
 * ⚠ WRITES POSTS into the running instance's throwaway store (`npm run studio:dev`); every post a test wrote is
 * removed in `finally`. Invented data only.
 */
const SZERKESZTO = process.env.STUDIO_E2E_EDITOR ?? 'e2e-szerkeszto';

test.describe('kozossegi-kezi-ut: the manual path on the Közösségi tab', () => {
  let elotte: Set<string>;
  test.beforeEach(async ({ context, baseURL }) => {
    elotte = posztIdk();
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
  });
  test.afterEach(() => posztTakarit(elotte));

  test('REQ-SOCIAL-101: „Vissza piszkozatba” takes an approval back and keeps the text', async ({ page }) => {
    const id = await posztSeed({ szoveg: 'E2E: elkészült az új műhelyünk.', jovahagyva: true });
    const kartya = await socialKartya(page, id, 'jovahagyva');
    await kartya.locator('[data-social-vissza-piszkozatba]').click();
    await expect.poll(() => posztFajl(id)?.allapot).toBe('draft');
    const p = posztFajl(id)!;
    expect(p.jovahagyta ?? null).toBeNull();
    expect(p.szoveg).toBe('E2E: elkészült az új műhelyünk.');
  });

  test('REQ-SOCIAL-102: „Átírást kérek” stores the note, shows it, and the post is a draft', async ({ page }) => {
    const id = await posztSeed({ szoveg: 'E2E: nyitva tartás ünnepek alatt.', jovahagyva: true });
    const kartya = await socialKartya(page, id, 'jovahagyva');
    await kartya.locator('[data-social-atiras]').click();
    await kartya.locator('[data-social-atiras-szoveg]').fill('Rövidebben, és a telefonszám kerüljön a végére.');
    await kartya.locator('[data-social-atiras-igen]').click();
    await expect.poll(() => posztFajl(id)?.allapot).toBe('draft');
    expect(JSON.stringify(posztFajl(id)?.visszajelzes)).toContain('telefonszám kerüljön a végére');
    const draft = await socialKartya(page, id, 'draft');
    await expect(draft.locator('[data-social-visszajelzes]')).toContainText('telefonszám kerüljön a végére');
  });

  test('REQ-SOCIAL-103: an approved post 30 minutes past its time shows „Lejárt”, and nothing is stored', async ({ page }) => {
    const ido = new Date(Date.now() - 30 * 60_000).toISOString();
    const id = await posztSeed({ szoveg: 'E2E: holnap nyílt nap.', tervezettIdo: ido, orakkalElobb: 2, jovahagyva: true });
    const tarolt = JSON.stringify(posztFajl(id));
    const kartya = await socialKartya(page, id, 'jovahagyva');
    await expect(kartya.locator('[data-social-lejart]')).toBeVisible();
    await expect(page.locator('[data-social-lejart-szam]')).toBeVisible();
    expect(JSON.stringify(posztFajl(id)), 'reading changes nothing in the store').toBe(tarolt);
    expect(tarolt).not.toContain('lejart');
  });

  test('REQ-SOCIAL-104: „Másolat új piszkozatként” writes a new draft with the same text and leaves the source', async ({ page }) => {
    const id = await posztSeed({ szoveg: 'E2E: őszi akció a szerviznél.', jovahagyva: true });
    const kartya = await socialKartya(page, id, 'jovahagyva');
    await kartya.locator('[data-social-masolat]').click();
    await expect.poll(() => [...posztIdk()].filter((n) => !elotte.has(n) && n !== id).length).toBe(1);
    const ujId = [...posztIdk()].find((n) => !elotte.has(n) && n !== id)!;
    const uj = posztFajl(ujId)!;
    expect(uj.allapot).toBe('draft');
    expect(uj.szoveg).toBe('E2E: őszi akció a szerviznél.');
    expect(posztFajl(id)?.allapot, 'the source keeps its state').toBe('jovahagyva');
  });

  test('REQ-SOCIAL-105: the image alt text is stored and shown with a „Másolás” button', async ({ page }) => {
    const id = await posztSeed({ szoveg: 'E2E: az új bemutatóterem.', alt: 'Világos bemutatóterem két kanapéval.' });
    expect(JSON.stringify(posztFajl(id)?.altok)).toContain('Világos bemutatóterem két kanapéval.');
    const kartya = await socialKartya(page, id, 'draft');
    await expect(kartya.locator('[data-social-alt="1"]')).toContainText('Világos bemutatóterem két kanapéval.');
    await expect(kartya.locator('[data-social-alt-masol="1"]')).toHaveText('Másolás');
  });
});
