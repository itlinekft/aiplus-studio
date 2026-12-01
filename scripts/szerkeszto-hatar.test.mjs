// A HATÁR-GENERÁTOR SELFTESTJEI — `editor-workbench-plugin` 1.1–1.4, 2.1–2.2.
//
// ⚠ Ezeket a `check:hatar` futtatja. Egy teszt, amit egyetlen kapu sem futtat, pontosan
// annyit ér, mint a hiánya — és kívülről egyformán néz ki: zöld a lánc.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

import {
  HATAR,
  ARTEFAKTOK,
  ALLAPOT,
  AJTO_ISMERT_HIANY,
  ROOT,
  ajtoSzerzodes,
  auditKodok,
  renderAjtoSzerzodes,
  voiceKategoriak,
  renderHatar,
} from './szerkeszto-hatar.mjs';
import { STUDIO_TOOLS } from '../src/lib/studio/tool-katalogus.ts';
import { AJTO_VERZIO } from '../src/lib/studio/ajto.ts';

const LAP = renderHatar();

/** Egy szintetikus fa, amiben CSAK az audit-forrás áll — a parse-ágak méréséhez. */
function faAuditForrassal(tartalom, kategoriak = ['proba']) {
  const gyoker = mkdtempSync(join(tmpdir(), 'hatar-'));
  const ut = join(gyoker, HATAR.pontozo.forras);
  mkdirSync(dirname(ut), { recursive: true });
  writeFileSync(ut, tartalom, 'utf8');
  mkdirSync(join(gyoker, 'voice'), { recursive: true });
  for (const k of kategoriak) writeFileSync(join(gyoker, 'voice', `${k}.txt`), 'x\n', 'utf8');
  return gyoker;
}

const VOICE_AG = "add(\n      `voice_${v.kategoria}`,\n      'figyelmeztetes',\n      'x',\n    );\n";

test('a lap MINDEN tool nevét viszi, és egyet sem ír, ami nincs a katalógusban', () => {
  for (const t of STUDIO_TOOLS) assert.ok(LAP.includes(`\`${t.name}\``), `hiányzik: ${t.name}`);
  const emlitett = [...LAP.matchAll(/`([a-z][a-z0-9]*_[a-z0-9_]+)`/g)].map((m) => m[1]);
  const nevek = new Set(STUDIO_TOOLS.map((t) => t.name));
  for (const e of emlitett) {
    // ⚠ Csak a tool-alakú neveket mérjük; az audit-kódok is ilyen alakúak, ezért a
    // szűrés a KATALÓGUS-előtagokra megy, nem mindenre.
    if (/^(studio|cikk)_/.test(e) && !e.startsWith('cikk_szerz')) {
      assert.ok(nevek.has(e), `a lap olyan toolt említ, ami nincs a katalógusban: ${e}`);
    }
  }
});

test('a lap NEM hordoz ${VAR} alakot — mérve: nem expandálódik, a connector elhasal (1.3)', () => {
  const talalat = LAP.match(/\$\{[A-Za-z_][A-Za-z0-9_]*\}/g);
  assert.equal(talalat, null, `${talalat?.join(', ')}`);
});

test('a lap NEM ír kézzel tool-darabszámot — ez a check:mcp-leltar hiba-családja', () => {
  const talalat = LAP.match(/\b\d+\s*(tool|eszköz)/gi);
  assert.equal(talalat, null, `${talalat?.join(', ')}`);
});

test('a pontozó tétele a katalógus EGY LÉTEZŐ, csak-olvasó tooljára hivatkozik (1.4)', () => {
  const tool = STUDIO_TOOLS.find((t) => t.name === HATAR.pontozo.tool);
  assert.ok(tool, `a pontozó tool nincs a katalógusban: ${HATAR.pontozo.tool}`);
  assert.equal(tool.readOnly, true, 'a pontozó tool ÍRÓNAK van jelölve — a mérés nem ír');
  assert.equal(HATAR.pontozo.blokkol, false, 'a pontszám NEM blokkol (4.5)');
});

