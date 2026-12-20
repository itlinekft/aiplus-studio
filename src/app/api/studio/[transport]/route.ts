/**
 * A STUDIO MCP TRANSPORT — `studio-mcp-surface` 1.1–1.3.
 *
 * Hitelesített, ÍRÓ felület: ezen át vezérli egy agent a Studiót. A nyilvános, csak
 * olvasó végpont külön route lesz (6.1), és NEM ez.
 *
 * ## ⚠⚠ A KAPUT EZ A ROUTE HÍVJA, mert rajta kívül senki nem teszi
 *
 * Mérve (0.1): a `src/proxy.ts` matcherének első kizárása `(?!api|_next|…)`, tehát
 * `/api/studio/*` a proxyn **át sem megy**. Aki a proxyra bízná az írófelület védelmét,
 * az egész Studio MCP-t nyitva hagyná. A `check:authz` route-ága ezt méri.
 *
 * ## ⚠⚠ ITT NEM `withMcpAuth` DÖNT A JOGRÓL — és ez tudatos eltérés a referenciától
 *
 * A referencia a képesség-hiányt a `verifyToken`-ben intézi (`return undefined`), amiből a
 * könyvtár **401**-et csinál. Ott tehát egy AZONOSÍTOTT szerkesztő, akinek nincs joga,
 * ugyanazt kapja, mint egy ismeretlen hívó. Az 1.2 ezt kifejezetten tiltja:
 * *401 = nincs alany · 403 = alany képesség nélkül*.
 *
 * Ezért a `requireStudioGate` fut ELŐBB, a saját kezünkben, és az `api-valasz.ts` fordítja
 * a két hibát két külön válasszá. A `WWW-Authenticate` fejléc — amitől egy konnektor
 * OAuth-ba kezd — csak a 401-re kerül rá.
 *
 * ## ⚠⚠ A `transport` FEHÉRLISTÁS, és ez nem szépészet
 *
 * Két mérés kényszeríti, l. `mcp-transport.ts`. Röviden: (a) a csupasz `/api/studio/`
 * EGY szegmens, tehát a NYILVÁNOS route fogná el `transport="studio"` néven; (b) az
 * `mcp-handler@2`-ből **eltűnt a `basePath`** — a v1-en a könyvtár utasította el az idegen
 * szegmenst, a v2-n semmi nem teszi, ha mi nem.
 *
 * ## Node runtime, nem edge
 *
 * A belépők feloldása `node:crypto`-t kíván (jelszó-hash, aláírás-ellenőrzés), és a
 * szerkesztő-tár olvasása I/O. Az edge egyiket sem adja.
 */
import { createMcpHandler } from 'mcp-handler';
import { requireStudioGate } from '@/lib/studio/api-auth';
import { studioApiKapu } from '@/lib/studio/api-kapu';
import { resolveAuditBackend } from '@/lib/studio/audit/resolve';
import { readStudioAuthConfig, studioAuthDeps } from '@/lib/studio/api-deps';
import { ismeretlenUtValasz, kapuHibaValasz, PROTECTED_RESOURCE_PATH } from '@/lib/studio/api-valasz';
import { kontextusban } from '@/lib/studio/mcp-kontextus';
import { mcpTransport } from '@/lib/studio/mcp-transport';
import { studioEditorStore } from '@/lib/studio/server';
import { resultLang } from '@/lib/studio/ai-surface-language';
import { resolveCopy } from '@/lib/copy-resolver';
import { contentStore } from '@/lib/content-store/server';
import { NEVEK, SZOVEG } from '@/lib/tenant-nevek';
import { studioMcpLeiras } from '@/lib/studio/menu-mcp';
import { routing } from '@/i18n/routing';
import { elsoKapcsolatRogzit } from '@/lib/oldal/elso-kapcsolat';
import { seedRuleDocuments } from '@/lib/studio/rules-seed';
import { sajatVonalon } from '@/lib/studio/sajat-vonal';
import { SITE_URL } from '@/lib/seo';
import { AI_NYELV } from '@/lib/studio/mcp-register/shared';
import { registerStudioTools } from '@/lib/studio/mcp-register';
import { withMcpRequestLog } from '@/lib/studio/mcp-request-log';
import { MCP_STATELESS_CAPABILITIES } from '@/lib/studio/mcp-serving';
import { STUDIO_TOOLS } from '@/lib/studio/tool-katalogus';


