import { expect, test } from '@playwright/test';

import { proba } from './helpers/berlo.ts';
import { beleptet, elvetesAgentben, seotIrDraftba, studioTema, studioUrl, varjAjtora } from './helpers/studio.ts';

/**
 * `studio-agent-view-light` — the agent view (`mod=agent`) as the person sees it in the Cowork side pane: light by
 * default, dark on request, the site card, one primary step, the rare steps behind „Továbbiak”, and a header with no
 * capability identifiers. Measured at the pane's width.
 *
 * ⚠ The Cowork run on a Windows test machine is the person's path (`.claude/rules/test-in-cowork.md`); this spec proves the code path.
 */

const LAP = process.env.STUDIO_E2E_LAP ?? proba.studioLap;
const SZERKESZTO = process.env.STUDIO_E2E_EDITOR ?? 'e2e-szerkeszto';

test.use({ viewport: { width: 420, height: 900 } });

test.describe('REQ-STUDIO-AGENT-LIGHT-001: light by default, from the server', () => {
  test('no cookie: the agent view is light, the full view carries no theme', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const valasz = await page.request.get(studioUrl({ mod: 'agent' }));
    expect(await valasz.text()).toContain('data-studio-tema="vilagos"');
    await page.goto(studioUrl({ mod: 'agent' }));
    expect(await studioTema(page)).toBe('vilagos');
    // ⚠ Explicit `?mod=teljes`: `studioUrl` drops the default mode, and the agent cookie would bring the pane back.
    await page.goto('/studio?mod=teljes');
    expect(await studioTema(page)).toBeNull();
  });
});

test.describe('REQ-STUDIO-AGENT-LIGHT-002: dark on request, remembered', () => {
  test('the switch turns it dark, and a reload renders dark from the server', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ mod: 'agent' }));
    await page.locator('[data-tema-valto]').click();
    expect(await studioTema(page)).toBe('sotet');
    await page.reload();
    expect(await studioTema(page)).toBe('sotet');
    // The choice is the agent view's only: the full view carries no theme attribute even with the cookie dark (6.3).
    await page.goto('/studio?mod=teljes');
    await expect(page.locator('[data-studio-tema]')).toHaveCount(0);
    await page.goto(studioUrl({ mod: 'agent' }));
    expect(await studioTema(page)).toBe('sotet');
    // Back to light, so the next tests start from the default.
    await page.locator('[data-tema-valto]').click();
    expect(await studioTema(page)).toBe('vilagos');
  });
});

test.describe('REQ-STUDIO-AGENT-LIGHT-003: the overview opens with the site card', () => {
  test('the first card names the site, shows its state and the three person-step entries', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ mod: 'agent' }));
    const kartya = page.locator('[data-studio-oldal-kartya]');
    await expect(kartya).toBeVisible();
    // The frame header keeps the page's one h1 („Studio”); the card's name is an h2 (review 6.2).
    await expect(kartya.locator('h2')).not.toBeEmpty();
    await expect(kartya.locator('h1')).toHaveCount(0);
    // The seed is under construction, a hosted tenant may be live: either way the words match the state (review 6.1).
    const jelveny = kartya.locator('[data-oldal-allapot]');
    const allapot = await jelveny.getAttribute('data-oldal-allapot');
    expect(allapot).toMatch(/^(epul|elo)$/);
    await expect(jelveny).toHaveText(allapot === 'elo' ? 'Él' : 'Épül');
    // `studio-agent-pane-layout` D1: the entries are the tab row's, above the card; the overview is the current one.
    const sor = page.locator('nav[data-studio-agent-belepok]');
    await expect(kartya.locator('[data-studio-agent-belepo]')).toHaveCount(0);
    await expect(sor.locator('[data-studio-agent-belepo]')).toHaveCount(6);
    await expect(sor.locator('[aria-current="page"]')).toHaveAttribute('data-studio-agent-belepo', 'attekintes');
    // Seven fixed cards, plus the two that depend on the instance: the snapshots (a store with history) and the
    // editors panel (an admin; `invite-colleague` D6). Measured 2026-12-22: dev-admin on the file store shows 8.
    const valtozo =
      (await page.locator('[data-studio-attekintes] [data-site-snapshots]').count()) +
      (await page.locator('[data-studio-attekintes] [data-editors-panel]').count());
    await expect(page.locator('[data-studio-attekintes] .studio-kartya')).toHaveCount(7 + valtozo);
    // The Search Console section is in the pane's overview (its state, or the unreadable notice).
    await expect(page.locator('[data-studio-attekintes] [data-kereso-konzol]')).toHaveCount(1);
  });
});

