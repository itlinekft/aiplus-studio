import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { proba } from './helpers/berlo.ts';
import { beleptet, studioUrl, varjAjtora } from './helpers/studio.ts';
import { STUDIO_TABOK } from '../../src/lib/studio/studio-tab.ts';

/**
 * `studio-calm-ui` D5 — the picture proof of the Studio's look.
 *
 * It shoots the D5 list at 1440 and 390 px into `test-results/studio-look/<AIPLUS_STUDIO_LOOK_SET>/`, audits each
 * view for overlapping siblings and (at 390 px) for controls under 40 px, and writes a side-by-side HTML report over
 * every set found under `test-results/studio-look/` (so a "before" and an "after" run line up).
 *
 * This is not a pass/fail look test: a difference between two sets is the point. It only asserts when
 * `AIPLUS_STUDIO_LOOK_EXPECT_CLEAN=1`, and then only that the two audit lists are empty.
 *
 * Run it through `scripts/operator/studio-look-run.mjs`, which starts a local `studio:dev` instance, sets the
 * variables and stops the server. Without `AIPLUS_STUDIO_LOOK_SET` the whole file is skipped, so the ordinary Studio
 * e2e run never shoots.
 */

const SET = (process.env.AIPLUS_STUDIO_LOOK_SET ?? '').trim();
const EXPECT_CLEAN = process.env.AIPLUS_STUDIO_LOOK_EXPECT_CLEAN === '1';
const EDITOR = process.env.STUDIO_E2E_EDITOR ?? 'dev-admin';
const PAGE_PATH = process.env.STUDIO_E2E_LAP ?? proba.studioLap;
const THEME_COOKIE = 'studio_tema';
const ROOT_DIR = join('test-results', 'studio-look');
const SET_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const MIN_TOUCH_HEIGHT = 40;
const MAX_FINDINGS_PER_VIEW = 50;

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

type OverlapFinding = { a: string; b: string; parent: string };
type SmallControlFinding = { control: string; height: number };
type ViewAudit = { view: string; overlaps: OverlapFinding[]; smallControls: SmallControlFinding[] };

/**
 * Runs in the page. Self-contained: Playwright serialises it, so it may use nothing from this module.
 *
 * Overlap: for every parent, the visible element children that are not overlays by design are compared pairwise by
 * their client rects (an inline element that wraps has several). Overlays by design are `position: absolute|fixed`,
 * `position: sticky` (a stuck bar sits over its earlier siblings by construction), the action bar's floating layer
 * `[data-lebego-reteg]` and the save dot `[data-mentes-potty]`.
 */
