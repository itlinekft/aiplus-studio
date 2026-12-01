import type { APIRequestContext } from '@playwright/test';

import { MCP_VEGPONT_UT } from '../../../src/lib/mcp/vegpont.ts';
import { BERLO_ID } from './berlo.ts';

/**
 * AZ MCP-FELÜLETEK E2E KÖZÖS ESZKÖZTÁRA — `studio-mcp-surface` 7.2.
 *
 * ⚠ A `set-e2e-infra-evolution.md` szerint: ami két specnek is kell, az IDE kerül, nem a
 * spec-fájlba. A `studio.ts` a Studio AJTAJÁT méri a böngészőben; ez a fájl a PROTOKOLLT,
 * HTTP-n. A kettő nem vonható össze — más a szállító réteg.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ A NYILVÁNOS FÉL BELÉPŐT NEM IGÉNYEL — ÉS EZ A FÁJL EZT KI IS HASZNÁLJA
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Egyetlen segéd sem kér titkot vagy cookie-t. Ez nem kényelmi döntés: a `studio.ts`
 * `sessionTitok()`-ja HIBÁT dob, ha nincs `STUDIO_SESSION_SECRET` — jogosan, mert ott a
 * hiánya értelmetlen futást adna. Ha a nyilvános MCP mérése ugyanazon az ajtón menne be,
 * a nyilvános felület E2E-je egy Studio-titok hiányán bukna el, és a piros a
 * KONFIGURÁCIÓRA mutatna, nem a felületre. A két felület hitelesítése különbözik; a
 * segédeik is.
 *
 * ⚠ A hitelesített transport MÉRHETŐ belépő nélkül is — a „mit ad ki egy ismeretlen
 * hívónak" kérdésre épp a belépő NÉLKÜLI hívás a válasz (REQ-MCP-006).
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠ AZ ÚT A FORRÁSBÓL JÖN, NEM A TESZTBŐL
 * ══════════════════════════════════════════════════════════════════════════
 *
 * A `MCP_VEGPONT_UT` importálva van, nem újraírva. Egy teszt, ami a saját másolatát
 * hirdeti, pontosan akkor marad zöld, amikor a termék útja elmozdul — és pont azt a
 * sodródást engedné át, ami ellen a `lib/mcp/vegpont.ts` készült.
 */

/** A nyilvános MCP-végpont útja, ZÁRÓ PERJELLEL — a hirdetett alak. */
export const NYILVANOS_UT = MCP_VEGPONT_UT;

/** A hitelesített Studio transport útja. ⚠ Külön route, külön kapu. */
export const STUDIO_UT = '/api/studio/mcp/';

/** Amit a protokoll a Streamable HTTP-n elvár. Kihagyva a szerver 406-ot ad. */
const FEJLECEK = {
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream',
} as const;

export type JsonRpcValasz = {
  status: number;
  /** A JSON-RPC boríték `result` mezője, ha volt. */
  result?: Record<string, unknown>;
  /** A JSON-RPC `error` mezője, ha volt. */
  error?: Record<string, unknown>;
  /** A nyers törzs — az elutasítások (401, 429) NEM JSON-RPC borítékot adnak. */
  nyers: string;
};

/**
 * Egy JSON-RPC hívás a transportra.
 *
 * ⚠ A VÁLASZ KÉT ALAKBAN JÖHET, és a teszt egyiket sem választhatja meg: a sikeres hívás
 * `text/event-stream` (`event: message` + `data:` sor), a kapu-elutasítás viszont sima
 * JSON. Aki csak az egyiket parse-olja, a másik ágon értelmezhetetlen hibát kap — a
 * piros a parse-ra mutatna, nem a felületre.
 */
export async function jsonRpc(
  request: APIRequestContext,
  ut: string,
  test: { method: string; params?: Record<string, unknown>; id?: number },
): Promise<JsonRpcValasz> {
  const valasz = await request.post(ut, {
    headers: FEJLECEK,
    data: {
      jsonrpc: '2.0',
      id: test.id ?? 1,
      method: test.method,
      params: test.params ?? {},
    },
  });
  const nyers = await valasz.text();

  // ⚠⚠ A 429 NEVESÍTVE BUKIK, nem üres listaként. A ráta-fék a TERMÉK része (6.4), és a
  // példány alapértelmezése szűk — mérve: a mérő futás simán túllépi. Ha ez a segéd
  // csendben üres listát adna vissza, minden rá épülő állítás „a felület nem kínál
  // semmit" alakban bukna, és a piros a FELÜLETRE mutatna, holott a konfiguráció szól.
  if (valasz.status() === 429) {
    throw new Error(
      'A nyilvános MCP ráta-féke fogta meg a mérő futást (429). Ez a fék HELYES működése, ' +
        'nem a felület hibája. A méréshez a PÉLDÁNYON tágítsd ki: ' +
        'PUBLIC_MCP_THROTTLE=memory:200:60 — l. `playwright.mcp.config.ts`.',
    );
  }

  const boritek = boritekbol(nyers);
  return {
    status: valasz.status(),
    result: boritek?.result as Record<string, unknown> | undefined,
    error: boritek?.error as Record<string, unknown> | undefined,
    nyers,
  };
}

