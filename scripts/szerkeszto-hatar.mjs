#!/usr/bin/env node
/**
 * A SZERKESZTŐI HATÁR — EGYETLEN forrás, és a `docs/szerkeszto-hatar.md` ebből GENERÁLÓDIK.
 * `editor-workbench-plugin` 1.1–1.4, 2.1–2.2.
 *
 *   node scripts/szerkeszto-hatar.mjs            # újraírja a lapot
 *   node scripts/szerkeszto-hatar.mjs --stdout   # csak kiírja, nem ír fájlt
 *
 * ## ⚠⚠ MIÉRT GENERÁLT, ÉS MIÉRT NEM EGY KÉZZEL ÍRT LAP
 *
 * A határ MÁR LE VOLT ÍRVA kézzel — a plugin oldalán (`<plugin-repó>/docs/hatar.md`,
 * 2026-09-24). Egy napon belül ELAVULT: a lap mind a NÉGY szerver-felületre „⛔ nem
 * létezik"-et mondott, miközben a `studio-mcp-surface` és a `studio-native-articles`
 * közben megépítette a transportot, a belépést, a tool-katalógust ÉS a pontozót. A
 * szerkesztő tehát azt olvasta, hogy a review nem futtatható — pedig futtatható.
 *
 * Ez nem figyelmetlenség, hanem SZERKEZET: egy kézzel írt határ-lap a szerver MÁSIK
 * repójában lakik, és semmi nem köti a szerverhez. Innentől a határ a szerver fáján áll,
 * és a katalógusból, az ajtóból és a szerződésből SZÁRMAZIK — nem a szerző emlékezetéből.
 *
 * ## ⚠ AMIT EZ A MODUL NEM TESZ: NEM OLVAS BELE A PLUGIN-REPÓBA
 *
 * A generált artefaktok ÚTJAI a plugin repójában vannak, de itt SZTRINGEK. Egy
 * cross-repo fájlolvasás azt jelentené, hogy a web-repó kapuja a másik repó
 * MUNKAFÁJÁTÓL függ: aki a pluginon dolgozik, a szerver láncát buktatja, és a CI-ben
 * (ahol a plugin nincs kicsekkolva) a kapu vagy hasal, vagy némán átugorja magát.
 * A HERMETIKUSSÁGOT a `check:hatar` külön állítása méri, nem ez a komment.
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { STUDIO_TOOLS } from '../src/lib/studio/tool-katalogus.ts';
import { MCP_TRANSPORTS } from '../src/lib/studio/mcp-transport.ts';
import { AJTO_VERZIO, SUGO } from '../src/lib/studio/ajto.ts';
import { CIKK_SZERZODES } from '../src/lib/studio/cikk-szerzodes.ts';

export const ROOT = join(import.meta.dirname, '..');

// A repó- és hoszt-nevek a bérlő-leíróból (studio-packaging 4.6): a mag generátora nem nevez meg
// bérlőt. A web- és a plugin-repó neve a leíró `github.repos`-ából (a `tulajdonos/` előtag nélkül).
// `BERLO_LEIRO`: a `tenant:init` hívja, amikor a leíró még nincs a gyökérben (a felállító csak utána írja ki).
const LEIRO = JSON.parse(readFileSync(process.env.BERLO_LEIRO ?? join(ROOT, 'berlo.json'), 'utf8'));
const repoNev = (r) => String(r).split('/').pop();
/**
 * The shared public Studio plugin (design D2 `connect`): a site with no `github.repos.editor` of its own (the own
 * line, studio-self-host-setup D5) uses it.
 */
export const SHARED_PLUGIN = 'aiplus-studio';
/** The plugin repo's name: the descriptor's own editor repo, or the shared plugin when it has none. */
export const pluginRepo = (leiro) => (leiro.github.repos.editor ? repoNev(leiro.github.repos.editor) : SHARED_PLUGIN);
/**
 * The MCP address: on the descriptor's `studioHost` (studio-self-host-setup D5). On the own line the MCP is served on
 * the `dev` alias, which `https://www.<domain>` does not name.
 * ⚠ The trailing slash is deliberate: the form without it answers 308, and a connector config may not follow it.
 */
export const mcpUrl = (leiro) => `https://${leiro.studioHost}/api/studio/mcp/`;
export const WEB_REPO = repoNev(LEIRO.github.repos.web);
export const PLUGIN_REPO = pluginRepo(LEIRO);
export const FAJL = 'docs/szerkeszto-hatar.md';
export const AJTO_FAJL = 'docs/szerkeszto-ajto-szerzodes.json';
export const GENERATOR = 'scripts/szerkeszto-hatar.mjs';
export const KAPU = 'npm run check:hatar';
export const PARANCS = 'npm run hatar';

