/**
 * A NYILVÁNOS MCP TRANSPORT — `studio-mcp-surface` 6.1–6.4.
 *
 * Hitelesítés NÉLKÜL elérhető, és **CSAK OLVAS**. A Studio írófelülete külön route
 * (`/api/studio/[transport]/`), saját kapuval — ez a kettő SOHA nem keveredhet.
 *
 * ## ⚠⚠ A `transport` FEHÉRLISTÁS, ÉS ITT EZ A LEGFONTOSABB SOR
 *
 * A 0.4 MÉRTE, futó szerveren, ideiglenes stub route-okkal (és kontrollal, ami mind a
 * három úton 404-et adott stub nélkül):
 *
 *   | út               | ezzel a route-tal | kontroll |
 *   |------------------|-------------------|----------|
 *   | `/api/mcp/`      | 200               | 404      |
 *   | `/api/cms/`      | **200**           | 404      |
 *   | `/api/studio/`   | **200**           | 404      |
 *
 * ⚠⚠ **A CSUPASZ `/api/studio/` EGY SZEGMENS, tehát EZ a route fogja el**
 * `transport="studio"` néven. Statikus szegmens veri a dinamikusat, ezért a
 * `/api/studio/mcp/` helyesen a hitelesített transportra megy — de a csupasz alak ide
 * esik. Egy olvasó (és egy biztonsági átnézés) ebből azt látja, hogy a Studio-felület
 * hitelesítés nélkül válaszol. **Nem az** — de a látszat bekerülne a termékbe, ha a
 * fehérlista nem adna 404-et mindenre, ami nem `mcp` vagy `sse`. Ugyanez fogja el a
 * `/api/cms/`-t is.
 *
 * ## `trailingSlash: true`: the slashed form is advertised, both forms answer
 *
 * Measured before `mcp-url-no-redirect`: `POST /api/mcp` → **308** → `/api/mcp/`. The 308 keeps the method and the
 * body, but a client that does not follow a redirect on POST failed. Since that change the proxy serves `/api/mcp`
 * through this route with no redirect (`SLASHLESS_API_PATHS`, `src/lib/hoszt-csatolas.ts`). The connector page and
 * `llms.txt` still advertise the slashed form, the one URL every text gives.
 *
 * ## ⚠⚠ A RÁTA-FÉK MÓDJA INDULÁSKOR LÁTSZIK (6.4, a 0.4 következménye)
 *
 * A fék a `login-throttle.ts` KITERJESZTÉSE, nem új modul — két külön alakú fék azt a
 * „két helyen két küszöb, a szigorúbb véletlenszerűen nyer" állapotot adná, amit az a
 * modul kimondottan elkerül. És a mód NEM lehet néma: a `memory` itt gyengébb, mint a
 * belépésnél, mert **nincs második akadály**. A modul-szintű naplósor ezért kötelező.
 */
import { createMcpHandler } from 'mcp-handler';
import { z } from 'zod';

import { mcpTransport } from '@/lib/studio/mcp-transport';
import { withMcpRequestLog } from '@/lib/studio/mcp-request-log';
import { MCP_STATELESS_CAPABILITIES } from '@/lib/studio/mcp-serving';
import { ismeretlenUtValasz } from '@/lib/studio/api-valasz';
import {
  createThrottle,
  describeThrottle,
  parseThrottleConfig,
  PUBLIC_MCP_DEFAULT_THROTTLE,
} from '@/lib/studio/login-throttle';
import { katalogusIndex } from '@/lib/studio/tool-katalogus';
import { PUBLIC_TOOLS, TENANT_UTOTAG } from '@/lib/mcp/publikus-katalogus';
import { NEVEK, SZOVEG } from '@/lib/tenant-nevek';
import {
  cegAdatok,
  kereses,
  lapok,
  szolgaltatasMondatok,
  szolgaltatasok,
  technologiak,
  type Nyelv,
} from '@/lib/mcp/publikus-adat';
import { produkciosForrasok } from '@/lib/mcp/publikus-forrasok';
import { cegAdatok as cegNezetKeres } from '@/lib/ceg-adatok';
import { keroIp, ratakorlatValasz } from '@/lib/mcp/rata-fek';
import { epulAdat, oldalKapu } from '@/lib/oldal/server';
import { routing, type Locale } from '@/i18n/routing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// A stated limit instead of the host's default, which is its maximum: a call that never answers ends after two
// minutes. A literal on purpose (the framework reads it statically); `MCP_MAX_DURATION_SECONDS` explains the number.
export const maxDuration = 120;

const KATALOGUS = katalogusIndex(PUBLIC_TOOLS);

