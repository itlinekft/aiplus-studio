import { expect, test } from '@playwright/test';

import { beleptet, studioUrl, varjAjtora } from './helpers/studio.ts';
import { landingDraft, landingDraftMent, urlapPanel } from './helpers/urlap.ts';

/**
 * THE FORM PANEL — `studio-form-panel` 3.1. An editor builds the contact block's form in the Studio, without its
 * JSON, and the saved draft holds it with stable keys.
 *
 * ⚠ WRITES THE LANDING DRAFT of the running instance's throwaway store (`npm run studio:dev`); the draft that was
 * there before is put back, or the new one removed, in `finally`.
 */
const SZERKESZTO = process.env.STUDIO_E2E_EDITOR ?? 'e2e-szerkeszto';
type Mezo = { key?: string; fajta: string; cimke?: string; kotelezo?: boolean; opciok?: string[] };
type Urlap = { mezok: Mezo[]; gomb?: string; adatkezeles?: { href: string; cimke: string } };

test.describe('REQ-URLAP-PANEL-001: Az űrlap a Studióban, a kapcsolat-blokk mellett', () => {
  test('add the form, build a callback form, set the button and the privacy link, save; the draft holds it', async ({ context, page, baseURL }) => {
    test.setTimeout(90_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const vissza = landingDraftMent('hu');
    try {
      await page.goto(studioUrl({ lap: 'landing', tab: 'lapok' }));
      await varjAjtora(page);
      const panel = urlapPanel(page);
      const sorok = panel.locator('[data-urlap-mezo]');

      // a block without a form: one button, the default fields
      await panel.locator('[data-urlap-hozzaad]').click();
      await expect(sorok).toHaveCount(3);

      // remove email, add a required phone and a choice list with three options
      await sorok.nth(1).locator('[data-urlap-mezo-torol]').click();
      await expect(sorok).toHaveCount(2);
      await panel.locator('[data-urlap-uj-fajta]').selectOption('telefon');
      await panel.locator('[data-urlap-mezo-hozzaad]').click();
      await sorok.nth(2).locator('[data-urlap-kotelezo]').check();
      await panel.locator('[data-urlap-uj-fajta]').selectOption('valasztas');
      await panel.locator('[data-urlap-mezo-hozzaad]').click();
      const opciok = sorok.nth(3).locator('[data-urlap-opciok]');
      await opciok.fill('Budapest\nPest megye\nMás megye');
      await opciok.blur();
      // the message last: it is second now (name, message, phone, choice)
      await sorok.nth(1).getByRole('button', { name: 'Lejjebb' }).click();
      await sorok.nth(2).getByRole('button', { name: 'Lejjebb' }).click();

      const gomb = panel.locator('[data-urlap-gomb]');
      await gomb.fill('Visszahívást kérek');
      await gomb.blur();

      // the privacy link: the publish guard's sentence until it is set
      await expect(panel.locator('[data-urlap-adatkezeles-hianyzik]')).toBeVisible();
      const href = panel.locator('[data-urlap-adatkezeles-href]');
      await href.fill('/adatkezeles');
      await href.blur();
      await expect(panel.locator('[data-urlap-adatkezeles-hianyzik]')).toHaveCount(0);
      await expect(panel.locator('[data-urlap-hiba]')).toHaveCount(0);

      const ment = await page.evaluate(() => window.itStudio!.ment());
      expect(ment, JSON.stringify(ment)).toMatchObject({ ok: true });

      const draft = landingDraft('hu');
      const blokk = draft?.blocks.find((b) => b.type === 'landing-contact');
      const u = blokk?.props.urlap as Urlap | undefined;
      expect(u, JSON.stringify(blokk?.props)).toBeDefined();
      expect(u!.mezok.map((m) => m.fajta)).toEqual(['nev', 'telefon', 'valasztas', 'uzenet']);
      expect(u!.mezok[1]!.kotelezo).toBe(true);
      expect(u!.mezok[2]!.opciok).toEqual(['Budapest', 'Pest megye', 'Más megye']);
      expect(u!.gomb).toBe('Visszahívást kérek');
      expect(u!.adatkezeles).toEqual({ href: '/adatkezeles', cimke: 'Adatkezelési tájékoztató' });
      // every field carries a stable key, unique in the form
      const kulcsok = u!.mezok.map((m) => m.key);
      expect(kulcsok.every((k) => typeof k === 'string' && k !== ''), JSON.stringify(kulcsok)).toBe(true);
      expect(new Set(kulcsok).size).toBe(kulcsok.length);
    } finally {
      vissza();
    }
  });

  test('the generic field list does not show the form; the panel removes it again', async ({ context, page, baseURL }) => {
    test.setTimeout(60_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const vissza = landingDraftMent('hu');
    try {
      await page.goto(studioUrl({ lap: 'landing', tab: 'lapok' }));
      await varjAjtora(page);
      const panel = urlapPanel(page);
      await panel.locator('[data-urlap-hozzaad]').click();
      await expect(panel.locator('[data-urlap-mezo]')).toHaveCount(3);
      // the generic tree has no field under `urlap` (its parts would carry „Űrlapmezők" / „Mező fajtája" labels)
      await expect(page.getByText('Űrlapmezők', { exact: true })).toHaveCount(0);
      await panel.locator('[data-urlap-eltavolit]').click();
      await expect(panel.locator('[data-urlap-hozzaad]')).toBeVisible();
    } finally {
      vissza();
    }
  });
});

test.describe('REQ-URLAP-PANEL-002: the field kind names follow the Studio language', () => {
  test('the multiselect kind is named in both languages, there and back', async ({ context, page, baseURL }) => {
    test.setTimeout(90_000);
    await beleptet(context, { editorId: SZERKESZTO, baseURL: baseURL! });
    const vissza = landingDraftMent('hu');
    const panel = urlapPanel(page);
    const option = panel.locator('[data-urlap-uj-fajta] option[value="multiselect"]');
    const switchTo = (lang: 'hu' | 'en') => page.locator(`[data-ui-lang-switch] [data-ui-lang="${lang}"]`).click();
    try {
      await page.goto(studioUrl({ lap: 'landing', tab: 'lapok' }));
      await varjAjtora(page);
      await panel.locator('[data-urlap-hozzaad]').click();
      await expect(option).toHaveText('Több választás');
      for (const [lang, name] of [['en', 'Several choices'], ['hu', 'Több választás']] as const) {
        await switchTo(lang);
        await expect(page.locator('[data-ui-lang-switch]')).toHaveAttribute('data-ui-lang-switch', lang);
        // an unsaved form may be gone after the switch: add it again
        if ((await panel.locator('[data-urlap-hozzaad]').count()) > 0) await panel.locator('[data-urlap-hozzaad]').click();
        await expect(option).toHaveText(name);
      }
    } finally {
      vissza();
    }
  });
});