/**
 * A HATÁR DEKLARÁCIÓJA — ez a négy tétel az, amit a szerver kitesz.
 *
 * ⚠ A `forras` mezők a web-repó fáján ÉRTELMEZETT utak, és a kapu MINDET
 * megpróbálja feloldani. Egy átnevezett modul tehát itt bukik el, nem a plugin első
 * hibás hívásán.
 */
export const HATAR = {
  vegpont: {
    /**
     * ⚠ A ZÁRÓ PERJEL SZÁNDÉKOS. Mérve: a perjel nélküli alak 308-as átirányítást ad, és
     * egy connector-konfigurációban az átirányítás-követés nem garantált.
     */
    url: mcpUrl(LEIRO),
    transport: 'mcp',
    hitelesites: 'OAuth — a Studio szerkesztő-azonosságán át',
    route: 'src/app/api/studio/[transport]/route.ts',
    // The tools are registered by one function per feature in this folder; the route only calls them (`mcp-per-feature-registration`).
    regisztraciok: 'src/lib/studio/mcp-register/',
    fehErlista: 'src/lib/studio/mcp-transport.ts',
    belepes: [
      'src/app/api/studio/oauth/authorize/route.ts',
      'src/app/api/studio/oauth/token/route.ts',
      'src/app/api/studio/belepes/route.ts',
    ],
  },
  toolKatalogus: {
    forras: 'src/lib/studio/tool-katalogus.ts',
    export: 'STUDIO_TOOLS',
    leltarKapu: 'npm run check:mcp-leltar',
  },
  /**
   * A PONTOZÓ FELÜLET — 1.4. ⚠ Itt TOOL-NÉV áll, nem algoritmus. Ez a különbség az egész
   * tétel tartalma: a plugin KÉRI a pontszámot, nem számolja. Egy vendorolt pontozó
   * minden tenant klónjában KÜLÖN avulna el, nem egy helyen.
   */
  pontozo: {
    tool: 'cikk_audit',
    forras: 'src/lib/studio/cikk-audit.ts',
    szerzodes: 'src/lib/studio/cikk-szerzodes.ts',
    hangnemListak: 'voice/',
    blokkol: false,
  },
  /** Az ajtó — a `studio-ajto` skill ehhez mér (3.7). */
  ajto: {
    forras: 'src/lib/studio/ajto.ts',
    export: 'AJTO_VERZIO',
    lekerdezes: 'window.itStudio.allapot().verzio',
  },
};

/**
 * A HÁROM GENERÁLT ARTEFAKT — 2.1.
 *
 * ⚠⚠ AZ `allapot` MEZŐ MINDKÉT IRÁNYBAN MÉRT. A `hianyzo` út nem magyarázat, hanem
 * ÁLLÍTÁS: a kapu megköveteli, hogy a megnevezett generátor MA NE LÉTEZZEN. Amelyik napon
 * valaki megírja, a lánc pirosra vált, és a határ-lapot VELE kell frissíteni. Egy puszta
 * „még nincs meg" megjegyzés ezzel szemben örökre igaznak látszana.
 */
export const ARTEFAKTOK = [
  {
    artefakt: 'skills/tartalmi-review/SKILL.md',
    repo: PLUGIN_REPO,
    /** A módszer forrása a szerveren — MA MÁR LÉTEZIK. */
    forras: ['src/lib/studio/cikk-audit.ts', 'src/lib/studio/cikk-szerzodes.ts'],
    forrasRepo: WEB_REPO,
    generator: 'scripts/tartalmi-review-artefakt.mjs',
    allapot: 'forras-el-generator-hianyzik',
    megjegyzes:
      'A szerver módszere DETERMINISZTIKUS audit, nem adverzáriális modell-prompt — a ' +
      'generált szakasz tehát az audit-kódokat és a szerkezeti szerződést viszi, nem prózát.',
  },
  {
    artefakt: 'skills/hangnem/references/terjedelem-register.md',
    repo: PLUGIN_REPO,
    forras: null,
    forrasRepo: WEB_REPO,
    generator: 'scripts/terjedelem-register.mjs',
    allapot: 'forras-hianyzik',
    megjegyzes:
      'A register a laptípusok MÉRT mező-hosszait hordozná. Se forrás, se generátor; a lap ' +
      'ezért ÜRESEN ship-el, és a skill kimondja, miért.',
  },
  {
    // ⚠ A NEGYEDIK, és a követelmény HÁRMAT mond. Nem sértés: a „három artefakt GENERÁLT
    // marad" alsó korlát, nem felső. Ez az artefakt a 3.7 mércéje, és pont azért kell
    // GENERÁLTNAK lennie, amiért a többi: kézzel „megigazított" szerződéshez mérve a plugin
    // ajtó-drift kapuja zöld lenne, és pont a sodródást nem fogná meg.
    artefakt: 'skills/studio-ajto/references/ajto-szerzodes.json',
    repo: PLUGIN_REPO,
    forras: ['src/lib/studio/ajto.ts'],
    forrasRepo: WEB_REPO,
    generator: 'scripts/szerkeszto-hatar.mjs',
    allapot: 'el',
    megjegyzes:
      'Az ajtó gépi szerződése: a felület az `ItStudio` TÍPUSBÓL, a történet a modul ' +
      'fejlécéből. A plugin VENDOROLJA, és az `ajto-drift` kapuja ehhez méri a ' +
      '`studio-ajto` skill prózáját. ⚠ A vendorolás KÉZI lépés — ha az ajtó verziót emel, ' +
      'a szerződést újra be kell másolni, és a plugin verziója is emelkedik.',
  },
  {
    artefakt: 'minden skills/*/SKILL.md vasszabály-blokkja',
    repo: PLUGIN_REPO,
    /** ⚠ A forrás ÉS a generátor is a pluginban van — a szervernek ehhez semmi köze. */
    forras: ['skills/alapszabalyok/SKILL.md'],
    forrasRepo: PLUGIN_REPO,
    generator: 'scripts/vasszabaly-injekt.mjs',
    allapot: 'hataron-kivul',
    megjegyzes:
      'Ez az EGYETLEN a három közül, ami MA generálódik — és épp azért, mert a forrása is a ' +
      'pluginban van. A szerver nem tud olyan prózáról, amit nem ő birtokol.',
  },
];