const STUDIO_MCP_LEIRAS = studioMcpLeiras(SZOVEG.AzNev, AI_NYELV, SZOVEG.nev, SITE_URL, routing.locales);

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// A stated limit instead of the host's default, which is its maximum: a call that never answers ends after two
// minutes. A literal on purpose (the framework reads it statically); `MCP_MAX_DURATION_SECONDS` explains the number.
export const maxDuration = 120;

/**
 * ⚠ A transport ÍRÓ felület, ezért a kapu `content.write`-ot kér — akkor is, ha a ma
 * regisztrált egyetlen tool olvasó. A jog a FELÜLETHEZ tartozik, nem az aktuális
 * tool-listához: különben az első író tool felvételekor a kapu szűkítését kellene
 * észrevenni, és az pont az a lépés, amit el lehet felejteni.
 */
const CAPABILITY = 'content.write' as const;


const mcp = createMcpHandler(
  (server) => {
    registerStudioTools(server);
  },
  {
    // ⚠ Mérve a referencián (2026-09-08): enélkül a könyvtár ALAPÉRTELMEZETT neve megy ki
    // a konnektor felületére. A `serverInfo` az `initialize` válaszában utazik.
    serverInfo: { name: NEVEK.studioMcpNev, version: '0.1.0' },
    // ⚠ JAVÍTVA 2026-09-28 (`site-structure-and-menu` D8): a korábbi szöveg azt állította, hogy gép-alany
    // semmilyen úton nem publikálhat — az ajtó 1.6.0 óta tervvel és a szerkesztő igenével élesít. Ami
    // IGAZ, és ezt mondjuk: MCP-n nincs publikáló tool (a `publikalas-hianya.test.ts` méri).
    instructions: STUDIO_MCP_LEIRAS,
    // ⚠ Without this the SDK announces `tools.listChanged`, a client subscribes, and that stream holds a function
    // until the host kills it (`mcp-serving.ts`).
    capabilities: MCP_STATELESS_CAPABILITIES,
  },
);

/** The tool names the request log may write (`mcp-request-log.ts`): the catalogue, nothing a caller sends. */
const LOG_TOOL_NAMES: ReadonlySet<string> = new Set(STUDIO_TOOLS.map((t) => t.name));

/** Set once this instance has seen the stamp written or already present: later calls skip the read. */
let elsoKapcsolatKesz = false;

async function elsoKapcsolat(): Promise<void> {
  if (elsoKapcsolatKesz) return;
  try {
    const e = await elsoKapcsolatRogzit(contentStore().store);
    if (e !== 'kihagyva') elsoKapcsolatKesz = true;
  } catch (err) {
    console.warn(`[oldal] WARNING az első kapcsolat rögzítése bukott (${(err as Error).name}) — a hívás megy tovább`);
  }
}

/** `shared-studio-plugin` 3.4: set once this instance has seen the own line's rules documents present or written. */
let szabalyokKesz = false;
/** After a failed seed attempt the next one waits this long, and the warning is logged at most once in the same span. */
const SEED_RETRY_MS = 60_000;
let seedNextAttemptAt = 0;

/** The own line has no provisioner: the Studio writes its absent `szabalyok/` documents on the first call. */
async function sajatSzabalyok(): Promise<void> {
  if (szabalyokKesz || !sajatVonalon()) return;
  if (Date.now() < seedNextAttemptAt) return;
  try {
    await seedRuleDocuments(contentStore().store);
    szabalyokKesz = true;
  } catch (err) {
    seedNextAttemptAt = Date.now() + SEED_RETRY_MS;
    console.warn(`[szabalyok] WARNING the own line's starting rules documents were not written (${(err as Error).name}) — the call goes on`);
  }
}

