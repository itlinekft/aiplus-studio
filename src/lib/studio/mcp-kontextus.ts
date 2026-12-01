/**
 * A KÉRÉS-SZINTŰ KONTEXTUS az MCP tool-kezelőknek — `studio-mcp-surface` 3.7.
 *
 * ## A probléma, amit megold
 *
 * A tool-regisztráció MODUL-SZINTŰ (a `createMcpHandler` egyszer fut), az alany viszont
 * KÉRÉSENKÉNT más. A kezelőnek mégis kell az alany (ki a megbízó szerkesztő) és a
 * napló-háttér — különben az írás naplózatlan marad.
 *
 * ## ⚠ Miért nem kérésenként építjük a handlert
 *
 * Az kézenfekvő volna, és rossz: a modul-szintű regisztráció az, ami miatt egy hiányzó
 * katalógus-sor a FEJLESZTŐ képernyőjén jelenik meg, nem a kliensén (l. a route
 * `annotaciok()` dobását). Kérésenkénti felépítéssel az a dobás a kliens felé csúszna,
 * és minden kérés újra fizetné a regisztráció árát.
 *
 * Ezért `AsyncLocalStorage`: a regisztráció marad modul-szintű, a kontextus kérés-szintű.
 *
 * ## ⚠⚠ A HIÁNYZÓ KONTEXTUS DOB
 *
 * Nincs „alany nélküli" alapértelmezés. Egy kezelő, ami kontextus nélkül lefut, vagy
 * naplózatlanul ír, vagy ismeretlen megbízóval — mindkettő rosszabb, mint az elutasítás.
 * A route ELŐBB kapuz (`requireStudioGate`), tehát idáig alany nélküli kérés nem jut el;
 * ha mégis, az szerkezeti hiba, és látszania kell.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import type { AuditContext } from './audit/index.ts';
import type { Subject } from './types.ts';

export type McpKontextus = {
  /** A MEGBÍZÓ szerkesztő — a belépési pontból származtatva, nem a hívó állításából. */
  readonly subject: Subject;
  readonly audit: AuditContext;
};

const tarolo = new AsyncLocalStorage<McpKontextus>();

/** A kezelőket EBBEN futtatjuk — a route hívja, kérésenként egyszer. */
export function kontextusban<T>(ctx: McpKontextus, fn: () => Promise<T>): Promise<T> {
  return tarolo.run(ctx, fn);
}

/** A kezelő innen veszi az alanyt. ⚠ Kontextus nélkül DOB — l. a fejlécet. */
export function kontextus(): McpKontextus {
  const ctx = tarolo.getStore();
  if (ctx === undefined) {
    throw new Error(
      '[studio/mcp] the tool handler ran WITHOUT a request context. There is no subject, so no ' +
        'principal for the audit record — the call cannot go on. The handler must run INSIDE ' +
        'the `kontextusban(...)` call of the route.',
    );
  }
  return ctx;
}

/** ⚠ Csak selftesthez: megmondja, van-e ma kontextus, dobás nélkül. */
export function vanKontextus(): boolean {
  return tarolo.getStore() !== undefined;
}
