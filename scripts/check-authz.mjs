#!/usr/bin/env node
// JOGOSULTSÁGI KAPU — `studio-editor-identity` 2.4, 8.1, D4.
//
// Két dolgot mér, és SZÁNDÉKOSAN egy kapuban:
//
//   (1) A `src/lib/studio/*.test.ts` selftestek futnak-e és zöldek-e.
//   (2) A produkciós forrásban NINCS közvetlen SZEREP-HASONLÍTÁS.
//
// Miért egy kapuban: a kettő ugyanazt az állítást védi két oldalról. A tábla helyes
// (1), ÉS a tábla az egyetlen út (2). Külön futtatva az egyik zöldje félrevezet — egy
// tökéletes tábla mellett is lehet `if (role === 'admin')` a kódban, és fordítva.
//
// ⚠ AZ ÜRES HALMAZ NEM ZÖLD. Ha nincs selftest, vagy nincs mit átvizsgálni, a kapu
// BUKIK. A néma zöld pontosan az a hibaosztály, ami ellen a projekt kapui születtek.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const STUDIO = join(ROOT, 'src', 'lib', 'studio');
const SRC = join(ROOT, 'src');
const TAG = '[check:authz]';

const info = (m) => console.log(`${TAG} INFO ${m}`);
const error = (m) => console.error(`${TAG} ERROR ${m}`);

// ── 0. Node-verzió. A type-stripping 22.18+ kell, és a PATH-on v18 ülhet. ────
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  error(`Ehhez a kapuhoz Node >= 22.18 kell (type-stripping), a futó: ${process.versions.node}.`);
  error(`Javítás:  export PATH="$HOME/.nvm/versions/node/v24.15.0/bin:$PATH"`);
  process.exit(1);
}

// ── 1. A selftestek ─────────────────────────────────────────────────────────
// ⚠ REKURZÍVAN. A `src/lib/studio/editors/` alkönyvtár selftestjei is ide tartoznak; egy
// nem-rekurzív glob NÉMÁN hagyná ki őket, és a kapu kevesebbet mérne, mint amennyit állít.
function collectTests(dir) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) {
      found.push(...collectTests(p));
      continue;
    }
    if (p.endsWith('.test.ts')) found.push(p);
  }
  return found.sort();
}

let tests = [];
try {
  tests = collectTests(STUDIO);
} catch {
  error(`A ${STUDIO} nem olvasható — a studio-réteg még nem létezik?`);
  process.exit(1);
}
if (tests.length === 0) {
  error('Egyetlen selftest sem található a src/lib/studio/ alatt — a kapu nem mérne semmit.');
  process.exit(1);
}

const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '--experimental-strip-types', ...tests], {
  cwd: ROOT,
  encoding: 'utf8',
});
const out = `${run.stdout ?? ''}${run.stderr ?? ''}`;
const passed = Number(/^# pass (\d+)$/m.exec(out)?.[1] ?? '0');
const failed = Number(/^# fail (\d+)$/m.exec(out)?.[1] ?? '0');

if (run.status !== 0 || failed > 0) {
  error(`a selftest BUKOTT — ${failed} állítás.`);
  // The failing blocks first: a caller that keeps only the head of a long log (the rollout's gate log) still
  // shows which assertion failed (measured 2026-11-09: a one-off failure on a tenant left no `not ok` line).
  const lines = out.split('\n');
  const failing = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*not ok /.test(lines[i])) continue;
    let j = i + 1;
    while (j < lines.length && !/^\s*(ok|not ok) \d|^# Subtest/.test(lines[j]) && j - i < 40) j++;
    failing.push(...lines.slice(Math.max(0, i - 1), j));
  }
  if (failing.length > 0) console.error(`${failing.join('\n')}\n--- teljes kimenet ---`);
  console.error(out);
  process.exit(1);
}
if (passed === 0) {
  error('a selftest NULLA állítást futtatott — a zöld itt semmit nem jelent.');
  process.exit(1);
}
info(`selftest zöld — ${passed} állítás, ${tests.length} fájl`);

// ── 2. Szerep-hasonlítás a produkciós forrásban ─────────────────────────────
//
// ⚠ A TÁBLA a jogosultsági modell egésze. Aki a kódban szerepet hasonlít, megkerüli —
// és a megkerülés nem látszik, mert működik.
//
// Kivételek, és mind a három INDOKOLT:
//   • `authz.ts`      — ez MAGA a tábla; itt a szerep kulcs, nem feltétel.
//   • `types.ts`      — típus-deklarációk, nincs futásidejű döntés.
//   • `*.test.ts`     — a selftest épp azt méri, hogy a tábla mit ad melyik szerepre.
const EXEMPT = new Set([
  join(STUDIO, 'authz.ts'),
  join(STUDIO, 'types.ts'),
]);

/** A tiltott alakok. Mindegyik egy-egy MÉRT megkerülési út. */
const PATTERNS = [
  { re: /\brole\s*[=!]==?\s*['"`]/g, why: 'közvetlen szerep-összehasonlítás' },
  { re: /['"`]\s*[=!]==?\s*\w*\.?\brole\b/g, why: 'fordított szerep-összehasonlítás' },
  { re: /\bswitch\s*\([^)]*\brole\b[^)]*\)/g, why: 'szerepre ágazó switch' },
  { re: /\[[^\]]*['"`](?:admin|publikalo|szerkeszto|olvaso)['"`][^\]]*\]\s*\.\s*includes\s*\(/g, why: 'szerep-lista includes()' },
  { re: /\brole\s*(?:===?|!==?)\s*(?:EditorRole\.|Role\.)/g, why: 'enum-alapú szerep-összehasonlítás' },
];

const files = [];
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) {
      if (entry === 'node_modules' || entry === '.next') continue;
      walk(p);
      continue;
    }
    if (!/\.(ts|tsx)$/.test(p)) continue;
    if (p.endsWith('.test.ts') || p.endsWith('.test.tsx')) continue;
    if (EXEMPT.has(p)) continue;
    files.push(p);
  }
})(SRC);

if (files.length === 0) {
  error('Egyetlen átvizsgálható forrásfájl sincs — a kapu nem mérne semmit.');
  process.exit(1);
}

const findings = [];
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n');
  for (const { re, why } of PATTERNS) {
    for (const m of text.matchAll(re)) {
      const line = text.slice(0, m.index).split('\n').length;
      findings.push({ file: relative(ROOT, file), line, why, snippet: (lines[line - 1] ?? '').trim().slice(0, 100) });
    }
  }
}

