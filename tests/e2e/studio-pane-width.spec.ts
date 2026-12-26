import { expect, test } from '@playwright/test';

import { beleptet, studioUrl, varjAjtora } from './helpers/studio.ts';

/**
 * The full view's "Current content" tab of a page must not scroll sideways in the Cowork side pane (about 388 px)
 * (SSP-1, docs/beta/2026-12-25-studio-screen-polish-test-log.md). It writes no content (only the editor's screen
 * language). The sample page holds no uploaded image, so the second check places an unbroken line into every list and
 * group of the field tree: what an image address did to a real gallery page.
 */
const EDITOR = process.env.STUDIO_E2E_EDITOR ?? 'dev-publikalo';
const PAGE = process.env.STUDIO_E2E_LAP ?? 'szolgaltatasok/minta';

test.describe.configure({ timeout: 90_000 });
test.use({ viewport: { width: 388, height: 900 } });

for (const locale of ['hu', 'en']) {
  test(`PANE-WIDTH: the page's current content fits the pane (${locale})`, async ({ page, context, baseURL }) => {
    await beleptet(context, { editorId: EDITOR, baseURL: baseURL! });
    expect((await page.goto(studioUrl({ lap: PAGE, tab: 'lapok' })))?.status()).toBe(200);
    // signed in, and the editor of the page is up: without this a sign-in page would pass the width check
    await varjAjtora(page);
    // the Studio's own language (the header switch), not the site's locale
    await page.locator(`[data-ui-lang-switch] [data-ui-lang="${locale}"]`).click();
    await expect(page.locator('[data-ui-lang-switch]')).toHaveAttribute('data-ui-lang-switch', locale);
    await page.reload();
    await varjAjtora(page);
    await page.waitForLoadState('networkidle');
    const measured = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      // the outermost boxes that stick out, leaving out what a scrolling or clipping ancestor holds in
      const held = (el: Element) => {
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          if (getComputedStyle(p).overflowX !== 'visible') return true;
        }
        return false;
      };
      const out = [...document.body.querySelectorAll('*')]
        .filter((el) => el.getBoundingClientRect().right > width + 1 && !held(el))
        .slice(0, 12)
        .map((el) => `${el.tagName.toLowerCase()} right=${Math.round(el.getBoundingClientRect().right)} ${[...el.attributes].map((a) => `${a.name}="${a.value.slice(0, 80)}"`).join(' ')}`);
      return { scroll: document.documentElement.scrollWidth, width, out };
    });
    expect(measured.scroll, JSON.stringify(measured, null, 1)).toBeLessThanOrEqual(measured.width);

    const stretched = await page.evaluate(() => {
      const sets = [...document.querySelectorAll('[data-szerkeszto-blokk] fieldset')];
      for (const set of sets) {
        const line = document.createElement('div');
        line.style.cssText = 'white-space:nowrap;overflow:hidden';
        line.textContent = 'x'.repeat(200);
        set.append(line);
      }
      return { sets: sets.length, scroll: document.documentElement.scrollWidth, width: document.documentElement.clientWidth };
    });
    expect(stretched.sets).toBeGreaterThan(0);
    expect(stretched.scroll).toBeLessThanOrEqual(stretched.width);
  });
}
