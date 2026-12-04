/**
 * A TOOL-HÍVÁS NAPLÓZÁSA — a KATALÓGUSBÓL — `studio-mcp-surface` 2.2, 3.7.
 *
 * Ez a 2.2 hiányzó fele. A `readOnlyHint` és az ember-olvasható leltár már a
 * `tool-katalogus.ts`-ből származott; az audit-napló írás-érzékelése nem, mert nem volt
 * mit érzékelnie — író tool még ma sincs. A 3.7 azért NEVESÍTETTE, hogy ne maradjon
 * gazdátlan: egy gazdátlan feladat sehol nem áll, tehát soha nem kerül sorra. (Ez a
 * lecke a belépési route-ból jött, l. `nyitott-dontesek.md` §15.)
 *
 * ## ⚠⚠ MIÉRT KÜLÖN MODUL, ÉS NEM AZ `audit/` ALATT
 *
 * Az `audit/` réteg SEMMIT nem tud a Studio tool-katalógusáról, és ez szándékos: a
 * `withAudit`-ot a szerkesztő-műveletek (`editors/operations.ts`) is hívják, amiknek
 * semmi közük az MCP-hez. Ha a katalógus importja oda kerülne, az általános naplózó
 * függene egy konkrét felület listájától. Ez a modul a HÍD — egyirányú, és itt ér véget.
 *
 * ## ⚠⚠ AZ ISMERETLEN TOOL-NÉV DOB, NEM „OLVASÓ"
 *
 * Ez a modul lényege. Ha egy nevet nem találunk a katalógusban, NEM tudhatjuk, ír-e —
 * és a „nem tudom" alapértelmezése nem lehet a NÉMA, naplózatlan futás. Pontosan az a
 * hibaosztály, ami a referencián elő is állt: a `READ_ONLY_TOOLS` halmazból KETTŐ
 * kimaradt, és a besorolás csendben rosszra fordult.
 *
 * ⚠ A dobás a REGISZTRÁCIÓ oldaláról nézve is helyes: a `check:mcp-leltar` már ma
 * BUKTAT egy katalógus-sor nélküli regisztrációt, tehát ide ilyen név csak úgy juthat,
 * ha valaki a kaput megkerülve hív. Az a hívás pedig álljon meg.
 */
import { withAudit, type AuditContext, type AuditNotes } from './audit/index.ts';
import { readOnlyNames, STUDIO_TOOLS, type ToolLeirat } from './tool-katalogus.ts';
import type { Subject } from './types.ts';

/**
 * Az audit `action` mezőjének alakja egy MCP tool-hívásra.
 *
 * ⚠ A prefix nem dísz. A napló ugyanabban a mezőben hordozza a Studio-felület
 * műveleteit (`page.write`, `editor.invite`) és a tool-hívásokat — a kettő
 * megkülönböztetése utólag, szűréskor kell. És az `origin` NEM helyettesíti: egy EMBER
 * is hívhat toolt (OAuth-munkameneten át), tehát a `machine` eredet nem azonos az
 * MCP-felülettel.
 */
export const NAPLO_PREFIX = 'mcp:' as const;

export function naploAction(toolNev: string): string {
  return `${NAPLO_PREFIX}${toolNev}`;
}

/**
 * ÍR-E ez a tool? A válasz a KATALÓGUSBÓL jön, nem külön listából (3.7).
 *
 * ⚠ Ismeretlen névre DOB — l. a modul fejlécét.
 */
export function irE(toolNev: string, tools: readonly ToolLeirat[] = STUDIO_TOOLS): boolean {
  const olvasok = readOnlyNames(tools);
  if (olvasok.has(toolNev)) return false;
  if (tools.some((t) => t.name === toolNev)) return true;
  throw new Error(
    `[studio/tool-naplo] the tool ${JSON.stringify(toolNev)} is not in the tool catalogue, ` +
      'so whether it writes cannot be decided. It is NOT treated as a reader: that would be a silent, unaudited ' +
      'run. Add it to `tool-katalogus.ts` — `check:mcp-leltar` measures this anyway.',
  );
}

/**
 * Egyetlen tool-hívás lefuttatása, a katalógus szerinti naplózással.
 *
 * ⚠ A mondat „egyetlen"-nel kezdődik, nem számnévvel, és ez nem stílus: a
 * `check:mcp-leltar` a hatókörében MINDEN `<szám> tool` alakot a REGISZTRÁCIÓKHOZ mér, és
 * szerkezetileg nem tudja megkülönböztetni a darabszámot a számnévtől. A kapu a második
 * Studio-tool felvételekor meg is fogta ezt a sort. A konvenció ALAKI — l. a kapu
 * fejlécét —, és olcsóbb, mint egy kivétel-lista, amit senki nem tart karban.
 *
 * - olvasó tool ⇒ NINCS naplósor, és a `withAudit` meg sem hívódik (2.4);
 * - író tool ⇒ `withAudit`, tehát a `pending` bejegyzés ELŐBB megy ki, és ha AZ bukik,
 *   a művelet el sem indul (l. `audit/entry.ts`).
 *
 * ⚠ A `resource` a HÍVÓTÓL jön, nem innen: ez a modul nem tud arról, hogy a tool lapot,
 * cikket vagy szerkesztőt címez. Ugyanaz az elv, mint a tár-szerződésé — a séma-tudás a
 * hívó oldalán marad.
 */
export async function toolFutas<T>(
  toolNev: string,
  subject: Subject,
  what: { readonly resource: string; readonly notes?: AuditNotes },
  ctx: AuditContext,
  fn: () => Promise<T>,
  tools: readonly ToolLeirat[] = STUDIO_TOOLS,
): Promise<T> {
  if (!irE(toolNev, tools)) return fn();
  // `shared-studio-plugin` D4: a check's codes (the article gate's) reach the outcome entry through `notes`.
  return withAudit(subject, { action: naploAction(toolNev), resource: what.resource, ...(what.notes ? { notes: what.notes } : {}) }, ctx, fn);
}
