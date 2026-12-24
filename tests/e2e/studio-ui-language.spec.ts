import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import { resolveCopy } from '../../src/lib/copy-resolver.ts';
import { menuTervUrl } from '../../src/lib/studio/studio-tab.ts';
import { PENDING_SWITCH_KEY } from '../../src/lib/studio/ui-lang-pending.ts';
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
      // The reload comes while the done text still shows, so the loaded page sends the pick again: the write is answered
      // here, because there is no session for the real route.
      await page.route('**/api/studio/ui-lang/', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, stored: true }) }),
      );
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
    // The unsaved edit left the page, so the agent view offers it back (studio-screen-polish 1.8): restore it in English.
    const offer = page.locator('[data-helyi-draft-ajanlat]');
    await expect(offer).toBeVisible({ timeout: 15_000 });
    await expectNoHungarian(page, `page ${LAP}, agent view, the stored-draft offer`);
    await offer.getByRole('button', { name: 'Restore it', exact: true }).click();
    await expect(offer).toHaveCount(0);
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

  // These cases load the address while the done text still shows, so the loaded page sends the pick again. The write is
  // answered here: the account side is not what they prove, and the route's ten writes per editor are needed below.
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/studio/ui-lang/', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, stored: true }) }),
    );
  });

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

/**
 * `studio-ui-language-switch-fast` group 3 — the press is answered at once (design D3, D4). A local refresh lands in
 * well under 300 ms and would hide the status line, so the RSC refresh and the account write are held with `page.route`
 * (no test-only code in the app). The write is answered here (`route.fulfill`) wherever the account side is not what
 * the case proves: the route allows ten writes per editor per five minutes, and the earlier cases of this file already
 * spend seven. Only (g) reaches the real route, and it puts the account back to Hungarian.
 */
