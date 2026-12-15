#!/usr/bin/env node
/**
 * A SZERKESZTŐI HATÁR KAPUJA — `editor-workbench-plugin` 1.1–1.4, 2.1–2.3.
 *
 *   node scripts/check-hatar.mjs
 *
 * ## ⚠⚠ MIÉRT LÉTEZIK — MÉRT sodródás, egy napon belül
 *
 * A határ előbb KÉZZEL volt leírva, a plugin oldalán (`<plugin-repó>/docs/hatar.md`,
 * 2026-09-24). Egy napon belül elavult: mind a NÉGY szerver-felületre „nem létezik"-et
 * mondott, miközben a transport, a belépés, a tool-katalógus és a pontozó közben megépült.
 * A szerkesztő tehát azt olvasta, hogy a review nem futtatható — pedig futtatható volt.
 *
 * Ez nem figyelmetlenség: egy határ-lap, ami a szerver MÁSIK repójában lakik, semmilyen
 * kapuval nincs a szerverhez kötve. Ez a kapu az a kötés.
 *
 * ## ⚠ A KAPU HERMETIKUS — és ez ÁLLÍTÁS, nem szándék
 *
 * Egyetlen plugin-repóbeli utat SEM olvas a lemezről. Egy cross-repo fájlolvasás azt
 * jelentené, hogy a szerver lánca a plugin MUNKAFÁJÁTÓL függ: aki a pluginon dolgozik, a
 * szerver kapuját buktatja, a CI-ben pedig (ahol a plugin nincs kicsekkolva) a kapu vagy
 * hasal, vagy NÉMÁN átugorja magát. A H7 ezt méri.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import {
  HATAR,
  ARTEFAKTOK,
  AJTO_FAJL,
  AJTO_ISMERT_HIANY,
  FAJL,
  GENERATOR,
  PARANCS,
  ROOT,
  ajtoSzerzodes,
  renderAjtoSzerzodes,
  renderHatar,
  voiceKategoriak,
  WEB_REPO,
} from './szerkeszto-hatar.mjs';
import { STUDIO_TOOLS } from '../src/lib/studio/tool-katalogus.ts';
import { mcpTransport } from '../src/lib/studio/mcp-transport.ts';

const TAG = '[check:hatar]';
let hiba = 0;
const error = (m) => {
  console.error(`${TAG} ERROR ${m}`);
  hiba = 1;
};
const info = (m) => console.log(`${TAG} INFO ${m}`);

/**
 * MINDEN lemez-hozzáférés EZEN megy át, és a repót is megnevezi.
 *
 * ⚠ Ez a H7 mérésének a MECHANIZMUSA: a hermetikusság nem attól áll, hogy „nem írtunk
 * ilyen sort", hanem hogy a próbált utak MEGSZÁMOLHATÓK és mind a miénk.
 */
const probaltUtak = [];
function letezik(ut, repo = WEB_REPO) {
  probaltUtak.push({ ut, repo });
  if (repo !== WEB_REPO) return null; // ⚠ SOHA nem nézünk a lemezre idegen repóért.
  return existsSync(join(ROOT, ut));
}

// ── H1. A LAP BÁJTAZONOS A GENERÁLT ALAKKAL ────────────────────────────────
//
// ⚠ Ez a 2.3 („a kézi szerkesztés fennakad") gépi fele erre a lapra.
let lap = null;
{
  const ut = join(ROOT, FAJL);
  if (!existsSync(ut)) {
    error(`H1 — a ${FAJL} NEM LÉTEZIK. Javítás:  ${PARANCS}`);
  } else {
    lap = readFileSync(ut, 'utf8').replace(/\r\n/g, '\n');
    // ⚠⚠ A RENDER DOBHAT, és a dobás NEVESÍTETT bukás kell legyen. Mutációval mérve: az
    // `AJTO_VERZIO` emelése úgy, hogy a történet nem követi, a származtatásban dob — a
    // kezeletlen kivétel pirosat ad, de a kapu NEM MONDJA MEG, mi a baj, és a többi ág
    // sem fut le. Egy nevesítetlen piros olvasója a kapu hibáját keresi, nem a sajátját.
    let vart = null;
    try {
      vart = renderHatar();
    } catch (e) {
      error(`H1 — a határ-lap nem GENERÁLHATÓ: ${e.message}`);
    }
    if (vart !== null && lap !== vart) {
      error(
        `H1 — a ${FAJL} ELTÉR a generált alakjától (${lap.length} vs ${vart.length} bájt). ` +
          `A lap GENERÁLT: a javítás a ${GENERATOR}-ban történik, aztán  ${PARANCS}`,
      );
    } else if (vart !== null) {
      info(`H1 — a ${FAJL} bájtazonos a generált alakkal (${lap.length} bájt).`);
    }
  }
}

