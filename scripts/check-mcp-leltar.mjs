// A TOOL-LELTÁR KAPUJA — `studio-mcp-surface` 2.5–2.6.
//
// ⚠⚠ MIÉRT LÉTEZIK — MÉRT sodródás a referencián
//
// Ott egy KÉZZEL írt tool-darabszám HÁROMMAL tért el a valóságtól: a komment egy számot
// állított, a fán más annyi `registerTool(` állt, és senki nem vette észre. Ezért ez a kapu
// nem a katalógust méri önmagához, hanem a REGISZTRÁCIÓKAT — azt, ami tényleg kimegy a
// kliensnek.
//
// ⚠⚠ ÉS EZÉRT BUKIK BIZONYTALANSÁGNÁL (2.6). A statikus elemzés törékeny: ha egy
// `registerTool(` első argumentuma nem sima sztring-literál, ez a szkript NEM TUDJA, mi a
// tool neve. Ilyenkor a „nem találtam, tehát rendben" a lehető legrosszabb válasz — épp azt
// a néma zöldet adná, ami ellen a kapu készült. Inkább bukik, és megnevezi a helyet.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const TAG = '[check:mcp-leltar]';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'src');
const SCRIPTS = join(ROOT, 'scripts');

let hiba = 0;
const error = (m) => {
  console.error(`${TAG} ERROR ${m}`);
  hiba = 1;
};
const info = (m) => console.log(`${TAG} INFO ${m}`);
const rel = (p) => relative(ROOT, p).split(sep).join('/');

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|mjs)$/.test(e)) out.push(p);
  }
  return out;
}

const forrasok = walk(SRC);