function auditPage(opts: { smallLimit: number | null; maxFindings: number }): {
  overlaps: OverlapFinding[];
  smallControls: SmallControlFinding[];
} {
  const describe = (el: Element): string => {
    const dataAttr = el.getAttributeNames().find((n) => n.startsWith('data-'));
    const cls = (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean).slice(0, 2).join('.');
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${dataAttr ? `[${dataAttr}]` : ''}${cls ? `.${cls}` : ''}`.slice(0, 90);
  };
  const isShown = (el: Element): boolean =>
    el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && el.getClientRects().length > 0;
  const isOverlay = (el: Element): boolean => {
    if (el.matches('[data-lebego-reteg], [data-mentes-potty]')) return true;
    const position = getComputedStyle(el).position;
    return position === 'absolute' || position === 'fixed' || position === 'sticky';
  };
  const rectsOf = (el: Element): DOMRect[] =>
    Array.from(el.getClientRects()).filter((r) => r.width > 1 && r.height > 1);
  const intersects = (a: DOMRect, b: DOMRect): boolean => {
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 1 && h > 1;
  };

  const overlaps: OverlapFinding[] = [];
  const skipTags = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'TEMPLATE', 'BR', 'WBR']);
  for (const parent of Array.from(document.body.querySelectorAll('*'))) {
    if (overlaps.length >= opts.maxFindings) break;
    if (!isShown(parent)) continue;
    const kids = Array.from(parent.children).filter(
      (k) => !skipTags.has(k.tagName) && isShown(k) && !isOverlay(k) && rectsOf(k).length > 0,
    );
    for (let i = 0; i < kids.length && overlaps.length < opts.maxFindings; i += 1) {
      for (let j = i + 1; j < kids.length && overlaps.length < opts.maxFindings; j += 1) {
        const ra = rectsOf(kids[i]);
        const rb = rectsOf(kids[j]);
        if (ra.some((a) => rb.some((b) => intersects(a, b)))) {
          overlaps.push({ a: describe(kids[i]), b: describe(kids[j]), parent: describe(parent) });
        }
      }
    }
  }

  const smallControls: SmallControlFinding[] = [];
  if (opts.smallLimit !== null) {
    const controls = document.querySelectorAll(
      'a[href], button, select, textarea, summary, [role="tab"], [role="button"], input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])',
    );
    for (const el of Array.from(controls)) {
      if (smallControls.length >= opts.maxFindings) break;
      if (!isShown(el)) continue;
      // A link inside running text is not a navigation control: its height is the line's.
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) continue;
      if (rect.height < opts.smallLimit - 0.5) {
        smallControls.push({ control: describe(el), height: Math.round(rect.height * 10) / 10 });
      }
    }
  }
  return { overlaps, smallControls };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** The side-by-side report: one row per picture name, one column per set found on disk, plus each set's audit lists. */
function writeReport(): void {
  const sets = readdirSync(ROOT_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  const names = new Set<string>();
  for (const s of sets) {
    for (const f of readdirSync(join(ROOT_DIR, s))) if (f.endsWith('.png')) names.add(f);
  }
  const head = sets.map((s) => `<th>${escapeHtml(s)}</th>`).join('');
  const rows = [...names]
    .sort()
    .map((n) => {
      const cells = sets
        .map((s) =>
          existsSync(join(ROOT_DIR, s, n))
            ? `<td><a href="${encodeURI(`${s}/${n}`)}"><img loading="lazy" src="${encodeURI(`${s}/${n}`)}" alt=""></a></td>`
            : '<td class="none">–</td>',
        )
        .join('');
      return `<tr><th scope="row">${escapeHtml(n)}</th>${cells}</tr>`;
    })
    .join('\n');
  const audits = sets
    .map((s) => {
      const parts = VIEWPORTS.map((v) => {
        const file = join(ROOT_DIR, s, `audit-${v.width}.json`);
        if (!existsSync(file)) return '';
        const list = JSON.parse(readFileSync(file, 'utf8')) as ViewAudit[];
        const lines = list.flatMap((a) => [
          ...a.overlaps.map((o) => `${a.view}: overlap ${o.a} / ${o.b} in ${o.parent}`),
          ...a.smallControls.map((c) => `${a.view}: ${c.height}px ${c.control}`),
        ]);
        return `<h3>${v.width} px: ${lines.length} finding(s)</h3><ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`;
      }).join('');
      return `<section><h2>${escapeHtml(s)}</h2>${parts}</section>`;
    })
    .join('\n');
  const html = `<!doctype html><meta charset="utf-8"><title>Studio look</title>
<style>body{font:13px system-ui;margin:16px}table{border-collapse:collapse}th,td{border:1px solid #888;padding:4px;vertical-align:top}
img{max-width:560px;height:auto;display:block}.none{color:#888;text-align:center}th[scope=row]{text-align:left;white-space:nowrap}</style>
<h1>Studio look</h1>${audits}<table><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
  writeFileSync(join(ROOT_DIR, 'report.html'), html);
}

test.describe('@capture studio look', () => {
  test.skip(SET === '', 'AIPLUS_STUDIO_LOOK_SET is not set: nothing to shoot');
  test.describe.configure({ mode: 'serial' });

  test.afterAll(() => {
    if (SET !== '' && existsSync(ROOT_DIR)) writeReport();
  });

  for (const viewport of VIEWPORTS) {
    test(`shoots and audits every view at ${viewport.width} px`, async ({ browser, baseURL }) => {
      test.setTimeout(10 * 60_000);
      expect(SET, 'AIPLUS_STUDIO_LOOK_SET must be a plain folder name').toMatch(SET_PATTERN);
      const outDir = join(ROOT_DIR, SET);
      mkdirSync(outDir, { recursive: true });

      const audits: ViewAudit[] = [];
      const context = await browser.newContext({ baseURL: baseURL!, ignoreHTTPSErrors: true, viewport });
      const page = await context.newPage();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await beleptet(context, { editorId: EDITOR, baseURL: baseURL! });

      const setTheme = async (theme: 'vilagos' | 'sotet') => {
        await context.addCookies([{ name: THEME_COOKIE, value: theme, url: baseURL! }]);
      };
      const open = async (url: string) => {
        await page.goto(url);
        await page.waitForLoadState('networkidle').catch(() => undefined);
        await page.waitForTimeout(250);
      };
      /** One picture plus the audit of the view as it stands. */
      const shoot = async (name: string, shotPage: Page = page) => {
        await shotPage.screenshot({ path: join(outDir, `${name}-${viewport.width}.png`), fullPage: true });
        const found = await shotPage.evaluate(auditPage, {
          smallLimit: viewport.width <= 640 ? MIN_TOUCH_HEIGHT : null,
          maxFindings: MAX_FINDINGS_PER_VIEW,
        });
        audits.push({ view: name, ...found });
      };
      const fullUrl = (extra: Record<string, string> = {}) =>
        `/studio?${new URLSearchParams({ mod: 'teljes', lap: PAGE_PATH, ...extra }).toString()}`;
      const agentUrl = (extra: { tab?: string } = {}) => studioUrl({ lap: PAGE_PATH, mod: 'agent', ...extra });

      // Each of the 9 tabs: full view, agent view light, agent view dark.
      await setTheme('vilagos');
      for (const tab of STUDIO_TABOK) {
        await open(fullUrl({ tab }));
        await varjAjtora(page).catch(() => undefined);
        await shoot(`full-${tab}`);
      }
      for (const theme of ['vilagos', 'sotet'] as const) {
        await setTheme(theme);
        await open(agentUrl());
        await shoot(`agent-${theme}-overview`);
        for (const tab of STUDIO_TABOK) {
          await open(agentUrl({ tab }));
          await shoot(`agent-${theme}-${tab}`);
        }
      }

      // The tab row.
      await open(fullUrl({ tab: 'cikkek' }));
      const tabRow = page.getByRole('tablist').first();
      if ((await tabRow.count()) > 0) {
        await tabRow.screenshot({ path: join(outDir, `tab-row-${viewport.width}.png`) });
      }

      // The open popovers: „Továbbiak” (agent view) and the action bar's settings (full view).
      await setTheme('vilagos');
      await open(agentUrl());
      const more = page.locator('[data-tovabbiak]');
      if ((await more.count()) > 0) {
        await more.first().click();
        await shoot('agent-popover-tovabbiak');
      }
      await open(fullUrl({ tab: 'lapok' }));
      const settings = page.locator('[data-gomb-beallitas]');
      if ((await settings.count()) > 0) {
        await settings.first().click();
        await shoot('full-popover-settings');
      }

      // An error state with its exit: a page key that does not exist.
      await open(`/studio?${new URLSearchParams({ mod: 'teljes', lap: 'nincs/ilyen-lap' }).toString()}`);
      await shoot('full-error-missing-page');
      await open(studioUrl({ lap: 'nincs/ilyen-lap', mod: 'agent' }));
      await shoot('agent-error-missing-page');

      // A direct ?tab= open, and the agent view's panel with its back link.
      await open(`/studio?${new URLSearchParams({ mod: 'teljes', tab: 'menu' }).toString()}`);
      await shoot('direct-tab-menu');
      await open(`/studio?${new URLSearchParams({ mod: 'agent', tab: 'menu' }).toString()}`);
      await shoot('direct-agent-tab-menu');

      // One keyboard pass: the focus ring after a few Tab presses.
      await open(fullUrl({ tab: 'cikkek' }));
      await page.locator('body').click({ position: { x: 1, y: 1 } });
      for (let i = 1; i <= 8; i += 1) {
        await page.keyboard.press('Tab');
        if (i === 3 || i === 8) await shoot(`focus-after-${i}-tabs`);
      }

      // The sign-in page must look the same before and after: no session, so a fresh context.
      const anonymous = await browser.newContext({ baseURL: baseURL!, ignoreHTTPSErrors: true, viewport });
      const anonymousPage = await anonymous.newPage();
      await anonymousPage.emulateMedia({ reducedMotion: 'reduce' });
      await anonymousPage.goto('/studio/belepes');
      await anonymousPage.waitForLoadState('networkidle').catch(() => undefined);
      await shoot('sign-in', anonymousPage);
      await anonymous.close();
      await context.close();

      writeFileSync(join(outDir, `audit-${viewport.width}.json`), `${JSON.stringify(audits, null, 2)}\n`);
      const overlapCount = audits.reduce((n, a) => n + a.overlaps.length, 0);
      const smallCount = audits.reduce((n, a) => n + a.smallControls.length, 0);
      test.info().annotations.push({
        type: 'studio-look',
        description: `${viewport.width}px: ${audits.length} views, ${overlapCount} overlapping pair(s), ${smallCount} control(s) under ${MIN_TOUCH_HEIGHT}px`,
      });

      if (EXPECT_CLEAN) {
        expect(audits.filter((a) => a.overlaps.length > 0), 'views with overlapping siblings').toEqual([]);
        expect(audits.filter((a) => a.smallControls.length > 0), `views with controls under ${MIN_TOUCH_HEIGHT} px`).toEqual([]);
      }
    });
  }
});
