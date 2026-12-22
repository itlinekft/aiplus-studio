import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { resolveCopy } from '../../src/lib/copy-resolver.ts';
import { menuTervUrl } from '../../src/lib/studio/studio-tab.ts';
import { STUDIO_UI_LANG_COOKIE } from '../../src/lib/studio/ui-lang.ts';
import { proba } from './helpers/berlo.ts';
import {
  CHROME_CONTENT_ALLOW,
  ajtoAllapot,
  beleptet,
  hungarianInChrome,
  setUiLang,
  studioUrl,
  varjAjtora,
} from './helpers/studio.ts';

/**
 * `studio-i18n-en` 1.1 — the Studio's UI language (design D1, D2): the editor's choice, kept in a per-browser cookie,
 * read only by the Studio, independent of the site's content languages.
 *
 * ⚠ The Cowork run on a Windows test machine is the person's path (`.claude/rules/test-in-cowork.md`, task 4.2); this spec proves the
 * code path.
 */

const LAP = process.env.STUDIO_E2E_LAP ?? proba.studioLap;
const SZERKESZTO = process.env.STUDIO_E2E_EDITOR ?? 'e2e-szerkeszto';

const wrapperLang = (page: Page) => page.locator('[data-studio-ui-lang]').first().getAttribute('lang');

async function uiLangCookie(context: BrowserContext) {
  return (await context.cookies()).find((c) => c.name === STUDIO_UI_LANG_COOKIE);
}

async function switchTo(page: Page, lang: 'hu' | 'en') {
  await page.locator(`[data-ui-lang-switch] [data-ui-lang="${lang}"]`).click();
  await expect(page.locator('[data-studio-ui-lang]').first()).toHaveAttribute('lang', lang);
}

test.describe('REQ-STUDIO-UI-LANG-001: no choice yet is Hungarian, whatever the browser says', () => {
  test.use({ locale: 'en-US', extraHTTPHeaders: { 'Accept-Language': 'en-US,en;q=0.9' } });

  test('an English browser still gets the Hungarian Studio', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ mod: 'agent' }));
    expect(await wrapperLang(page)).toBe('hu');
    await expect(page.locator('[data-ui-lang-switch]')).toHaveAttribute('data-ui-lang-switch', 'hu');
    expect(await uiLangCookie(context)).toBeUndefined();
  });
});

test.describe('REQ-STUDIO-UI-LANG-002: the editor chooses, every Studio path follows @smoke', () => {
  test('English on /studio, /en/studio and /hu/studio; Magyar brings it back', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto('/studio?mod=teljes');
    await switchTo(page, 'en');
    const c = await uiLangCookie(context);
    expect(c?.value).toBe('en');
    expect(c?.path).toBe('/');
    // The tab row is the Studio's own text: English, on a site whatever its content languages (the resolver never
    // reads the route's locale, so a `locales: ["hu"]` site gets the same; `copy-resolver.test.ts`).
    await expect(page.getByRole('tab', { name: 'Contents' })).toBeVisible();

    for (const ut of ['/studio/', '/en/studio/', '/hu/studio/']) {
      const v = await page.request.get(`${ut}?mod=teljes`);
      if (v.status() === 404) continue; // a site without that locale prefix: nothing to render
      expect(v.status(), ut).toBe(200);
      const html = await v.text();
      expect(html, ut).toContain('data-studio-ui-lang="en"');
    }

    await switchTo(page, 'hu');
    await expect(page.getByRole('tab', { name: 'Tartalmak' })).toBeVisible();
    expect((await uiLangCookie(context))?.value).toBe('hu');
  });
});

test.describe('REQ-STUDIO-UI-LANG-003: switching keeps the door, the unsaved state and shows no draft banner', () => {
  test.use({ viewport: { width: 420, height: 900 } });

  test('in the agent view with an unsaved edit', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    await page.evaluate(() => {
      (window as unknown as { __uiLangMarker: number }).__uiLangMarker = 42;
    });
    const w = await page.evaluate(() => window.itStudio!.seoIr('description', 'E2E: unsaved across the language switch.'));
    expect(w.ok).toBe(true);
    expect((await ajtoAllapot(page)).mentetlen).toBe(true);

    await switchTo(page, 'en');

    // No reload: the same window, the same door, the same unsaved work.
    expect(await page.evaluate(() => (window as unknown as { __uiLangMarker?: number }).__uiLangMarker)).toBe(42);
    expect(await page.evaluate(() => window.itStudio !== undefined)).toBe(true);
    expect((await ajtoAllapot(page)).mentetlen).toBe(true);
    // The refresh hands the editor a new page object with the same content: no "restore local draft" banner.
    await page.waitForTimeout(500);
    await expect(page.locator('[data-helyi-draft-ajanlat]')).toHaveCount(0);

    // Clean up: back to Hungarian, and drop the unsaved edit's local draft so later tests start clean.
    await switchTo(page, 'hu');
    await page.evaluate(() => window.localStorage.clear());
  });
});