// ── H1b. AZ AJTÓ-SZERZŐDÉS JSON-JA IS BÁJTAZONOS ──────────────────────────
//
// ⚠ Külön ág, mert külön FÁJL: a plugin EZT vendorolja (3.7), és egy kézzel „kicsit
// megigazított" szerződéshez mérné magát. Az a kapu a plugin oldalán zöld lenne, és
// pont a sodródást nem fogná meg, amiért megépült.
{
  const ut = join(ROOT, AJTO_FAJL);
  if (!existsSync(ut)) {
    error(`H1b — a ${AJTO_FAJL} NEM LÉTEZIK. Javítás:  ${PARANCS}`);
  } else {
    const van = readFileSync(ut, 'utf8').replace(/\r\n/g, '\n');
    let vart = null;
    try {
      vart = renderAjtoSzerzodes();
    } catch (e) {
      error(`H1b — az ajtó-szerződés nem GENERÁLHATÓ: ${e.message}`);
    }
    if (vart !== null && van !== vart) {
      error(`H1b — a ${AJTO_FAJL} ELTÉR a generált alakjától. Javítás:  ${PARANCS}`);
    } else if (vart !== null) {
      info(`H1b — a ${AJTO_FAJL} bájtazonos a generált alakkal.`);
    }
  }
}

// ── H9. AZ AJTÓ RÖGZÍTETT HÉZAGA PONTOSAN A MÉRT HÉZAG (3.7) ──────────────
//
// ⚠⚠ MÉRVE 2026-09-25: az ajtónak HÁROM felülete van, és nem egyeznek — az `ItStudio`
// típus (autoritatív, 8 tag), a `SUGO` (a `sugo`-t magát nem dokumentálja) és a
// verzió-történet (a `verzio`-t nem listázza). A hézag ITT VAN RÖGZÍTVE, nem elhallgatva.
//
// ⚠ A kapu MINDKÉT irányban mér: ha a hézag NŐ, az új sodródás; ha MEGJAVUL, a rögzítés
// avult el. Egy „tudjuk, hogy nem stimmel" komment ezzel szemben örökre igaz marad — és a
// `studio-ajto` skill épp erre a súgóra hivatkozik, amikor azt mondja, hogy ami nincs a
// `sugo()`-ban, az nem létezik.
{
  let sz = null;
  try {
    sz = ajtoSzerzodes();
  } catch (e) {
    error(`H9 — az ajtó-szerződés nem származtatható: ${e.message}`);
  }
  if (sz !== null) {
    const azonos = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    let baj = false;
    for (const kulcs of ['sugoNemDokumentalja', 'tortenetNemListazza']) {
      const mert = sz.mertHiany[kulcs];
      const rogzitett = [...AJTO_ISMERT_HIANY[kulcs]].sort();
      if (!azonos(mert, rogzitett)) {
        baj = true;
        error(
          `H9 — az ajtó ${kulcs} hézaga MÉRVE [${mert.join(', ') || '—'}], RÖGZÍTVE ` +
            `[${rogzitett.join(', ') || '—'}]. Ha az ajtó javult, írd át az AJTO_ISMERT_HIANY-t ` +
            `a ${GENERATOR}-ban; ha romlott, a javítás az ajtó oldalán van.`,
        );
      }
    }
    // ⚠ A felület NEM lehet üres: egy üres szerződés a plugin oldalán MINDENRE zöld.
    if (sz.muveletek.length === 0 || sz.hibakodok.length === 0 || sz.tortenet.length === 0) {
      baj = true;
      error('H9 — az ajtó-szerződés valamelyik listája ÜRES. Egy üres szerződés mindenre zöld.');
    }
    if (!baj) {
      info(
        `H9 — az ajtó ${sz.verzio}: ${sz.muveletek.length} művelet, ${sz.hibakodok.length} hibakód, ` +
          `${sz.tortenet.length} verzió-bejegyzés; a hézag a RÖGZÍTETTEL egyezik.`,
      );
    }
  }
}