/** A `voice/` kategóriák — a hangnem-kódok (`voice_<kategória>`) EBBŐL származnak. */
export function voiceKategoriak(root = ROOT) {
  const dir = join(root, 'voice');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.txt'))
    .map((f) => f.replace(/\.txt$/, ''))
    .sort();
}

/**
 * AZ AUDIT-KÓDOK, A FORRÁSBÓL OLVASVA.
 *
 * ⚠⚠ MIÉRT PARSE, ÉS MIÉRT BUKIK BIZONYTALANSÁGNÁL. A kódok nincsenek külön listába
 * kiszervezve, és nem is érdemes: egy exportált lista NÉMÁN elcsúszhat a valódi `add()`
 * hívásoktól, és pontosan ezt a sodródást kellene mérni. Itt viszont a parse a HÍVÁSOKAT
 * nézi — és ha egy hívás első argumentuma nem sztring-literál, ez a függvény NEM TUDJA,
 * mi a kód. Ilyenkor a „nem találtam, tehát rendben" a lehető legrosszabb válasz: dob.
 *
 * ⚠ EGY kivétel VAN, NÉVVEL: a hangnem-ág kódja `voice_${kategória}` alakú template, mert
 * a kategória a `voice/` KÖNYVTÁRBÓL jön. Ezt a függvény felismeri és külön adja vissza.
 */
