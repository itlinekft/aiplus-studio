/**
 * The Search Console tools on the Studio MCP — `kereso-konzol`. Schemas and answer shapes; the rules are in
 * `kliens.ts` (reading) and `beallitas.ts` (the verification token).
 *
 * ⚠ Imports RELATIVE with extensions: Node tests load it.
 */
import { z } from 'zod';

import { KOD_FORMATUM, type KodEredmeny } from './beallitas.ts';
import type { KeresoAllapot, Teljesitmeny } from './kliens.ts';

export const GetSearchPerformanceSchema = {
  napok: z
    .union([z.literal(7), z.literal(28), z.literal(90)])
    .optional()
    .describe('Hány nap: 7, 28 vagy 90. Alapból 28. Az időszak három nappal a mai nap előtt zárul, mert a Search Console adatai késnek.'),
};

export const SetSearchConsoleVerificationSchema = {
  kod: z
    .string()
    .nullable()
    .describe(
      'A Google ellenőrző kódja a Search Console „HTML-címke” lehetőségéből: a content="…" értéke, vagy a teljes <meta name="google-site-verification" …> címke. null = a kód törlése.',
    ),
};

export function searchConsoleStatusValasz(a: KeresoAllapot): Record<string, unknown> {
  return { ...a, nextStep: a.kovetkezoLepes };
}

export function searchPerformanceValasz(t: Teljesitmeny): Record<string, unknown> {
  if (!t.ok) return { ...t, nextStep: t.kovetkezoLepes };
  return {
    ...t,
    nextStep:
      'Mutasd meg a szerkesztőnek a számokat úgy, ahogy itt állnak, és a keresőkifejezésekből javasolj témát vagy lapot. Becslést, helyezés-ígéretet ne tegyél hozzá.',
  };
}

export function setSearchConsoleVerificationValasz(e: KodEredmeny): Record<string, unknown> {
  if (e.ok) {
    return {
      ...e,
      nextStep:
        e.ellenorzoKod === null
          ? 'A futásidejű ellenőrző kód törölve. Az oldal a következő frissítéstől nem írja ki.'
          : e.irva
            ? 'A kód mentve. Pár percen belül az oldal minden lapjának fejlécében ott lesz. Utána a Search Console-ban kattints az Ellenőrzés gombra, majd hívd a get_search_console_status toolt.'
            : 'Ez a kód már be volt állítva, semmi nem íródott. A Search Console-ban kattints az Ellenőrzés gombra, majd hívd a get_search_console_status toolt.',
    };
  }
  if (e.hiba === 'konfliktus') return { ...e, nextStep: 'Hívd újra ugyanazzal a kóddal.' };
  return { ...e, nextStep: `Kérd el újra a kódot a Search Console-ból. ${KOD_FORMATUM}` };
}
