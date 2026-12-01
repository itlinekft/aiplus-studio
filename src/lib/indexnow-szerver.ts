/**
 * INDEXNOW, SERVER SIDE — `kereshetoseg-mag` D5. The Studio actions' refresh helpers call `indexNowErtesit` after a
 * successful public change; the ping runs AFTER the response (Next's `after()`, which keeps the serverless function
 * alive), like the sign-in mail (`src/lib/studio/login-deps.ts`). Outside a request it falls back to a fire-and-forget
 * promise. Nothing here throws into the action: the publish has already succeeded, and this only costs availability.
 *
 * `kereshetoseg-uzem` D1: the operator's signed `indexnow` request (`/api/studio/indexnow/`) awaits the same run, with
 * URLs from the same builder, so an operator publish is announced by exactly the rules a Studio publish is.
 */
import { after } from 'next/server.js';

import { routing, type Locale } from '../i18n/routing.ts';
import { publicPathOf } from './blocks/document-key.ts';
import { contentStore } from './content-store/server.ts';
import { demoNoindex } from './demo-ceg.ts';
import { indexNowPing, type IndexNowEredmeny } from './indexnow.ts';
import { readOldal } from './oldal/read.ts';
import { localePath, SITE_URL } from './seo.ts';

/** A page's public URLs on the canonical host, one per locale (`kereshetoseg-mag` D5). */
export function lapUrlok(page: string, nyelvek: readonly string[]): string[] {
  return nyelvek.map((l) => `${SITE_URL}${localePath(l as Locale, publicPathOf(page))}`);
}

/** An article's public URL (`/articles/<slug>.html`, outside the `[locale]` tree). */
export const cikkUrl = (slug: string): string => `${SITE_URL}/articles/${slug}.html`;

/** The URLs of an operator request (`kereshetoseg-uzem` D1): every tenant locale of each page, and each article. */
export function nyilvanosUrlok(k: { readonly lapok: readonly string[]; readonly cikkek: readonly string[] }): string[] {
  return [...k.lapok.flatMap((l) => lapUrlok(l, routing.locales)), ...k.cikkek.map(cikkUrl)];
}

/** The ping with the store's site state, awaited; never throws. `indexNowErtesit` schedules this after a response. */
export async function indexNowFuttat(urlok: readonly string[]): Promise<IndexNowEredmeny> {
  // An unreadable store or `oldal.json` reads as `epul` (`readOldal`, fail closed): nothing is announced then.
  let allapot: 'epul' | 'elo' = 'epul';
  try {
    allapot = (await readOldal(contentStore().store)).allapot;
  } catch (err) {
    console.warn(`[indexnow] WARNING a tár nem olvasható (${err instanceof Error ? err.name : 'hiba'}) — épülőnek veszem, nincs ping`);
  }
  return indexNowPing({ urlok, siteUrl: SITE_URL, env: process.env, demo: demoNoindex(), allapot });
}

/** Announce these public URLs (absolute, on `SITE_URL`) once the response is out. */
export function indexNowErtesit(urlok: readonly string[]): void {
  const f = () => indexNowFuttat(urlok).then(() => undefined).catch((e: unknown) => console.warn(`[indexnow] WARNING váratlan hiba: ${e instanceof Error ? e.name : 'hiba'}`));
  try {
    after(f);
  } catch {
    void f();
  }
}