/**
 * THE CONSTRUCTION GATE on the public MCP (`first-run-in-desktop` D2): while the site is `epul`, every tool answers
 * only the company name and that the site is being built, whatever it was asked. The tool list itself stays, so a
 * connected agent sees the same surface before and after the go-live.
 */
function kapus<A extends unknown[], R>(h: (...a: A) => Promise<R>) {
  return async (...a: A) => ((await oldalKapu()) ? szoveg(await epulAdat()) : h(...a));
}

/**
 * ⚠ Ha egy név nincs a NYILVÁNOS katalógusban, ez DOB — a regisztráció pillanatában,
 * tehát a fejlesztő képernyőjén. ⚠⚠ És szándékosan NEM a Studio katalógusából oldunk
 * fel: egy Studio-tool, ami tévedésből ide kerül, hitelesítés nélkül lenne hívható.
 */
function leirat(name: string) {
  const sor = KATALOGUS.get(name);
  if (sor === undefined) {
    throw new Error(
      `[mcp/nyilvanos] a(z) ${JSON.stringify(name)} tool nincs a NYILVÁNOS tool-katalógusban. ` +
        'A nyilvános felület katalógusa a `lib/mcp/publikus-katalogus.ts` — a Studio ' +
        'katalógusa ide NEM oldható fel, mert ez a route hitelesítés nélkül válaszol.',
    );
  }
  return sor;
}

const NYELV = z
  // A bérlő nyelvei (hosted-tenants 1.6) — a csak-magyar bérlő `en`-t nem hirdet.
  .enum(routing.locales as unknown as [Locale, ...Locale[]])
  .default('hu')
  .describe('A válasz nyelve. Alapértelmezés: hu.');

const szoveg = (adat: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(adat, null, 2) }],
});

/**
 * ⚠⚠ A FÉK MODUL-SZINTEN, hogy a számláló a példány élete alatt éljen. Kérésenként
 * létrehozva minden kérés friss számlálót kapna — a fék bekapcsoltnak látszana, és
 * semmit nem fékezne.
 */
const FEK_CONFIG = parseThrottleConfig(process.env.PUBLIC_MCP_THROTTLE, 'PUBLIC_MCP_THROTTLE', PUBLIC_MCP_DEFAULT_THROTTLE);
const FEK = createThrottle(FEK_CONFIG);
// ⚠ A 0.4 kimondta: a mód NEM lehet néma. Ez a sor a modul betöltésekor fut le egyszer.
console.info(`[mcp/nyilvanos] ${describeThrottle(FEK_CONFIG, 'nyilvanos')}`);

/**
 * ⚠⚠ A TOOL-NEVEK SZTRING-LITERÁLOK, ÉS EZ NEM VÉLETLEN — a `check:mcp-leltar` 2.6
 * kimondottan BUKTAT, ha a `registerTool` első argumentuma nem sima literál, mert akkor
 * a kapu nem tudja, mi a tool neve, és a „nem találtam, tehát rendben" pont az a néma
 * zöld volna, ami ellen a kapu készült.
 *
 * ⚠ Mérve, a saját kódomon: egy `reg(...)` segédfüggvény ÉS a `` `about${TENANT_UTOTAG}` ``
 * alakú név EGYARÁNT megbuktatta a kaput. A DRY-konstans itt a rosszabb választ adta —
 * a tenant-utótag ELLENŐRZÉSRE való (`TENANT_UTOTAG`, selftest), nem névépítésre.
 */
/** The sources, per request: the company half reads `ceg.json` (design D4a). */
const forrasok = async () => produkciosForrasok(await cegNezetKeres());