test.describe('REQ-STUDIO-UI-LANG-008: the switch answers the press at once, and says how it ended', () => {
  test.use({ viewport: { width: 420, height: 900 } });

  const STATUS = {
    switching: { hu: resolveCopy('studio.uiLanguage.switchingToThis', {}, 'hu'), en: resolveCopy('studio.uiLanguage.switchingToThis', {}, 'en') },
    switched: { hu: resolveCopy('studio.uiLanguage.switchedToThis', {}, 'hu'), en: resolveCopy('studio.uiLanguage.switchedToThis', {}, 'en') },
    didNotComplete: resolveCopy('studio.uiLanguage.didNotComplete', {}, 'en'),
    tryAgain: resolveCopy('studio.uiLanguage.tryAgain', {}, 'en'),
    label: { hu: resolveCopy('studio.uiLanguage.label', {}, 'hu'), en: resolveCopy('studio.uiLanguage.label', {}, 'en') },
  } as const;
  const HOLD_MS = 3000;
  const WRITE = '**/api/studio/ui-lang/';

  const status = (page: Page) => page.locator('[data-ui-lang-status]');
  const button = (page: Page, lang: 'hu' | 'en') => page.locator(`[data-ui-lang-switch] [data-ui-lang="${lang}"]`);
  const frame = (page: Page) => page.locator('[data-studio-ui-lang]').first();

  function gate() {
    let open!: () => void;
    const shut = new Promise<void>((r) => (open = r));
    return { shut, open };
  }

  /** Holds every language write until `release`; `answer` answers it here instead of the route. */
  async function holdWrite(page: Page, answer?: { ok: boolean; stored: boolean }) {
    const g = gate();
    const bodies: string[] = [];
    await page.route(WRITE, async (route) => {
      bodies.push(route.request().postData() ?? '');
      await g.shut;
      if (answer === undefined) await route.continue();
      else await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer) });
    });
    return { release: g.open, bodies };
  }

  /** Holds (or aborts) the router's RSC refresh — not a prefetch — until `release`; `stop` lets later ones through. */
  async function holdRefresh(page: Page, mode: 'hold' | 'abort' = 'hold') {
    const g = gate();
    let armed = true;
    let seen = 0;
    const handler = async (route: import('@playwright/test').Route) => {
      const r = route.request();
      const h = r.headers();
      const isRefresh = (h['rsc'] === '1' || new URL(r.url()).searchParams.has('_rsc')) && h['next-router-prefetch'] === undefined;
      if (!armed || !isRefresh) return route.fallback();
      seen++;
      if (mode === 'abort') return route.abort();
      await g.shut;
      return route.fallback();
    };
    await page.route('**/*', handler);
    return {
      release: g.open,
      seen: () => seen,
      stop: async () => {
        armed = false;
        g.open();
        await page.unroute('**/*', handler);
      },
    };
  }

  /**
   * The button group's x, counted from the row's right edge (the row is `justify-end`): a page that grows past the
   * window adds a scrollbar, which moves everything by its width and is not the switch's doing (measured 2026-12-22:
   * 13.8 px at 390 px when the English page got taller).
   */
  const groupX = (el: Element) => {
    const row = el.closest('[data-studio-ui-sor]')!.getBoundingClientRect();
    return Math.round((row.right - el.getBoundingClientRect().x) * 100) / 100;
  };

  /** The Menü tab with a plan link open (the TL-6 case): the first top entry moved to where it already is. */
  async function openPlanLink(page: Page) {
    await page.goto('/studio?mod=agent&tab=menu');
    const first = page.locator('[data-nav-pont]').first();
    await expect(first).toBeVisible();
    const label = await first.locator('input').first().inputValue();
    await page.goto(menuTervUrl('', [{ fajta: 'mozgat', cel: label, szulo: null, pozicio: 0 }]));
    await expect(page.locator('[data-menu-plan-state]')).toBeVisible();
    // `npm run dev`'s overlay badge is not part of the Studio.
    await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
  }

  test('(a)(b) a slow refresh: status, dim and focus at once; labels flip before the write ends', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await openPlanLink(page);
    await expect(status(page)).toHaveCount(1);
    await expect(status(page)).toHaveText('');

    const write = await holdWrite(page, { ok: true, stored: true });
    const refresh = await holdRefresh(page);
    const t0 = Date.now();
    await button(page, 'en').click();
    await expect(status(page)).toHaveText(STATUS.switching.en, { timeout: 1000 });
    const pressToStatus = Date.now() - t0;
    await expect(status(page)).toHaveAttribute('lang', 'en');
    await expect(page.locator('[data-ui-lang-switch]')).toHaveAttribute('aria-busy', 'true');
    await expect
      .poll(() => page.locator('[data-studio-ui-sor] ~ *').first().evaluate((el) => Number(getComputedStyle(el).opacity)), { timeout: 1000 })
      .toBeCloseTo(0.55, 2);
    expect(await wrapperLang(page)).toBe('hu');
    await expect(button(page, 'en')).toBeFocused();
    await expect(button(page, 'en')).toHaveAttribute('aria-pressed', 'true');

    await page.waitForTimeout(Math.max(0, HOLD_MS - (Date.now() - t0)));
    expect(await wrapperLang(page)).toBe('hu');
    expect(refresh.seen()).toBeGreaterThan(0);
    const tRelease = Date.now();
    refresh.release();
    await expect(frame(page)).toHaveAttribute('lang', 'en');
    const pressToLang = Date.now() - t0;
    const releaseToLang = Date.now() - tRelease;
    // The labels flipped while the write is still held.
    expect(write.bodies).toEqual(['{"lang":"en"}']);
    await expect(page.locator('[data-ui-lang-switch]')).toHaveAttribute('aria-label', STATUS.label.en);
    await expect(status(page)).toHaveText(STATUS.switched.en);
    await expect(button(page, 'en')).toBeFocused();
    write.release();
    await expect(status(page)).toHaveText('', { timeout: 5000 });
    await expect
      .poll(() => page.locator('[data-studio-ui-sor] ~ *').first().evaluate((el) => Number(getComputedStyle(el).opacity)))
      .toBe(1);
    await refresh.stop();
    await page.unroute(WRITE);

    // (b) Magyar, the refresh held again.
    const write2 = await holdWrite(page, { ok: true, stored: true });
    const refresh2 = await holdRefresh(page);
    await button(page, 'hu').click();
    await expect(status(page)).toHaveText(STATUS.switching.hu, { timeout: 1000 });
    await expect(status(page)).toHaveAttribute('lang', 'hu');
    refresh2.release();
    await expect(frame(page)).toHaveAttribute('lang', 'hu');
    await expect(page.locator('[data-ui-lang-switch]')).toHaveAttribute('aria-label', STATUS.label.hu);
    await expect(status(page)).toHaveText(STATUS.switched.hu);
    write2.release();
    await expect(status(page)).toHaveText('', { timeout: 5000 });
    await refresh2.stop();

    const times = `press→status ${pressToStatus} ms, press→lang ${pressToLang} ms (refresh held ${HOLD_MS} ms), refresh release→lang ${releaseToLang} ms`;
    test.info().annotations.push({ type: 'measured', description: times });
    console.log(`[3.1] ${times}`);
  });

  test('(d) en → hu → en pressed quickly: the status follows, one frame flip, the last pick is written', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await openPlanLink(page);
    await page.evaluate(() => {
      const seq: string[] = [];
      const said: string[] = [];
      Object.assign(window, { __langSeq: seq, __statusSeq: said });
      const tick = () => {
        const l = document.querySelector('[data-studio-ui-lang]')?.getAttribute('lang') ?? '?';
        if (seq[seq.length - 1] !== l) seq.push(l);
        const t = document.querySelector('[data-ui-lang-status]')?.textContent ?? '';
        if (said[said.length - 1] !== t) said.push(t);
        requestAnimationFrame(tick);
      };
      tick();
    });
    const write = await holdWrite(page, { ok: true, stored: true });
    const refresh = await holdRefresh(page);
    const first = page.waitForRequest((r) => r.url().includes('/api/studio/ui-lang/'));

    await button(page, 'en').click();
    await expect(status(page)).toHaveText(STATUS.switching.en, { timeout: 1000 });
    await button(page, 'hu').click();
    await expect(status(page)).toHaveText(STATUS.switching.hu, { timeout: 1000 });
    await expect(button(page, 'hu')).toHaveAttribute('aria-pressed', 'true');
    await button(page, 'en').click();
    await expect(status(page)).toHaveText(STATUS.switching.en, { timeout: 1000 });
    await expect(button(page, 'en')).toHaveAttribute('aria-pressed', 'true');
    await expect(button(page, 'hu')).toHaveAttribute('aria-pressed', 'false');

    expect((await first).postData()).toBe('{"lang":"en"}');
    refresh.release();
    await expect(frame(page)).toHaveAttribute('lang', 'en');
    write.release();
    await expect(status(page)).toHaveText(STATUS.switched.en);
    // One write in flight, and the pick made during it equals the one sent: nothing more goes out.
    await page.waitForTimeout(500);
    expect(write.bodies.at(-1)).toBe('{"lang":"en"}');
    expect(await page.evaluate(() => (window as unknown as { __langSeq: string[] }).__langSeq)).toEqual(['hu', 'en']);
    // Between the quick presses the status never says the switch did not complete.
    const said = await page.evaluate(() => (window as unknown as { __statusSeq: string[] }).__statusSeq);
    expect(said).not.toContain(STATUS.didNotComplete);
    expect(said.filter((t) => t !== '')).toEqual([STATUS.switching.en, STATUS.switching.hu, STATUS.switching.en, STATUS.switched.en]);
    const cookies = (await context.cookies()).filter((c) => c.name === STUDIO_UI_LANG_COOKIE);
    expect(cookies.map((c) => c.value)).toEqual(['en']);
    test.info().annotations.push({ type: 'measured', description: `writes sent ${write.bodies.length}: ${write.bodies.join(' ')}` });
    await refresh.stop();
  });
  test('(e) the refresh never lands: Next loads the page in full, in the new language', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await openPlanLink(page);
    await page.evaluate(() => Object.assign(window, { __sameDocument: true }));
    const write = await holdWrite(page, { ok: true, stored: true });
    write.release();
    const refresh = await holdRefresh(page, 'abort');
    const loaded = page.waitForEvent('load');
    await button(page, 'en').click();
    // Measured 2026-12-22 (Next 16.2.11): an aborted RSC refresh is not an end state on the page; the router falls back
    // to a full document load of the same address, which renders with the new cookie.
    await loaded;
    await expect(frame(page)).toHaveAttribute('lang', 'en');
    // The loaded page takes the pending press over: the done text, then nothing. Its re-send hits the released write.
    await expect(status(page)).toHaveText(STATUS.switched.en);
    await expect(status(page)).toHaveText('', { timeout: 5000 });
    await expect.poll(() => write.bodies.length).toBeGreaterThanOrEqual(2);
    expect(write.bodies.at(-1)).toBe('{"lang":"en"}');
    const sameDocument = await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument === true);
    test.info().annotations.push({ type: 'measured', description: `aborted refresh: same document ${sameDocument}, lang en, refreshes aborted ${refresh.seen()}` });
    expect(sameDocument).toBe(false);
    expect(new URL(page.url()).searchParams.get('menuTerv')).not.toBeNull();
    await expect(page.locator('[data-ui-lang-retry]')).toHaveCount(0);
    await refresh.stop();
  });

  test('(e1) the refresh lands without the pick: it says so, and „Try again” lands the labels', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await openPlanLink(page);
    const write = await holdWrite(page, { ok: true, stored: true });
    write.release();
    // The browser does not keep the new cookie, so the refresh renders the old language.
    const keepCookie = (keep: boolean) =>
      page.evaluate(([name, keep]) => {
        const real = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')!;
        if (keep) return void delete (document as { cookie?: string }).cookie;
        Object.defineProperty(document, 'cookie', {
          configurable: true,
          get: () => real.get!.call(document),
          set: (v: string) => (v.startsWith(`${name}=`) ? undefined : real.set!.call(document, v)),
        });
      }, [STUDIO_UI_LANG_COOKIE, keep] as const);
    await keepCookie(false);
    await page.evaluate(() => Object.assign(window, { __sameDocument: true }));
    await button(page, 'en').click();
    await expect(status(page)).toHaveText(STATUS.didNotComplete, { timeout: 15_000 });
    expect(await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument)).toBe(true);
    expect(await wrapperLang(page)).toBe('hu');
    const retry = page.locator('[data-ui-lang-retry]');
    await expect(retry).toHaveText(STATUS.tryAgain);
    // At the pane's narrowest width the sentence is whole and „Try again” is on screen; the buttons have not moved.
    const x = () => page.locator('[data-ui-lang-switch]').evaluate(groupX);
    const atWide = await x();
    await page.setViewportSize({ width: 390, height: 900 });
    const at390 = await x();
    await expect.poll(() => status(page).locator('span').last().evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(retry).toBeInViewport({ ratio: 1 });
    test.info().annotations.push({ type: 'measured', description: `did-not-complete x at 420 ${atWide}, at 390 ${at390}` });

    await keepCookie(true);
    await retry.click();
    // The retry button unmounts; focus stays on the switch, not on the page.
    await expect(button(page, 'en')).toBeFocused();
    await expect(frame(page)).toHaveAttribute('lang', 'en');
    await expect(status(page)).toHaveText(STATUS.switched.en);
    await expect(retry).toHaveCount(0);
    expect(await x()).toBeCloseTo(at390, 0);
  });

  test('(e2) „Try again” after a write that was not saved shows the switch until the answer', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await openPlanLink(page);
    const refused = await holdWrite(page, { ok: false, stored: false });
    refused.release();
    await button(page, 'en').click();
    await expect(frame(page)).toHaveAttribute('lang', 'en');
    const notSaved = resolveCopy('studio.uiLanguage.notSaved', {}, 'en');
    await expect(status(page)).toHaveText(notSaved);
    await page.setViewportSize({ width: 390, height: 900 });
    await expect.poll(() => status(page).locator('span').last().evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.unroute(WRITE);
    const again = await holdWrite(page, { ok: true, stored: true });
    await page.locator('[data-ui-lang-retry]').click();
    await expect(button(page, 'en')).toBeFocused();
    await expect(status(page)).toHaveText(STATUS.switching.en, { timeout: 1000 });
    again.release();
    await expect(status(page)).toHaveText('', { timeout: 5000 });
    expect(again.bodies).toEqual(['{"lang":"en"}']);
  });

  for (const width of [390, 1280]) {
    test(`(f) the buttons stay where they were, before, during and after, at ${width} px`, async ({ context, page, baseURL }) => {
      await page.setViewportSize({ width, height: 900 });
      await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
      await openPlanLink(page);
      const x = () => page.locator('[data-ui-lang-switch]').evaluate(groupX);
      const before = await x();
      const write = await holdWrite(page, { ok: true, stored: true });
      const refresh = await holdRefresh(page);
      await button(page, 'en').click();
      await expect(status(page)).toHaveText(STATUS.switching.en, { timeout: 1000 });
      const during = await x();
      refresh.release();
      await expect(frame(page)).toHaveAttribute('lang', 'en');
      await expect(status(page)).toHaveText(STATUS.switched.en);
      const after = await x();
      write.release();
      await expect(status(page)).toHaveText('', { timeout: 5000 });
      const cleared = await x();
      test.info().annotations.push({ type: 'measured', description: `x at ${width}: ${before} / ${during} / ${after} / ${cleared}` });
      for (const v of [during, after, cleared]) expect(v).toBeCloseTo(before, 0);
      await refresh.stop();
    });
  }

  test('(g) a same-tab navigation right after the press: the write still lands', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto('/studio?mod=agent&tab=menu');
    await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
    const g = gate();
    const answered: string[] = [];
    let real: { status: number; body: unknown } | undefined;
    let requests = 0;
    await page.route(WRITE, async (route) => {
      const sent = route.request().postData() ?? '';
      const isPress = ++requests === 1;
      await g.shut;
      if (isPress) {
        // The real route answers; the test reads its answer on the way back.
        const res = await route.fetch();
        real = { status: res.status(), body: await res.json() };
        // The page that asked is gone by now.
        await route.fulfill({ response: res }).catch(() => {});
      } else {
        // The loaded page sends the pick again: answered here, so it spends none of the route's writes.
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, stored: true }) });
      }
      answered.push(sent);
    });
    const seen = page.waitForResponse((r) => r.url().includes('/api/studio/ui-lang/'), { timeout: 5000 }).then(
      (r) => r.status(),
      () => 'not observed',
    );
    await button(page, 'en').click();
    const link = page.getByRole('navigation').getByRole('link').first();
    const href = (await link.getAttribute('href'))!;
    await link.click();
    await page.waitForURL((u) => u.pathname + u.search === href);
    g.open();
    // The press and the loaded page's re-send of it: both are answered before the route is lifted.
    await expect.poll(() => answered.length).toBeGreaterThanOrEqual(2);
    expect(answered.at(-1)).toBe('{"lang":"en"}');
    await expect.poll(() => real).toEqual({ status: 200, body: { ok: true, stored: true } });
    const observed = await seen;
    test.info().annotations.push({ type: 'measured', description: `navigated to ${href}; route answer 200 {ok:true}; page.waitForResponse: ${observed}` });
    console.log(`[3.3g] navigated to ${href}; page.waitForResponse: ${observed}`);
    await page.unroute(WRITE);
    // Put the account back to Hungarian, through the real route.
    await expect(frame(page)).toHaveAttribute('lang', 'en');
    const back = page.waitForResponse(
      (r) => r.url().includes('/api/studio/ui-lang/') && r.request().postData() === '{"lang":"hu"}',
    );
    await switchTo(page, 'hu');
    expect(await (await back).json()).toEqual({ ok: true, stored: true });
  });

  /**
   * A full load in the same tab replaces the page while the press has not ended. Every write here is answered by the
   * test: the route's ten writes per editor per five minutes are spent by the cases above.
   */
  test.describe('a page load in the same tab ends the press', () => {
    const NO_CHANGE_EN = resolveCopy('studio.menuPlan.noChange', {}, 'en');
    const ok = { ok: true, stored: true };

    const marker = (page: Page) => page.evaluate((key) => window.sessionStorage.getItem(key), PENDING_SWITCH_KEY);
    const focusOnSwitch = (page: Page) =>
      page.evaluate(() => document.activeElement?.closest('[data-ui-lang-switch], [data-ui-lang-retry]') != null);

    /** Records the language writes the page sends from here on. */
    function writeRequests(page: Page) {
      const sent: string[] = [];
      page.on('request', (r) => {
        if (r.url().includes('/api/studio/ui-lang/')) sent.push(r.postData() ?? '');
      });
      return sent;
    }

    /** Starts a reload and hands back the promise of its `load`; the caller decides what to release meanwhile. */
    async function startReload(page: Page) {
      const loaded = page.waitForEvent('load');
      await page.evaluate(() => window.location.reload());
      return { loaded };
    }

    /** A load with nothing to say: hydrated, an empty status, and nothing sent. */
    async function expectSilentLoad(page: Page, sent: readonly string[]) {
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1000);
      await expect(status(page)).toHaveText('');
      expect(sent).toEqual([]);
    }

    test('(a) a reload while switching: the loaded page says it is done, then clears', async ({ context, page, baseURL }) => {
      await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
      await openPlanLink(page);
      const write = await holdWrite(page, ok);
      write.release();
      const refresh = await holdRefresh(page);
      await button(page, 'en').click();
      await expect(status(page)).toHaveText(STATUS.switching.en, { timeout: 1000 });

      // The refresh stays held until the new page is there: landing on the old one would end the press there.
      const { loaded } = await startReload(page);
      await loaded;
      await refresh.stop();
      await expect(frame(page)).toHaveAttribute('lang', 'en');
      await expect(status(page)).toHaveText(STATUS.switched.en);
      await expect(status(page)).toHaveText('', { timeout: 5000 });
      expect(await focusOnSwitch(page)).toBe(false);
    });

    test('(b) a reload with no press: no status line, nothing written', async ({ context, page, baseURL }) => {
      await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
      await openPlanLink(page);
      const sent = writeRequests(page);
      await page.reload();
      await expectSilentLoad(page, sent);
    });

    test('(b1) a marker older than a minute: removed, no status line, nothing written', async ({ context, page, baseURL }) => {
      await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
      await openPlanLink(page);
      await page.evaluate(
        (key) => window.sessionStorage.setItem(key, JSON.stringify({ lang: 'en', at: Date.now() - 61_000 })),
        PENDING_SWITCH_KEY,
      );
      const sent = writeRequests(page);
      await page.reload();
      // The read removes it: the switch has mounted, so the empty status below is its answer.
      await expect.poll(() => marker(page)).toBeNull();
      await expectSilentLoad(page, sent);
    });

    test('(c) a queued pick: the loaded page sends it only after the old write has had time to end', async ({ context, page, baseURL }) => {
      test.setTimeout(60_000);
      await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
      await openPlanLink(page);
      const starts: { body: string; at: number }[] = [];
      const answers: { body: string; at: number }[] = [];
      await page.route(WRITE, async (route) => {
        const body = route.request().postData() ?? '';
        starts.push({ body, at: Date.now() });
        await new Promise((r) => setTimeout(r, body.includes('"en"') ? 3000 : 200));
        answers.push({ body, at: Date.now() });
        // The page that asked may be gone by now; the answer still counts as sent.
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ok) }).catch(() => {});
      });

      await button(page, 'en').click();
      await expect.poll(() => starts.length).toBe(1);
      await button(page, 'hu').click();
      await expect(button(page, 'hu')).toHaveAttribute('aria-pressed', 'true');
      const { loaded } = await startReload(page);
      await loaded;
      const loadedAt = Date.now();

      await expect(frame(page)).toHaveAttribute('lang', 'hu');
      await expect(status(page)).toHaveText(STATUS.switched.hu);
      await expect.poll(() => answers.filter((a) => a.body.includes('"hu"')).length, { timeout: 15_000 }).toBe(1);

      const en = answers.find((a) => a.body.includes('"en"'))!;
      const hu = starts.filter((w) => w.body.includes('"hu"'));
      expect(hu).toHaveLength(1);
      expect(hu[0]!.at).toBeGreaterThan(en.at);
      // From the loaded page: the replaced one could not have sent it after its own load event.
      expect(hu[0]!.at).toBeGreaterThan(loadedAt);
      expect(answers.at(-1)?.body).toBe('{"lang":"hu"}');
      test.info().annotations.push({ type: 'measured', description: `hu sent ${hu[0]!.at - starts[0]!.at} ms after the en request started` });
    });

    test('(d) switch to English, load the address from the bar, then back to Magyar', async ({ context, page, baseURL }) => {
      await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
      await openPlanLink(page);
      const write = await holdWrite(page, ok);
      write.release();
      await switchTo(page, 'en');
      await expect(status(page)).toHaveText(STATUS.switched.en);
      // The done text is over, so the press has ended and the bar load finds no marker.
      await expect(status(page)).toHaveText('', { timeout: 5000 });
      await expect.poll(() => marker(page)).toBeNull();
      const before = new URL(page.url());

      const sent = writeRequests(page);
      await page.goto(page.url());
      await expect(frame(page)).toHaveAttribute('lang', 'en');
      await expect(page.locator('[data-ui-lang-switch]')).toHaveAttribute('aria-label', STATUS.label.en);
      await expect(page.locator('[data-menu-plan-state="noChange"]')).toHaveText(NO_CHANGE_EN);
      const after = new URL(page.url());
      expect(after.searchParams.get('tab')).toBe('menu');
      expect(after.searchParams.get('mod')).toBe('agent');
      expect(after.searchParams.get('menuTerv')).toBe(before.searchParams.get('menuTerv'));
      await expectSilentLoad(page, sent);

      await switchTo(page, 'hu');
      await expect(status(page)).toHaveText(STATUS.switched.hu);
      await expect(status(page)).toHaveText('', { timeout: 5000 });
    });

    for (const width of [420, 390]) {
      test(`(f) the loaded page is still Hungarian: did not complete, and „Try again” lands it, at ${width} px`, async ({ context, page, baseURL }) => {
        await page.setViewportSize({ width, height: 900 });
        await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
        await openPlanLink(page);
        const write = await holdWrite(page, ok);
        write.release();
        const refresh = await holdRefresh(page);
        await button(page, 'en').click();
        await expect(status(page)).toHaveText(STATUS.switching.en, { timeout: 1000 });
        await setUiLang(context, baseURL!, 'hu');

        // The refresh stays held until the new page is there: landing on the old one would end the press there.
        const { loaded } = await startReload(page);
        await loaded;
        await refresh.stop();
        await expect(status(page)).toHaveText(STATUS.didNotComplete);
        await expect(status(page)).toHaveAttribute('lang', 'en');
        expect(await wrapperLang(page)).toBe('hu');
        const retry = page.locator('[data-ui-lang-retry]');
        await expect(retry).toHaveText(STATUS.tryAgain);
        await expect(button(page, 'en')).toHaveAttribute('aria-pressed', 'true');
        expect(await focusOnSwitch(page)).toBe(false);

        if (width === 390) {
          // The sentence wraps inside its region and the row holds it whole; the targets stay at 40 px.
          const row = (await page.locator('[data-studio-ui-sor]').boundingBox())!;
          const said = (await status(page).boundingBox())!;
          await expect.poll(() => status(page).locator('span').last().evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
          expect(row.height).toBeGreaterThanOrEqual(40);
          expect(row.height).toBeGreaterThanOrEqual(said.height);
          for (const target of [button(page, 'hu'), button(page, 'en'), retry]) {
            expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(40);
          }
          await expect(retry).toBeInViewport({ ratio: 1 });
          test.info().annotations.push({ type: 'measured', description: `at 390: row ${row.height} px, status ${said.height} px` });
        }

        await retry.click();
        await expect(button(page, 'en')).toBeFocused();
        await expect(frame(page)).toHaveAttribute('lang', 'en');
        await expect(page.locator('[data-ui-lang-switch]')).toHaveAttribute('aria-label', STATUS.label.en);
        await expect(status(page)).toHaveText(STATUS.switched.en);
        await expect(retry).toHaveCount(0);
      });
    }

    test('(g) a double press: the marker holds the last pick, and goes when the done text does', async ({ context, page, baseURL }) => {
      await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
      await openPlanLink(page);
      const write = await holdWrite(page, ok);
      write.release();
      const refresh = await holdRefresh(page);
      await button(page, 'en').click();
      await button(page, 'hu').click();
      refresh.release();
      await expect(status(page)).toHaveText(STATUS.switched.hu);
      expect(JSON.parse((await marker(page))!)).toMatchObject({ lang: 'hu' });
      await expect(status(page)).toHaveText('', { timeout: 5000 });
      await expect.poll(() => marker(page)).toBeNull();
      await refresh.stop();
    });
  });
});

