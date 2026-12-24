/**
 * THE SITE CONTACT FORM — `first-tenant-fixes` 2.4, 2.5 (spec `site-contact`, `design-to-site`).
 *
 * Runs against `npm run studio:dev` + `npm run dev` (the throwaway file store; no mail settings, so the real
 * route answers `nem_kuldheto` — the provider-failure case end to end). The success case stubs the core route
 * from the browser, as the provider stub: the server half is unit-tested (`src/lib/urlap/fogad.test.ts`).
 */
import { expect, test } from '@playwright/test';

import { MINTA_URLAP, landingotAtir, urlap, urlapValasz } from './helpers/urlap';

let vissza: (() => void) | null = null;
test.afterEach(() => {
  vissza?.();
  vissza = null;
});

async function kitolt(page: import('@playwright/test').Page) {
  const f = urlap(page);
  await f.getByLabel('Név').fill('Minta Anna');
  await f.getByLabel('Telefonszám').fill('+36 1 234 5678');
  await f.getByLabel('Telephely').selectOption('Szeged');
  await f.getByLabel('Üzenet').fill('Kérek visszahívást.');
}

test.describe('REQ-URLAP-001: The visitor is told the truth', () => {
  test('a delivered enquiry shows success and clears the form @smoke', async ({ page }) => {
    vissza = landingotAtir('hu', { kapcsolat: { urlap: MINTA_URLAP } });
    const { keresek } = await urlapValasz(page, { status: 200, body: { ok: true } });
    await page.goto('/');
    await kitolt(page);
    await urlap(page).getByRole('button', { name: 'Küldés' }).click();
    await expect(urlap(page).locator('[data-urlap-eredmeny="siker"]')).toContainText('az üzenet megérkezett');
    await expect(urlap(page).getByLabel('Név')).toHaveValue('');
    expect(keresek[0]).toMatchObject({
      oldal: '/',
      nyelv: 'hu',
      blokk: 'contact',
      mezok: { nev: 'Minta Anna', telefon: '+36 1 234 5678', valasztas: 'Szeged', uzenet: 'Kérek visszahívást.' },
      _csapda: '',
    });
    // the privacy link stands beside the button
    await expect(urlap(page).getByRole('link', { name: 'Adatkezelési tájékoztató' })).toBeVisible();
  });

  test('a delivery failure (no mail settings on this instance) shows the way-out sentence and keeps the input', async ({ page }) => {
    vissza = landingotAtir('hu', { kapcsolat: { urlap: MINTA_URLAP } });
    await page.goto('/');
    await kitolt(page);
    const valasz = page.waitForResponse('**/api/urlap/');
    await urlap(page).getByRole('button', { name: 'Küldés' }).click();
    expect((await valasz).status()).toBe(503);
    const hiba = urlap(page).locator('[data-urlap-eredmeny="hiba"]');
    await expect(hiba).toContainText('nem ment el');
    await expect(hiba).not.toContainText('megérkezett');
    await expect(urlap(page).getByLabel('Név')).toHaveValue('Minta Anna');
  });

  test('a network failure is never shown as success', async ({ page }) => {
    vissza = landingotAtir('hu', { kapcsolat: { urlap: MINTA_URLAP } });
    await urlapValasz(page, 'halozati-hiba');
    await page.goto('/');
    await kitolt(page);
    await urlap(page).getByRole('button', { name: 'Küldés' }).click();
    await expect(urlap(page).locator('[data-urlap-eredmeny="hiba"]')).toContainText('nem ment el');
    await expect(urlap(page).getByLabel('Telefonszám')).toHaveValue('+36 1 234 5678');
  });
});

test.describe('REQ-URLAP-002: A submission is checked against the published block', () => {
  test('an extra field, a draft-only block and the honeypot', async ({ request }) => {
    vissza = landingotAtir('hu', { kapcsolat: { urlap: MINTA_URLAP } });
    const alap = { oldal: '/', nyelv: 'hu', blokk: 'contact', mezok: { nev: 'A', telefon: '+36 1 234 5678' } };
    const extra = await request.post('/api/urlap/', { data: { ...alap, mezok: { ...alap.mezok, cimzett: 'x@pelda.hu' } } });
    expect([extra.status(), await extra.json()]).toEqual([400, { kod: 'hibas_mezo' }]);
    const ismeretlen = await request.post('/api/urlap/', { data: { ...alap, blokk: 'nincs-ilyen' } });
    expect([ismeretlen.status(), await ismeretlen.json()]).toEqual([400, { kod: 'ismeretlen_urlap' }]);
    const csapda = await request.post('/api/urlap/', { data: { ...alap, _csapda: 'http://spam' } });
    expect([csapda.status(), await csapda.json()]).toEqual([200, { ok: true }]);
  });

  test('a contact block without `urlap` renders no form', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#kapcsolat')).toBeVisible();
    await expect(urlap(page)).toHaveCount(0);
  });
});

test.describe('REQ-CIMSOR-001: A generated theme keeps headings whole', () => {
  test('a long Hungarian word in the hero h1 moves to the next line whole at 1440 px', async ({ page }) => {
    const szo = 'Megszentségteleníthetetlenségeskedéseitekért';
    vissza = landingotAtir('hu', { h1: `Pályázati ${szo} szakosodott csapat` });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const h1 = page.locator('h1').first();
    await expect(h1).toContainText(szo);
    // the word's own line boxes: all on one line, never a break inside it
    const sorok = await h1.evaluate((el, w) => {
      const s = window.getComputedStyle(el);
      const t = el.textContent ?? '';
      const i = t.indexOf(w);
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let n: Node | null;
      let off = 0;
      while ((n = walker.nextNode())) {
        const len = n.textContent?.length ?? 0;
        if (i >= off && i < off + len) {
          const r = document.createRange();
          r.setStart(n, i - off);
          r.setEnd(n, i - off + w.length);
          return { sorok: new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size, hyphens: s.hyphens, wrap: s.overflowWrap };
        }
        off += len;
      }
      return { sorok: -1, hyphens: s.hyphens, wrap: s.overflowWrap };
    }, szo);
    expect(sorok).toEqual({ sorok: 1, hyphens: 'manual', wrap: 'normal' });
  });
});

test.describe('REQ-URLAP-003: A ticked offer opens what depends on it', () => {
  test('the question after an auto-ticked answer is shown without a click', async ({ page }) => {
    vissza = landingotAtir('hu', {
      kapcsolat: {
        urlap: {
          mezok: [
            { key: 'a', fajta: 'multiselect', cimke: 'Mit?', opciok: ['ERP', 'CRM'] },
            { key: 'b', fajta: 'radio', cimke: 'Webinár', opciok: ['ERP webinár', 'CRM webinár'], optionsWhen: [{ key: 'r', showWhen: { field: 'a', anyOf: ['CRM'] }, opciok: ['CRM webinár'] }] },
            { key: 'c', fajta: 'szoveg', cimke: 'CRM kérdés', showWhen: { field: 'b', anyOf: ['CRM webinár'] } },
          ],
          adatkezeles: { href: '/', cimke: 'Adatkezelési tájékoztató' },
        },
      },
    });
    await page.goto('/');
    await expect(urlap(page).getByLabel('CRM kérdés')).toBeHidden();
    await urlap(page).getByLabel('CRM', { exact: true }).check();
    await expect(urlap(page).getByLabel('CRM webinár')).toBeChecked();
    await expect(urlap(page).getByLabel('CRM kérdés')).toBeVisible();
  });
});