if (findings.length > 0) {
  error(`${findings.length} közvetlen szerep-hasonlítás a produkciós forrásban:`);
  for (const f of findings) error(`  ${f.file}:${f.line} — ${f.why}\n      ${f.snippet}`);
  error('');
  error('A jogosultság EGYETLEN belépője a can() és a requireCapability() (authz.ts).');
  error('Négy szerep × öt képesség = húsz döntés; szétszórt hasonlításokból egyik sem');
  error('auditálható, és a huszadik elfelejtése nem látszik.');
  process.exit(1);
}

info(`${files.length} forrásfájl átvizsgálva — közvetlen szerep-hasonlítás: 0`);
info(`kivételek (indokoltak): ${[...EXEMPT].map((p) => relative(ROOT, p)).join(', ')}`);

// ── 2/b. Minden tartalom-ÍRÓ út hívja-e a hatókör-zárást? (1.5 / D2) ────────
//
// ⚠⚠ EZ AZ EGYETLEN DOLOG, AMI A SZEREP-EMELÉST MEGAKADÁLYOZZA. A szerkesztő-tár
// (`editors.json`) ugyanabban a tartalom-tárban ül, ahol a lapok (tulajdonosi döntés,
// 2026-09-24), és a döntés AZON áll, hogy a `content.write` nem ér el odáig.
//
// A kapu azt méri, hogy aki `commit()`-ol, az hívja-e az `assertContentWriteScope`-ot.
//
// ⚠ HÁROM indokolt kivétel: maga a tár-réteg (az implementálja a `commit`-ot), a
// szerkesztő-tár (az ÍRJA jogosan az `editors.json`-t — `editors.manage` képességgel), és az
// automatikus csatlakozás beállítása (a SAJÁT kulcsát írja, ugyanazzal a képességgel).
const COMMIT_EXEMPT = [
  join(ROOT, 'src', 'lib', 'content-store'),
  join(ROOT, 'src', 'lib', 'studio', 'editors', 'store.ts'),
  // `studio-auto-connect` D4: the trusted-issuer setting writes its own key, behind `can(subject, 'editors.manage')`.
  join(ROOT, 'src', 'lib', 'studio', 'auto-connect.ts'),
];

