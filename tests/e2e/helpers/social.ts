import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import type { Locator, Page } from '@playwright/test';

import { createFileStore } from '../../../src/lib/content-store/store-file.ts';
import { createMemoryAuditBackend } from '../../../src/lib/studio/audit/index.ts';
import {
  jovahagySocialPoszt,
  kepBeallitSocialPoszt,
  letrehozSocialPoszt,
  type SocialFuggosegek,
} from '../../../src/lib/studio/social-poszt-tar.ts';
import type { Subject } from '../../../src/lib/studio/types.ts';
import { studioUrl } from './studio.ts';
import { E2E_TAR } from './urlap.ts';

/**
 * SOCIAL POSTS IN THE STUDIO E2E — `kozossegi-kezi-ut` 2.6. Seeds posts into the running instance's throwaway file
 * store (`npm run studio:dev` → `.set/studio-dev/content`, or `STUDIO_E2E_TAR`) through the product's own store
 * functions, so a seeded post passes the same checks a real one does, and removes what it wrote afterwards.
 *
 * ⚠ Invented data only. The agent's half (create, set an image) runs as a machine subject, the approval as a human
 * one, the same split the Studio enforces; nothing here can send anything (the store has no send path).
 */

const DIR = 'social-posztok';
const szerkeszto = (origin: Subject['origin']): Subject => ({
  origin,
  editor: {
    id: `e2e-social-${origin}`,
    kind: 'human',
    email: 'e2e@pelda.hu',
    displayName: 'E2E',
    role: 'admin',
    status: 'active',
    tokenVersion: 1,
    secrets: [],
  },
});

function fuggosegek(origin: Subject['origin'], most: Date): SocialFuggosegek {
  return {
    store: createFileStore(E2E_TAR),
    subject: szerkeszto(origin),
    audit: { backend: createMemoryAuditBackend() },
    // the image check: every 64-hex name counts as uploaded; the browser then shows a broken thumbnail, which no
    // assertion here reads
    assets: { exists: async () => true },
    siteUrl: 'https://www.pelda.hu',
    nyelvek: ['hu'],
    szovegEllenor: () => [],
    demo: false,
    most: () => most,
  } as SocialFuggosegek;
}

export const E2E_KEP = `${'e'.repeat(64)}.jpg`;

export type SocialSeed = {
  platform?: string;
  szoveg: string;
  /** ISO time; with `orakkalElobb` the post is created on a clock that many hours earlier, so a past time is valid. */
  tervezettIdo?: string;
  orakkalElobb?: number;
  jovahagyva?: boolean;
  /** One image with this alt text. */
  alt?: string;
};

/** Writes one post through the store and returns its id. Throws on any refusal, with the store's own answer. */
export async function posztSeed(s: SocialSeed): Promise<string> {
  const most = new Date(Date.now() - (s.orakkalElobb ?? 0) * 3_600_000);
  const gep = fuggosegek('machine', most);
  const v = await letrehozSocialPoszt(gep, {
    platform: s.platform ?? 'facebook',
    nyelv: 'hu',
    szoveg: s.szoveg,
    ...(s.tervezettIdo ? { tervezettIdo: s.tervezettIdo } : {}),
  });
  if (!v.ok) throw new Error(`seed refused: ${JSON.stringify(v)}`);
  const id = v.poszt.id;
  if (s.alt !== undefined) {
    const k = await kepBeallitSocialPoszt(gep, id, E2E_KEP, { [E2E_KEP]: s.alt });
    if (!k.ok) throw new Error(`seed image refused: ${JSON.stringify(k)}`);
  }
  if (s.jovahagyva) {
    const ember = fuggosegek('human', most);
    const terv = await jovahagySocialPoszt(ember, { id }, 'e2e');
    if (!terv.ok) throw new Error(`plan refused: ${JSON.stringify(terv)}`);
    const r = await jovahagySocialPoszt(ember, { id, tervAzonosito: terv.tervAzonosito }, 'e2e');
    if (!r.ok) throw new Error(`approval refused: ${JSON.stringify(r)}`);
  }
  return id;
}

/** The post as stored, or null. */
export function posztFajl(id: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(join(E2E_TAR, DIR, `${id}.json`), 'utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** The ids present now: take it before a test, pass it to `posztTakarit` after. */
export function posztIdk(): Set<string> {
  try {
    return new Set(readdirSync(join(E2E_TAR, DIR)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)));
  } catch {
    return new Set();
  }
}

/** Removes every post written since `elotte`. */
export function posztTakarit(elotte: Set<string>): void {
  for (const id of posztIdk()) if (!elotte.has(id)) rmSync(join(E2E_TAR, DIR, `${id}.json`), { force: true });
}

/** Opens the Közösségi tab on one state filter and returns the post's card. */
export async function socialKartya(page: Page, id: string, allapot: 'draft' | 'jovahagyva' | 'kikuldve' | 'elvetett'): Promise<Locator> {
  await page.goto(studioUrl({ tab: 'kozossegi' }));
  // the page door (window.itStudio) belongs to the page editor; the Közösségi tab is ready when its panel is
  await page.locator('[data-social-panel]').waitFor();
  await page.locator(`[data-social-szuro="${allapot}"]`).click();
  return page.locator(`[data-social-poszt="${id}"]`);
}