/** SSE-ből vagy sima JSON-ból kiszedi a JSON-RPC borítékot. Ha egyik sem, `null`. */
function boritekbol(nyers: string): Record<string, unknown> | null {
  const sor = nyers
    .split('\n')
    .map((s) => s.trim())
    .find((s) => s.startsWith('data:'));
  const jelolt = sor === undefined ? nyers.trim() : sor.slice('data:'.length).trim();
  if (!jelolt.startsWith('{')) return null;
  try {
    return JSON.parse(jelolt) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Az MCP-életciklus nyitó hívása. A nyilvános felületen belépő NÉLKÜL is megy. */
export async function inicializal(request: APIRequestContext, ut = NYILVANOS_UT) {
  return jsonRpc(request, ut, {
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: `${BERLO_ID}-e2e`, version: '0' },
    },
  });
}

export type ToolSor = {
  name: string;
  description?: string;
  annotations?: { readOnlyHint?: boolean; openWorldHint?: boolean };
};

/**
 * A kliensnek ténylegesen kimenő tool-lista. ⚠ Ez a leltár IGAZSÁGA, nem a katalógus.
 *
 * ⚠⚠ GYORSÍTÓTÁRAZVA, ÉS EZ MÉRÉS EREDMÉNYE. A nyilvános végponton IP-alapú fék él, és a
 * példány alapértelmezése szűk. Egy futás, ami a keretét ugyanannak a listának az
 * újrakérésére költi, a FÉKET méri, nem a felületet — és a tesztek fele olyan hibán bukik,
 * aminek semmi köze ahhoz, amit állítanak. A lista a futás alatt úgysem változik: a
 * regisztrációk a modul betöltésekor dőlnek el.
 *
 * ⚠ A `frissit` KIJÁRAT azért van, hogy a gyorsítótár ne legyen kényszer: aki tényleg a
 * lista VÁLTOZÁSÁT akarja mérni, ki tudja kérni újra.
 */
const listaTar = new Map<string, ToolSor[]>();

export async function toolLista(
  request: APIRequestContext,
  ut = NYILVANOS_UT,
  frissit = false,
): Promise<ToolSor[]> {
  const tarolt = listaTar.get(ut);
  if (tarolt !== undefined && !frissit) return tarolt;
  const v = await jsonRpc(request, ut, { method: 'tools/list', id: 2 });
  const tools = (v.result?.tools ?? []) as ToolSor[];
  // ⚠ Az ÜRES lista NEM kerül a tárba: az a „még nem jött meg" és a „nincs tool" esetet
  // mosná össze, és a következő hívó már a hibát kapná vissza igazságként.
  if (tools.length > 0) listaTar.set(ut, tools);
  return tools;
}

/** Egy tool hívása; a szöveges tartalmat JSON-ként adja vissza, ahogy a toolok küldik. */
export async function toolHivas(
  request: APIRequestContext,
  nev: string,
  args: Record<string, unknown> = {},
  ut = NYILVANOS_UT,
): Promise<unknown> {
  const v = await jsonRpc(request, ut, {
    method: 'tools/call',
    params: { name: nev, arguments: args },
    id: 3,
  });
  const content = (v.result?.content ?? []) as { type: string; text?: string }[];
  const szoveg = content.find((c) => c.type === 'text')?.text ?? '';
  try {
    return JSON.parse(szoveg) as unknown;
  } catch {
    return szoveg;
  }
}

/**
 * Egy lap NYERS HTML-je — kliens-JavaScript futtatása NÉLKÜL.
 *
 * ⚠ Szándékosan `request`, nem `page`. A `page.content()` a HIDRATÁLT DOM-ot adja vissza,
 * tehát egy kliensen összerakott lista is átmenne rajta — épp az a hiba, amit a 6.5
 * szcenáriója („a lap JS nélkül is teljes") kizárni akar. Az ügynök, akinek ez a lap
 * szól, ezt a szöveget látja.
 */
export async function nyersHtml(request: APIRequestContext, ut: string): Promise<string> {
  const valasz = await request.get(ut);
  return valasz.text();
}

/**
 * EGY STUDIO-TOOL HÍVÁSA A GÉP-FIÓK TOKENJÉVEL — `article-lifecycle` 5.2.
 *
 * ⚠ A token a FUTTATÓ környezetéből jön (`STUDIO_E2E_WRITE_TOKEN`, a példány `STUDIO_WRITE_TOKEN`-je);
 * ha nincs, a hívó spec SKIP-el — egy token nélküli futás a kaput mérné, nem a cikk-láncot.
 */
export async function studioToolHivas(
  request: APIRequestContext,
  token: string,
  nev: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const valasz = await request.post(STUDIO_UT, {
    headers: { ...FEJLECEK, authorization: `Bearer ${token}` },
    data: { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: nev, arguments: args } },
  });
  const nyers = await valasz.text();
  const boritek = boritekbol(nyers);
  const content = ((boritek?.result as { content?: { type: string; text?: string }[] } | undefined)?.content ?? []);
  const szoveg = content.find((c) => c.type === 'text')?.text;
  if (valasz.status() !== 200 || szoveg === undefined) {
    throw new Error(`A Studio-tool (${nev}) nem válaszolt értelmezhetően: HTTP ${valasz.status()} — ${nyers.slice(0, 300)}`);
  }
  return JSON.parse(szoveg) as Record<string, unknown>;
}