test.describe('REQ-STUDIO-AGENT-LIGHT-004: one primary step; the rare ones behind „Továbbiak”', () => {
  test('⚠ WRITES A DRAFT, then discards it from „Továbbiak”: with a draft, Publikálás… is the one primary', async ({
    context,
    page,
    baseURL,
  }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await seotIrDraftba(page, LAP, ['hu']);
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    const elsodleges = page.locator('[data-elsodleges]');
    await expect(elsodleges).toHaveCount(1);
    await expect(elsodleges).toHaveAccessibleName('Publikálás…');
    // The rare steps are in the DOM, hidden until „Továbbiak” opens.
    const lista = page.locator('[data-tovabbiak-lista]');
    await expect(lista).toBeHidden();
    await expect(lista.getByRole('button', { name: 'Elvetés…', includeHidden: true })).toHaveCount(1);
    await page.locator('[data-tovabbiak]').click();
    await expect(lista).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(lista).toBeHidden();
    await elvetesAgentben(page);
  });
});

test.describe('REQ-STUDIO-AGENT-LIGHT-005: unsaved work makes Mentés the primary', () => {
  test('an unsaved edit on a page: Mentés is the one primary', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    await page.evaluate(() => window.itStudio!.seoIr('description', 'E2E-mérés: mentetlen szerkesztés.'));
    const elsodleges = page.locator('[data-elsodleges]');
    await expect(elsodleges).toHaveCount(1);
    await expect(elsodleges).toHaveAccessibleName('Mentés');
  });
});

test.describe('REQ-STUDIO-AGENT-LIGHT-006: the bar fits the pane', () => {
  test('at 420 px: no horizontal scroll, and the state stays on one row', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, mod: 'agent' }));
    await varjAjtora(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(420);
    const sor = page.locator('[data-muvelet-allapot]');
    const magassag = await sor.evaluate((e) => e.getBoundingClientRect().height);
    expect(magassag, 'the state row wrapped').toBeLessThan(40);
  });
});

test.describe('REQ-STUDIO-AGENT-LIGHT-007: the full view keeps its bar', () => {
  test('the full view shows Elvetés…, Elrejtés… / Élesítés and Archiválás… in the bar, no „Továbbiak”', async ({
    context,
    page,
    baseURL,
  }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    await page.goto(studioUrl({ lap: LAP, tab: 'lapok' }));
    await varjAjtora(page);
    await expect(page.locator('[data-tovabbiak]')).toHaveCount(0);
    await expect(page.locator('[data-elsodleges]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Elvetés…' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Archiválás…' })).toBeVisible();
  });
});

test.describe('REQ-STUDIO-AGENT-LIGHT-008: the header names no capability', () => {
  test('the full view header shows the name and role, no capability identifier', async ({ context, page, baseURL }) => {
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    // ⚠ Explicit `?mod=teljes`: `studioUrl` drops the default mode, and the agent cookie would bring the pane back.
    await page.goto('/studio?mod=teljes');
    const fejlec = page.getByText('Belépve:').locator('..');
    await expect(fejlec).toContainText('szerepkör');
    await expect(fejlec).not.toContainText('content.publish');
  });
});