export function auditKodok(root = ROOT) {
  const forras = readFileSync(join(root, HATAR.pontozo.forras), 'utf8');
  const statikus = [];
  let derivalt = 0;
  const re = /(?<![A-Za-z0-9_.])add\(/g;
  let m;
  while ((m = re.exec(forras)) !== null) {
    const utana = forras.slice(m.index, m.index + 200);
    const literal = /^add\(\s*'([a-z0-9_]+)'/.exec(utana);
    if (literal) {
      statikus.push(literal[1]);
      continue;
    }
    // ⚠ A NEVESÍTETT kivétel — és csak ez. Bármi más: dobás.
    if (/^add\((?:\s|\/\/[^\n]*\n)*`voice_\$\{/.test(utana)) {
      derivalt += 1;
      continue;
    }
    const sor = forras.slice(0, m.index).split('\n').length;
    throw new Error(
      `${HATAR.pontozo.forras}:${sor} — egy add() első argumentuma nem sztring-literál és ` +
        'nem a nevesített voice_-template. A kód-lista így NEM megállapítható; ' +
        'egészítsd ki az auditKodok() felismerését, ne hallgattasd el.',
    );
  }
  if (derivalt !== 1) {
    throw new Error(
      `${HATAR.pontozo.forras} — a voice_ template-ág ${derivalt} helyen áll, 1 helyett. ` +
        'A hangnem-kódok származtatása változott; a határ-lapot hozzá kell igazítani.',
    );
  }
  return { statikus: [...new Set(statikus)].sort(), voice: voiceKategoriak(root).map((k) => `voice_${k}`) };
}


/**
 * AZ AJTÓ-SZERZŐDÉS RÖGZÍTETT HÉZAGAI — `editor-workbench-plugin` 3.7.
 *
 * ⚠⚠ MÉRVE 2026-09-25: az ajtónak HÁROM felülete van, és NEM egyeznek.
 *
 *   `ItStudio` típus …… 8 tag  ← EZ AZ AUTORITATÍV
 *   `SUGO` …………………… 7 kulcs  ← `sugo` MAGÁT NEM dokumentálja
 *   `Történet:` ……………… 7 név   ← a `verzio` NEM szerepel benne
 *
 * ⚠ A `SUGO` hézaga NEM kozmetikai. A `studio-ajto` skill kimondja: „Ha valami nincs a
 * `sugo()`-ban, az ezen a felületen ma nem létezik." Aki ezt követi, arra jut, hogy a
 * `sugo()` nem létezik — miközben épp azt hívta. Ez az ajtó (`studio-ui`) hibája, nem
 * ezé a change-é: a javítás és a verzió-emelés kérdése az ajtó tulajdonosáé.
 *
 * ⚠⚠ EZÉRT RÖGZÍTVE VAN, NEM ELHALLGATVA. A kapu azt méri, hogy a hézag PONTOSAN ez —
 * se több, se kevesebb. Ha egy tag kiesik a `SUGO`-ból, vagy ha ez itt megjavul, a lánc
 * PIROSRA VÁLT. Egy „tudjuk, hogy nem stimmel" komment ezzel szemben örökre igaz marad.
 */
export const AJTO_ISMERT_HIANY = {
  /** `ItStudio`-tag, amit a `SUGO` nem dokumentál. */
  sugoNemDokumentalja: ['sugo'],
  /** `ItStudio`-tag, amit a verzió-történet nem listáz. */
  tortenetNemListazza: ['verzio'],
};

/**
 * AZ AJTÓ GÉPI SZERZŐDÉSE — a plugin EZT vendorolja (3.7).
 *
 * ⚠⚠ MIÉRT PARSE, ÉS MIÉRT AZ `ItStudio` AZ AUTORITATÍV. A `SUGO` futásidőben
 * importálható, tehát kényelmesebb volna abból származtatni a felületet — de a `SUGO` a
 * DOKUMENTÁCIÓ, nem a felület: mérve hiányzik belőle egy tag. Aki a doc-rétegből
 * származtat, a hiányt SZERZŐDÉSNEK adja ki.
 *
 * ⚠ ÉS EZÉRT BUKIK BIZONYTALANSÁGNÁL. Ha a típus-blokk vagy a `Történet:` alakja
 * megváltozik, ez a függvény DOB. A „nem találtam, tehát üres" itt azt adná, hogy a
 * plugin egy ÜRES szerződéshez méri magát — és egy üres szerződés mindenre zöld.
 */
/** The door's error codes live in the registry, not in `ajto.ts` (`studio-error-registry` D2). */
const AJTO_KOD_FORRAS = 'src/lib/studio/error-codes.ts';

export function ajtoSzerzodes(root = ROOT) {
  const forras = readFileSync(join(root, HATAR.ajto.forras), 'utf8');

  // ── 1. Az AUTORITATÍV felület: az `ItStudio` típus tagjai ────────────────
  const kezdet = forras.indexOf('export type ItStudio = {');
  if (kezdet < 0) throw new Error(`${HATAR.ajto.forras} — nincs \`export type ItStudio = {\` blokk.`);
  const blokk = forras.slice(kezdet, forras.indexOf('\n};', kezdet));
  const tagok = [...blokk.matchAll(/^ {2}([a-zA-Z]+)\??:/gm)].map((m) => m[1]);
  if (tagok.length === 0) throw new Error(`${HATAR.ajto.forras} — az ItStudio blokkból egy tag sem olvasható ki.`);

  // ── 2. The error codes: `AJTO_HIBA_KODOK` in the registry (`AjtoHibaKod` is that list's type) ──
  const kodForras = readFileSync(join(root, AJTO_KOD_FORRAS), 'utf8');
  const hkKezdet = kodForras.indexOf('export const AJTO_HIBA_KODOK = [');
  if (hkKezdet < 0) throw new Error(`${AJTO_KOD_FORRAS}: no \`AJTO_HIBA_KODOK\` list.`);
  const hkBlokk = kodForras.slice(hkKezdet, kodForras.indexOf('] as const;', hkKezdet));
  const hibakodok = [...new Set([...hkBlokk.matchAll(/^\s*'([a-z_]+)',?$/gm)].map((m) => m[1]))];
  if (hibakodok.length === 0) throw new Error(`${AJTO_KOD_FORRAS}: not one code could be read from AJTO_HIBA_KODOK.`);

  // ── 3. A VERZIÓ-TÖRTÉNET — ez az, amihez a 3.7 mérni akar ───────────────
  //
  // ⚠ A 3.7 kikötése: „a `studio-ui` verzió-TÖRTÉNETÉHEZ kell hasonlítani, nem a jelen
  // pillanathoz". A történet a modul fejlécében áll, prózában — tehát ki kell olvasni,
  // és a kiolvasást ELLENŐRIZNI kell, különben egy elgépelt sor néma üres történetet ad.
  const tKezdet = forras.indexOf('Történet:');
  if (tKezdet < 0) throw new Error(`${HATAR.ajto.forras} — nincs \`Történet:\` szakasz a verzió mellett.`);
  const tSzoveg = forras
    .slice(tKezdet, forras.indexOf('*/', tKezdet))
    .split('\n')
    .slice(1)
    .map((l) => l.replace(/^\s*\*\s?/, ''))
    .join(' ');
  // ⚠ HATÁROKRA VÁGUNK, nem egy „mindent a következő verzióig" mintával. Az első
  // változat `[^\d]*?`-t használt a bejegyzés törzsére, és NÉMÁN üres történetet adott:
  // a bejegyzésben DÁTUM áll (`2026-09-24`), amin egy „nem-számjegy" osztály nem tud
  // átlépni. A `throw` fogta meg — egy `?? []` itt üres szerződést adott volna.
  const tortenet = tSzoveg
    .split(/(?=\b\d+\.\d+\.\d+\s+—)/)
    .map((d) => ({ m: /^(\d+\.\d+\.\d+)\s+—/.exec(d.trim()), d }))
    .filter(({ m }) => m !== null)
    .map(({ m, d }) => ({
      verzio: m[1],
      muveletek: [...new Set([...d.matchAll(/`([a-zA-Z]+)`/g)].map((x) => x[1]))]
        // ⚠ A bejegyzés a change nevét is backtickben hordozza (`studio-ui`); azt a
        // kötőjel zárja ki — művelet-név nem tartalmaz kötőjelet.
        .filter((n) => !n.includes('-'))
        .sort(),
    }));
  if (tortenet.length === 0) throw new Error(`${HATAR.ajto.forras} — a Történet: szakaszból egyetlen verzió sem olvasható ki.`);

  // ── 4. KERESZT-ELLENŐRZÉSEK — itt derül ki, ha a három felület szétment ──
  const utolso = tortenet[tortenet.length - 1];
  if (utolso.verzio !== AJTO_VERZIO) {
    throw new Error(
      `${HATAR.ajto.forras} — az AJTO_VERZIO ${AJTO_VERZIO}, a történet utolsó bejegyzése ` +
        `${utolso.verzio}. A verzió emelkedett, de a történet nem követte — pontosan az a ` +
        'sodródás, amiért a 3.7 a történethez mér, nem a jelen pillanathoz.',
    );
  }
  const sugoNevek = Object.keys(SUGO).map((k) => k.replace(/\(.*$/, ''));
  const hianyzoSugo = tagok.filter((t) => !sugoNevek.includes(t)).sort();
  const hianyzoTortenet = tagok.filter((t) => !utolso.muveletek.includes(t)).sort();
  const felesSugo = sugoNevek.filter((n) => !tagok.includes(n)).sort();
  if (felesSugo.length > 0) {
    throw new Error(
      `${HATAR.ajto.forras} — a SUGO olyan műveletet dokumentál, ami az ItStudio típusban NINCS: ` +
        `${felesSugo.join(', ')}. Ez a súgó és a felület szétcsúszása.`,
    );
  }

  return {
    verzio: AJTO_VERZIO,
    lekerdezes: HATAR.ajto.lekerdezes,
    muveletek: tagok.map((nev) => {
      const kulcs = Object.keys(SUGO).find((k) => k.replace(/\(.*$/, '') === nev);
      return {
        nev,
        alairas: kulcs ?? null,
        leiras: kulcs ? SUGO[kulcs] : null,
        // ⚠ SZÁRMAZTATOTT, nem beállított: azt mondja meg, dokumentálja-e a súgó.
        sugoban: kulcs !== undefined,
      };
    }),
    hibakodok: [...hibakodok].sort(),
    tortenet,
    /** A MÉRT hézag — a kapu ezt veti össze az AJTO_ISMERT_HIANY-nyal. */
    mertHiany: { sugoNemDokumentalja: hianyzoSugo, tortenetNemListazza: hianyzoTortenet },
  };
}

/** A vendorolható JSON — a plugin EZT másolja be. ⚠ Determinisztikus: rendezett kulcsok. */
export function renderAjtoSzerzodes(root = ROOT) {
  const sz = ajtoSzerzodes(root);
  return `${JSON.stringify(
    {
      _generalt: `GENERÁLT — NE SZERKESZD KÉZZEL. Forrás: ${WEB_REPO} ${HATAR.ajto.forras}, generátor: ${GENERATOR}, kapu: ${KAPU}.`,
      ...sz,
    },
    null,
    2,
  )}\n`;
}

const P = (s) => `\`${s}\``;

/** Az `allapot` kódok ember-olvasható alakja. */
export const ALLAPOT = {
  'forras-el-generator-hianyzik': '⚠ forrás ÉL, generátor **nincs** — a szakasz ÜRES',
  'forras-hianyzik': '⛔ forrás nincs — a lap ÜRESEN ship-el',
  'hataron-kivul': '✅ **generálódik** — de a határon KÍVÜL',
  el: '✅ generálódik',
};


/** A lap SZÖVEGE. ⚠ Számot csak SZÁRMAZTATOTTAN ír — kézzel beírt darabszám nincs benne. */
export function renderHatar(root = ROOT) {
  const kodok = auditKodok(root);
  const ajto = ajtoSzerzodes(root);
  const t = HATAR;
  const sorok = [];
  const w = (s = '') => sorok.push(s);

  w(`# A szerkesztői határ — mit tesz ki az ${WEB_REPO} a Cowork-pluginnak`);
  w();
  w(`<!-- GENERÁLT ARTEFAKT — NE SZERKESZD KÉZZEL. -->`);
  w(`<!-- Generátor: ${GENERATOR} · újraírás: ${PARANCS} · kapu: ${KAPU} -->`);
  w();
  w(`> **GENERÁLT LAP.** A forrása a ${P(GENERATOR)} \`HATAR\` és \`ARTEFAKTOK\``);
  w(`> deklarációja, plusz a tool-katalógus, az ajtó és a cikk-szerződés MAI állapota.`);
  w(`> Kézzel beírt javítást a következő ${P(PARANCS)} elmos — a ${P(KAPU)} pedig már`);
  w(`> előbb megnevezi. Szerkeszteni a generátort kell.`);
  w();
  w(`Ez a lap egyetlen kérdésre válaszol: **mi az, amit a plugin nem birtokol, és a`);
  w(`szervertől kap?** A plugin (\`${PLUGIN_REPO}\`) MUST NOT támaszkodjon olyan`);
  w(`szerver-belsőségre, ami itt nem szerepel.`);
  w();
  w(`⚠⚠ **A LAP AZÉRT ÁLL ITT, A SZERVER FÁJÁN, mert kézzel a plugin oldalán MÁR`);
  w(`ELAVULT.** Az \`${PLUGIN_REPO}/docs/hatar.md\` 2026-09-24-én mind a négy felületre`);
  w(`„nem létezik"-et mondott; a transport, a belépés, a katalógus és a pontozó azóta`);
  w(`megépült, a lap viszont nem tudott róla. Egy határ-lap, ami a szerver MÁSIK repójában`);
  w(`lakik, semmilyen kapuval nincs a szerverhez kötve.`);
  w();

  w(`## 1. Az MCP-végpont`);
  w();
  w('```');
  w(t.vegpont.url);
  w('```');
  w();
  w(`- **Transport-szegmens:** ${P(t.vegpont.transport)}. A fehérlista:`);
  w(`  ${P(t.vegpont.fehErlista)} — ${MCP_TRANSPORTS.map(P).join(', ')}.`);
  w(`- **A ZÁRÓ PERJEL NEM ELÍRÁS.** A perjel nélküli alak 308-at ad, és egy`);
  w(`  connector-konfigurációban az átirányítás-követésre nem érdemes alapozni.`);
  w(`- **Hitelesítés:** ${t.vegpont.hitelesites}. A belépési utak:`);
  for (const b of t.vegpont.belepes) w(`  - ${P(b)}`);
  w(`- **A route:** ${P(t.vegpont.route)}.`);
  w(`- **A tool-regisztrációk helye:** ${P(t.vegpont.regisztraciok)} — egy függvény funkciónként, a route csak hívja őket.`);
  w();
  w(`⚠ **A \${…} alak TILOS a plugin \`.mcp.json\`-jában.** Mérve: nem expandálódik,`);
  w(`literálisan megy át, és a connector elhasal. Ezért áll a fenti URL LITERÁLKÉNT — a`);
  w(`határ-lap maga sem hordoz ilyen alakot, és a ${P(KAPU)} ezt méri.`);
  w();
  w(`⚠ A CSUPASZ \`/api/studio/\` **egy szegmens**, tehát a NYILVÁNOS route fogja el`);
  w(`\`transport="studio"\` néven. Aki azt próbálja, abból azt olvassa ki, hogy a Studio`);
  w(`hitelesítés nélkül válaszol. A helyes alak a fenti.`);
  w();

  w(`## 2. A tool-katalógus`);
  w();
  w(`**Forrás:** ${P(t.toolKatalogus.forras)}, \`${t.toolKatalogus.export}\` export.`);
  w(`A regisztrációkkal való egyezést a ${P(t.toolKatalogus.leltarKapu)} méri, név szerint.`);
  w();
  w(`| tool | ír? | mit ad vissza |`);
  w(`|---|---|---|`);
  for (const tool of STUDIO_TOOLS) {
    w(`| ${P(tool.name)} | ${tool.readOnly ? 'olvas' : '**ír**'} | ${tool.summary.hu} |`);
  }
  w();
  w(`⚠ **Darabszám nincs ebben a lapban, és nem is lesz.** A prózába írt tool-szám`);
  w(`pontosan az a sodródás, ami miatt a leltár-kapu létezik: a referencián egy kézzel írt`);
  w(`szám HÁROMMAL tért el a valóságtól. A táblázat SZÁRMAZIK, tehát nincs mit elszámolni.`);
  w();
  w(`⚠ Az ${P('annotations')} blokk **hint, nem határ** — az MCP-spec kimondja, hogy a`);
  w(`kliensnek megbízhatatlanként kell kezelnie. A valódi garancia szerver-oldali.`);
  w();

  w(`## 3. A pontozó felület — a plugin KÉRI, nem másolja`);
  w();
  w(`**A tool:** ${P(t.pontozo.tool)}. **A mérés forrása:** ${P(t.pontozo.forras)}.`);
  w(`**A szerkezeti szerződés:** ${P(t.pontozo.szerzodes)} — a tool-leírásba interpolálva.`);
  w();
  w(`A tool determinisztikus megállapítás-listát, egy tájékoztató **0–100 pontszámot** és`);
  w(`alapadatokat ad vissza. ⚠ **A pontszám NEM blokkol**, és a publikálás emberi lépés`);
  w(`marad.`);
  w();
  w(`⚠⚠ **EZ A TÉTEL TOOL-NEVET AD, NEM ALGORITMUST — és ez a tartalma.** A pontozás`);
  w(`szerver-oldali marad: egy pluginba vendorolt pontozó minden tenant klónjában KÜLÖN`);
  w(`avulna el, nem egy helyen. A plugin ezért hívja, és nem számol.`);
  w();
  w(`A megállapítás-kódok, amikre a plugin számíthat — ${P(t.pontozo.forras)}-ból olvasva:`);
  w();
  for (const k of kodok.statikus) w(`- ${P(k)}`);
  w();
  w(`És a hangnem-ág, ${P(t.pontozo.hangnemListak)} kategóriánként egy kód:`);
  w();
  for (const k of kodok.voice) w(`- ${P(k)}`);
  w();
  w(`⚠ **A szólisták TARTALMA nem része a határnak.** Azok KAPU-KONFIGURÁCIÓK: kiadva egy`);
  w(`nyilvános lapon pontosan azt adnák meg, mit kell elkerülni ahhoz, hogy a kapu ne`);
  w(`szóljon. A kategória-NÉV a határ, a fordulat nem.`);
  w();

  w(`## 4. Az ajtó és a verziója`);
  w();
  w(`**Forrás:** ${P(t.ajto.forras)}, \`${t.ajto.export}\` = ${P(AJTO_VERZIO)}.`);
  w(`**Gépi lekérdezés a böngészőből:** ${P(t.ajto.lekerdezes)}.`);
  w(`**A vendorolható szerződés:** ${P(AJTO_FAJL)} — a plugin EZT másolja be (3.7).`);
  w();
  w(`Az AUTORITATÍV felület az \`ItStudio\` típus. A \`SUGO\` a DOKUMENTÁCIÓS réteg:`);
  w();
  w(`| művelet | aláírás | a súgó dokumentálja? |`);
  w(`|---|---|---|`);
  for (const mv of ajto.muveletek) {
    w(`| ${P(mv.nev)} | ${mv.alairas === null ? '—' : P(mv.alairas)} | ${mv.sugoban ? 'igen' : '⚠ **NEM**'} |`);
  }
  w();
  w(`A hibakódok, amiket a plugin kezelnie kell — az \`AjtoHibaKod\` unióból:`);
  w();
  for (const k of ajto.hibakodok) w(`- ${P(k)}`);
  w();
  w(`A verzió-TÖRTÉNET — a 3.7 ehhez mér, nem a jelen pillanathoz:`);
  w();
  for (const e of ajto.tortenet) w(`- ${P(e.verzio)} — ${e.muveletek.map(P).join(', ')}`);
  w();
  w(`⚠⚠ **RÖGZÍTETT HÉZAG, MÉRVE: az ajtónak HÁROM felülete van, és nem egyeznek.** Az`);
  w(`\`ItStudio\` típus a teljes felület; a \`SUGO\` ebből ${P(ajto.mertHiany.sugoNemDokumentalja.join(', '))}-t`);
  w(`NEM dokumentálja, a verzió-történet pedig`);
  w(`${P(ajto.mertHiany.tortenetNemListazza.join(', '))}-t nem listázza.`);
  w();
  w(`⚠ **A \`SUGO\` hézaga nem kozmetikai.** A ${P('studio-ajto')} skill kimondja: „Ha valami`);
  w(`nincs a \`sugo()\`-ban, az ezen a felületen ma nem létezik." Aki ezt követi, arra jut,`);
  w(`hogy a \`sugo()\` nem létezik — miközben épp azt hívta. ⚠ Ez az AJTÓ (${P('studio-ui')})`);
  w(`hibája, nem ezé a change-é: a javítás és a verzió-emelés kérdése az ajtó tulajdonosáé.`);
  w(`Ezért RÖGZÍTVE van, nem elhallgatva — a kapu azt méri, hogy a hézag PONTOSAN ez, se`);
  w(`több, se kevesebb. Ha megjavul, a lánc PIROSRA VÁLT, és ez a lap vele frissül.`);
  w();
  w(`⚠ A ${P('studio-ajto')} skill **prózája** az, ami elsodródhat az ajtó tényleges`);
  w(`alakjától. A drift-kapu tulajdonosi döntés szerint a **pluginban** él — ott, ahol a`);
  w(`mért dolog van. A határ ehhez azt adja, hogy a verzió gépileg olvasható, és a`);
  w(`git-történetben visszamenőleg is követhető.`);
  w();

  w(`## 5. A generált artefaktok — SOHA nem szerkesztjük kézzel`);
  w();
  w(`| artefakt | forrás | generátor | ma |`);
  w(`|---|---|---|---|`);
  for (const a of ARTEFAKTOK) {
    const f = a.forras === null ? '⛔ nincs' : a.forras.map(P).join(' + ');
    w(`| ${P(a.artefakt)} (${a.repo}) | ${f} (${a.forrasRepo}) | ${P(a.generator)} | ${ALLAPOT[a.allapot]} |`);
  }
  w();
  for (const a of ARTEFAKTOK) {
    w(`- **${P(a.artefakt)}** — ${a.megjegyzes}`);
  }
  w();
  w(`⚠⚠ **AZ „ELLENKEZŐ IRÁNYT" IS MÉRI A KAPU.** Ahol a táblázat azt állítja, hogy a`);
  w(`forrás vagy a generátor MA NEM LÉTEZIK, ott a ${P(KAPU)} megköveteli, hogy tényleg ne`);
  w(`létezzen. Amelyik napon valaki megírja, a lánc PIROSRA VÁLT, és ez a lap vele`);
  w(`frissül. Egy puszta „még nincs meg" megjegyzés ezzel szemben örökre igaznak látszana.`);
  w();

  w(`## 6. Ami NINCS a határon`);
  w();
  w(`- **A vasszabály-blokk** forrása és generátora is a pluginban van. A szerver nem tud`);
  w(`  olyan prózáról, amit nem ő birtokol.`);
  w(`- **A hangnem-szólisták tartalma** — kapu-konfiguráció, l. a 3. pontot.`);
  w(`- **A tár belső alakja.** A plugin a toolokon át ír, nem a tár-dokumentumokba.`);
  w(`- **Bármi, ami itt nem szerepel.** Ha a plugin ilyenre támaszkodik, az HIBA — nem a`);
  w(`  következő törésnél derül ki, hanem megnevezhető.`);
  w();

  w(`## 7. Karbantartás — mit méri a ${P(KAPU)}`);
  w();
  w(`1. Ez a lap BÁJTAZONOS a generált alakkal (kézi szerkesztés fennakad).`);
  w(`2. A határon megnevezett MINDEN szerver-oldali út létezik.`);
  w(`3. A lap nem tartalmaz \${…} alakot, és nem tartalmaz kézzel írt tool-darabszámot.`);
  w(`4. A pontozó tétele a katalógus EGY LÉTEZŐ, csak-olvasó tooljára hivatkozik.`);
  w(`5. A „nincs forrás" / „nincs generátor" állítások az ELLENKEZŐ irányban is igazak.`);
  w(`6. A lap nem szivárogtatja a ${P(t.pontozo.hangnemListak)} fordulatait.`);
  w(`7. A kapu HERMETIKUS: egyetlen ${P(PLUGIN_REPO)}-beli utat sem olvas a lemezről.`);
  w(`8. A ${P(AJTO_FAJL)} bájtazonos, és az ajtó RÖGZÍTETT hézaga pontosan a MÉRT hézag.`);
  w();
  w(`⚠ Amit ez NEM bizonyít: hogy a plugin tényleg csak ezen a határon át lát be. Azt a`);
  w(`plugin saját kapui és a kód-átnézés mérik — ez a lap a HATÁRT rögzíti, nem a`);
  w(`betartását.`);
  w();
  return `${sorok.join('\n')}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const szoveg = renderHatar();
  if (process.argv.includes('--stdout')) {
    process.stdout.write(szoveg);
  } else {
    writeFileSync(join(ROOT, FAJL), szoveg, 'utf8');
    writeFileSync(join(ROOT, AJTO_FAJL), renderAjtoSzerzodes(), 'utf8');
    console.log(`[hatar] megírva: ${FAJL} + ${AJTO_FAJL}`);
  }
}