test.describe('REQ-STUDIO-UI-LANG-004: the switch before there is an account', () => {
  for (const ut of ['/studio/belepes/', '/studio/meghivo/']) {
    test(`on ${ut}`, async ({ page }) => {
      await page.goto(ut);
      await expect(page.locator('[data-ui-lang-switch]')).toBeVisible();
      await switchTo(page, 'en');
      await page.reload();
      expect(await wrapperLang(page)).toBe('en');
      await switchTo(page, 'hu');
    });
  }
});

test.describe('REQ-STUDIO-UI-LANG-005: the preview renders under the site\'s locale', () => {
  test('an English Studio does not turn the preview English', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await context.addCookies([{ name: STUDIO_UI_LANG_COOKIE, value: 'en', url: baseURL! }]);
    const v = await page.request.get(`/studio/elonezet/${LAP}/`);
    expect(v.status()).toBe(200);
    const html = await v.text();
    expect(html).toMatch(/<html[^>]*\blang="hu"/);
    expect(html).not.toContain('data-studio-ui-lang');
    await context.clearCookies({ name: STUDIO_UI_LANG_COOKIE });
  });
});

/**
 * REQ-STUDIO-UI-LANG-006 — the English smoke subset (`studio-i18n-en` 4.1, spec "The English walk"): sign-in, the
 * overview, a draft and the publish step, with the cookie fixture `studio_ui_lang=en`. No Hungarian accented letter may
 * appear in the Studio chrome's visible text or accessible names.
 *
 * The allow-list (`CHROME_CONTENT_ALLOW` in `helpers/studio.ts`) is content, not chrome: the preview iframe (the site
 * under its own locale, REQ-STUDIO-UI-LANG-005), form controls and text areas (the editor's and the site's field
 * values) and elements marked `data-studio-content`. By text, `CHROME_CONTENT_ALLOW_TEXT` lets through the dev seed's
 * sample page titles (marker `MINTA:`) and its editor's display name. Nothing else is allowed: any further selector a
 * walk needs is added to `ALLOW` right here, with its reason.
 *
 * ⚠ This proves the code path headlessly; the person's path in the Cowork side pane is rehearsed on a Windows test machine (4.2).
 */
const ALLOW: readonly string[] = [...CHROME_CONTENT_ALLOW];

async function expectNoHungarian(page: Page, where: string) {
  const found = await hungarianInChrome(page, ALLOW);
  expect(found, `Hungarian text in the English Studio chrome: ${where}`).toEqual([]);
}