// ── 0. A NYILVÁNOS MCP SELFTESTJEI ──────────────────────────────────────────
//
// ⚠⚠ MIÉRT ITT. A `check:authz` CSAK a `src/lib/studio/**` selftestjeit futtatja — a
// `src/lib/mcp/` alattiakat SENKI. Egy teszt, amit egyetlen kapu sem futtat, pontosan
// annyit ér, mint a hiánya, és kívülről egyformán néz ki: zöld a lánc. Ezt a felületet
// ez a kapu birtokolja, tehát a selftestjeit is ez futtatja.
//
// ⚠ AZ ÜRES HALMAZ NEM ZÖLD: ha nincs selftest, a kapu BUKIK.
const MCP_LIB = join(SRC, 'lib', 'mcp');
const mcpTesztek = walk(MCP_LIB).filter((f) => f.endsWith('.test.ts'));
if (mcpTesztek.length === 0) {
  error('egyetlen selftest sincs a src/lib/mcp/ alatt — a kapu nem mérné a nyilvános felületet.');
} else {
  const futas = spawnSync(
    process.execPath,
    ['--test', '--test-reporter=tap', '--experimental-strip-types', ...mcpTesztek],
    { cwd: ROOT, encoding: 'utf8' },
  );
  const ki = `${futas.stdout ?? ''}${futas.stderr ?? ''}`;
  const passz = Number(/^# pass (\d+)$/m.exec(ki)?.[1] ?? '0');
  const bukott = Number(/^# fail (\d+)$/m.exec(ki)?.[1] ?? '0');
  if (futas.status !== 0 || bukott > 0) {
    error(`a nyilvános MCP selftest BUKOTT — ${bukott} állítás.`);
    console.error(ki);
  } else if (passz === 0) {
    error('a nyilvános MCP selftest NULLA állítást futtatott — a zöld itt semmit nem jelent.');
  } else {
    info(`nyilvános MCP selftest zöld — ${passz} állítás, ${mcpTesztek.length} fájl`);
  }
}

// ── 1. A REGISZTRÁCIÓK kigyűjtése ───────────────────────────────────────────
// ⚠ A komment-mentesítés itt is kell: egy kommentben álló példa-`registerTool(` fantom
// regisztrációt jelentene. Ugyanaz a lecke, mint a `check:authz`-nál 2026-09-24-én.
const kod = (p) =>
  readFileSync(p, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

// ⚠ A katalógusok betöltése a regisztrációk ELŐTT: a tenant-utótag feloldásához kell.
const { STUDIO_TOOLS } = await import(new URL('../src/lib/studio/tool-katalogus.ts', import.meta.url).href);
const { PUBLIC_TOOLS, TENANT_UTOTAG } = await import(
  new URL('../src/lib/mcp/publikus-katalogus.ts', import.meta.url).href
);

/**
 * ⚠ EGYETLEN nem-literál alak, amit a kapu elfogad (`tenant-seams` 5.3): a
 * `` `<literál>${TENANT_UTOTAG}` `` — a nyilvános tool-nevek bérlő-része. A kapu ezt NEM
 * tippeli: a `TENANT_UTOTAG` értékét a katalógus-modulból tölti, ugyanabból, amiből a route.
 * Bármely más sablon, változó vagy hívás továbbra is bizonytalanság, és bukik (2.6).
 */
const UTOTAG_SABLON = /^`([A-Za-z0-9_]+)\$\{TENANT_UTOTAG\}`$/;

const regisztraciok = new Map(); // név → fájl
for (const f of forrasok) {
  const src = kod(f);
  const re = /\.registerTool\s*\(\s*([^,]*?)\s*,/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const arg = m[1].trim();
    const sablon = UTOTAG_SABLON.exec(arg);
    const literal = /^'([^'\\]*)'$/.exec(arg) ?? /^"([^"\\]*)"$/.exec(arg) ?? (sablon && [arg, `${sablon[1]}${TENANT_UTOTAG}`]);
    if (literal === null) {
      // ⚠ 2.6 — BIZONYTALANSÁG. Nem hagyjuk ki, és nem tippelünk.
      error(
        `${rel(f)}: a registerTool első argumentuma nem sima sztring-literál (${JSON.stringify(arg.slice(0, 40))}).`,
      );
      error('  A kapu ilyenkor NEM tudja, mi a tool neve — és a „nem találtam, tehát rendben"');
      error('  pont az a néma zöld volna, ami ellen ez a kapu készült. Írd ki a nevet literálként.');
      continue;
    }
    const nev = literal[1];
    if (regisztraciok.has(nev)) {
      error(`duplikált regisztráció: ${nev} (${rel(regisztraciok.get(nev))} és ${rel(f)})`);
    }
    regisztraciok.set(nev, f);
  }
}

// ── 2. A KÉT KATALÓGUS betöltése — ROUTE-ONKÉNT ─────────────────────────────
//
// ⚠⚠ KÉT FELÜLET VAN, ÉS AZ ÖSSZEVONÁSUK SZIVÁRGÁS VOLNA. A Studio transport
// hitelesített és ÍR; a nyilvános transport hitelesítés NÉLKÜL válaszol. Ha ez a kapu
// egy ÖSSZEVONT halmazhoz mérne, akkor egy Studio-tool, ami tévedésből a nyilvános
// route-on regisztrálódik, ZÖLDET kapna — és hitelesítés nélkül lenne hívható.
//
// Ezért a regisztráció FÁJLJA dönti el, melyik katalógusnak kell tartalmaznia.

const FELULETEK = [
  {
    cimke: 'studio',
    utPrefix: `src${sep}app${sep}api${sep}studio${sep}`,
    // `mcp-per-feature-registration`: the Studio tools are registered by one function per feature in this folder; the
    // route only calls them. The folder is under `src/lib/studio/`, so the prose-count scope below already covers it.
    extraPrefixek: [`src${sep}lib${sep}studio${sep}mcp-register${sep}`],
    tools: STUDIO_TOOLS,
    katalogusFajl: 'src/lib/studio/tool-katalogus.ts',
  },
  {
    cimke: 'nyilvános',
    // ⚠ A studio ALATTI út is illeszkedne a `src/app/api/`-ra, ezért a besorolás a
    // SPECIFIKUSABB prefixet nézi ELŐBB — l. `feluletOf`.
    utPrefix: `src${sep}app${sep}api${sep}`,
    tools: PUBLIC_TOOLS,
    katalogusFajl: 'src/lib/mcp/publikus-katalogus.ts',
  },
];

function feluletOf(f) {
  const r = relative(ROOT, f);
  // A leghosszabb illeszkedő prefix nyer — különben a studio-route a nyilvánosba esne.
  let talalt = null;
  let hossz = -1;
  for (const fel of FELULETEK) {
    for (const pre of [fel.utPrefix, ...(fel.extraPrefixek ?? [])]) {
      if (r.startsWith(pre) && pre.length > hossz) {
        talalt = fel;
        hossz = pre.length;
      }
    }
  }
  return talalt;
}

// ⚠ AZ ÜRES HALMAZ NEM ZÖLD (2.6). Ha nincs mit összevetni, a kapu nem mért semmit.
for (const fel of FELULETEK) {
  if (fel.tools.length === 0) error(`a(z) ${fel.cimke} tool-katalógus ÜRES — a kapu nem mérne semmit.`);
}
if (regisztraciok.size === 0) {
  error('egyetlen registerTool sem található a src/ alatt — vagy nincs tool, vagy a kapu nem találta meg.');
  error('  A kettő kívülről egyforma, ezért ez BUKÁS, nem zöld.');
}

// ── 3. Kétirányú összevetés, FELÜLETENKÉNT (2.5/a, 2.5/b) ───────────────────
for (const [nev, f] of regisztraciok) {
  const fel = feluletOf(f);
  if (fel === null) {
    // ⚠ Egy `registerTool` valahol, ami nem route — a kapu NEM tudja besorolni.
    error(`${rel(f)}: registerTool egy olyan fájlban, ami egyik MCP-felülethez sem sorolható (${nev}).`);
    error('  A kapu így nem tudja, MELYIK katalógusnak kell tartalmaznia — és a tippelés itt szivárgás.');
    continue;
  }
  if (!fel.tools.some((t) => t.name === nev)) {
    error(`REGISZTRÁLVA a(z) ${fel.cimke} felületen, de nincs a katalógusában: ${nev} (${rel(f)})`);
    error(`  A besorolás EGYETLEN forrása: ${fel.katalogusFajl}`);
    error('  ⚠⚠ És a MÁSIK katalógus NEM számít: a két felület hitelesítése különbözik.');
  }
}
for (const fel of FELULETEK) {
  for (const t of fel.tools) {
    const f = regisztraciok.get(t.name);
    if (f === undefined) {
      error(`a(z) ${fel.cimke} KATALÓGUSBAN van, de sehol nincs regisztrálva: ${t.name}`);
      error('  Vagy elmaradt a regisztráció, vagy a sor egy már törölt toolt ír le.');
      continue;
    }
    if (feluletOf(f) !== fel) {
      // ⚠⚠ EZ A LÉNYEG: a név létezik, a regisztráció is — csak a ROSSZ felületen.
      error(`a(z) ${t.name} a(z) ${fel.cimke} katalógusban van, de a MÁSIK felületen regisztrálták: ${rel(f)}`);
      error('  ⚠ Egy Studio-tool a nyilvános route-on HITELESÍTÉS NÉLKÜL lenne hívható.');
    }
  }
}

// ── 3a. A REGISZTRÁCIÓ HELYE: a Studio route nem regisztrál, a nyilvános felület nem éri el a regisztrációkat ──
//
// `mcp-per-feature-registration`. Active once `src/lib/studio/mcp-register/index.ts` exists (the apply's last wiring
// step); before that the route still holds the registrations, as the old gate expected.
//
// ⚠ A path-alapú besorolás a fenti 3. pontban azt méri, HOL van a regisztráció. Az áthelyezés után minden Studio tool
// a `mcp-register/` mappában van, ezért a besorolás önmagában nem veszi észre, ha a NYILVÁNOS (hitelesítés nélküli)
// route hívja meg a Studio regisztrációját. Ezt a három próba méri.
const REG_MAPPA = join(SRC, 'lib', 'studio', 'mcp-register');
const REG_INDEX = join(REG_MAPPA, 'index.ts');
if (existsSync(REG_INDEX)) {
  const STUDIO_ROUTE = join(SRC, 'app', 'api', 'studio', '[transport]', 'route.ts');
  // (a) a Studio route nem regisztrál maga
  for (const [nev, f] of regisztraciok) {
    if (f === STUDIO_ROUTE) error(`${rel(f)}: a Studio route maga regisztrálja a(z) ${nev} toolt — a regisztrációk helye a src/lib/studio/mcp-register/.`);
  }
  // (b) minden exportált register*Tools függvényt az index.ts hív (a registerStudioTools maga az index-é)
  const hivasok = kod(REG_INDEX);
  for (const f of walk(REG_MAPPA)) {
    if (f === REG_INDEX || f.endsWith('.test.ts') || f.includes(`${sep}__fixtures__${sep}`)) continue;
    for (const m of kod(f).matchAll(/export (?:async )?function (register\w+Tools)\b/g)) {
      if (m[1] === 'registerStudioTools') continue;
      if (!new RegExp(`\\b${m[1]}\\s*\\(`).test(hivasok)) {
        error(`${rel(f)}: a(z) ${m[1]} nincs meghívva az index.ts-ből — a hozzá tartozó toolok némán kimaradnának a szerverről.`);
      }
    }
  }
  // (c) a nyilvános felület (src/app/api/ a Studio route kivételével, és src/lib/mcp/) nem importálja és nem hívja a regisztrációt
  const nyilvanos = forrasok.filter((f) => {
    const r = rel(f);
    if (f === STUDIO_ROUTE) return false;
    return r.startsWith('src/app/api/') || r.startsWith('src/lib/mcp/');
  });
  for (const f of nyilvanos) {
    const src = kod(f);
    if (/mcp-register/.test(src) || /\bregister\w+Tools\s*\(/.test(src)) {
      error(`${rel(f)}: a nyilvános felület eléri a Studio tool-regisztrációt (mcp-register) — hitelesítés nélkül hívható Studio-toolok lennének.`);
    }
  }
  info(`regisztráció-hely: a Studio route nem regisztrál, minden register*Tools hívva, a nyilvános felület nem éri el (${nyilvanos.length} fájl)`);
}

// ── 3b. A NYILVÁNOS katalógus egyöntetűen CSAK OLVASÓ, és TENANT-HORDOZÓ (6.1, 6.2) ──
for (const t of PUBLIC_TOOLS) {
  if (!t.annotations.readOnlyHint || t.annotations.openWorldHint) {
    error(`nyilvános tool NEM csak-olvasó: ${t.name} (readOnlyHint=${t.annotations.readOnlyHint}, openWorldHint=${t.annotations.openWorldHint}).`);
    error('  A nyilvános végpont hitelesítés nélkül válaszol — ott írni vagy kifelé hívni nem lehet.');
  }
  if (!t.name.endsWith(TENANT_UTOTAG)) {
    // ⚠ 6.2: a hívó agent rendszer-promptjában TÖBB MCP-szerver toolja keveredik. Egy
    // generikus név nem mondja meg, MELYIK cégről beszél — és a hívó a rosszat idézi.
    error(`nyilvános tool neve nem TENANT-HORDOZÓ: ${t.name} (a végződés „${TENANT_UTOTAG}" kell legyen).`);
  }
}

// ── 4. PRÓZÁBA ÍRT TOOL-DARABSZÁM (2.5/c) ───────────────────────────────────
// ⚠ A referencián egy komment SZÁMNEVET írt, és hárommal tévedett. A magyar számnevek
// ezért benne vannak, nem csak a számjegyek.
const SZAMNEVEK = {
  egy: 1, két: 2, kettő: 2, három: 3, négy: 4, öt: 5,
  hat: 6, hét: 7, nyolc: 8, kilenc: 9, tíz: 10, tizenegy: 11, tizenkét: 12,
};
/**
 * ⚠⚠ A VÁRT DARABSZÁM FELÜLETENKÉNT MÁS — és ez a második felület megjelenésekor derült ki.
 *
 * Amíg egy felület volt, egyetlen szám járta. Most a `src/lib/studio/` alatt írt „EGY tool"
 * a STUDIO katalógusról beszél, nem a hatról. Egy globális várt érték tehát HAMIS PIROSAT
 * adna a helyes mondatra — és egy kapu, ami a helyeset pirosítja, megtanítja, hogy a pirosat
 * figyelmen kívül kell hagyni (ugyanaz a lecke, mint a `materials.ts`-nél).
 *
 * ⚠ A felületen KÍVÜL írt szám (pl. `scripts/`) a TELJES darabszámhoz mérődik: onnan nézve
 * a „hány toolunk van" kérdésre az összes a válasz.
 */
const FELULET_LIB = [
  { prefix: `src${sep}lib${sep}studio${sep}`, db: STUDIO_TOOLS.length },
  { prefix: `src${sep}app${sep}api${sep}studio${sep}`, db: STUDIO_TOOLS.length },
  { prefix: `src${sep}lib${sep}mcp${sep}`, db: PUBLIC_TOOLS.length },
  { prefix: `src${sep}app${sep}api${sep}[transport]${sep}`, db: PUBLIC_TOOLS.length },
  // studio-i18n-en D6: the Studio's tool descriptions and instructions live in the core catalogue now.
  { prefix: `messages${sep}mag${sep}`, db: STUDIO_TOOLS.length },
];

function vartDarab(f) {
  const r = relative(ROOT, f);
  let talalt = null;
  for (const fel of FELULET_LIB) {
    if (r.startsWith(fel.prefix) && (talalt === null || fel.prefix.length > talalt.prefix.length)) {
      talalt = fel;
    }
  }
  return talalt === null ? regisztraciok.size : talalt.db;
}
const szamRe = new RegExp(
  String.raw`\b(\d+|${Object.keys(SZAMNEVEK).join('|')})\s+(?:db\s+)?tool\b`,
  'gi',
);

// ⚠⚠ A HATÓKÖR SZŰK, ÉS EZ MÉRÉS EREDMÉNYE. Az első változat az EGÉSZ `src/`-t nézte, és
// a `src/data/materials.ts`-re bukott: a hírlevél-leírások IDEGEN rendszerek tool-számait
// említik („207 command + 184 tool registry", „600 tool-os ágens"). Azok nem a mi
// leltárunkról szólnak, és egy kapu, ami ilyenekre pirosat ad, azt tanítja meg, hogy a
// pirosát figyelmen kívül kell hagyni.
//
// ⚠ A szűkítés ÁRA kimondva: ha valaki a mi tool-darabszámunkat egy hatókörön KÍVÜLI
// fájlba írja (mondjuk egy marketing-szövegbe), ez a kapu nem veszi észre. Cserébe amit
// mér, azt komolyan lehet venni.
const MCP_HATOKOR = [
  `src${sep}lib${sep}studio${sep}`,
  `src${sep}app${sep}api${sep}`,
  `scripts${sep}`,
];
// ⚠⚠ ÉS A KAPU NEM MÉRI ÖNMAGÁT — a harmadik eset ma ugyanabból a hiba-családból.
//
// Az első futás után ez a szkript SAJÁT MAGÁRA adott pirosat: a fenti komment idézi a
// hamis találatokat („184 tool registry", „600 tool-os ágens"), és a saját mintája
// illeszkedett rá. Ugyanaz, mint a `check:authz` kommentre adott ZÖLDJE, és mint a
// `studio-ui` forrás-olvasó tesztjei, amik a saját magyarázatukra illeszkedtek.
//
// ⚠ A javítás itt NEM lehet komment-mentesítés, és ez a fontos rész: a referencián a
// mért hiba ÉPP EGY KOMMENTBEN álló darabszám volt. Aki a kommenteket kihagyja, pontosan
// azt a hibát nem látja, ami miatt a kapu készült. Ezért a kommentek MINDENHOL mérve
// maradnak — egyetlen fájl kivételével: ez a szkript. Egy linter sem linteli a saját
// szabály-definícióját.
const ONMAGA = relative(ROOT, fileURLToPath(import.meta.url));
// ⚠ 2026-09-26 (`content-pages-wave3`): a csatlakozó-lap PRÓZÁJA a tárba költözött
// (`content/pages/mcp.<nyelv>.json`, a tükörben). Eddig a `src/data/mcpPage.ts` hordozta, és az
// `/mcp|csatlakoz/` útminta miatt a kapu mérte — a költözéssel NÉMÁN kiesett volna a hatókörből.
// A tükör MCP-dokumentumai ezért kifejezetten a mért halmazban vannak.
const MCP_DOKUMENTUMOK = existsSync(join(ROOT, 'content', 'pages'))
  ? readdirSync(join(ROOT, 'content', 'pages'))
      .filter((f) => /^mcp\.[a-z]{2}\.json$/.test(f))
      .map((f) => join(ROOT, 'content', 'pages', f))
  : [];
if (MCP_DOKUMENTUMOK.length === 0) {
  error('A csatlakozó-lap dokumentuma hiányzik a tükörből (content/pages/mcp.*.json) — a prózája nem mérhető.');
}
// ⚠ studio-i18n-en D6: the Studio tool descriptions, the instructions and the nextStep sentences moved from the `.ts`
// source into the core catalogue (`messages/mag/{hu,en}.json`, the `mcp` namespace). Without these two files they would
// fall out of the measured set as silently as the connector page's prose would have.
const MCP_KATALOGUSOK = ['hu', 'en'].map((n) => join(ROOT, 'messages', 'mag', `${n}.json`));
for (const f of MCP_KATALOGUSOK) {
  if (!existsSync(f)) error(`A mag katalógusa hiányzik (${rel(f)}) — a tool-leírások prózája nem mérhető.`);
}
const prozaFajlok = [...forrasok, ...walk(SCRIPTS), ...MCP_DOKUMENTUMOK].filter((f) => {
  const r = relative(ROOT, f);
  if (r === ONMAGA) return false;
  return MCP_HATOKOR.some((h) => r.startsWith(h)) || /mcp|csatlakoz/i.test(r);
});
prozaFajlok.push(...MCP_KATALOGUSOK.filter((f) => existsSync(f)));

/**
 * ⚠⚠ A BLOKK-KOMMENT FOLYTATÓ `*`-A KISIMÍTVA — KAPU-HIBA, MÉRVE 2026-09-24.
 *
 * A minta `\s+`-szal kötötte a számnevet a `tool` szóhoz, a blokk-komment sorai közé
 * viszont ` * ` kerül, ami NEM whitespace. Következmény: ugyanaz a mondat ÁTMENT, ha a
 * tördelés véletlenül a számnév és a `tool` közé esett — és át is ment. MÉRVE:
 *
 *     „…elő is állt: két tool CSAK OLVAS"              → a kapu LÁTJA
 *     „…elő is állt: két\n * tool CSAK OLVAS"           → a kapu NEM LÁTJA
 *
 * A `tool-katalogus.ts` fejléce pontosan így csúszott át. Egy kapu, ami a SORTÖRÉS
 * helyétől függ, nem kapu — ugyanaz a hiba-család, mint a `spec-language.md`-ben leírt
 * `SHALL`-a-második-sorban eset (`website-polish-v2`, `710eaa4`).
 *
 * ⚠ A csere NEWLINE-T HAGY a helyén, tehát a sorszámítás (`split('\n').length`) érvényes
 * marad. És NEM `[\s*]+`-ot írunk a mintába: az a `2 * toolCount` szorzásra is illene.
 */
const kisimit = (sz) => sz.replace(/\n[ \t]*\*/g, '\n');

// ⚠⚠ AMIT EZ A KAPU SZERKEZETILEG NEM TUD MEGKÜLÖNBÖZTETNI, és ezért KONVENCIÓ zárja:
// egy hatókörön BELÜLI darabszám, ami NEM a mi regisztrációinkról szól, hanem egy mért
// történeti tényről (pl. „a referencián a halmazból KETTŐ kimaradt"). Az ilyen szám nem
// sodródhat el — a referencia múltja nem változik —, a kapu viszont nem látja a
// különbséget, és nem is bízhatjuk a prózára, hogy megmondja: pontosan az a minta volna,
// amikor egy vizsgálat a SAJÁT MAGYARÁZATÁRA illeszkedik (l. a `check:authz` kommentre
// adott zöldjét).
//
// A konvenció ezért ALAKI: ilyen tényt NE a `<szám> tool` alakban írj le. A mérés
// megmarad, a kapu pedig továbbra is minden `<szám> tool` alakot a REGISZTRÁCIÓKHOZ mér.
// ⚠ Az ár kimondva: egy „öt tool" alakú mondat egy IDEGEN rendszerről pirosat kap, és át
// kell fogalmazni. Ez olcsóbb, mint egy kivétel-lista, amit senki nem tart karban.

for (const f of prozaFajlok) {
  const nyers = kisimit(readFileSync(f, 'utf8'));
  const varhato = vartDarab(f);
  let m;
  while ((m = szamRe.exec(nyers)) !== null) {
    const szo = m[1].toLowerCase();
    const ertek = /^\d+$/.test(szo) ? Number(szo) : SZAMNEVEK[szo];
    if (ertek === undefined) continue;
    const sor = nyers.slice(0, m.index).split('\n').length;
    if (ertek !== varhato) {
      error(`${rel(f)}:${sor}: prózába írt tool-darabszám (${m[0].trim()}), a regisztrációk száma ${varhato}.`);
      error('  ⚠ Ne írj darabszámot prózába: a leltár a REGISZTRÁCIÓKBÓL származik.');
    }
  }
}

// ── 5. A PUBLIKÁLÁS SZERKEZETI HIÁNYA (4.3) ─────────────────────────────────
//
// ⚠⚠ Ez NEM „egyelőre nincs ilyen tool" ellenőrzése. A `proposal.md` kimondja: a felület
// nem ad publikáló toolt, SEM MOST, SEM KÉSŐBB. A tiltás KÉT független rétegben él — a
// katalógus nem kínálja, ÉS a képesség fel sem oldódik (`authz.ts` MACHINE_DENIED) —, mert
// egy réteg egy elfelejtett route-tal megkerülhető, kettő nem. Ez a kapu az ELSŐ réteget
// teszi géppé: prózában álló tiltást senki nem futtat.
//
// ⚠ A NEVET méri, nem a viselkedést, és ezt ki kell mondani: egy publikáló tool `lap_mentes`
// néven ezen átmenne. A név-ellenőrzés a FIGYELMETLENSÉG ellen véd (valaki „csak beteszi" a
// kézenfekvő nevű toolt), nem a szándékos megkerülés ellen — az ellen a MÁSIK réteg véd,
// és azt a `publikalas-hianya.test.ts` méri.
//
// ⚠ ÉS AZ ÁRA KIMONDVA: egy ÁRTATLAN, publikálásról SZÓLÓ nevű olvasó tool (mondjuk
// `publikalas_allapot`) is pirosat kap. Nincs kivétel-lista — azt senki nem tartaná karban,
// és egy kivétel-lista pont ott engedne, ahol a legdrágább. A kilábalás olcsó: nevezd át.
const TILTOTT_NEVRESZEK = [
  'publikal', 'publish', 'kozzetesz', 'kozzetetel',
  'visszavon', 'unpublish', 'retract', 'withdraw',
  'rollback', 'visszaallit', 'revert',
  // ⚠ `batch-lifecycle-mezomutat` D7 (2026-09-29): az archiválás is ajtó-only — a rés mérve: egy
  // `delete_page` / `archive_page` név eddig átment volna.
  'archiv', 'delete', 'torol',
];

// ⚠ Ékezet-mentesítve ÉS kisbetűsen hasonlítunk: a `közzétesz` és a `kozzetesz` ugyanaz a
// szándék, és egy kapu, ami az ékezeten múlik, nem kapu (l. a sortörés-hibát fent).
const normal = (n) => n.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const publikaloNevek = new Set();
for (const nev of [...regisztraciok.keys(), ...STUDIO_TOOLS.map((t) => t.name), ...PUBLIC_TOOLS.map((t) => t.name)]) {
  const n = normal(nev);
  const talalat = TILTOTT_NEVRESZEK.find((t) => n.includes(t));
  if (talalat !== undefined) publikaloNevek.add(`${nev} (${talalat})`);
}
for (const talalat of publikaloNevek) {
  error(`PUBLIKÁLÓ NEVŰ tool a felületen: ${talalat}.`);
  error('  A publikálás SZERKEZETILEG hiányzik — a proposal szerint sem most, sem később.');
  error('  Ha a tool tényleg publikál: nem kerülhet a felületre; a közzététel EMBERI művelet.');
  error('  Ha NEM publikál, csak a neve szól róla: nevezd át. Kivétel-lista szándékosan nincs.');
}

// ── 6. A LEÍRÁS A KATALÓGUSBÓL JÖN (5.1) ────────────────────────────────────
//
// ⚠⚠ A négy elem jelenlétét a TÍPUS kényszeríti (`ToolLeiras`), nem ez a kapu — egy
// gépi ellenőrzés a tartalom minőségét úgysem tudná megmérni. Amit ez a kapu mér, az a
// MEGKERÜLÉS: hogy a `registerTool` konfigjába NE kerüljön kézzel írt `description`.
//
// Enélkül a típus semmit nem ér: a szerző megadná a négy elemet a katalógusban, és a
// route-on mégis egy ötödik, kézzel írt szöveg menne ki a kliensnek. Pontosan az a
// sodródás, amit az annotációknál már megmértünk — csak a leírásokon.
for (const f of forrasok) {
  const src = kod(f);
  const re = /\.registerTool\s*\(/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    // A regisztráció konfig-objektuma: a hívástól a következő `registerTool`-ig, vagy a
    // fájl végéig. ⚠ Durva vágás, és szándékosan az: inkább nézzen TÖBBET, mint kevesebbet.
    re.lastIndex = m.index + 1;
    const kovetkezo = src.indexOf('.registerTool', m.index + 1);
    const blokk = src.slice(m.index, kovetkezo === -1 ? src.length : kovetkezo);
    const sor = src.slice(0, m.index).split('\n').length;
    if (/\bdescription\s*:\s*['"`]/.test(blokk)) {
      error(`${rel(f)}:${sor}: a registerTool KÉZZEL ÍRT description-t kap.`);
      error('  A leírás EGYETLEN forrása a `tool-katalogus.ts` — ott a négy elem TÍPUS');
      error('  (mit ad vissza · mikor válaszd · mit nem tud · mit hívj utána), és a sorrendet');
      error('  az építő adja. Írd oda a négy elemet, és vedd innen: `leirat(<név>).description`.');
    }
  }
}

// ── 7. A SPEC ÁLTAL KÖVETELT ROUTE-OK LÉTEZNEK A FÁBAN (6.6) ────────────────
//
// ⚠⚠ „Egy követelmény, amit a specifikáció kimond és a fa nem hordoz, REGRESSZIÓ; az
// ellenőrzés a route MEGLÉTÉT MÉRJE, ne a specifikációból következtesse." Ez a legkönnyebben
// elfelejtett fajta hiba: nem elromlik valami, hanem MEG SEM ÉPÜL — és kívülről a „nem
// épült meg" és a „nincs rá teszt" pontosan egyformán néz ki, mert egyik sem pirosít.
const KOVETELT_ROUTEOK = [
  { ut: `src${sep}app${sep}api${sep}[transport]${sep}route.ts`, mire: 'a nyilvános MCP-végpont (6.1)' },
  { ut: `src${sep}app${sep}api${sep}studio${sep}[transport]${sep}route.ts`, mire: 'a hitelesített Studio MCP transport (1.1)' },
  // ⚠ 2026-09-24 — A 6.5 MEGÉPÜLT, a sor a `MEG_NINCS`-ből ide került. A kivétel így járt
  // le, ahogy a kilépési feltétele kimondta: nem törlődött, hanem KÖVETELMÉNY lett.
  //
  // ⚠⚠ ÉS AZ ÚT MÁS, MINT AMIT A KIVÉTEL ÍRT — ez mérés, nem ízlés. A kivétel
  // `src/app/[locale]/(site)/mcp/page.tsx`-et várt, de a fában `(site)` route group NEM
  // LÉTEZIK: minden publikus lap közvetlenül a `[locale]` alatt ül (egyetlen csoport van,
  // a `(studio)`). Egy egyetlen lapot tartalmazó csoport nem szervezés, csak egy réteg,
  // amit a következő olvasónak meg kell fejtenie. A route group amúgy sem része az
  // URL-nek, tehát a lap CÍME mindkét alakban ugyanaz — a különbség csak a fájl helye.
  { ut: `src${sep}app${sep}[locale]${sep}mcp${sep}page.tsx`, mire: 'a szerver-renderelt csatlakozó-lap (6.5)' },
];

for (const r of KOVETELT_ROUTEOK) {
  try {
    statSync(join(ROOT, r.ut));
  } catch {
    error(`HIÁNYZÓ ROUTE: ${r.ut.split(sep).join('/')} — ${r.mire}.`);
    error('  A specifikáció ezt kimondja, a fa nem hordozza: ez REGRESSZIÓ, nem hiányzó teszt.');
  }
}

// ── 7b. AMI MÉG NINCS MEG, KIMONDVA ÉS KILÉPÉSI FELTÉTELLEL ─────────────────
//
// ⚠⚠ Miért nem egyszerűen felvesszük a fenti listába: attól a kapu PIROS lenne, amíg a
// 6.5 meg nem épül, és egy tartósan piros kapu mellett mindenki `--no-verify`-jal dolgozik.
// De a HALLGATÁS sem jó: a „még nem épült meg" és a „senki nem gondolt rá" kívülről
// egyforma. Ezért a hiány MINDEN FUTÁSKOR kiíródik, néven — és a bejegyzés MAGÁTÓL LEJÁR:
// ha a route megjelenik, a kapu BUKTAT, hogy a sor átkerüljön a `KOVETELT_ROUTEOK`-ba.
//
// Ugyanaz a mechanizmus, mint a `check:orphans` PENDING_CONSUMER-e, és ugyanazért:
// kilépési feltétel nélkül nincs kivétel.
// ⚠⚠ MA ÜRES — ÉS A MECHANIZMUS SZÁNDÉKOSAN ITT MARAD. A 6.5 sora 2026-09-24-én átkerült
// a `KOVETELT_ROUTEOK` közé: a kivétel LEJÁRT, ahogy a kilépési feltétele kimondta. Az üres
// lista tehát nem elfelejtett kód, hanem a mechanizmus nyugalmi állapota — a következő
// „még nem épült meg" eset ide írja be a sorát, kilépési feltétellel együtt.
//
// ⚠ Az üres halmaz ITT nem bukik (ellentétben a selftestekkel a 0. szakaszban), és ez
// szándékos: ott az üresség azt jelentené, hogy a kapu nem mér semmit; itt azt, hogy
// nincs függő hiány. A két üresség nem ugyanaz.
const MEG_NINCS = [];

for (const r of MEG_NINCS) {
  const van = (() => {
    try {
      statSync(join(ROOT, r.ut));
      return true;
    } catch {
      return false;
    }
  })();
  if (van) {
    error(`LEJÁRT KIVÉTEL: ${r.ut.split(sep).join('/')} MÁR LÉTEZIK — ${r.mire}.`);
    error(`  Vedd ki a MEG_NINCS listából, és tedd a KOVETELT_ROUTEOK közé. (${r.until})`);
  } else {
    console.warn(
      `${TAG} WARN MÉG NINCS MEG: ${r.ut.split(sep).join('/')} — ${r.mire}. Kilépési feltétel: ${r.until}`,
    );
  }
}

if (hiba === 0) {
  info(`${regisztraciok.size} regisztráció ≡ ${STUDIO_TOOLS.length} studio + ${PUBLIC_TOOLS.length} nyilvános katalógus-sor, FELÜLETENKÉNT`);
  info(`studio, csak olvasó: ${STUDIO_TOOLS.filter((t) => t.readOnly).length} — ezek NEM írnak audit-sort`);
  info(`nyilvános: ${PUBLIC_TOOLS.length} — MIND csak olvasó, és mind „${TENANT_UTOTAG}" végű`);
  info('prózába írt tool-darabszám: nincs');
  info('publikáló/visszavonó/rollback nevű tool: nincs — a tiltás MÁSIK rétegét a selftest méri');
  info('kézzel írt description a regisztrációban: nincs — mind a katalógusból jön');
  info(`spec által követelt route: ${KOVETELT_ROUTEOK.length} — mind megvan a fában (6.6)`);
}
process.exit(hiba);
