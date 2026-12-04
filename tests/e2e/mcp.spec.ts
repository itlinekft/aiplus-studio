import { expect, test } from '@playwright/test';

import {
  NYILVANOS_UT,
  STUDIO_UT,
  inicializal,
  jsonRpc,
  nyersHtml,
  toolHivas,
  toolLista,
} from './helpers/mcp.ts';
import { LLMS_TXT_UT, MCP_VEGPONT_UT } from '../../src/lib/mcp/vegpont.ts';
import { readFileSync } from 'node:fs';
import { TOOL_UTOTAG_RE } from './helpers/berlo.ts';

/**
 * AZ MCP-FELÜLETEK E2E-JE — `studio-mcp-surface` 7.2.
 *
 * A teszt-nevek `REQ-MCP-*` előtaggal, a `.claude/rules/set-set-testing.md` szerint: a
 * lefedettség-kapu a NÉVBŐL olvassa, melyik követelmény van mérve.
 *
 * | REQ | a spec követelménye |
 * |---|---|
 * | REQ-MCP-001 | Nyilvános, hitelesítés nélküli, CSAK OLVASÓ MCP-végpont |
 * | REQ-MCP-002 | ugyanaz — a katalógus egyöntetűsége és a tenant-hordozó nevek |
 * | REQ-MCP-003 | Nincs kitalálás — determinisztikus, szerver-oldali modell nélkül |
 * | REQ-MCP-004 | Szerver-renderelt csatlakozó-lap, származtatott leltárral |
 * | REQ-MCP-005 | Az llms.txt mellé MCP-felület kerül, és egymásra hivatkoznak |
 * | REQ-MCP-006 | Hitelesített Studio MCP transport — belépő nélkül nem szivárog |
 * | REQ-FIND-003 | `kereshetoseg-skill` D5: pontosan egy WebSite JSON-LD, a kanonikus kezdő-URL-lel |
 * | REQ-FIND-002 | `kereshetoseg-skill` D4: az llms.txt kezdőlap-sora a kezdőlap saját `<head>`-jét mondja |
 * | REQ-FIND-001 | `kereshetoseg-skill` D3: sablon-minta sor (`MINTA:`) nem jut gépi felületre — a mag saját bérlője épp a sablon, nem demó |
 *
 * ══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ EZ A FUTÁS BELÉPŐT NEM IGÉNYEL — EGYETLEN TESZT SEM
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Előfeltétel: egy FUTÓ példány (`MCP_E2E_URL`, alap `http://localhost:3000`). Se
 * Studio-flag, se session-titok, se OAuth-kliens. A REQ-MCP-006 is belépő NÉLKÜL mér —
 * a kérdése épp az, hogy mit kap egy ismeretlen hívó.
 *
 * ⚠ AMIT EZ MÉR, ÉS AMIT A SELFTEST NEM. A `check:mcp-leltar` selftestjei a
 * katalógust és a lap FORRÁSÁT mérik izoláltan. Itt a LÁNC fut: HTTP → fehérlista →
 * ráta-fék → MCP-életciklus → tool-hívás, illetve szerver-render → nyers HTML. Az a
 * hibafajta, ami csak a láncban jelenik meg (rossz route-illesztés, hiányzó `Accept`,
 * kliensen összerakott lista), kizárólag itt látszik.
 */

test.describe('REQ-MCP-001: A nyilvános végpont hitelesítés nélkül kiszolgál', () => {
  test('initialize + tools/list belépő NÉLKÜL, nem üres listával @SMOKE', { tag: '@smoke' }, async ({ request }) => {
    const init = await inicializal(request);
    expect(init.status).toBe(200);
    expect(init.result?.protocolVersion).toBeTruthy();
    expect((init.result?.serverInfo as { name?: string } | undefined)?.name).toBeTruthy();

    const tools = await toolLista(request);
    // ⚠ Az ÜRES lista itt NEM zöld: egy felület, ami semmit nem kínál, kívülről
    // ugyanúgy néz ki, mint egy elromlott regisztráció.
    expect(tools.length).toBeGreaterThan(0);
  });

  test('egy tool hívása valódi, gondozott adatot ad', async ({ request }) => {
    const tools = await toolLista(request);
    const rolunk = tools.find((t) => t.name.startsWith('about'));
    expect(rolunk, 'nincs bemutatkozó tool a listában').toBeTruthy();

    const valasz = (await toolHivas(request, rolunk!.name, { nyelv: 'hu' })) as Record<string, unknown>;
    expect(typeof valasz).toBe('object');
    // ⚠⚠ A SZÉKHELY KIMONDOTT HIÁNY, nem üres mező — és élesben is az kell legyen.
    expect(JSON.stringify(valasz)).not.toMatch(/utca|Utca/);
  });
});