const mcp = createMcpHandler(
  (server) => {
    server.registerTool(
      `about${TENANT_UTOTAG}`,
      {
        title: SZOVEG.AzNevRol,
        description: leirat(`about${TENANT_UTOTAG}`).description,
        inputSchema: z.object({ nyelv: NYELV }),
        annotations: leirat(`about${TENANT_UTOTAG}`).annotations,
      },
      kapus(async ({ nyelv }) => szoveg(cegAdatok(await forrasok(), nyelv as Nyelv))),
    );

    server.registerTool(
      `services${TENANT_UTOTAG}`,
      {
        title: 'Szolgáltatások',
        description: leirat(`services${TENANT_UTOTAG}`).description,
        inputSchema: z.object({ nyelv: NYELV }),
        annotations: leirat(`services${TENANT_UTOTAG}`).annotations,
      },
      kapus(async ({ nyelv }) =>
        szoveg({
          agakEsSzolgaltatasok: szolgaltatasok(await forrasok(), nyelv as Nyelv),
          egyMondatos: szolgaltatasMondatok(await forrasok(), nyelv as Nyelv),
        })),
    );

    server.registerTool(
      `technologies${TENANT_UTOTAG}`,
      {
        title: 'Technológiák',
        description: leirat(`technologies${TENANT_UTOTAG}`).description,
        inputSchema: z.object({ nyelv: NYELV }),
        annotations: leirat(`technologies${TENANT_UTOTAG}`).annotations,
      },
      kapus(async ({ nyelv }) => szoveg(technologiak(await forrasok(), nyelv as Nyelv))),
    );

    server.registerTool(
      `pages${TENANT_UTOTAG}`,
      {
        title: 'Publikus lapok',
        description: leirat(`pages${TENANT_UTOTAG}`).description,
        inputSchema: z.object({}),
        annotations: leirat(`pages${TENANT_UTOTAG}`).annotations,
      },
      kapus(async () =>
        szoveg({
          lapok: lapok(await forrasok()),
          megjegyzes:
            'Az útvonalak locale nélküli, kanonikus alakok. A publikus URL a nyelvi ' +
            'előtaggal és ZÁRÓ PERJELLEL áll elő (a site `trailingSlash: true`).',
        })),
    );

    server.registerTool(
      `search${TENANT_UTOTAG}`,
      {
        title: 'Keresés a publikus tartalomban',
        description: leirat(`search${TENANT_UTOTAG}`).description,
        inputSchema: z.object({
          kifejezes: z.string().min(1).describe('A keresett kulcsszó.'),
          nyelv: NYELV,
        }),
        annotations: leirat(`search${TENANT_UTOTAG}`).annotations,
      },
      kapus(async ({ kifejezes, nyelv }) => {
        const talalatok = kereses(await forrasok(), kifejezes as string, nyelv as Nyelv);
        if (talalatok.length === 0) {
          // ⚠⚠ 6.3: KIMONDOTT „nincs találat", nem kitalált tartalom. D6-alakban, hogy a
          // hívó ne ugyanazt a bukó hívást ismételje — és főleg ne találgasson.
          return szoveg({
            talalat: 'nincs',
            error: 'nincs-talalat',
            message: `A publikus, gondozott tartalomban nincs találat erre: „${kifejezes as string}".`,
            nextStep:
              'NE fogalmazz meg valószínű választ — ez a szerver nem tudja, és nem találja ' +
              `ki. Próbálj tágabb kulcsszót, vagy nézd végig a services${TENANT_UTOTAG} és a ` +
              `technologies${TENANT_UTOTAG} listáját.`,
          });
        }
        return szoveg({ talalat: 'van', talalatok });
      }),
    );
  },
  {
    serverInfo: { name: NEVEK.publikusMcpNev, version: '0.1.0' },
    instructions:
      `${SZOVEG.AzNev} nyilvános, CSAK OLVASÓ MCP-felülete. Minden válasz a publikus oldal ` +
      'gondozott tartalmából származik, nyelvi modell nélkül — amit nem tud, arra „nincs ' +
      'találat"-ot mond. ⚠ Árat nem ad (nincs listaár), megbízót nem nevez meg, és ' +
      'székhely-címet nem közöl. Írni ezen a felületen nem lehet.',
    // ⚠ Without this the SDK announces `tools.listChanged`, a client subscribes, and that stream holds a function
    // until the host kills it (`mcp-serving.ts`). This route answers without sign-in, so anyone could open one.
    capabilities: MCP_STATELESS_CAPABILITIES,
  },
);

/** The tool names the request log may write (`mcp-request-log.ts`): the public catalogue, nothing a caller sends. */
const LOG_TOOL_NAMES: ReadonlySet<string> = new Set(KATALOGUS.keys());

async function kezel(
  request: Request,
  ctx: { params: Promise<{ transport: string }> },
): Promise<Response> {
  const { transport } = await ctx.params;
  // ⚠⚠ A fehérlista ELŐBB fut, mint bármi más — l. a fejlécet. Enélkül ez a route
  // felelne a csupasz `/api/studio/` és `/api/cms/` útra.
  if (mcpTransport(transport) === null) return ismeretlenUtValasz();

  if (!FEK.tryConsume(keroIp(request))) return ratakorlatValasz(FEK_CONFIG);

  // One closed-code line per request, and one more when it is still running after a minute.
  return withMcpRequestLog('public', async (entry) => {
    await entry.identify(request, LOG_TOOL_NAMES);
    return mcp(request);
  });
}

export { kezel as GET, kezel as POST, kezel as DELETE };