test('a lap NEM szivárogtatja a voice/ fordulatait — azok kapu-konfigurációk', () => {
  const kicsi = LAP.toLowerCase();
  for (const k of voiceKategoriak()) {
    const sorok = readFileSync(join(ROOT, 'voice', `${k}.txt`), 'utf8')
      .split('\n')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s !== '' && !s.startsWith('#'));
    for (const f of sorok) {
      assert.ok(!kicsi.includes(f), `a lap a ${k} lista egy fordulatát viszi: „${f}"`);
    }
  }
});

test('az auditKodok a literál add()-eket adja, és a voice_ ágat KÜLÖN', () => {
  const gyoker = faAuditForrassal(`add('alfa', 'x');\nadd(\n  'beta', 'x');\n${VOICE_AG}`, ['egy', 'ketto']);
  const k = auditKodok(gyoker);
  assert.deepEqual(k.statikus, ['alfa', 'beta']);
  assert.deepEqual(k.voice, ['voice_egy', 'voice_ketto']);
});

test('⚠ az auditKodok DOB, ha egy add() első argumentuma nem megállapítható', () => {
  const gyoker = faAuditForrassal(`add('alfa', 'x');\nadd(kod, 'x');\n${VOICE_AG}`);
  assert.throws(() => auditKodok(gyoker), /nem sztring-literál/);
});

test('⚠ az auditKodok DOB, ha a voice_ ág eltűnik vagy megduplázódik', () => {
  assert.throws(() => auditKodok(faAuditForrassal(`add('alfa', 'x');\n`)), /voice_ template-ág 0 helyen/);
  assert.throws(
    () => auditKodok(faAuditForrassal(`add('alfa', 'x');\n${VOICE_AG}${VOICE_AG}`)),
    /voice_ template-ág 2 helyen/,
  );
});

test('a voice-kategóriák a KÖNYVTÁRBÓL jönnek, nem beégetett listából', () => {
  assert.deepEqual(voiceKategoriak(faAuditForrassal("add('a','x');\n" + VOICE_AG, ['zeta', 'alfa'])), [
    'alfa',
    'zeta',
  ]);
});

test('minden artefakt-állapotnak van ember-olvasható alakja', () => {
  for (const a of ARTEFAKTOK) {
    assert.ok(ALLAPOT[a.allapot], `nincs ALLAPOT-szöveg: ${a.allapot}`);
  }
});

test('az artefakt-deklaráció önmagával konzisztens', () => {
  for (const a of ARTEFAKTOK) {
    if (a.allapot === 'forras-hianyzik') {
      assert.equal(a.forras, null, `${a.artefakt}: „forras-hianyzik", de van forrás`);
    } else {
      assert.ok(Array.isArray(a.forras) && a.forras.length > 0, `${a.artefakt}: nincs forrás`);
    }
    assert.ok(a.generator, `${a.artefakt}: nincs megnevezve generátor`);
    assert.ok(a.megjegyzes, `${a.artefakt}: nincs indoklás`);
  }
});

test('a lap KIMONDJA, hogy generált, és MEGNEVEZI a generátorát (2.2)', () => {
  assert.ok(LAP.includes('GENERÁLT ARTEFAKT — NE SZERKESZD KÉZZEL'));
  assert.ok(LAP.includes('scripts/szerkeszto-hatar.mjs'));
});

// ── AZ AJTÓ-SZERZŐDÉS (3.7) ────────────────────────────────────────────────

/**
 * Szintetikus ajtó-forrás. ⚠ A `SUGO` és az `AJTO_VERZIO` a VALÓDI modulból jön (nem
 * paraméter), tehát a szintetikus fa csak a PARSE-olt részeket változtatja — épp ezért
 * mérhető, hogy a kereszt-ellenőrzés tényleg a kettő KÖZÖTT dönt.
 */
