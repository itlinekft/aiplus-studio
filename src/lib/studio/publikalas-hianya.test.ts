import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

import {
  ROLE_CAPABILITIES,
  UnconfirmedDestructiveError,
  can,
  capabilitiesOf,
  requireConfirmedDestructive,
} from './authz.ts';
import { STUDIO_TOOLS, studioTools } from './tool-katalogus.ts';
import type { Editor, EditorRole, Subject } from './types.ts';

// SELFTEST — `studio-mcp-surface` 4.1, 4.2 · `studio-editor-identity` 2.3, D5.
//
// A tárgy: hogy a gép-alany publikálása KÉT FÜGGETLEN rétegen akadjon el. A lényegi állítás
// nem az, hogy mindkettő igaz, hanem hogy MINDEGYIK ÖNMAGÁBAN tart: egy réteg egy elfelejtett
// route-tal megkerülhető, kettő nem. Ezért itt a két réteget KÜLÖN mérjük, és külön is mutáljuk.
//
// ⚠⚠ A MÁSODIK RÉTEG 2026-09-26-án KICSERÉLŐDÖTT (`studio-destructive-ops` D1), nem eltűnt.
// Korábban: „a képesség fel sem oldódik" (`MACHINE_DENIED`). Ma: „a MŰVELET terv és
// megerősítés nélkül nem nyílik meg" (`requireConfirmedDestructive`). A tulajdonosi döntés a
// képesség-tiltást írta felül, a KÉTRÉTEGŰSÉGET nem — és ez a fájl ezért ÁTÍRÓDOTT, nem
// törlődött. Egy törölt réteg-mérés zölden hagyná azt, ami épp a kockázat.

const SZEREPEK = Object.keys(ROLE_CAPABILITIES) as EditorRole[];

const editor = (role: EditorRole): Editor => ({
  id: `e-${role}`,
  kind: 'human',
  email: `${role}@pelda.hu`,
  displayName: role,
  role,
  status: 'active',
  tokenVersion: 1,
  secrets: [],
});

const alany = (role: EditorRole, origin: Subject['origin']): Subject => ({
  editor: editor(role),
  origin,
});

// ── 1. RÉTEG: a katalógus nem kínálja (4.1) ─────────────────────────────────

const TILTOTT = [
  'publikal', 'publish', 'kozzetesz', 'kozzetetel',
  'visszavon', 'unpublish', 'retract', 'withdraw',
  'rollback', 'visszaallit', 'revert',
  // ⚠ `batch-lifecycle-mezomutat` D7 (2026-09-29): az archiválás is ajtó-only — a rés mérve: egy
  // `delete_page` / `archive_page` név eddig átment volna.
  'archiv', 'delete', 'torol',
];
const normal = (n: string) => n.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

test('4.1 — a katalógusban NINCS publikáló, visszavonó vagy rollback tool', () => {
  assert.ok(STUDIO_TOOLS.length > 0, 'üres katalóguson ez semmit nem bizonyítana');
  for (const t of STUDIO_TOOLS) {
    const n = normal(t.name);
    const talalat = TILTOTT.find((x) => n.includes(x));
    assert.equal(talalat, undefined, `${t.name}: publikáló nevű tool a katalógusban (${talalat})`);
  }
});

test('⚠ a tiltás nem prózában él: a `check:mcp-leltar` is méri a neveket', () => {
  // Ha ez a lista a kapuból eltűnik, a katalógus-oldali réteg puszta megállapodássá
  // válik — és egy megállapodást senki nem futtat.
  const kapu = readFileSync(new URL('../../../scripts/check-mcp-leltar.mjs', import.meta.url), 'utf8');
  for (const t of TILTOTT) {
    assert.ok(kapu.includes(`'${t}'`), `a kapu nem méri a(z) ${t} névrészt`);
  }
});

// ── 2. RÉTEG: a képesség fel sem oldódik (4.2) ──────────────────────────────