test.describe('REQ-MCP-002: Amit a kliens KAP, az egyöntetűen csak olvasó', () => {
  test('minden kimenő tool readOnlyHint=true, openWorldHint=false, és megnevezi a tenantot', async ({ request }) => {
    const tools = await toolLista(request);
    expect(tools.length).toBeGreaterThan(0);
    for (const t of tools) {
      // ⚠ A KIMENŐ annotációt mérjük, nem a katalógus sorát: a kettő egyezését a
      // `check:mcp-leltar` tartja, de amit a hívó ténylegesen lát, az EZ.
      expect(t.annotations?.readOnlyHint, `${t.name}: nem csak-olvasó`).toBe(true);
      expect(t.annotations?.openWorldHint, `${t.name}: kifelé hívna`).toBe(false);
      expect(t.name, `${t.name}: generikus név`).toMatch(TOOL_UTOTAG_RE);
      // 5.1 — a leírás négy eleme; a csonkoló kliens a DÖNTŐ mondatot kapja elöl.
      expect((t.description ?? '').length).toBeGreaterThan(80);
    }
  });
});

test.describe('REQ-MCP-003: Nincs kitalálás', () => {
  test('ismeretlen kifejezésre KIMONDOTT „nincs találat”, nem valószínű válasz', async ({ request }) => {
    const tools = await toolLista(request);
    const kereso = tools.find((t) => t.name.startsWith('search'));
    expect(kereso, 'nincs kereső tool a listában').toBeTruthy();

    const valasz = (await toolHivas(request, kereso!.name, {
      kifejezes: 'kvantumkohászati zsiráftenyésztés',
      nyelv: 'hu',
    })) as Record<string, unknown>;
    expect(valasz.talalat).toBe('nincs');
    // ⚠⚠ A `nextStep` MEGTILTJA a találgatást. Egy ügynök, ami a cég SAJÁT szerverétől
    // kap kitalált adatot, azt hitelesként fogja idézni.
    expect(String(valasz.nextStep)).toMatch(/NE fogalmazz/i);
  });

  test('ugyanaz a hívás ugyanazt adja — nincs modell a hurokban', async ({ request }) => {
    const tools = await toolLista(request);
    const kereso = tools.find((t) => t.name.startsWith('search'))!;
    // A kulcsszó a bérlő SAJÁT korpuszából: a `pages` tool első lapjának utolsó út-szegmense — a
    // keresés a lap-utakat is nézi, tehát ennek biztosan van találata, bérlőtől függetlenül.
    const lapLista = tools.find((t) => t.name.startsWith('pages'))!;
    const { lapok } = (await toolHivas(request, lapLista.name)) as { lapok: { ut: string }[] };
    const kifejezes = lapok.map((l) => l.ut.split('/').filter(Boolean).pop()).find((s) => s !== undefined);
    expect(kifejezes, 'a pages tool egyetlen nem-gyökér lapot sem ad — a mérésnek nincs tárgya').toBeTruthy();
    const a = await toolHivas(request, kereso.name, { kifejezes, nyelv: 'hu' });
    const b = await toolHivas(request, kereso.name, { kifejezes, nyelv: 'hu' });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    // Az ellenpróba: ha az ág üresen is „determinisztikus" volna, ez a sor bukna.
    expect(JSON.stringify(a)).toContain('"talalat":"van"');
  });
});