const commitCallers = files.filter((f) => {
  if (COMMIT_EXEMPT.some((ex) => f === ex || f.startsWith(`${ex}${sep}`))) return false;
  return /\.commit\s*\(/.test(readFileSync(f, 'utf8'));
});

if (commitCallers.length === 0) {
  // ⚠ NEM néma zöld. Ma nincs tartalom-ÍRÓ út — a tár-réteg olvas. Ez a studio-ui
  // mentéséig / a studio-mcp író tooljáig várt állapot, de a kapu KIMONDJA, hogy ezt az
  // ágat most nem mérte.
  console.log(`${TAG} WARN nincs tartalom-ÍRÓ hívó (commit) — a hatókör-zárás ágát MA nem méri a kapu.`);
  console.log(`${TAG} WARN Az első írónak KÖTELEZŐ assertContentWriteScope()-ot hívnia, különben egy`);
  console.log(`${TAG} WARN content.write képességű alany a saját szerepét admin-ra írhatná.`);
} else {
  const unscoped = commitCallers.filter((f) => !readFileSync(f, 'utf8').includes('assertContentWriteScope'));
  if (unscoped.length > 0) {
    error(`${unscoped.length} tartalom-író út NEM hívja az assertContentWriteScope-ot:`);
    for (const f of unscoped) error(`  ${relative(ROOT, f)}`);
    error('');
    error('A szerkesztő-tár kulcsa így elérhető volna a content.write képességgel, és egy');
    error('szerkesztő a SAJÁT SZEREPÉT írhatná admin-ra egy tartalmi művelettel.');
    process.exit(1);
  }
  info(`${commitCallers.length} tartalom-író út — mind hívja az assertContentWriteScope-ot`);
}

// ── 2/e. A draft-közzététel és -elvetés magja — KI hívhatja, és MIVEL ──────────
//
// `page-draft-layer` 2.5 · ⚠ ÁTÍRVA 2026-09-26 (`studio-destructive-ops` D1).
//
// AMIT KORÁBBAN MÉRT: a mag CSAK a Studio server actionjéből érhető el, tehát a gép-alany útja
// két falba ütközik (a katalógus nem kínálja + a képesség fel sem oldódik).
//
// AMI VÁLTOZOTT: a tulajdonosi döntés óta az AJTÓ IS hívhatja — de KIZÁRÓLAG a kétfázisú
// burkon (`ajto-terv.ts`) át. A képesség-fal helyére a MEGERŐSÍTÉS-fal lépett.
//
// ⚠ EZÉRT AZ ÁG NEM TÖRÖLHETŐ, CSAK ÁTÍRHATÓ: ha csak felvennénk az `ajto-terv.ts`-t az
// engedett hívók közé, a kapu pontosan arra válna zölddé, ami az új kockázat — hogy a burok
// megerősítés NÉLKÜL hívja a magot. Ezért az engedély FELTÉTELES: a burok csak akkor engedett
// hívó, ha maga a `ketFazisu()`-n megy keresztül, és a gép-kaput is meghívja.
// ⚠ `kozzeteszEsElesit` (studio-door-1-7 D2) ugyanúgy publikál — ugyanaz a fal védi.
// ⚠ `cikkMuvelet` (article-lifecycle D1) a cikk életciklusa — publikál, élesít, archivál: ugyanaz a fal.
// ⚠ `kotegesAlkalmaz` (batch-lifecycle-mezomutat D1) a KÖTEGES végrehajtó — ugyanúgy publikál, archivál: ugyanaz a fal.
const PUBLIKALO_MAG = ['kozzeteszDraftot', 'elvetDraftot', 'kozzeteszEsElesit', 'cikkMuvelet', 'kotegesAlkalmaz'];
const AJTO_BUROK = join(ROOT, 'src', 'lib', 'studio', 'ajto-terv.ts');
const PUBLIKALO_HIVHATO = new Set([
  join(ROOT, 'src', 'lib', 'studio', 'lap-mentes.ts'),
  join(ROOT, 'src', 'lib', 'studio', 'cikk-eletciklus.ts'),
  join(ROOT, 'src', 'app', '[locale]', '(studio)', 'studio', 'actions.ts'),
  AJTO_BUROK,
]);
const magElerok = files.filter((f) => {
  if (PUBLIKALO_HIVHATO.has(f) || f.endsWith('.test.ts')) return false;
  const k = readFileSync(f, 'utf8');
  // Import vagy hívás — a kommentben való említés nem elérés.
  return PUBLIKALO_MAG.some((n) => new RegExp(`import[^;]*\\b${n}\\b|\\b${n}\\s*\\(`).test(k));
});
if (magElerok.length > 0) {
  error(`PUBLIKÁLÓ-MAG ${magElerok.length} nem engedett helyről elérhető (${PUBLIKALO_MAG.join(', ')}):`);
  for (const f of magElerok) error(`  ${relative(ROOT, f)}`);
  error('A draft közzététele és elvetése emberi művelet: csak a Studio server actionje hívhatja.');
  process.exit(1);
}
// ⚠ A FELTÉTELES ENGEDÉLY MÁSIK FELE. Az `ajto-terv.ts` csak addig engedett hívó, amíg a
// kétfázisú úton megy — enélkül az engedély egyszerűen KINYITNÁ a magot az ajtó felé.
{
  const burok = readFileSync(AJTO_BUROK, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  const bajok = [];
  if (!/\bketFazisu\s*\(/.test(burok)) {
    bajok.push('nem hívja a `ketFazisu()`-t — a mag megerősítés NÉLKÜL érhető el rajta át');
  }
  // A végrehajtók a terv-azonosítót TOVÁBBADJÁK: enélkül a gép-kapu (`requireConfirmedDestructive`)
  // sosem kapna bizonyítékot, és a megerősítés puszta formaság volna.
  //
  // ⚠ MINDEGYIK végrehajtónál, nem „valamelyiknél". MÉRVE 2026-09-26: egy `>= 1`-es ellenőrzés
  // ZÖLDEN átengedte azt a mutációt, amely EGY művelettől vette el a terv-azonosítót — a másik
  // három előfordulása eltakarta. A művelet-fajták számához kötjük, hogy egy ÚJ fajta felvétele
  // is kikényszerítse a továbbadást.
  //
  // ⚠ A LISTA AZ AJTÓBAN LAKIK (`DESTRUKTIV_FAJTAK`), nem a burokban — 2026-09-26 óta. Az első
  // változat a burok `DestruktivFajta` UNIÓJÁRA illesztett; a típus áthelyezésével a minta
  // NÉMÁN 0-t adott volna, és a kapu ezzel a mérésre képtelen 0-ra vált volna zöldre. Ezért a
  // ki-nem-olvasható minta itt HANGOS hiba, nem nulla.
  const ajtoForras = readFileSync(join(ROOT, 'src', 'lib', 'studio', 'ajto.ts'), 'utf8');
  // ⚠ KÖTŐJELES név is fajta (`'kozzetetel-elesites'`). MÉRVE 2026-09-27: a korábbi `'[a-z]+'`
  // minta ezt NEM számolta (5-öt mért 6 helyett), tehát egy hiányzó továbbadás némán átment volna.
  const fajtak = (/DESTRUKTIV_FAJTAK = \[([^\]]+)\]/.exec(ajtoForras)?.[1].match(/'[a-z][a-z-]*'/g) ?? []).length;
  const atadasok = (burok.match(/tervAzonosito:\s*tervId/g) ?? []).length;
  // ⚠ A CIKK-ÁG (article-lifecycle D1) EGY további végrehajtó-hívás, mind a hat fajtára. MÉRVE
  // 2026-09-27: nélküle a 7. továbbadás eltakarta volna bármelyik lap-ág hiányát (7 − 1 = 6 ≥ 6).
  const celAgak = /\bcikkMuvelet\s*\(/.test(burok) ? 1 : 0;
  // ⚠ A KÖTEGES ág (batch-lifecycle-mezomutat D1) még egy végrehajtó-hívás. MÉRVE 2026-09-29: nélküle a
  // köteges ágból elvett terv-azonosító ZÖLDEN átment volna (a többi ág 7 továbbadása eltakarta).
  const kotegAgak = /\bkotegesAlkalmaz\s*\(/.test(burok) ? 1 : 0;
  const elvart = fajtak + celAgak + kotegAgak;
  if (fajtak === 0) {
    bajok.push(
      'a `DESTRUKTIV_FAJTAK` lista nem olvasható ki az `ajto.ts`-ből — a kapu nem tudja, hány ' +
        'végrehajtót kellene mérnie, és egy mérésre képtelen kapu nem kapu',
    );
  } else if (atadasok < elvart) {
    bajok.push(
      `${fajtak} destruktív művelet-fajta${celAgak ? ' + a cikk-ág' : ''}${kotegAgak ? ' + a köteges ág' : ''} van (${elvart} végrehajtó), de csak ${atadasok} helyen adja tovább a terv-azonosítót ` +
        '(`tervAzonosito: tervId`) — legalább egy művelet MEGERŐSÍTÉS NÉLKÜL futna',
    );
  }
  // ⚠ ÉS NEM kerülheti meg a rendes végrehajtókat: a `confirm()` közvetlen hívása kihagyná a
  // `requireCapability`-t, a `withAudit`-ot és a gép-kaput. Ez MÉRT hiba volt, nem elméleti.
  if (/\bconfirm\s*\(/.test(burok)) {
    bajok.push('KÖZVETLENÜL hívja a `confirm()`-ot — megkerüli a jogosultság-ellenőrzést és a naplózást');
  }
  if (bajok.length > 0) {
    error('AJTÓ-BUROK a publikáló-magot megerősítés nélkül érhetné el:');
    for (const b of bajok) error(`  ${b}`);
    error('Az `ajto-terv.ts` engedélye FELTÉTELES (2/e): csak kétfázisú úton hívhatja a magot.');
    error(
      '⚠ Ez SZÖVEGES ellenőrzés: azt méri, hogy a burok FELISMERHETŐEN a kétfázisú úton megy. ' +
        'Egy szándékos, ügyes megkerülést nem tud kizárni — azt a selftest és a mutáció méri.',
    );
    process.exit(1);
  }
}
info(
  `publikáló-mag (${PUBLIKALO_MAG.join(', ')}): a Studio server actionből és a KÉTFÁZISÚ ajtó-burokból ` +
    'érhető el; a burok `ketFazisu()`-n megy, továbbadja a terv-azonosítót, és nem hívja a `confirm()`-ot',
);

// ── 2/f. A lap-készlet (létrehozás, törlés, nyelvi változat) — `studio-page-create` 2.3 ──
//
// Két állítás, mert két külön fal van. (1) A mag CSAK a Studio server actionjéből érhető el —
// az MCP-ből és bármely más route-ból nem. (2) A szolgáltatás MINDEN belépési pontja
// `content.publish`-t kér: a gép-alany és a `szerkeszto` szerep így a táblán akad el. A
// forráskódot nézzük kommentek NÉLKÜL, mert egy magyarázó említés nem kér képességet.
const KESZLET_MAG = ['keszletVegrehajt', 'keszletTerv', 'klonozAjton'];
const KESZLET_FAJL = join(ROOT, 'src', 'lib', 'studio', 'lap-keszlet.ts');
// ⚠ `page-read-create` D7 (tulajdonosi irány 2026-09-28, nyelvi változat 2026-09-29): a lap-készlet
// KÖZÖS MAGJAI az ajtón ÉS az MCP-n is elérhetők — a létrehozás rejtett lapot ad, a képesség-fal
// (content.publish, lent) VÁLTOZATLAN. Az engedély NÉV SZERINTI: egy harmadik hívó továbbra is bukik.
const KESZLET_KOZOS_MAG = new Set([
  join(ROOT, 'src', 'lib', 'studio', 'lap-letrehozas.ts'),
  join(ROOT, 'src', 'lib', 'studio', 'sablon-muvelet.ts'),
  // `legal-pages-and-registration-number` D4: `create_legal_page` creates a hidden page through the same set core;
  // the capability wall (content.publish, below) stays in `keszletVegrehajt`.
  join(ROOT, 'src', 'lib', 'legal-pages', 'create.ts'),
]);
const keszletElerok = files.filter((f) => {
  if (f === KESZLET_FAJL || PUBLIKALO_HIVHATO.has(f) || KESZLET_KOZOS_MAG.has(f) || f.endsWith('.test.ts')) return false;
  const k = readFileSync(f, 'utf8');
  return KESZLET_MAG.some((n) => new RegExp(`import[^;]*\\b${n}\\b|\\b${n}\\s*\\(`).test(k));
});
if (keszletElerok.length > 0) {
  error(`LAP-KÉSZLET ${keszletElerok.length} nem engedett helyről elérhető (${KESZLET_MAG.join(', ')}):`);
  for (const f of keszletElerok) error(`  ${relative(ROOT, f)}`);
  error('A lap-készlet csak a Studio server actionjéből és a közös magokból (lap-letrehozas, sablon-muvelet) hívható (studio-page-create D1, page-read-create D7).');
  process.exit(1);
}
const keszletKod = readFileSync(KESZLET_FAJL, 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|[^:])\/\/.*$/gm, '$1');
const keszletPublish = (keszletKod.match(/requireCapability\(f\.subject, 'content\.publish'\)/g) ?? []).length;
const keszletMas = keszletKod.match(/requireCapability\(f\.subject, '(?!content\.publish')[^']+'\)/g) ?? [];
if (keszletPublish < 2 || keszletMas.length > 0) {
  error(
    `KÉSZLET-KÉPESSÉG a lap-keszlet.ts-ben: content.publish-kérés ${keszletPublish} (legalább 2 kell: terv + végrehajtás), ` +
      `más képesség-kérés: ${keszletMas.join(', ') || '0'}.`,
  );
  error('A lap-készlet változtatása publikáló vagy admin ember műve (studio-page-create D1).');
  process.exit(1);
}
info(`lap-készlet (${KESZLET_MAG.join(', ')}): a Studio server actionből és a két közös magból, ${keszletPublish}× content.publish`);

// ── 2/c. Jelszó-állítás hálózat felől NEM érhető el (`studio-password-login` 5.2) ──
//
// ⚠⚠ A jelszót operátor állítja, sávon kívül (`scripts/studio-admin.mjs`). Egy webes
// jelszó-beállító vagy admin-létrehozó út ÖRÖKRE ott állna — a referencia ezt mérte és
// kivezette. A kapu a HÍVÁSI HELYET nézi, kommentek NÉLKÜL: egy ág, ami csak kommentre tud
// elsülni, hamis pozitív (`.claude/rules/mutation-proof.md`), és egy magyarázó komment
// sem teheti zölddé azt, ami a kódban hív.
//
// Tiltott a `src/app/` alatt (minden route, lap és server action hálózat felől elérhető):
//   • a tiszta jelszó-állító lépés importja vagy hívása (`jelszo-allitas`, `jelszotAllit`);
//   • ÚJ jelszó hash-elése (`hashNewPassword`, `hashPassword`) — belépéshez csak ELLENŐRIZNI kell.
const kodKomment = (p) =>
  readFileSync(p, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
const APP = join(ROOT, 'src', 'app');
// ⚠ `mcp-register-split`: the Studio MCP handlers moved out of `src/app/api/studio/[transport]/route.ts` into
// `src/lib/studio/mcp-register/`. They are reachable from the network exactly as before, so the same scans cover them.
const MCP_REGISTER = join(ROOT, 'src', 'lib', 'studio', 'mcp-register');
const appFajlok = files.filter((f) => f.startsWith(`${APP}${sep}`) || f.startsWith(`${MCP_REGISTER}${sep}`));
if (appFajlok.length === 0) {
  error('a src/app alatt egyetlen átvizsgálható fájl sincs — az 5.2-es ág nem mérne semmit.');
  process.exit(1);
}
const JELSZO_IRO = [
  { re: /jelszo-allitas/, why: 'a jelszó-állító lépés importja' },
  { re: /\bjelszotAllit\s*\(/, why: 'jelszó-állítás hívása' },
  { re: /\bhashNewPassword\s*\(/, why: 'új jelszó hash-elése' },
  { re: /\bhashPassword\s*\(/, why: 'jelszó hash-elése' },
];
const jelszoIrok = [];
for (const f of appFajlok) {
  const k = kodKomment(f);
  for (const { re, why } of JELSZO_IRO) {
    if (re.test(k)) jelszoIrok.push(`${relative(ROOT, f)} — ${why}`);
  }
}
if (jelszoIrok.length > 0) {
  error(`${jelszoIrok.length} hálózat felől elérhető jelszó-állító hívás a src/app alatt:`);
  for (const j of jelszoIrok) error(`  ${j}`);
  error('');
  error('A jelszót operátor állítja: `npm run studio:admin -- jelszo --email <cím>`. Webes');
  error('jelszó-beállító vagy admin-létrehozó út NEM keletkezhet (studio-password-login 5.2).');
  process.exit(1);
}
info(`${appFajlok.length} src/app fájl — hálózat felől elérhető jelszó-állító hívás: 0`);

// ── 2/c'. A meghívó: a D5 EGYETLEN, NÉV SZERINTI kivétele (`hosted-tenants` D20, 6.4b) ──
//
// ⚠⚠ A fenti ág a `src/app`-ot nézi; egy `src/lib` modul, ami maga hash-el, és amit egy lap
// hív, KÖZVETVE megkerülné. Ezért két további állítás:
//   (1) ÚJ jelszót hash-elő hívás a `src/lib` alatt CSAK a `password.ts`-ben (a primitív) és a
//       `meghivo.ts`-ben (a tokenhez kötött, egyszer használható beváltás) állhat;
//   (2) a beváltást (`meghivotBevalt`) a `src/app` alól CSAK a meghívó server actionje hívhatja.
// Egy harmadik hívó mindkét esetben BUKIK — a kivétel nem terjed.
const LIB = join(ROOT, 'src', 'lib');
const HASH_ENGEDETT = new Set([join(STUDIO, 'password.ts'), join(STUDIO, 'meghivo.ts')]);
const libHashelok = files.filter(
  (f) =>
    f.startsWith(`${LIB}${sep}`) &&
    !f.endsWith('.test.ts') &&
    !HASH_ENGEDETT.has(f) &&
    /\b(hashNewPassword|hashPassword)\s*\(/.test(kodKomment(f)),
);
const MEGHIVO_ACTION = join(ROOT, 'src', 'app', '[locale]', '(studio)', 'studio', 'meghivo', 'actions.ts');
const bevaltoHivok = appFajlok.filter((f) => f !== MEGHIVO_ACTION && /\bmeghivotBevalt\b/.test(kodKomment(f)));
if (libHashelok.length > 0 || bevaltoHivok.length > 0) {
  for (const f of libHashelok) error(`  ${relative(ROOT, f)} — új jelszót hash-el a src/lib alatt (csak password.ts és meghivo.ts engedett)`);
  for (const f of bevaltoHivok) error(`  ${relative(ROOT, f)} — a meghívó-beváltást hívja (csak a studio/meghivo/actions.ts engedett)`);
  error('A hálózatról elérhető jelszó-beállítás EGYETLEN útja a meghívó (D20). Egy második út a D5 megkerülése.');
  process.exit(1);
}
info('jelszó-beállítás hálózatról: csak a meghívó (studio/meghivo/actions.ts → meghivo.ts), név szerinti kivétel');

// ── 2/d. Minden Studio server action kér-e alanyt? (`studio-password-login` 5.1) ──
//
// ⚠ A route-ág (3.) csak `route.ts`-t lát. A `'use server'` fájl viszont ugyanúgy kliensből
// hívható végpont — és a proxy a server actiont AZONOSÍTÓVAL, nem útvonallal szolgálja ki.
// Minden Studio server action vagy alanyt kér (`currentSubject` / `requireStudioGate`), vagy
// KIMONDOTT kivétel, indokkal — és a kivétel a LÉTEZÉS kapuját maga hívja.
const STUDIO_APP = join(ROOT, 'src', 'app', '[locale]', '(studio)');
const serverActionok = appFajlok.filter(
  (f) => f.startsWith(`${STUDIO_APP}${sep}`) && /^\s*['"]use server['"]/.test(kodKomment(f)),
);
const ACTION_KIVETEL = [
  {
    path: 'src/app/[locale]/(studio)/studio/belepes/actions.ts',
    why:
      'a jelszavas BELÉPÉS — alany még nincs, a végén lesz; ugyanaz az indok, mint a ' +
      'belepes/route.ts-é. A védelem a közös fék és az enumeráció-védelem',
  },
  {
    path: 'src/app/[locale]/(studio)/studio/meghivo/actions.ts',
    why:
      'a meghívó BEVÁLTÁSA (hosted-tenants D20) — az első adminnak még nincs alanya, a végén ' +
      'lesz. A védelem a levélben kapott, egyszer használható, lejáró token és a közös fék',
  },
];
const relUt = (p) => relative(ROOT, p).split(sep).join('/');
if (serverActionok.length === 0) {
  error('egyetlen Studio server action sem található — az 5.1-es ág nem mérne semmit.');
  process.exit(1);
}
const alanyNelkul = serverActionok.filter((f) => !/\b(currentSubject|requireStudioGate)\s*\(/.test(kodKomment(f)));
const nemKivetel = alanyNelkul.filter((f) => !ACTION_KIVETEL.some((k) => k.path === relUt(f)));
if (nemKivetel.length > 0) {
  error(`${nemKivetel.length} Studio server action NEM kér alanyt, és nem kimondott kivétel:`);
  for (const f of nemKivetel) error(`  ${relUt(f)}`);
  error('Hívd a currentSubject()-et, vagy vedd fel az ACTION_KIVETEL listára INDOKKAL.');
  process.exit(1);
}
const felesleges2 = ACTION_KIVETEL.filter((k) => !alanyNelkul.some((f) => relUt(f) === k.path));
if (felesleges2.length > 0) {
  error(`${felesleges2.length} ACTION_KIVETEL bejegyzés FELESLEGES vagy elavult:`);
  for (const k of felesleges2) error(`  ${k.path}`);
  error('Vedd ki a listáról, különben védtelennek látszik, ami védett — vagy nem létezik.');
  process.exit(1);
}
const kivetelLetezesNelkul = alanyNelkul.filter((f) => !/\bstudioEnvGate\s*\(/.test(kodKomment(f)));
if (kivetelLetezesNelkul.length > 0) {
  error('alanyt nem kérő Studio server action a LÉTEZÉS kapuját sem hívja:');
  for (const f of kivetelLetezesNelkul) error(`  ${relUt(f)}`);
  error('Kikapcsolt Studión ez az action válaszolna. Első sora: studioEnvGate(process.env).');
  process.exit(1);
}
info(`${serverActionok.length} Studio server action — alanyt kér, vagy kimondott kivétel a létezés kapujával`);
for (const k of ACTION_KIVETEL) info(`kimondottan alany nélküli action: ${k.path} — ${k.why}`);

// ── 3. Minden Studio API route hívja-e a kaput? (3.5) ───────────────────────
//
// ⚠⚠ MIÉRT ROUTE-SZINTŰ, ÉS MIÉRT NEM A PROXY: mérve 2026-09-24, a `src/proxy.ts`
// matcherének ELSŐ kizárása `(?!api|_next|…)`. Vagyis `/api/studio/*` a proxyn ÁT SEM
// MEGY. Aki a proxyra bízná az írófelület védelmét, az egészet nyitva hagyná.
const STUDIO_API = join(ROOT, 'src', 'app', 'api', 'studio');

function collectRoutes(dir) {
  const found = [];
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return found;
  }
  for (const entry of entries) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) {
      found.push(...collectRoutes(p));
      continue;
    }
    if (/^route\.tsx?$/.test(entry)) found.push(p);
  }
  return found.sort();
}

const routes = collectRoutes(STUDIO_API);

if (routes.length === 0) {
  // ⚠ NEM néma zöld. A nulla route MA helyes állapot — a Studio API a
  // `studio-mcp-surface` change-ben születik —, de a kapu KIMONDJA, hogy ezt az ágat
  // most nem mérte. Egy hallgató kapu és egy nem létező kapu kívülről egyforma.
  console.log(`${TAG} WARN a src/app/api/studio/ alatt NINCS route — a kapu ezt az ágat MA nem méri.`);
  console.log(`${TAG} WARN Ez a studio-mcp-surface-ig várt állapot. Az első route-tal ez a sor ELTŰNIK;`);
  console.log(`${TAG} WARN ha egy route megjelent és ez a sor MARAD, a kapu nem találta meg — az hiba.`);
} else {
  // ⚠⚠ A FORRÁS KOMMENT NÉLKÜL — és ez egy MÉRT KAPU-HIBA javítása (2026-09-24).
  //
  // Eddig a vizsgálat sima `includes('requireStudioGate')` volt a nyers fájlon. Ezt egy
  // KOMMENT is kielégítette: az `api/studio/belepes/route.ts` fejléce azt magyarázza, hogy
  // ez a route MIÉRT NEM hívja a kaput — és ettől a kapu úgy látta, hogy hívja.
  //
  // Vagyis bármelyik route átcsúszhatott volna úgy, hogy a nevet egyszer leírja egy
  // kommentben. Ez ugyanaz a hiba, ami a `studio-ui` forrás-olvasó tesztjeinél is előjött
  // (ott a tagadó állítás illeszkedett a saját magyarázatára), csak itt FORDÍTVA és
  // biztonsági hatással: néma ZÖLD egy kapuzatlan íróvégponton.
  const kod = (p) =>
    readFileSync(p, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');

  // Ami SZÁNDÉKOSAN nem kapuz. ⚠ A belépés az a művelet, aminek a VÉGÉN lesz alany —
  // egy kapu ott azt jelentené, hogy csak az léphet be, aki már belépett. A féket
  // (`STUDIO_LOGIN_THROTTLE`) a `login.ts` hívja, az a védelem ezen az ágon.
  const KAPUZATLAN = [
    {
      path: 'src/app/api/studio/belepes/route.ts',
      why: 'a magic link KÉRÉSE — alany még nincs; a védelem a címenkénti fék',
    },
    {
      path: 'src/app/api/studio/belepes/valto/route.ts',
      why: 'a magic link BEVÁLTÁSA — a token maga a belépő, és a `purpose` állítás védi',
    },
    {
      path: 'src/app/api/studio/oauth/authorize/route.ts',
      why:
        'SESSION-t kér, nem képességet: a látogatónak SZEMÉLYESEN kell belépve lennie, mert ' +
        'a saját nevében ad jogot egy gépnek. Egy bearer tokennel érkező hívó NEM adhat ' +
        'felhatalmazást — az épp az a kiterjesztés volna, amit ez a lépés megakadályoz',
    },
    {
      path: 'src/app/api/studio/oauth/token/route.ts',
      why:
        'a KÓD maga a belépő — rövid életű, egyszer használatos, aláírt, és PKCE-verifier ' +
        'nélkül használhatatlan. Itt születik az, amivel a hívó később alannyá válik',
    },
    {
      path: 'src/app/api/studio/oauth/ema-issuer/route.ts',
      why:
        'the express admin setup (studio-auto-connect D8): Claude\'s server calls it with no session; its gate is the ' +
        'setup token: signed, five minutes, for Claude\'s client only, used once (its jti goes into the approving ' +
        'admin\'s ledger before anything is written), and the approver\'s editors.manage is checked again on the fresh record',
    },
    {
      path: 'src/app/api/studio/oldal-allapot/route.ts',
      why:
        'a KONZOL kérdése (first-run-in-desktop D6a), nem szerkesztőé: a hívó nem alany, hanem egy aláírt ' +
        'boríték (Ed25519, a STUDIO_KONZOL_KULCSOK kulcsaival, ±5 perc, csak erre a bérlőre). Csak olvas: v1-re ' +
        'pontosan három értéket ad (allapot, elesitve, elsoKapcsolat), v2-re ezeket, a verziót és az AI-készültség ' +
        'pontszámát a bukott ellenőrzések kódjaival (kereshetoseg-uzem D3) — szöveg nélkül',
    },
    {
      path: 'src/app/api/studio/indexnow/route.ts',
      why:
        'az ÜZEMELTETŐ aláírt kérése (kereshetoseg-uzem D1), nem szerkesztőé: ugyanaz a konzol-boríték, zárt ' +
        'payloaddal (lap- és cikk-azonosítók, legfeljebb 50-50). Tartalmat nem ír; egyetlen hatása, hogy a bérlő ' +
        'saját, már nyilvános URL-jeit bejelenti az IndexNow-nak, a Studio saját szabályaival (élő oldal, nem demó)',
    },
    {
      path: 'src/app/api/studio/ui-lang/route.ts',
      why:
        'session only, no capability: any signed-in editor, a read-only one too, may set the language on their own ' +
        'record, and without a session it writes nothing (sign-in and invite pages); protected by the same-origin ' +
        'check (Sec-Fetch-Site, else Origin), the JSON content type and the per-editor throttle',
    },
  ];
  const kivetelUtak = new Set(KAPUZATLAN.map((k) => k.path));

  const rel = (r) => relative(ROOT, r).split(sep).join('/');
  const ungated = routes.filter((r) => !kod(r).includes('requireStudioGate'));
  const hianyzo = ungated.filter((r) => !kivetelUtak.has(rel(r)));

  if (hianyzo.length > 0) {
    error(`${hianyzo.length} Studio API route NEM hívja a requireStudioGate-et:`);
    for (const r of hianyzo) error(`  ${rel(r)}`);
    error('');
    error('A proxy matchere KIZÁRJA az `api`-t — ezek a route-ok semmilyen kapun nem mennek át.');
    error('Ha egy route SZÁNDÉKOSAN kapuzatlan, vedd fel a KAPUZATLAN listára INDOKKAL.');
    process.exit(1);
  }

  // ⚠ A LEJÁRT kivétel is hiba: ha egy kivételként felsorolt route közben mégis hívja a
  // kaput, a bejegyzés félrevezet — azt sugallja, hogy ott nincs védelem.
  const felesleges = KAPUZATLAN.filter((k) => !ungated.some((r) => rel(r) === k.path));
  if (felesleges.length > 0) {
    error(`${felesleges.length} KAPUZATLAN bejegyzés FELESLEGES — a route már hívja a kaput:`);
    for (const k of felesleges) error(`  ${k.path}`);
    error('Vedd ki a listáról, különben védtelennek látszik, ami védett.');
    process.exit(1);
  }

  const kapuzott = routes.length - ungated.length;
  info(`${kapuzott} Studio API route — mind hívja a requireStudioGate-et`);
  for (const k of KAPUZATLAN) {
    info(`kimondottan kapuzatlan: ${k.path} — ${k.why}`);
  }

  // ── 4. Minden Studio API route hívja-e a LÉTEZÉS kapuját? ─────────────────
  //
  // ⚠⚠ EZ MÁS KÉRDÉS, MINT A 3. ÁG, ÉS EZÉRT VAN KÜLÖN.
  //
  // A `requireStudioGate` azt kérdezi: VAN-E ALANY, és van-e joga. A `studioApiKapu` azt:
  // LÉTEZIK-E EGYÁLTALÁN a felület ezen a telepítésen. A kettő független, és a 3. ág
  // kivételei éppen ezt bizonyítják: a belépési és OAuth-route-ok jogosan nem kérnek
  // alanyt — de KIKAPCSOLT Studión ugyanúgy nem létezhetnek.
  //
  // ⚠ Mérve élőn 2026-09-24, egy telepített Studión, `STUDIO_ENABLED` nélkül:
  //     /api/studio/mcp/            500   (a leghangosabb, de nem a legsúlyosabb)
  //     /api/studio/belepes/        500
  //     /api/studio/belepes/valto/  307   ← MŰKÖDÖTT
  //     /api/studio/oauth/token/    400 unsupported_grant_type  ← PROTOKOLL SZINTEN VÁLASZOLT
  //     /api/studio/oauth/authorize/ invalid_request            ← PROTOKOLL SZINTEN VÁLASZOLT
  //
  // ⚠⚠ ENNEK AZ ÁGNAK NINCS KIVÉTEL-LISTÁJA, és ez tudatos. A 3. ág kivételei arra az
  // indokra épülnek, hogy „alany még nincs" — ez a hitelesítésre érvényes érv, a LÉTEZÉS
  // elrejtésére nem. Egy kikapcsolt Studiónak nincs olyan route-ja, aminek válaszolnia
  // kellene. Ha valaha mégis kellene egy kivétel, az a HÁZIREND megváltoztatása
  // (`gate.ts` fejléce), nem egy lista bővítése.
  const KAPU_NEV = 'studioApiKapu';
  const letezesKapuNelkul = routes.filter((r) => !kod(r).includes(KAPU_NEV));

  if (letezesKapuNelkul.length > 0) {
    error(`${letezesKapuNelkul.length} Studio API route NEM hívja a ${KAPU_NEV}-t:`);
    for (const r of letezesKapuNelkul) error(`  ${rel(r)}`);
    error('');
    error('Kikapcsolt Studión ezek a route-ok VÁLASZOLNAK, tehát elárulják, hogy léteznek.');
    error('A proxy NEM fedi le őket: a matchere kizárja az `api`-t, ÉS az isStudioPath sem');
    error('illeszkedik a `/api/studio/...` alakra (mérve). A route-nak magának kell hívnia,');
    error(`ELSŐ dolgaként: \`const zarva = ${KAPU_NEV}(); if (zarva !== null) return zarva;\``);
    process.exit(1);
  }

  info(`${routes.length} Studio API route — mind hívja a ${KAPU_NEV}-t (a LÉTEZÉS kapuja)`);

  // ⚠⚠ ÉS EXPORTÁLNIA KELL A KONTROLL IGE-KÉSZLETÉT IS — különben a Next ad 405-öt.
  //
  // Ha egy route csak `GET`-et exportál, a `POST` kérést a KERETRENDSZER utasítja el, a
  // kapu le sem fut. Kikapcsolt Studión ez elárulja, hogy az út létezik: a nem létező
  // `/api/nemletezik/` kontroll `GET=404 POST=404 DELETE=404`-et ad, a szivárgó route
  // viszont 405-öt. Mérve 2026-09-24, mind a négy nem-MCP route-on.
  //
  // ⚠ A `PUT`/`PATCH` SZÁNDÉKOSAN hiányzik a készletből: a kontroll is 405-öt ad rájuk,
  // tehát az egyezéshez épp az kell, hogy a keretrendszer intézze őket.
  const KONTROLL_IGEK = ['GET', 'POST', 'DELETE'];
  const igeHiany = [];
  for (const r of routes) {
    const k = kod(r);
    const hianyzo = KONTROLL_IGEK.filter(
      (ige) => !new RegExp(`export\\s+(?:async\\s+function|const)\\s+${ige}\\b`).test(k) &&
               !new RegExp(`\\bas\\s+${ige}\\b`).test(k),
    );
    if (hianyzo.length > 0) igeHiany.push({ path: rel(r), hianyzo });
  }
  if (igeHiany.length > 0) {
    error(`${igeHiany.length} Studio API route nem exportálja a kontroll ige-készletét:`);
    for (const h of igeHiany) error(`  ${h.path} — hiányzik: ${h.hianyzo.join(', ')}`);
    error('');
    error('Ezekre az igékre a Next ad 405-öt, a kapu LE SEM FUT, és kikapcsolt Studión a');
    error('405 elárulja, hogy az út létezik (a nem létező utak 404-et adnak rájuk).');
    error('Kösd a hiányzó igéket a `nemTamogatottMetodus(...)` kezelőre.');
    process.exit(1);
  }
  info(`mind a ${routes.length} route exportálja a kontroll ige-készletét (${KONTROLL_IGEK.join(', ')})`);

  // ⚠⚠ A NYILVÁNOS route NEM utalhat a Studióra — és ez NEM ugyanaz, mint a selftest.
  //
  // Az `ismeretlenUtValasz` alapértelmezett törzsét az `api-kapu.test.ts` méri, futásidőben.
  // Amit az a selftest NEM lát: a NYILVÁNOS `/api/[transport]` route egy `hint` paraméterrel
  // bármikor visszaírhatja a Studio útját abba a 404-be, ami kikapcsolt Studión is kimegy.
  //
  // ⚠ Élőn mérve 2026-09-24: `POST /api/nemletezik/` egy Studio NÉLKÜLI hoszton azt
  // válaszolta, hogy „A Studio MCP a `/api/studio/mcp/` úton felel". A szivárgás a
  // NYILVÁNOS route-on jött ki, nem a Studión — ezért ITT kell mérni.
  //
  // ⚠ Kommentet nem fogad el (`kod`): a szivárgás a KÓDBAN számít, a magyarázat nem.
  const NYILVANOS_ROUTE = join(ROOT, 'src', 'app', 'api', '[transport]', 'route.ts');
  let nyilvanosKod;
  try {
    nyilvanosKod = kod(NYILVANOS_ROUTE);
  } catch {
    error(`nem olvasható a nyilvános route: ${relative(ROOT, NYILVANOS_ROUTE)}`);
    error('Ha elköltözött, ezt az ágat kell átirányítani — némán kihagyni NEM szabad.');
    process.exit(1);
  }
  const szivargas = nyilvanosKod
    .split('\n')
    .filter((l) => /\/api\/studio|Studio MCP|STUDIO_SEGMENT/.test(l));
  if (szivargas.length > 0) {
    error('a NYILVÁNOS /api/[transport] route kódja megnevezi a Studiót:');
    for (const l of szivargas) error(`  ${l.trim()}`);
    error('Ez a route ismeretlen útra 404-et ad, KIKAPCSOLT Studión is — a törzse tehát');
    error('nem utalhat a Studio létezésére. A Studio-tipp a kapun TÚLI hívóé.');
    process.exit(1);
  }
  info('a nyilvános /api/[transport] route kódja nem nevezi meg a Studiót');
}