test('4.2 — GÉP eredetű alany TERV NÉLKÜL semelyik szerepkörrel nem publikálhat', () => {
  for (const role of SZEREPEK) {
    assert.throws(
      () => requireConfirmedDestructive(alany(role, 'machine'), 'lap.lathatova', undefined),
      (e: unknown) => e instanceof UnconfirmedDestructiveError,
      `${role}: gép-alany terv NÉLKÜL publikálhatott`,
    );
  }
});

test('⚠ a teszt NEM triviálisan zöld: EMBER eredettel ugyanezek MEGKAPJÁK', () => {
  // Enélkül a fenti zöld abból is jöhetne, hogy a `content.publish` senkinek sem jár —
  // akkor viszont nem a gép-tiltást mérnénk.
  const kapok = SZEREPEK.filter((r) => can(alany(r, 'human'), 'content.publish'));
  assert.ok(kapok.length > 0, 'EMBER eredettel sem kapja senki — a gép-tiltás nem mérhető');
  assert.deepEqual(kapok.sort(), ['admin', 'publikalo']);
});

test('⚠⚠ ADMIN EMBER AGENTJE sem publikál TERV NÉLKÜL — az `origin`-hoz kötve, nem a `kind`-hoz', () => {
  // A delegálás NEM tágít. Egy admin ember, aki agentet indít, nem adhat tovább MEGERŐSÍTÉS
  // NÉLKÜLI publikálást — a terv és a kimondott igen az agentre is kötelező.
  const adminAgent = alany('admin', 'machine');
  assert.equal(adminAgent.editor.kind, 'human', 'a rekord EMBERÉ — a kapu mégis hat');
  assert.throws(() => requireConfirmedDestructive(adminAgent, 'lap.lathatova', undefined), UnconfirmedDestructiveError);
  // ⚠ De a NEM destruktív írást soha nem is korlátoztuk.
  assert.equal(can(adminAgent, 'content.write'), true, 'az írást nem vehette el');
});

test('⚠ a TÁBLA ma semmit nem vesz el a géptől — a különbség KIZÁRÓLAG a művelet-kapun van', () => {
  const ember = capabilitiesOf(alany('admin', 'human'));
  const gep = capabilitiesOf(alany('admin', 'machine'));
  assert.deepEqual([...gep].sort(), [...ember].sort(), 'a MACHINE_DENIED nem üres — a korlát két helyen van');

  // ⚠ ÉS EZÉRT: a különbséget a művelet-kapunak KELL hoznia. Ha ez az ág elesne, a gép-alany
  // semmiben nem különbözne az embertől — ezt a két sort együtt kell olvasni.
  assert.doesNotThrow(() => requireConfirmedDestructive(alany('admin', 'human'), 'lap.lathatova', undefined));
  assert.throws(() => requireConfirmedDestructive(alany('admin', 'machine'), 'lap.lathatova', undefined), UnconfirmedDestructiveError);
});

// ── A LÉNYEG: a két réteg FÜGGETLEN ─────────────────────────────────────────

test('⚠⚠ a KÉT réteg különböző fájlban él — egyik sem hivatkozik a másikra', () => {
  // Ez a függetlenség szerkezeti feltétele. Ha a katalógus a képesség-táblából
  // származtatná a tiltást (vagy fordítva), EGY réteg volna két néven, és egy hiba
  // mindkettőt egyszerre vinné el.
  const katalogus = readFileSync(new URL('./tool-katalogus.ts', import.meta.url), 'utf8');
  const authz = readFileSync(new URL('./authz.ts', import.meta.url), 'utf8');
  assert.ok(!katalogus.includes('MACHINE_DENIED'), 'a katalógus a képesség-táblára épít');
  assert.ok(!authz.includes('STUDIO_TOOLS'), 'a képesség-tábla a katalógusra épít');
});

