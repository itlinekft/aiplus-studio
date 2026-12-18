/**
 * THE DESIGN'S MENU PROPOSAL — `design-import-complete` 3.3, design D4.
 *
 * A design install writes `design/menu-javaslat.<locale>.json` (the content root's `design/` folder, next to the stored
 * design) with the header menu the design shows, in the menu document's own shape. It is NEVER the live menu: the
 * Studio's menu view shows it, „A design menüjének átvétele" loads it into the editor, and the person's save writes the
 * menu AND marks the proposal applied (`alkalmazva`), in one commit. Ignored, it changes nothing.
 *
 * ⚠ Imports are RELATIVE with extensions (Node tests load this module).
 */
import type { ContentStore, ContentWrite } from '../content-store/contract.ts';

import { validateNavDocument, type NavDocument } from './nav-model.ts';

export type MenuJavaslat = NavDocument & { readonly alkalmazva?: string };

export const menuJavaslatKulcs = (locale: string): string => {
  if (!/^[a-z]{2}$/.test(locale)) throw new Error('[menu-javaslat] ismeretlen nyelvkód: kétbetűs kód kell (pl. hu)');
  return `design/menu-javaslat.${locale}.json`;
};

/** One locale's proposal; `null` when there is none. An unreadable or invalid file is `null` with a WARNING: it only offers. */
export async function menuJavaslatOlvas(store: ContentStore, locale: string): Promise<MenuJavaslat | null> {
  const kulcs = menuJavaslatKulcs(locale);
  const raw = await store.read(kulcs);
  if (raw === null) return null;
  try {
    const j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw.bytes)) as { alkalmazva?: unknown };
    // Strict on purpose: a proposal is new content, so it must keep to the depth limit (a stored menu is read tolerantly).
    const doc = validateNavDocument(j, kulcs);
    return { ...doc, ...(typeof j.alkalmazva === 'string' ? { alkalmazva: j.alkalmazva } : {}) };
  } catch (err) {
    console.warn(`[menu-javaslat] WARNING ${kulcs} nem használható (${(err as Error).message.slice(0, 160)}) — a menü-nézet nem kínálja fel`);
    return null;
  }
}

/** The writes that mark each given locale's proposal applied (put back with `alkalmazva`), for the menu save's commit. */
export async function alkalmazvaIrasok(store: ContentStore, nyelvek: readonly string[], most: Date): Promise<ContentWrite[]> {
  const ki: ContentWrite[] = [];
  for (const l of nyelvek) {
    const j = await menuJavaslatOlvas(store, l);
    if (j === null) continue;
    const doc = { entries: j.entries, alkalmazva: most.toISOString() };
    ki.push({ op: 'put', path: menuJavaslatKulcs(l), bytes: new TextEncoder().encode(`${JSON.stringify(doc, null, 2)}\n`) });
  }
  return ki;
}