async function kezel(
  request: Request,
  ctx: { params: Promise<{ transport: string }> },
): Promise<Response> {
  // ⚠⚠ A LÉTEZÉS KAPUJA ELSŐNEK, MÉG A TRANSPORT-FEHÉRLISTA ELŐTT — mérve élőn
  // 2026-09-24: ez a route kikapcsolt Studión **500**-at adott, mert a
  // `readStudioAuthConfig()` a `try`-on belül dobott, a `kapuHibaValasz` pedig a nem-auth
  // kivételt SZÁNDÉKOSAN továbbdobja (egy tár-hiba nem látszhat jogosultságinak). Az 500
  // tehát egy HELYES szabály őszinte következménye volt — csak a kimenet volt rossz.
  //
  // ⚠ A sorrend nem cserélhető fel: fordítva a kikapcsolt Studio `/api/studio/akarmi/`
  // útja az „ismeretlen transport" ágra esne, és a törzs MEGNEVEZNÉ a helyes Studio-utat.
  const zarva = studioApiKapu();
  if (zarva !== null) return zarva;

  const { transport } = await ctx.params;
  // ⚠ A Studio-utat megnevező tippet KIMONDOTTAN adjuk át. Az `ismeretlenUtValasz`
  // alapértelmezett törzse szándékosan nem nevezi meg a Studiót (l. ott) — itt viszont a
  // hívó már TÚL van a kapun, tehát a Studio bizonyosan be van kapcsolva.
  if (mcpTransport(transport) === null) {
    return ismeretlenUtValasz(
      resolveCopy('mcp.route.mcpAddress', {}, resultLang(AI_NYELV)),
      resultLang(AI_NYELV),
    );
  }

  // One closed-code line per request, and one more when it is still running after a minute, so a stuck call can be
  // named. The gate runs inside it: a sign-in check that hangs is a stuck call too.
  return withMcpRequestLog('studio', async (entry) => {
    let subject;
    try {
      subject = await requireStudioGate(
        request,
        studioAuthDeps(readStudioAuthConfig(), studioEditorStore()),
        CAPABILITY,
      );
    } catch (err) {
      // ⚠ A felfedezési URL a KÉRÉS eredetéből épül, nem konstansból: a dev és a produkciós
      // hoszt különbözik, és egy rossz hosztra mutató `resource_metadata` a konnektort
      // odaküldené, ahol nincs semmi.
      return kapuHibaValasz(err, CAPABILITY, new URL(PROTECTED_RESOURCE_PATH, request.url).toString(), resultLang(AI_NYELV));
    }

    // Only now: an unauthenticated body is never parsed for the log.
    await entry.identify(request, LOG_TOOL_NAMES);

    // ⚠ A napló-háttér feloldása DOBHAT elgépelt `STUDIO_AUDIT_BACKEND`-re, szándékosan
    // (l. `audit/resolve.ts`): egy elgépelt érték nem eshet vissza memóriára, mert a
    // naplózás bekapcsoltnak LÁTSZANA, a bejegyzések pedig a hideg indítással eltűnnének.
    const { backend } = resolveAuditBackend(process.env);

    // `first-run-in-desktop` D6: the first authenticated call stamps `elsoKapcsolat` once. Never fails the call.
    await elsoKapcsolat();
    await sajatSzabalyok();

    // ⚠⚠ A kezelők EZEN BELÜL futnak — innen veszik a megbízó szerkesztőt és a naplót.
    // A kontextus kérés-szintű, a regisztráció modul-szintű marad (l. `mcp-kontextus.ts`).
    return kontextusban({ subject, audit: { backend } }, () => mcp(request));
  });
}

export { kezel as GET, kezel as POST, kezel as DELETE };