test('⚠ a 2. réteg akkor is tart, ha az 1. elbukna — a művelet-kapu nem tud a toolokról', () => {
  // Szimuláljuk az 1. réteg bukását: „bekerült egy `lap_kozzetesz` tool a katalógusba".
  // A MŰVELET-KAPU ettől NEM változik, mert nem is tud róla — a gép-alany a hívás
  // pillanatában akkor is elbukna a `requireConfirmedDestructive`-on, terv nélkül.
  const hamisKatalogus = [...STUDIO_TOOLS.map((t) => t.name), 'lap_kozzetesz'];
  assert.ok(hamisKatalogus.includes('lap_kozzetesz'), 'a szimuláció nem állt elő');
  assert.throws(
    () => requireConfirmedDestructive(alany('admin', 'machine'), 'lap.kozzetetel', undefined),
    UnconfirmedDestructiveError,
    'egy katalógusba csúszott publikáló tool MEGERŐSÍTÉS NÉLKÜL is lefutott volna',
  );
});

// ── 3. RÉTEG A CIKK-FELÜLETEN — `studio-native-articles` 5.3 ────────────────

test('⚠⚠ 5.3 — a cikk-toolok BEMENETE nem ismeri a `publishAt`-ot', () => {
  /*
   * A két meglévő réteg NÉVRE és KÉPESSÉGRE mér. Egy harmadik út azonban nyitva állna
   * úgy is, hogy egyik sem szólal meg: egy `cikk_letrehoz`, ami `publishAt`-ot fogad,
   * NEM publikáló nevű, és `content.write`-tal is elvégezhető — mégis publikálna.
   *
   * ⚠ Ezért itt a BEMENETI FELÜLETET mérjük, és CSAK azt: a transport `inputSchema`
   * blokkjait. A route prózája (a `instructions` szövege) kimondottan BESZÉL a
   * publikálás hiányáról — egy a teljes forrásra futó tiltó vizsgálat a saját
   * magyarázatára illeszkedne, és a következő szerző a magyarázatot törölné, nem a hibát.
   */
  const route = readFileSync(
    new URL('../../app/api/studio/[transport]/route.ts', import.meta.url),
    'utf8',
  );
  assert.ok(!/publishAt:/.test(route), 'a Studio transport forrása ÍR publishAt mezőt');

  const semak = [...route.matchAll(/inputSchema:\s*z\.object\(\{([\s\S]*?)\n\s*\}\)/g)].map((m) => m[1]);
  assert.ok(semak.length >= 3, `nem találom a bemeneti sémákat (${semak.length}) — a mérés alapja mozdult`);
  for (const sema of semak) {
    for (const tilos of ['publishAt', 'publikal', 'kozzetesz', 'visszavon', 'datum']) {
      assert.ok(
        !sema.toLowerCase().includes(tilos.toLowerCase()),
        `egy bemeneti séma publikálási dimenziót hordoz: ${tilos}`,
      );
    }
  }
});

test('⚠ és ez sem vákuumban igaz: a cikk-toolok LÉTEZNEK, és ÍRNAK', () => {
  // Enélkül a fenti állítás egy üres felületen is zöld volna. A tárgy az, hogy van ÍRÓ
  // tool a cikkekre, és MÉGSINCS mód publikálni.
  const irok = STUDIO_TOOLS.filter((t) => t.name.startsWith('cikk_') && !t.readOnly);
  assert.ok(irok.length > 0, 'nincs cikk-író tool — a mérésnek nincs tárgya');
  for (const t of irok) {
    assert.equal(t.annotations.readOnlyHint, false);
  }
});

test('studio-i18n-en D6 — the catalogue says it in both languages: the article writers cannot publish', () => {
  // The descriptions live in `messages/mag/{hu,en}.json` `mcp.tools` now: the sentence that tells the agent there is no
  // publishing tool is read from there, in every AI-surface language, not from the `.ts` source.
  const mondat = { hu: /NEM tud publikálni/, en: /CANNOT publish/ } as const;
  for (const lang of ['hu', 'en'] as const) {
    const d = studioTools(lang).find((t) => t.name === 'cikk_letrehoz')!.description;
    assert.match(d, mondat[lang], `${lang}: the description no longer says the tool cannot publish`);
    for (const t of studioTools(lang)) assert.ok(!t.description.includes('MACHINE_DENIED'), `${lang} ${t.name}`);
  }
  const both = studioTools('both').find((t) => t.name === 'cikk_letrehoz')!.description;
  assert.match(both, mondat.hu);
  assert.match(both, mondat.en);
});