test.describe('REQ-MCP-004: A csatlakozó-lap szerver-renderelt, a leltára származtatott', () => {
  test('a NYERS HTML hordozza a végpontot és MINDEN kimenő tool nevét @SMOKE', { tag: '@smoke' }, async ({ request }) => {
    // ⚠⚠ A `request.get` NEM futtat JavaScriptet — ez a lényeg. Egy kliensen összerakott
    // lista itt hiányozna, a böngészős `page.content()` viszont zöldet adna rá.
    const html = await nyersHtml(request, '/mcp/');
    expect(html).toContain(MCP_VEGPONT_UT);

    const tools = await toolLista(request);
    expect(tools.length).toBeGreaterThan(0);
    for (const t of tools) {
      // ⚠ A LÁNC VÉGE: a lap a katalógusból renderel, a katalógust a kapu a
      // regisztrációkhoz köti — itt az derül ki, hogy a lánc élesben is zárt.
      expect(html, `a lap nem nevezi meg a(z) ${t.name} toolt`).toContain(t.name);
    }

    // „ÉS kimondja, hogy mind csak olvasó" — a címke a lap saját szövegéből jön.
    // Wave 3 óta a címke a store `mcp` dokumentumából jön (a repó-tükörből olvasva).
    const mcpDok = JSON.parse(readFileSync('content/pages/mcp.hu.json', 'utf8'));
    const csakOlvas: string = mcpDok.blocks.find((b: { type: string }) => b.type === 'mcp-connector').props.tools.readOnly;
    const cimkeDb = html.split(csakOlvas).length - 1;
    expect(cimkeDb).toBeGreaterThanOrEqual(tools.length);

    // Címsor-rend: pontosan egy H1 (WCAG 1.3.1 — a `check:seo` a buildre méri ugyanezt).
    expect(html.match(/<h1[\s>]/g)?.length ?? 0).toBe(1);
  });

  test('a lap mindkét nyelven áll, és a leltár ugyanaz', async ({ request }) => {
    const hu = await nyersHtml(request, '/mcp/');
    const en = await nyersHtml(request, '/en/mcp/');
    const tools = await toolLista(request);
    for (const t of tools) {
      expect(en, `az angol lap nem nevezi meg a(z) ${t.name} toolt`).toContain(t.name);
    }
    // A két lap SZÖVEGE más, a leltára nem — különben az egyik nyelv elsodródhatna.
    expect(hu).not.toBe(en);
  });
});

test.describe('REQ-MCP-005: A két gépi felület egymásra hivatkozik', () => {
  test('az llms.txt megnevezi az MCP-végpontot, a lap az llms.txt-t @SMOKE', { tag: '@smoke' }, async ({ request }) => {
    const llms = await nyersHtml(request, LLMS_TXT_UT);
    expect(llms).toContain(MCP_VEGPONT_UT);
    // ⚠ A kölcsönösség MÁSIK fele. Egy féloldalas hivatkozás arra kényszeríti a
    // fogyasztót, hogy a másik felület létezését TALÁLGASSA.
    expect(llms).toContain('/mcp/');

    const lap = await nyersHtml(request, '/mcp/');
    expect(lap).toContain(`href="${LLMS_TXT_UT}"`);
  });

  test('⚠ a HIRDETETT alak a perjeles: a csupasz út 308-at ad, nem hibát', async ({ request }) => {
    // MÉRVE 2026-09-24. A 308 a metódust és a törzset is megőrzi, tehát aki követi,
    // annak működik — de a hirdetett alak ettől még a perjeles, mert POST-on nem
    // minden kliens követ, és a hiba nála „nem csatlakozik" alakban jelenik meg.
    const csupasz = MCP_VEGPONT_UT.replace(/\/$/, '');
    const valasz = await request.post(csupasz, {
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
      maxRedirects: 0,
    });
    expect(valasz.status()).toBe(308);
    expect(valasz.headers()['location']).toBe(MCP_VEGPONT_UT);
  });
});

test.describe('REQ-MCP-006: A hitelesített transport belépő nélkül nem szivárog', () => {
  test('belépő nélkül a katalógusból SEMMI nem jön vissza @SMOKE', { tag: '@smoke' }, async ({ request }) => {
    const v = await jsonRpc(request, STUDIO_UT, { method: 'tools/list' });

    /*
     * ⚠⚠ KÉT HELYES VÁLASZ VAN, ÉS EZ MÉRÉS EREDMÉNYE (2026-09-24, produkciós build):
     *
     *   401 — a Studio BE van kapcsolva: a felület létezik, és belépőt követel
     *   404 — a Studio KI van kapcsolva: a felület kívülről MEG SEM LÉTEZIK (`415649d`)
     *
     * A teszt azért nem köt ki egyet, mert a flag ÜZEMELTETŐI döntés, és egy futás, ami
     * a kikapcsolt példányon pirosat ad, a konfigurációra mutatna, nem a felületre.
     * Ugyanaz az érvelés, mint a `REQ-STUDIO-001`-nél: „a 404 ITT NEM HIBA".
     *
     * ⚠ Amit MINDKÉT ágon állítunk: tool-név nem jön vissza. Az elutasítás, ami
     * felsorolja a katalógust, annak adja ki, akit épp kizárt.
     */
    expect([401, 404]).toContain(v.status);

    const nyilvanos = await toolLista(request, NYILVANOS_UT);
    expect(nyilvanos.length).toBeGreaterThan(0);
    expect(v.nyers).not.toMatch(/"tools"\s*:/);
    expect(v.nyers.toLowerCase()).not.toContain('registertool');

    if (v.status === 401) {
      // Az elutasítás D6-alakú: error + message + nextStep, hogy a hívó ne találgasson.
      const torzs = JSON.parse(v.nyers) as Record<string, string>;
      for (const mezo of ['error', 'message', 'nextStep']) {
        expect(torzs[mezo], `hiányzó ${mezo}`).toBeTruthy();
      }
    }
  });

  test('⚠ a NYILVÁNOS route nem felel a csupasz /api/studio/ útra', async ({ request }) => {
    // A 0.4 mérése: statikus szegmens veri a dinamikusat, de a CSUPASZ `/api/studio/`
    // egy szegmens, tehát a nyilvános route fogná el `transport="studio"` néven. A
    // fehérlista nélkül egy átvilágítás azt látná, hogy a Studio hitelesítés nélkül
    // válaszol. Nem az — de a látszat is termék.
    const valasz = await request.post('/api/studio/', {
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
    });
    expect(valasz.status()).toBe(404);
  });
});

