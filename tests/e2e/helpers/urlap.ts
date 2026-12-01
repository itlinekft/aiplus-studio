/**
 * THE CONTACT FORM IN THE E2E — `first-tenant-fixes` 2.4, 2.5.
 *
 * The tests need a published page whose contact block carries a form. The repo's `content/` is a generated
 * mirror (never written), so the helper edits the RUNNING instance's throwaway file store instead
 * (`npm run studio:dev` → `.set/studio-dev/content`, or `STUDIO_E2E_TAR`), and puts the document back after.
 */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Page } from '@playwright/test';

const ROOT = join(import.meta.dirname, '..', '..', '..');
export const E2E_TAR = process.env.STUDIO_E2E_TAR ?? join(ROOT, '.set', 'studio-dev', 'content');

type Blokk = { id: string; type: string; props: Record<string, unknown> };

/** The sample form: a callback form with a required name and phone, a choice list and the privacy link. */
export const MINTA_URLAP = {
  mezok: [
    { fajta: 'nev', cimke: 'Név', kotelezo: true },
    { fajta: 'telefon', cimke: 'Telefonszám', kotelezo: true },
    { fajta: 'valasztas', cimke: 'Telephely', opciok: ['Budapest', 'Szeged'] },
    { fajta: 'uzenet', cimke: 'Üzenet' },
  ],
  adatkezeles: { href: '/', cimke: 'Adatkezelési tájékoztató' },
};

/**
 * Changes the landing document of `nyelv` in the store: `kapcsolat` merges into the contact block's props,
 * `h1` replaces the hero's heading. Returns the function that writes the original back.
 */
export function landingotAtir(nyelv: string, opts: { kapcsolat?: Record<string, unknown>; h1?: string }): () => void {
  const ut = join(E2E_TAR, 'pages', `landing.${nyelv}.json`);
  const eredeti = readFileSync(ut, 'utf8');
  const doc = JSON.parse(eredeti) as { blocks: Blokk[] };
  for (const b of doc.blocks) {
    if (opts.kapcsolat && b.type === 'landing-contact') b.props = { ...b.props, ...opts.kapcsolat };
    if (opts.h1 !== undefined && b.type === 'landing-hero') b.props = { ...b.props, h1: opts.h1 };
  }
  writeFileSync(ut, `${JSON.stringify(doc, null, 2)}\n`);
  return () => writeFileSync(ut, eredeti);
}

/** The form on the page, by its block id. */
export const urlap = (page: Page, blokk = 'contact') => page.locator(`form[data-urlap="${blokk}"]`);

/** Answers the core route from the browser's side: the provider stub for the client's honest result. */
export async function urlapValasz(page: Page, valasz: { status: number; body: unknown } | 'halozati-hiba'): Promise<{ keresek: unknown[] }> {
  const keresek: unknown[] = [];
  await page.route('**/api/urlap/', async (route) => {
    keresek.push(route.request().postDataJSON());
    if (valasz === 'halozati-hiba') return route.abort('failed');
    return route.fulfill({ status: valasz.status, contentType: 'application/json', body: JSON.stringify(valasz.body) });
  });
  return { keresek };
}

// ── `studio-form-panel` — the form panel in the Studio page editor ─────────────────────────────────────────────

/** The form panel under a contact block, by the block's id. */
export const urlapPanel = (page: Page, blokk = 'contact') => page.locator(`[data-urlap-panel="${blokk}"]`);

/** The landing draft of `nyelv` in the throwaway store, or `null` when the page has none. */
export function landingDraft(nyelv: string): { blocks: Blokk[] } | null {
  try {
    return JSON.parse(readFileSync(join(E2E_TAR, 'pages-draft', `landing.${nyelv}.json`), 'utf8')) as { blocks: Blokk[] };
  } catch {
    return null;
  }
}

/**
 * Removes the landing draft the test wrote, or puts back the one that was there before. Call it with the value
 * `landingDraftMent` returned, in a `finally`.
 */
export function landingDraftMent(nyelv: string): () => void {
  const ut = join(E2E_TAR, 'pages-draft', `landing.${nyelv}.json`);
  let eredeti: string | null = null;
  try {
    eredeti = readFileSync(ut, 'utf8');
  } catch {
    eredeti = null;
  }
  return () => (eredeti === null ? rmSync(ut, { force: true }) : writeFileSync(ut, eredeti));
}
