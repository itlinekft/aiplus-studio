/**
 * SEARCH CONSOLE ON THE SERVER — `kereso-konzol` D6, D7. The Next-side wiring of the pure modules: the content store,
 * the environment and the canonical site URL. The `[locale]` layout reads the runtime token here; the MCP tools and
 * the Studio's „Indulás" section read the state and the numbers here, so both see the same answer.
 */
import { cache } from 'react';

import { contentStore } from '@/lib/content-store/server';
import { SITE_URL, verificationMetadata } from '@/lib/seo';

import { readKereso } from './beallitas';
import { keresoAllapot, keresoBeallitasEnv, keresoTeljesitmeny, type KeresoAllapot, type Napok, type Teljesitmeny } from './kliens';

/** The token in `kereso.json`, once per request; `null` when absent, invalid or the store is unreachable (fail open). */
export const futasidejuEllenorzoKod = cache(async (): Promise<string | null> => {
  try {
    return (await readKereso(contentStore().store))?.googleEllenorzoKod ?? null;
  } catch (err) {
    console.warn(`[kereso-konzol] WARNING a tartalom-tár nem érhető el (${(err as Error).name}) — futásidejű ellenőrző kód nélkül`);
    return null;
  }
});

/** Whether the site's pages carry any Google verification token (committed, env or runtime). */
export async function ellenorzoKodKint(): Promise<boolean> {
  const g = verificationMetadata(await futasidejuEllenorzoKod()).verification?.google;
  return Array.isArray(g) ? g.length > 0 : g !== undefined && g !== null && g !== '';
}

export async function searchConsoleAllapot(): Promise<KeresoAllapot> {
  return keresoAllapot(keresoBeallitasEnv(process.env, SITE_URL), await ellenorzoKodKint());
}

export async function searchConsoleTeljesitmeny(napok: Napok): Promise<Teljesitmeny> {
  return keresoTeljesitmeny(keresoBeallitasEnv(process.env, SITE_URL), napok, await ellenorzoKodKint());
}
