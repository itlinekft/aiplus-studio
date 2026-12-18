import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { validateNavDocument, type NavDocument } from './nav-model.ts';


// A NAV-DOKUMENTUM — a menü sorrendje, feliratai és szülő-viszonyai.
//
// Tézis: `openspec/changes/menu-and-page-lifecycle/` (1. csoport).
// Mérés:  a `design.md` D1 — a menü-felszín HÁROM hívó (`navNodes`, `footerNodes`,
//         `childrenOf`), a csomópont-metaadaté NEGYVENEGY (`urlFor` 24, `nodeFor` 17).
//
// ─────────────────────────────────────────────────────────────────────────────
// MI VAN ITT, ÉS MI MARAD KÓDBAN (D1)
// ─────────────────────────────────────────────────────────────────────────────
// A DOKUMENTUMBAN: sorrend (`order`), felirat (`label`, `allLabel`), szülő-viszony
// (`parent`), és a „tervezett" állapot (`planned`).
//
// A KÓDBAN MARAD: `role`, `index`, `priority`, `contentPaths` — ezek SEO-döntések,
// nem menü-döntések. A szétválasztás azért fontos, mert a menü átrendezése így nem
// tud véletlenül indexelhetőséget állítani (l. menu-model spec első követelménye).
//
// Ebből következik, hogy ez a modul ÖSSZEKÖT: a dokumentumból jön a menü alakja, a
// `siteMap`-ből a csomópont szerepe. Egyik sem elég önmagában.
//
// ─────────────────────────────────────────────────────────────────────────────
// ⚠ A NYELV A FÁJLNÉVBEN ÁLL, NEM A DOKUMENTUMBAN
// ─────────────────────────────────────────────────────────────────────────────
// `content/nav.hu.json`, `content/nav.en.json` — a referencia-tár konvenciója,
// ugyanaz, amit a lap-dokumentumok követnek (l. `src/lib/blocks/load.ts` fejléce).
// Egy `locale` mező a dokumentumban elcsúszhatna a fájlnévtől, és akkor a menü
// némán rossz nyelven renderelne — a hiba a tartalomban jelenne meg, nem a kapuban.
//
// ⚠ MIÉRT `node:fs`, ÉS MIÉRT NEM `import()`. Ugyanaz az indok, mint a
// lap-dokumentumoknál: a menü TARTALOM, nem kód. A szerkesztő egy JSON cseréjével
// dolgozik, nem újrafordítással. Ebből következik, hogy ez a modul SZERVEROLDALI —
// a `Header` kliens-komponens ezért propon kapja a kész menüt, nem ő olvas.
//
// ⚠ A DOKUMENTUM MA A REPÓBAN ÉL, DE AZ IGAZSÁGA NEM ITT LESZ. Tulajdonosi döntés
// 2026-09-24 (D6): a tartalom tára egy külön tár-repó. Az átköltöztetés
// külön change (`tasks.md` 0.5); addig a repóbeli fájl MŰKÖDŐ MÁSOLAT. A szerződés
// útvonalat és bájtokat ismer, ezért az átköltöztetés útvonal-kérdés, nem újraírás.


export * from './nav-model.ts';

const NAV_DIR = join(process.cwd(), 'content');

/** Egy nav-dokumentum útvonala nyelvenként. */
export const navDocumentFile = (locale: string): string =>
  join(NAV_DIR, `nav.${locale}.json`);

export function loadNavDocument(locale: string): NavDocument {
  const file = navDocumentFile(locale);
  let raw: string;
  try {
    raw = readFileSync(file, 'utf8');
  } catch {
    throw new Error(`[nav] a nav-dokumentum nem olvasható: ${file}`);
  }
  return validateNavDocument(JSON.parse(raw), `nav.${locale}.json`, { tolerant: true });
}

