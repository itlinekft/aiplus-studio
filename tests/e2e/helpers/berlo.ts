/**
 * A BÉRLŐ AZ E2E-BEN — `studio-packaging` 3.4, `hosted-tenants` 2.1.
 *
 * A mag e2e-hámjai nem neveznek meg bérlőt: a lapot, a tool-utótagot és a tár-repót innen kapják,
 * ami a bérlő-rétegből (`src/tenant/`) és a leíróból (`berlo.json`) olvas. A TARTALMI elvárást
 * (menüpont-felirat, kép-slotos lap, kódbeli út) a bérlő tár-tükréből (`content/`) és a generált
 * route-listából vezetik le, nem beírt szövegből. A studio-core-ban a tükör a seed.
 *
 * ⚠ Ami egy bérlő SAJÁT tartalmát méri (darabszám, konkrét lap), az nem a mag e2e-je: egy
 * `*.berlo.spec.ts`-be tartozik, amit a kiemelés nem visz (`ownership.json` `coreExceptions`).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { NEVEK } from '../../../src/lib/tenant-nevek.ts';
import { DEKLARALT_KEP_MINTAK } from '../../../src/lib/studio/lap-kep.ts';
import kodbeliUtak from '../../../src/lib/pages/statikus-utak.generated.json' with { type: 'json' };
import { azonossag } from '../../../src/tenant/identity.ts';
import { proba } from '../../../src/tenant/proba.ts';

export { proba };

const ROOT = join(import.meta.dirname, '..', '..', '..');
/** A bérlő tár-tükre: amit a futó példány (és a `studio:dev` eldobható tára) kiindulásként lát. */
const TUKOR = join(ROOT, 'content');

/** A bérlő azonosítója (`pelda`, …) — e2e-kliensnevekhez. */
export const BERLO_ID = azonossag.id;

/** A SEO-cím bérlő-utótagja (`azonossag.titleSuffix`) — az e2e ezt vágja le, és ezt írja vissza. */
export const CIM_UTOTAG: string = azonossag.titleSuffix;

/** A nyilvános MCP tool-neveinek kötelező utótagja, regexként. */
export const TOOL_UTOTAG_RE = new RegExp(`${NEVEK.toolUtotag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

/** A tár-repó helyi klónjának szokásos útja a hibaüzenetekhez (`../<tár-repó>`). */
export const TAR_KLON = (() => {
  const leiro = JSON.parse(readFileSync(join(ROOT, 'berlo.json'), 'utf8'));
  return `../${String(leiro.github.repos.content).split('/').pop()}`;
})();

/**
 * Új, egyedi lap-út a `proba.studioLap` gyűjtője alatt — a klón ugyanabba a szakaszba kerül, ahol
 * a bérlő próbalapja áll, nem egy másik bérlő útjára.
 */
export const ujLapUt = (elotag: string): string => `${proba.studioLap.split('/')[0]}/${elotag}-${Date.now().toString(36)}`;

type NavSor = { href?: string; label: string };
const navSorok = (nyelv: string): NavSor[] =>
  (JSON.parse(readFileSync(join(TUKOR, `nav.${nyelv}.json`), 'utf8')) as { entries: NavSor[] }).entries;

/**
 * A `proba.menuSzulo` menüpontjának felirata nyelvenként — a menü-e2e ezt a pontot nevezi át, és
 * ez alá köt új menüpontot. NEVESÍTVE bukik, ha a bérlő menüjében nincs ilyen pont: az a
 * `proba.ts` és a tár ellentmondása, nem a Studio hibája.
 */
export function menuPontFelirat(href: string = proba.menuSzulo): { hu: string; en: string } {
  const felirat = (nyelv: string): string => {
    const sor = navSorok(nyelv).find((e) => e.href === href);
    if (sor === undefined) {
      throw new Error(
        `E2E ELŐFELTÉTEL: a ${href} menüpont nincs a tár-tükör nav.${nyelv}.json-jában — a proba.menuSzulo és a menü ellentmond.`,
      );
    }
    return sor.label;
  };
  return { hu: felirat('hu'), en: felirat('en') };
}

type LapDok = { template?: string; blocks?: { type: string }[] };

/**
 * Egy publikált lap, amelyiknek KÉP-SLOTJA van (`DEKLARALT_KEP_MINTAK` blokk-típus) — a kép-e2e
 * ennek a klónjára tölt fel. Sorrend: a `proba.studioLap`, aztán a vele azonos sablonú lapok, aztán
 * bármelyik; ábécérendben, tehát futásonként ugyanaz.
 */
export function kepSlotosLap(): string {
  const lapok = readdirSync(join(TUKOR, 'pages'))
    .filter((f) => f.endsWith('.hu.json'))
    .sort()
    .map((f) => ({
      ut: f.replace(/\.hu\.json$/, '').replaceAll('__', '/'),
      dok: JSON.parse(readFileSync(join(TUKOR, 'pages', f), 'utf8')) as LapDok,
    }));
  const kepes = lapok.filter((l) => (l.dok.blocks ?? []).some((b) => b.type in DEKLARALT_KEP_MINTAK));
  const sablon = lapok.find((l) => l.ut === proba.studioLap)?.dok.template;
  const talalt = kepes.find((l) => l.ut === proba.studioLap) ?? kepes.find((l) => l.dok.template === sablon) ?? kepes[0];
  if (talalt === undefined) {
    throw new Error('E2E ELŐFELTÉTEL: a tár-tükörben egyetlen lapnak sincs kép-slotja — a kép-út nem mérhető.');
  }
  return talalt.ut;
}

/** Egy KÓDBELI (nem tár-) út, a generált route-listából — a lap-létrehozás erre foglaltként utasít el. */
export function kodbeliUt(): string {
  const ut = kodbeliUtak.statikus.find((u) => !u.startsWith('/studio')) ?? kodbeliUtak.statikus[0];
  return ut.replace(/^\//, '');
}
