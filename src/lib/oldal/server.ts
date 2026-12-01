/**
 * The server-side wrapper: the gate's decision with the real store, once per request.
 *
 * The read goes through the content store's caches, which the write webhook drops (`revalidateTag`), so a go-live
 * shows within one revalidation (D2). A store that cannot even be built reads as `epul` (fail closed, principle 2).
 */
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';

import { routing } from '@/i18n/routing';
import { legalName } from '@/tenant/szomarka';

import { contentStore } from '../content-store/server.ts';

import { OLDAL_JAVITAS } from './allapot.ts';
import { kapuAktiv, nyilvanosHoszt } from './kapu.ts';
import type { CegAdat } from './ceg.ts';
import { readCeg, readOldal } from './read.ts';

export const oldalKapu = cache(async (): Promise<boolean> => {
  if (!nyilvanosHoszt(process.env)) return false;
  let store;
  try {
    store = contentStore().store;
  } catch (err) {
    console.warn(`[oldal] WARNING a tartalom-tár nem érhető el (${(err as Error).name}) — az oldal „épül" állapotúnak számít. Javítás: ${OLDAL_JAVITAS}`);
    return true;
  }
  return kapuAktiv((await readOldal(store)).allapot, process.env);
});

/** The company details (`ceg.json`), once per request; `null` when absent, invalid or the store is unreachable. */
export const cegAdat = cache(async (): Promise<CegAdat | null> => {
  try {
    return await readCeg(contentStore().store);
  } catch (err) {
    console.warn(`[oldal] WARNING a tartalom-tár nem érhető el (${(err as Error).name}) — cégadat nélkül renderelünk`);
    return null;
  }
});

/** What the machine surfaces (llms.txt, the public MCP) say while gated: the name and the catalogue sentence, per locale. */
export async function epulAdat(): Promise<{ readonly nev: string; readonly allapot: 'epul'; readonly uzenet: Readonly<Record<string, string>> }> {
  const uzenet: Record<string, string> = {};
  for (const locale of routing.locales) uzenet[locale] = (await getTranslations({ locale, namespace: 'epul' }))('mondat');
  return { nev: legalName, allapot: 'epul', uzenet };
}