test.describe('REQ-FIND-001: A sablon minta-sora nem jut gépi felületre', () => {
  // A mag saját bérlője a `tenant:init` sablonja (`MINTA:` az app.tsx-ben, a geo.ts-ben, az org.ts-ben), és NEM demó:
  // pontosan az az eset, amit egy új bérlő a cégadatai megadásáig mutatna.
  const MINTA = /\b(MINTA|SAMPLE)\s*:/;

  test('az llms.txt egyetlen sora sem minta, és üres szakasz-cím sincs benne', async ({ request }) => {
    const llms = await nyersHtml(request, LLMS_TXT_UT);
    expect(llms).not.toMatch(MINTA);
    // egy szakasz-cím után legalább egy nem üres sor jön, mielőtt a következő cím jönne
    const sorok = llms.split('\n');
    for (let i = 0; i < sorok.length; i++) {
      if (!sorok[i]!.startsWith('## ')) continue;
      const kovetkezo = sorok.slice(i + 1).find((s) => s.trim() !== '');
      expect(kovetkezo === undefined || !kovetkezo.startsWith('## '), `üres szakasz: ${sorok[i]}`).toBe(true);
    }
  });

  test('a nyilvános MCP egyetlen tool-válasza sem ad vissza minta-sort', async ({ request }) => {
    for (const t of await toolLista(request)) {
      const valasz = await toolHivas(request, t.name, { nyelv: 'hu' });
      expect(JSON.stringify(valasz), `${t.name} minta-sort adott`).not.toMatch(MINTA);
    }
  });
});

test.describe('REQ-FIND-002: Az llms.txt kezdőlap-sora a kezdőlap saját fejét mondja', () => {
  test('a kezdőlap leírása szó szerint ugyanaz az llms.txt-ben, mint a <head>-ben', async ({ request }) => {
    const fo = await nyersHtml(request, '/');
    const leiras = /<meta name="description" content="([^"]*)"/.exec(fo)?.[1];
    expect(leiras, 'a kezdőlapnak nincs leírása').toBeTruthy();
    const dekod = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');
    const llms = await nyersHtml(request, LLMS_TXT_UT);
    const sor = llms.split('\n').find((s) => /^- \[.*\]\(https?:\/\/[^/]+\/\)/.test(s));
    // A sablon minta-leírása nem kerül gépi felületre: akkor a kezdőlapnak nincs sora (az audit nevezi meg).
    if (/\b(MINTA|SAMPLE)\s*:/.test(dekod(leiras!))) {
      expect(sor, 'minta-leírású kezdőlap sora került az llms.txt-be').toBeUndefined();
      return;
    }
    expect(sor, 'nincs kezdőlap-sor az llms.txt-ben').toBeTruthy();
    expect(sor).toContain(`: ${dekod(leiras!)}`);
  });
});

test.describe('REQ-FIND-003: Egy WebSite JSON-LD a lapon, a kanonikus kezdő-URL-lel', () => {
  test('a kezdőlapon pontosan egy WebSite objektum áll, és a url a kanonikus cím', async ({ request }) => {
    const fo = await nyersHtml(request, '/');
    const kanonikus = /<link rel="canonical" href="([^"]*)"/.exec(fo)?.[1];
    const objektumok = [...fo.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]!) as Record<string, unknown>);
    const webhely = objektumok.filter((o) => o['@type'] === 'WebSite');
    expect(webhely).toHaveLength(1);
    expect(webhely[0]!.url).toBe(kanonikus);
  });
});