// ── H2. A HATÁRON MEGNEVEZETT MINDEN SZERVER-OLDALI ÚT LÉTEZIK ─────────────
//
// ⚠⚠ EZ A „határon kívüli függés fennakad" szcenárió gépi fele, MEGFORDÍTVA: a határ nem
// nevezhet meg olyan felületet, ami nincs. Egy átnevezett modul itt bukik el, nem a plugin
// első hibás hívásán — és nem a szerkesztő gépén, hetekkel később.
{
  const utak = [
    HATAR.vegpont.route,
    HATAR.vegpont.regisztraciok,
    HATAR.vegpont.fehErlista,
    ...HATAR.vegpont.belepes,
    HATAR.toolKatalogus.forras,
    HATAR.pontozo.forras,
    HATAR.pontozo.szerzodes,
    HATAR.pontozo.hangnemListak,
    HATAR.ajto.forras,
  ];
  let rendben = 0;
  for (const ut of utak) {
    if (letezik(ut) === true) rendben += 1;
    else error(`H2 — a határ megnevez egy utat, ami NEM LÉTEZIK: ${ut}`);
  }
  if (rendben === utak.length) info(`H2 — a határ mind a ${rendben} szerver-oldali útja feloldható.`);

  // A végpont alakja: a záró perjel és a fehérlistás szegmens NEM próza.
  if (!HATAR.vegpont.url.endsWith('/')) {
    error(`H2 — a végpont-URL záró perjel NÉLKÜL áll: ${HATAR.vegpont.url}. A perjel nélküli alak 308-at ad.`);
  }
  if (mcpTransport(HATAR.vegpont.transport) === null) {
    error(
      `H2 — a határ ${HATAR.vegpont.transport} transportot ígér, de a fehérlista elutasítja. ` +
        `A ${HATAR.vegpont.fehErlista} a döntő hely.`,
    );
  }
  if (!HATAR.vegpont.url.endsWith(`/${HATAR.vegpont.transport}/`)) {
    error(`H2 — a végpont-URL utolsó szegmense nem a megnevezett transport (${HATAR.vegpont.transport}).`);
  }
}

// ── H3. A LAP NEM HORDOZ ${VAR} ALAKOT, ÉS NEM ÍR KÉZZEL DARABSZÁMOT ───────
if (lap !== null) {
  // ⚠ A minta IDENTIFIKÁTORT kér a kapcsos zárójelek között: a tiltás az EXPANDÁLHATÓNAK
  // LÁTSZÓ alakra megy (1.3), nem a `${…}` magyarázó idézetre, ami a lapon szándékosan áll.
  const valtozok = lap.match(/\$\{[A-Za-z_][A-Za-z0-9_]*\}/g);
  if (valtozok) {
    error(
      `H3 — a lap ${valtozok.length} darab \${VAR} alakot hordoz (${[...new Set(valtozok)].join(', ')}). ` +
        'Mérve: nem expandálódik, literálisan megy át, és a connector elhasal.',
    );
  } else {
    info('H3a — a lapon nincs ${VAR} alak.');
  }
  const szamok = lap.match(/\b\d+\s*(tool|eszköz)/gi);
  if (szamok) {
    error(
      `H3 — a lap kézzel írt darabszámot hordoz (${szamok.join(', ')}). A referencián egy ` +
        'ilyen szám HÁROMMAL tért el a valóságtól; a táblázat SZÁRMAZIK, nincs mit elszámolni.',
    );
  } else {
    info('H3b — a lap nem ír kézzel tool-darabszámot.');
  }
}

// ── H4. A PONTOZÓ TÉTELE TOOL-NÉV, NEM ALGORITMUS (1.4) ────────────────────
{
  const tool = STUDIO_TOOLS.find((t) => t.name === HATAR.pontozo.tool);
  if (!tool) {
    error(
      `H4 — a határ pontozó tétele (${HATAR.pontozo.tool}) NINCS a tool-katalógusban. A plugin ` +
        'a pontozást KÉRI: ha nincs mit hívni, a következő lépés a vendorolás — pont az, amit a 1.4 tilt.',
    );
  } else if (!tool.readOnly) {
    error(`H4 — a pontozó tool (${tool.name}) ÍRÓNAK van jelölve. A mérés nem ír.`);
  } else if (HATAR.pontozo.blokkol !== false) {
    error('H4 — a határ blokkoló pontszámot állít. A pontszám TÁJÉKOZTAT (4.5).');
  } else {
    info(`H4 — a pontozó felület egy létező, csak-olvasó tool: ${tool.name}.`);
  }
}

