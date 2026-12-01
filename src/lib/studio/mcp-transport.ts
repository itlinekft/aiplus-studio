/**
 * A TRANSPORT-SZEGMENS FEHÉRLISTÁJA — `studio-mcp-surface` 1.1a.
 *
 * ## ⚠⚠ Ez nem védekezés, hanem AZ EGYETLEN hely, ahol az út érvényessége eldől
 *
 * Két mérés teszi kötelezővé, és külön-külön is elég volna:
 *
 * ### 1. A dinamikus szegmens elnyeli a testvéreit (0.4, mérve 2026-09-24)
 *
 * Futó szerveren, ideiglenes stub route-okkal mérve — a stubok nélküli kontroll mind a
 * három úton 404, tehát a 200-akat tényleg a dinamikus szegmens okozta:
 *
 * | út | a `[transport]`-tal | kontroll |
 * |---|---|---|
 * | `/api/mcp/` | 200 | 404 |
 * | `/api/cms/` | **200** (`transport="cms"`) | 404 |
 * | `/api/studio/` | **200** (`transport="studio"`) | 404 |
 *
 * A statikus szegmens veri a dinamikusat, ezért `/api/studio/mcp/` helyesen a
 * hitelesített route-ra megy. De a CSUPASZ `/api/studio/` egy szegmens, tehát a
 * NYILVÁNOS route fogja el `transport="studio"` néven. Egy olvasó — és egy biztonsági
 * átnézés — ebből azt látja, hogy a Studio hitelesítés nélkül válaszol.
 *
 * ### 2. Az `mcp-handler@2`-ben NINCS `basePath` (mérve a `dist/index.d.ts`-ben)
 *
 * ⚠ A referencia `{ basePath: "/api" }`-t ad át — az `mcp-handler@1` opciója. A v2
 * `createMcpRouteHandler` visszatérési értéke `(request: Request) => Promise<Response>`,
 * és az ÚTTAL NEM FOGLALKOZIK. Tehát a v1-en a könyvtár maga utasított el egy idegen
 * szegmenst; a v2-n **semmi nem teszi**, ha mi nem.
 *
 * Aki a referencia sorait átemeli, ezt a védelmet csendben elveszíti: a kód lefordul,
 * a szerver elindul, és minden szegmensre válaszol.
 */

/**
 * ⚠ A `sse` azért van benne, mert a régebbi MCP-kliensek ezen csatlakoznak. Ha egyszer
 * kivesszük, az KLIENS-TÖRÉS, nem takarítás — ezért áll itt külön névvel, nem egy
 * „bármi, ami nem üres" mintával.
 */
export const MCP_TRANSPORTS = ['mcp', 'sse'] as const;

export type McpTransport = (typeof MCP_TRANSPORTS)[number];

/**
 * A szegmens feloldása. `null`, ha nem a miénk — a hívó ilyenkor **404**-et ad.
 *
 * ⚠ Miért 404 és nem 400: a 400 elárulná, hogy az út létezik, csak az érték rossz.
 * A `/api/studio/akarmi` ne mondjon többet, mint egy nem létező út.
 */
export function mcpTransport(value: string | undefined | null): McpTransport | null {
  if (typeof value !== 'string') return null;
  // ⚠ Nincs `trim()` és nincs kisbetűsítés. Az út szegmense pontosan az, ami a URL-ben
  // áll; a „ mcp " és az „MCP" MÁS út, és nem akarjuk, hogy kétféle URL ugyanoda vezessen.
  return (MCP_TRANSPORTS as readonly string[]).includes(value) ? (value as McpTransport) : null;
}