/**
 * studio-screen-polish task 3.5: the back control, the header role, the Kinézet card's state and error and the page
 * picker in English, each read after an address-bar reload, then back to Magyar. The card needs a design job in the
 * store: with the file backend (the local Studio) the case writes one stopped job and removes it after; on another
 * backend the card rows are not checked, and the case says so in its annotation.
 */
test.describe('REQ-STUDIO-UI-LANG-009: the back control, the role, the card and the picker follow the switch', () => {
  test('English, reload from the address bar, then back to Magyar', async ({ context, page, baseURL }) => {
    const dir = process.env.STUDIO_CONTENT_DIR;
    const jobId = 'dm-20261222-e2e009';
    const jobFile = dir === undefined ? null : join(dir, 'design', 'munkak', `${jobId}.json`);
    if (jobFile === null) test.info().annotations.push({ type: 'not measured', description: 'no STUDIO_CONTENT_DIR: the card rows are not checked' });
    else {
      const at = '2026-12-22T10:00:00.000Z';
      mkdirSync(join(dir!, 'design', 'munkak'), { recursive: true });
      writeFileSync(
        jobFile,
        `${JSON.stringify({ v: 1, id: jobId, verzio: 1, allapot: 'hiba', kerte: 'dev-admin', kerve: at, frissitve: at, lepesek: [{ allapot: 'varakozik', ido: at }, { allapot: 'hiba', ido: at }], elonezet: null, futas: null, hiba: { kod: 'kapu_piros' }, atvetel: null, elesites: null, elesitve: null }, null, 2)}\n`,
      );
    }
    try {
      await beleptet(context, { editorId: 'dev-publikalo', baseURL: baseURL! });
      const check = async (lang: 'hu' | 'en') => {
        const say = (key: string) => resolveCopy(key, {}, lang);
        // the full view's home: the role in words, and the picker by title. `studioUrl` leaves the default mode out
        // of the address, and the agent mode visited below is remembered, so the full view is named explicitly.
        await page.goto(`${studioUrl()}?mod=teljes`);
        await expect(page.locator('[data-studio-ui-lang]').first()).toHaveAttribute('lang', lang);
        await expect(page.locator('p', { hasText: say('studio.home.role').trim() }).first()).toContainText(
          `${say('studio.home.role').trim()} ${say('studio.editors.role.publikalo')}`,
        );
        await expect(page.getByRole('link', { name: say('studio.chrome.backToStudioLabel') })).toHaveCount(0);
        // the full view's home shows the picker on a page tab (SEO here, as REQ-STUDIO-POLISH-003), not on the overview
        await page.getByRole('tab', { name: 'SEO' }).click();
        const home = page.locator('a[data-studio-lapvalaszto-ut="landing"]').filter({ visible: true }).first();
        await expect(home).toHaveText(say('studio.home.homePageName'));
        const minta = page.locator('a[data-studio-lapvalaszto-ut="szolgaltatasok/minta"]').filter({ visible: true }).first();
        await expect(minta).not.toHaveText('/szolgaltatasok/minta');
        // the Kinézet card on the agent overview
        if (jobFile !== null) {
          await page.goto(studioUrl({ mod: 'agent' }));
          await expect(page.locator('[data-kinezet-allapot]').first()).toContainText(say('studio.appearance.state.hiba'));
          await expect(page.locator('[data-kinezet-hiba="kapu_piros"]').first()).toContainText(say('studio.appearance.jobError.kapu_piros.message'));
        }
        // the page editor's back control
        await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
        await varjAjtora(page);
        await expect(page.getByRole('link', { name: say('studio.chrome.backToStudioLabel') })).toHaveCount(1);
      };

      await page.goto(studioUrl({ mod: 'teljes' }));
      await switchTo(page, 'en');
      await page.goto(page.url());
      await check('en');
      await switchTo(page, 'hu');
      await page.goto(page.url());
      await check('hu');
    } finally {
      if (jobFile !== null) rmSync(jobFile, { force: true });
    }
  });
});