function faAjtoval({ tagok = null, tortenet = null, kodok = null } = {}) {
  const gyoker = mkdtempSync(join(tmpdir(), 'ajto-'));
  const ut = join(gyoker, HATAR.ajto.forras);
  mkdirSync(dirname(ut), { recursive: true });
  const t = tagok ?? ['verzio', 'sugo', 'allapot', 'mezoIr', 'blokkMozgat', 'blokkFelvesz', 'blokkTorol', 'ment'];
  // ⚠ A fixture-történet a VALÓDI `AJTO_VERZIO`-t viseli: a parser ahhoz mér. Egy beégetett
  // `1.0.0` az első verzió-emeléskor (1.1.0, studio-editor-fields) minden más ágat elfedett —
  // a „nem-ItStudio SUGO" teszt a verzió-hibán halt meg, a saját ága le sem futott.
  const tt = tortenet ?? `  ${AJTO_VERZIO} — 2026-09-24, \`studio-ui\` 2. csoport: \`allapot\` · \`mezoIr\` ·\n *           \`blokkMozgat\` · \`blokkFelvesz\` · \`blokkTorol\` · \`ment\` · \`sugo\`.`;
  const k = kodok ?? ['nincs_szerkeszto', 'nem_szerializalhato'];
  writeFileSync(
    join(dirname(ut), 'error-codes.ts'),
    `export const AJTO_HIBA_KODOK = [\n  /** A comment. */\n${k.map((x) => `  '${x}',`).join('\n')}\n] as const;\n`,
    'utf8',
  );
  writeFileSync(
    ut,
    `/**\n * Történet:\n * ${tt}\n */\n` +
      `export type AjtoHibaKod = (typeof AJTO_HIBA_KODOK)[number];\n\n` +
      `export type AjtoBlokk = { id: string };\n\n` +
      `export type ItStudio = {\n${t.map((x) => `  ${x}: unknown;`).join('\n')}\n};\n`,
    'utf8',
  );
  return gyoker;
}

test('az ajtó-szerződés az ItStudio típusból származik, nem a SUGO-ból', () => {
  const sz = ajtoSzerzodes();
  assert.ok(sz.muveletek.length > 0);
  // ⚠ A `sugo` tag BENNE VAN a felületben, pedig a SUGO nem dokumentálja — épp ez a mérés.
  const sugoTag = sz.muveletek.find((m) => m.nev === 'sugo');
  assert.ok(sugoTag, 'a `sugo` tag kiesett a felületből');
  assert.equal(sugoTag.sugoban, false, 'a SUGO hézaga eltűnt — akkor az AJTO_ISMERT_HIANY avult el');
});

test('a MÉRT hézag megegyezik a RÖGZÍTETT hézaggal (3.7)', () => {
  const m = ajtoSzerzodes().mertHiany;
  assert.deepEqual(m.sugoNemDokumentalja, [...AJTO_ISMERT_HIANY.sugoNemDokumentalja].sort());
  assert.deepEqual(m.tortenetNemListazza, [...AJTO_ISMERT_HIANY.tortenetNemListazza].sort());
});

test('⚠ DOB, ha a verzió-történet utolsó bejegyzése nem az AJTO_VERZIO', () => {
  const gyoker = faAjtoval({ tortenet: '  9.9.9 — 2027-01-01, kitalált: `allapot`.' });
  assert.throws(() => ajtoSzerzodes(gyoker), /a történet utolsó bejegyzése/);
});

test('⚠ DOB, ha a SUGO olyan műveletet dokumentál, ami az ItStudio-ban nincs', () => {
  const gyoker = faAjtoval({ tagok: ['verzio', 'sugo', 'allapot'] });
  assert.throws(() => ajtoSzerzodes(gyoker), /az ItStudio típusban NINCS/);
});