test.describe('REQ-STUDIO-UI-LANG-006: the English walk shows no Hungarian in the chrome @smoke', () => {
  test.use({ viewport: { width: 420, height: 900 } }); // the side pane's width: the agent view's door mounts there

  test('sign-in and invite pages', async ({ context, page, baseURL }) => {
    await setUiLang(context, baseURL!, 'en');
    for (const ut of ['/studio/belepes/', '/studio/meghivo/']) {
      await page.goto(ut);
      expect(await wrapperLang(page)).toBe('en');
      await expectNoHungarian(page, ut);
    }
  });

  test('overview, agent view, a draft and the publish step', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await setUiLang(context, baseURL!, 'en');

    for (const mod of ['teljes', 'agent'] as const) {
      await page.goto(studioUrl({ mod }));
      expect(await wrapperLang(page)).toBe('en');
      await expectNoHungarian(page, `overview, mod=${mod}`);
    }

    // The draft, in the agent view: the door mounts there, and an edit through it makes the draft the publish step takes out.
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    await expectNoHungarian(page, `page ${LAP}, agent view`);
    const w = await page.evaluate(() => window.itStudio!.seoIr('description', 'E2E: English walk draft.'));
    expect(w.ok).toBe(true);
    await expectNoHungarian(page, `page ${LAP}, agent view with an unsaved edit`);

    // The same page in the full view: the preview tab and the field tree tab.
    for (const tab of [undefined, 'lapok']) {
      await page.goto(studioUrl({ lap: LAP, mod: 'teljes', tab }));
      expect(await wrapperLang(page)).toBe('en');
      await expectNoHungarian(page, `page ${LAP}, full view, tab ${tab ?? 'preview'}`);
    }

    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    // Save the draft (the publish step is closed until a saved draft exists), then open the publish step.
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const publish = page.getByRole('button', { name: 'Publish…', exact: true });
    await expect(publish).toBeEnabled({ timeout: 15_000 });
    await expectNoHungarian(page, `page ${LAP}, saved draft`);
    await publish.click();
    await expect(page.getByText(/^Publishing \//)).toBeVisible();
    await expectNoHungarian(page, 'the publish step');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();

    // The discard step, which is also the clean-up: the dev store keeps no draft behind.
    await page.locator('[data-tovabbiak]').click();
    await page.locator('[data-tovabbiak-lista]').getByRole('button', { name: 'Discard…' }).click();
    await expect(page.getByText(/^Discard the draft of \//)).toBeVisible();
    await expectNoHungarian(page, 'the discard step');
    await page.getByRole('button', { name: 'Yes, discard it' }).click();
    await expect(publish).toBeDisabled({ timeout: 15_000 });
    await page.evaluate(() => window.localStorage.clear());
  });
});

/**
 * The HU↔EN switch in the agent view's Menü tab, each way followed by an address-bar reload: the copy, the address and
 * the status line. The menu under test has a parent whose first drop-down row follows its label.
 */
test.describe('REQ-STUDIO-UI-LANG-007: the Menü tab keeps the language and the address across a switch and a reload', () => {
  test.use({ viewport: { width: 420, height: 900 } });

  const HINT = { hu: 'Követi a menüpont nevét.', en: "Follows the entry's label." } as const;
  const HU_ACCENT = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;
  const NO_CHANGE = {
    hu: resolveCopy('studio.menuPlan.noChange', {}, 'hu'),
    en: resolveCopy('studio.menuPlan.noChange', {}, 'en'),
  } as const;

  /** A parent with no first-row text of its own in the stored menu: made here when the seed has none (the dev store is disposable). */
  async function followingParent(page: Page) {
    const rows = page.locator('[data-menu-elso-sor-sor]');
    await expect(page.locator('[data-nav-pont]').first()).toBeVisible();
    // `npm run dev`'s overlay badge sits over the sticky save bar at this width and takes the click.
    await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
    if ((await rows.count()) === 0) {
      // The dev seed's menu has a single top entry: give it a planned child through the new-item form.
      const form = page.locator('[data-menu-new-item]');
      await form.locator('select').nth(1).selectOption({ index: 1 });
      const inputs = form.locator('input');
      for (let i = 0; i < (await inputs.count()); i++) await inputs.nth(i).fill(`E2E child ${i + 1}`);
      await form.locator('button').click();
    }
    await expect(rows.first()).toBeVisible();
    const auto = rows.first().locator('[data-menu-first-row-auto]');
    if (await auto.isEnabled()) await auto.click();
    const save = page.locator('[data-menu-save-bar] button[data-variant="primary"]');
    if (await save.isEnabled()) {
      await save.click();
      await expect(save).toBeDisabled({ timeout: 15000 });
    }
    const key = await rows.first().getAttribute('data-menu-elso-sor-sor');
    return page.locator(`[data-menu-elso-sor-sor="${key}"]`);
  }

  test('English and back, each with an address-bar reload', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto('/studio?mod=agent&tab=menu');
    const row = await followingParent(page);
    await expect(row.locator('[data-menu-first-row-follows="hu"]')).toHaveText(HINT.hu);

    for (const lang of ['en', 'hu'] as const) {
      await switchTo(page, lang);
      await page.goto(page.url());
      expect(await wrapperLang(page)).toBe(lang);
      const address = new URL(page.url());
      expect(address.searchParams.get('tab')).toBe('menu');
      expect(address.searchParams.get('mod')).toBe('agent');
      await expect(row.locator('[data-menu-first-row-follows="hu"]')).toHaveText(HINT[lang]);
      await expect(row.locator('[data-menu-first-row-auto]')).toBeDisabled();
      // The status line, if one is shown, is in the chosen language.
      for (const line of await page.locator('[data-menu-save-bar] [role="status"]').allTextContents()) {
        expect(HU_ACCENT.test(line), line).toBe(lang === 'hu');
      }
    }
  });

  test('a no-op plan link: the no-change sentence in both languages, the plan stays in the address', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    // The first top entry moved to where it already is, addressed by the label the tab shows.
    await page.goto('/studio?mod=agent&tab=menu');
    const first = page.locator('[data-nav-pont]').first();
    await expect(first).toBeVisible();
    const label = await first.locator('input').first().inputValue();
    await page.goto(menuTervUrl('', [{ fajta: 'mozgat', cel: label, szulo: null, pozicio: 0 }]));
    const banner = page.locator('[data-menu-plan-state="noChange"]');
    const plan = new URL(page.url()).searchParams.get('menuTerv');
    expect(plan).not.toBeNull();

    await expect(banner).toHaveText(NO_CHANGE.hu);
    await expect(page.getByText('el van mentve')).toHaveCount(0);

    await switchTo(page, 'en');
    await page.goto(page.url());
    expect(await wrapperLang(page)).toBe('en');
    await expect(banner).toHaveText(NO_CHANGE.en);
    expect(new URL(page.url()).searchParams.get('menuTerv')).toBe(plan);

    await switchTo(page, 'hu');
  });
});