// ── H5. AZ ARTEFAKT-ÁLLÍTÁSOK MINDKÉT IRÁNYBAN ─────────────────────────────
//
// ⚠⚠ A „még nincs meg" nem megjegyzés, hanem ÁLLÍTÁS. Amelyik napon a megnevezett forrás
// vagy generátor megszületik, ez az ág PIROSRA VÁLT, és a határ-lapot vele kell frissíteni.
// Enélkül a hiány-magyarázat örökre igaznak látszana — és pont a legrosszabb pillanatban,
// amikor a dolog már létezik, de senki nem kötötte be.
{
  let rendben = 0;
  for (const a of ARTEFAKTOK) {
    const sajat = a.forrasRepo === WEB_REPO;
    if (!sajat) {
      // A vasszabály-blokk: a forrás ÉS a generátor is a pluginban. Itt nincs mit mérni —
      // és épp ez az állítás: a szerver nem tud olyan prózáról, amit nem ő birtokol.
      letezik(a.generator, a.forrasRepo);
      if (a.allapot !== 'hataron-kivul') {
        error(`H5 — ${a.artefakt}: idegen repó a forrása, de az állapota nem „hataron-kivul".`);
      } else rendben += 1;
      continue;
    }
    for (const f of a.forras ?? []) {
      if (letezik(f) !== true) error(`H5 — ${a.artefakt}: a megnevezett forrás NEM LÉTEZIK: ${f}`);
    }
    if (a.forras === null) {
      // ⚠ A FORDÍTOTT irány: itt nincs mit ellenőrizni a forráson, mert a deklaráció
      // maga mondja, hogy nincs — a generátor viszont mérhető.
    }
    const genVan = letezik(a.generator) === true;
    if (a.allapot === 'el') {
      if (!genVan) error(`H5 — ${a.artefakt}: „el" állapot, de a generátor nincs: ${a.generator}`);
      else rendben += 1;
    } else if (genVan) {
      error(
        `H5 — ${a.artefakt}: az állapota „${a.allapot}", de a ${a.generator} MÁR LÉTEZIK. ` +
          `A generátor megszületett: kösd be, és írd át a ${GENERATOR} deklarációját.`,
      );
    } else rendben += 1;
  }
  if (rendben === ARTEFAKTOK.length) {
    info(`H5 — mind a ${rendben} artefakt-állítás áll, mindkét irányban.`);
  }
}

// ── H6. A LAP NEM SZIVÁROGTATJA A voice/ FORDULATAIT ───────────────────────
//
// ⚠ Nem tipográfia: a szólisták KAPU-KONFIGURÁCIÓK. Egy nyilvános lapon kiadva pontosan
// azt adnák meg, mit kell elkerülni ahhoz, hogy a hangnem-kapu ne szóljon.
if (lap !== null) {
  const kicsi = lap.toLowerCase();
  const szivargas = [];
  for (const k of voiceKategoriak()) {
    const ut = join('voice', `${k}.txt`);
    letezik(ut);
    for (const f of readFileSync(join(ROOT, ut), 'utf8')
      .split('\n')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s !== '' && !s.startsWith('#'))) {
      if (kicsi.includes(f)) szivargas.push(`${k}: „${f}"`);
    }
  }
  if (szivargas.length > 0) error(`H6 — a lap szólista-fordulatokat visz: ${szivargas.join(', ')}`);
  else info('H6 — a lap egyetlen szólista-fordulatot sem visz.');
}

// ── H7. A KAPU HERMETIKUS ──────────────────────────────────────────────────
{
  const idegen = probaltUtak.filter((p) => p.repo !== WEB_REPO);
  const olvasott = idegen.filter((p) => {
    try {
      statSync(join(ROOT, p.ut));
      return true;
    } catch {
      return false;
    }
  });
  if (olvasott.length > 0) {
    error(
      `H7 — a kapu idegen repó útját oldotta fel a SAJÁT fáján: ${olvasott.map((p) => p.ut).join(', ')}. ` +
        'Ez azt jelenti, hogy a két repó fája összekeveredett.',
    );
  } else {
    info(
      `H7 — ${probaltUtak.length} út próbálva, ebből ${idegen.length} idegen repóé — egyiket sem ` +
        'olvastuk a lemezről.',
    );
  }
}

// ── H8. A SELFTESTEK ───────────────────────────────────────────────────────
//
// ⚠ AZ ÜRES HALMAZ NEM ZÖLD: ha a selftest-fájl nincs, a kapu BUKIK.
{
  const teszt = 'scripts/szerkeszto-hatar.test.mjs';
  if (letezik(teszt) !== true) {
    error(`H8 — a selftest-fájl nincs meg: ${teszt}. Egy kapu, aminek nincs selftestje, nem kapu.`);
  } else {
    const futas = spawnSync(
      process.execPath,
      ['--test', '--test-reporter=tap', '--experimental-strip-types', teszt],
      { cwd: ROOT, encoding: 'utf8' },
    );
    const ki = `${futas.stdout ?? ''}${futas.stderr ?? ''}`;
    const passz = Number(/^# pass (\d+)$/m.exec(ki)?.[1] ?? '0');
    const bukott = Number(/^# fail (\d+)$/m.exec(ki)?.[1] ?? '0');
    if (futas.status !== 0 || bukott > 0 || passz === 0) {
      error(`H8 — a selftestek bukottak (pass=${passz}, fail=${bukott}).`);
      console.error(ki.split('\n').filter((l) => /^not ok|^\s+error:|^# fail/.test(l)).join('\n'));
    } else {
      info(`H8 — ${passz} selftest zöld.`);
    }
  }
}

if (hiba) {
  console.error(`${TAG} A határ kapuja BUKOTT.`);
  process.exit(1);
}
console.log(`${TAG} OK — a szerkesztői határ rögzített, és a lap a szerverből származik.`);