test('⚠ DOB, ha a Történet: szakaszból egyetlen verzió sem olvasható ki', () => {
  // ⚠ EZ A VALÓDI HIBÁM SELFTESTJE: az első parse `[^\d]*?`-t használt a bejegyzés
  // törzsére, és a bejegyzésben álló DÁTUMON nem tudott átlépni — NÉMÁN üres történetet
  // adott. Üres történet mellett a 3.7 kapuja triviálisan zöld lenne.
  const gyoker = faAjtoval({ tortenet: '  nincs itt verzió, csak próza a `allapot`-ról.' });
  assert.throws(() => ajtoSzerzodes(gyoker), /egyetlen verzió sem olvasható ki/);
});

test('⚠ DOB, ha a hibakód-unió üres — egy üres szerződés mindenre zöld', () => {
  const gyoker = faAjtoval({ kodok: [] });
  assert.throws(() => ajtoSzerzodes(gyoker), /AJTO_HIBA_KODOK/);
});

test('a vendorolható JSON DETERMINISZTIKUS, és kimondja, hogy generált', () => {
  assert.equal(renderAjtoSzerzodes(), renderAjtoSzerzodes());
  const j = JSON.parse(renderAjtoSzerzodes());
  assert.match(j._generalt, /GENERÁLT — NE SZERKESZD KÉZZEL/);
  assert.match(j._generalt, /scripts\/szerkeszto-hatar\.mjs/);
});

test('a határ-lap MINDEN ajtó-műveletet és MINDEN hibakódot felsorol', () => {
  const sz = ajtoSzerzodes();
  for (const m of sz.muveletek) assert.ok(LAP.includes(`\`${m.nev}\``), `hiányzik a lapról: ${m.nev}`);
  for (const k of sz.hibakodok) assert.ok(LAP.includes(`\`${k}\``), `hiányzik a lapról: ${k}`);
});

// ── studio-self-host-setup 2.1, 2.3 (design D5) ─────────────────────────────
import { execFileSync } from 'node:child_process';
import { SHARED_PLUGIN, mcpUrl, pluginRepo } from './szerkeszto-hatar.mjs';

const leiroFixture = (repos, hosts) => ({ github: { org: 'proba-kft', repos }, ...hosts });

test('SS-09 the MCP address is built from studioHost, never from https://www.<domain>', () => {
  const l = leiroFixture({ web: 'proba-web', content: 'proba-content' }, { domain: 'proba.example', studioHost: 'proba-web-git-dev-proba.vercel.app' });
  assert.equal(mcpUrl(l), 'https://proba-web-git-dev-proba.vercel.app/api/studio/mcp/');
  assert.ok(!mcpUrl(l).includes('www.'));
});

test('SS-10 a descriptor with no editor repo names the shared plugin; one with an editor repo names it', () => {
  assert.equal(pluginRepo(leiroFixture({ web: 'w', content: 'c' }, {})), SHARED_PLUGIN);
  assert.equal(pluginRepo(leiroFixture({ web: 'w', content: 'c', editor: 'gazda/proba-editor' }, {})), 'proba-editor');
});

test('SS-11 the generator on a fixture descriptor: the page names the studioHost MCP and the shared plugin', () => {
  const gyoker = mkdtempSync(join(tmpdir(), 'hatar-leiro-'));
  const ut = join(gyoker, 'berlo.json');
  writeFileSync(ut, JSON.stringify(leiroFixture({ web: 'proba-web', content: 'proba-content' }, { domain: 'proba.example', studioHost: 'studio.proba.example' })));
  const lap = execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', join(ROOT, 'scripts', 'szerkeszto-hatar.mjs'), '--stdout'], {
    cwd: gyoker,
    env: { ...process.env, BERLO_LEIRO: ut },
    encoding: 'utf8',
  });
  assert.ok(lap.includes('https://studio.proba.example/api/studio/mcp/'), 'the MCP address is on studioHost');
  assert.ok(!lap.includes('https://www.proba.example/api/studio/mcp/'));
  assert.ok(lap.includes(`\`${SHARED_PLUGIN}\``), 'the shared plugin is named');
});
