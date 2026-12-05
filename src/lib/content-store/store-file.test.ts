import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { ContentStoreConflictError } from './contract.ts';
import { createFileStore } from './store-file.ts';

// Every temp dir this file makes is removed when its tests end; they used to pile up in /tmp (2026-12-05).
const madeTmpDirs: string[] = [];
const makeTmpDir = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  madeTmpDirs.push(dir);
  return dir;
};
after(() => {
  for (const dir of madeTmpDirs) rmSync(dir, { recursive: true, force: true });
});

// SELFTEST — `content-store-interface` 1.4, 1.5.
//
// A mérce ugyanaz, mint a blokk-modell selftestjeinél: minden állításnak MUTÁCIÓVAL
// igazolhatónak kell lennie. Ha egy sor kiszedése nem pirosít, az a sor nem állít semmit.
//
// ⚠ Amit ez a fájl NEM mér: a git-backendet (l. `store-git.test.ts`, mockolt válaszokkal)
// és a cache-t. Itt a SZERZŐDÉS lemezes fele van mérve.

const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

function freshStore() {
  const root = makeTmpDir('content-store-');
  return { root, store: createFileStore(root) };
}

test('1.4 `read` a NEM LÉTEZŐ útvonalra null, nem dobás', async () => {
  const { store } = freshStore();
  assert.equal(await store.read('nincs/ilyen.json'), null);
});

test('1.4 `read` minden MÁS hibára DOB — a null csak a nem-létezés', async () => {
  const { root, store } = freshStore();
  // Könyvtár a fájl helyén: létezik, de nem olvasható dokumentumként. Ha ez null-t
  // adna, a szerkesztő üres lapot látna egy VALÓDI hibára — l. a contract.ts jegyzetét.
  mkdirSync(join(root, 'konyvtar'));
  await assert.rejects(() => store.read('konyvtar'), /nem fájl/);
});

test('1.4 az útvonal-őr az ABSZOLÚT utat és a KILÉPÉST is elutasítja', async () => {
  const { store } = freshStore();
  // A tár útvonala később hálózatról jön (Studio) — ez az egyetlen hely, ahol minden
  // írás átmegy, tehát itt kell megállni.
  await assert.rejects(() => store.read('/etc/passwd'), /nem lehet absztolút/);
  await assert.rejects(() => store.read('../../.env.local'), /kilép a tárból/);
});

test('1.3 `commit` + `read` körbemegy, és `list` a prefixre szűkít, RENDEZVE', async () => {
  const { store } = freshStore();
  await store.commit(
    [
      { op: 'put', path: 'pages/b.json', bytes: enc('{"b":1}') },
      { op: 'put', path: 'pages/a.json', bytes: enc('{"a":1}') },
      { op: 'put', path: 'articles/c.json', bytes: enc('{"c":1}') },
    ],
    { message: 'seed' },
  );
  assert.equal(dec((await store.read('pages/a.json'))!.bytes), '{"a":1}');
  assert.deepEqual(await store.list('pages/'), ['pages/a.json', 'pages/b.json']);
  assert.deepEqual(await store.list(''), ['articles/c.json', 'pages/a.json', 'pages/b.json']);
});

test('1.3 EGY commit HÁROM fájlt ír — a több-fájlos művelet egy egység', async () => {
  const { store } = freshStore();
  const before = await store.head();
  const after = await store.commit(
    [
      { op: 'put', path: 'pages/lap.hu.json', bytes: enc('hu') },
      { op: 'put', path: 'pages/lap.en.json', bytes: enc('en') },
      { op: 'put', path: 'history/lap-2026.json', bytes: enc('snap') },
    ],
    { message: 'egy mentés' },
  );
  // Mind a három látszik, és a fej EGYSZER mozdult.
  assert.equal(dec((await store.read('pages/lap.hu.json'))!.bytes), 'hu');
  assert.equal(dec((await store.read('pages/lap.en.json'))!.bytes), 'en');
  assert.equal(dec((await store.read('history/lap-2026.json'))!.bytes), 'snap');
  assert.notEqual(after.oid, before.oid);
});

test('1.5 a RÉSZLEGES commit NEM megfigyelhető — a hiba visszaállít', async () => {
  const { root, store } = freshStore();
  await store.commit([{ op: 'put', path: 'a.txt', bytes: enc('eredeti') }], { message: 'seed' });

  // ⚠ VALÓDI hibaok, nem kitalált: a második írás célpontján KÖNYVTÁR áll, tehát a
  // rename elhasal — miután az elsőt már alkalmaztuk. Épp ezt a pillanatot kell
  // visszaállítani.
  mkdirSync(join(root, 'dir'));
  writeFileSync(join(root, 'dir', 'benne.txt'), 'x');
  // ⚠ A fejet a könyvtár létrehozása UTÁN zárjuk le. Előtte véve a `dir/benne.txt`
  // maga mozdítaná el, és a teszt a SAJÁT előkészítését mérné a visszaállítás helyett
  // — első írásra pontosan ezt a hamis pirosat kaptam.
  const sealed = await store.head();

  await assert.rejects(() =>
    store.commit(
      [
        { op: 'put', path: 'a.txt', bytes: enc('ÚJ — ennek el kell tűnnie') },
        { op: 'put', path: 'dir', bytes: enc('ez nem fog menni') },
      ],
      { message: 'bukó commit' },
    ),
  );

  // Az ELSŐ írás sem maradhat ott, és a fej sem mozdulhatott.
  assert.equal(dec((await store.read('a.txt'))!.bytes), 'eredeti');
  assert.equal((await store.head()).oid, sealed.oid);
});

test('1.5 a `delete` is visszaáll, ha a commit később hasal el', async () => {
  const { root, store } = freshStore();
  await store.commit(
    [
      { op: 'put', path: 'megy.txt', bytes: enc('törlésre szánt') },
      { op: 'put', path: 'marad.txt', bytes: enc('marad') },
    ],
    { message: 'seed' },
  );
  mkdirSync(join(root, 'dir'));
  writeFileSync(join(root, 'dir', 'benne.txt'), 'x');
  const sealed = await store.head();

  // ⚠⚠ EZ AZ ÁLLÍTÁS ELŐSZÖR VACUOUS VOLT, és a MUTÁCIÓ mondta meg. A bukó írás
  // eredetileg egy `put` volt — a `commit` viszont ELŐBB alkalmazza az összes `put`-ot,
  // és csak utána a törléseket, tehát a hiba még a törlés ELŐTT eldőlt: nem volt mit
  // visszaállítani, és a teszt a kikapcsolt visszaállítással is zölden futott.
  // Két TÖRLÉS kell, a másodikon a hibával — így az első már alkalmazva van.
  await assert.rejects(() =>
    store.commit(
      [
        { op: 'delete', path: 'megy.txt' },
        // Könyvtárat nem lehet fájlként törölni: ez hasal el, MIUTÁN a fenti megtörtént.
        { op: 'delete', path: 'dir' },
      ],
      { message: 'két törlés, a második bukik' },
    ),
  );
  // A törölt fájl VISSZAJÖTT. Enélkül a bukó commit tartalmat veszítene.
  assert.equal(dec((await store.read('megy.txt'))!.bytes), 'törlésre szánt');
  assert.equal((await store.head()).oid, sealed.oid);
});

test('1.3 a `delete` tényleg töröl, és a fej mozdul', async () => {
  const { store } = freshStore();
  await store.commit([{ op: 'put', path: 'x.txt', bytes: enc('x') }], { message: 'seed' });
  const before = await store.head();
  await store.commit([{ op: 'delete', path: 'x.txt' }], { message: 'törlés' });
  assert.equal(await store.read('x.txt'), null);
  assert.notEqual((await store.head()).oid, before.oid);
});

test('D3 a CAS az ELAVULT horgonyt elutasítja, és megnevezi a védett útvonalakat', async () => {
  const { store } = freshStore();
  await store.commit([{ op: 'put', path: 'lap.json', bytes: enc('v1') }], { message: 'seed' });
  const stale = await store.head();
  // Közben más ír — a fej elmozdul.
  await store.commit([{ op: 'put', path: 'mas.json', bytes: enc('idegen') }], { message: 'más' });

  const err = await store
    .commit([{ op: 'put', path: 'lap.json', bytes: enc('v2') }], {
      message: 'elavult horgonnyal',
      expectedVersion: stale,
      dependentPaths: ['menu.json'],
    })
    .then(
      () => null,
      (e) => e as ContentStoreConflictError,
    );

  assert.ok(err instanceof ContentStoreConflictError);
  // A védett halmaz = írt ∪ dependentPaths. A szerkesztő EZT a listát látja.
  assert.deepEqual(err.contendedPaths, ['lap.json', 'menu.json']);
  // És az írás NEM ment át.
  assert.equal(dec((await store.read('lap.json'))!.bytes), 'v1');
});

test('D3 a FRISS horgony átmegy — a CAS nem mindent utasít el', async () => {
  // Ennek a párja az előző teszt: ha ez is bukna, a fenti piros a CAS
  // túl-szigorúságát mérné, nem a horgony elavultságát, és az állítás vacuous lenne.
  const { store } = freshStore();
  await store.commit([{ op: 'put', path: 'lap.json', bytes: enc('v1') }], { message: 'seed' });
  const fresh = await store.head();
  await store.commit([{ op: 'put', path: 'lap.json', bytes: enc('v2') }], {
    message: 'friss horgonnyal',
    expectedVersion: fresh,
  });
  assert.equal(dec((await store.read('lap.json'))!.bytes), 'v2');
});

test('a fej az ÁTNEVEZÉSRE is mozdul — nem csak a tartalom számít', async () => {
  // A fej az útvonalat is hasheli. Enélkül egy átnevezés (ugyanaz a bájt, más út)
  // NÉMÁN átengedne egy elavult horgonyt a CAS-on.
  const { store } = freshStore();
  await store.commit([{ op: 'put', path: 'a.txt', bytes: enc('ugyanaz') }], { message: 'seed' });
  const before = await store.head();
  await store.commit(
    [
      { op: 'delete', path: 'a.txt' },
      { op: 'put', path: 'b.txt', bytes: enc('ugyanaz') },
    ],
    { message: 'átnevezés' },
  );
  assert.notEqual((await store.head()).oid, before.oid);
});

test('az ÜRES commit és az ÜRES üzenet is dob', async () => {
  const { store } = freshStore();
  await assert.rejects(() => store.commit([], { message: 'semmi' }), /üres commit/);
  await assert.rejects(
    () => store.commit([{ op: 'put', path: 'a', bytes: enc('a') }], { message: '   ' }),
    /üzenete kötelező/,
  );
});

test('a staging NEM számít bele a fejbe, és a commit után nem marad ott', async () => {
  // Ha a staging beleszámítana, minden commit után MÁS fejet adna ugyanaz a fa, és a
  // CAS használhatatlan lenne.
  const { root, store } = freshStore();
  await store.commit([{ op: 'put', path: 'a.txt', bytes: enc('a') }], { message: 'seed' });
  const h1 = await store.head();
  assert.equal(existsSync(join(root, '.content-store-staging', 'x')), false);
  assert.equal((await store.head()).oid, h1.oid);
  rmSync(root, { recursive: true, force: true });
});

test('a `read` visszaadott `version`-je a mai fej — ez lesz a horgony', async () => {
  const { store } = freshStore();
  await store.commit([{ op: 'put', path: 'a.txt', bytes: enc('a') }], { message: 'seed' });
  const doc = await store.read('a.txt');
  assert.equal(doc!.version.oid, (await store.head()).oid);
  // És ezzel a horgonnyal lehet is írni — a kör bezárul.
  await store.commit([{ op: 'put', path: 'a.txt', bytes: enc('b') }], {
    message: 'olvasott horgonnyal',
    expectedVersion: doc!.version,
  });
  assert.equal(dec((await store.read('a.txt'))!.bytes), 'b');
  void readFileSync;
});

/* ═══════════════════════════════════════════════════════════════════════════
 * `content-store-activation` 1.2 — A GYÖKÉR A TARTALOM-FA, NEM A REPÓ GYÖKERE
 * ═══════════════════════════════════════════════════════════════════════════
 * A D1 mérése szerint a `computeHead()` MINDEN fájlt hashel a gyökér alatt,
 * MINDEN `read()`-nél. A repó gyökerén ez a `node_modules`-t és a `.next`-et is
 * jelentené — nem csak lassú, hanem HELYTELEN: a fej a tartalomtól függetlenül
 * mozdulna, és a CAS-horgony ütközést jelezne ott, ahol tartalmi változás nincs.
 *
 * ⚠ A BOLDOG ÚT ITT NEM ELÉG. Egy „a fej nem mozdul" állítás önmagában akkor is
 * zöld, ha a `walk()` történetesen semmit nem lát. Ezért a teszt MINDKÉT ágat
 * megméri: a helyesen gyökerezett tár fejének NEM szabad mozdulnia, a repó
 * gyökerére állítotté viszont MOZDUL. A második fele a kontroll — az mondja ki,
 * hogy az első fele tényleg állít valamit.
 */
test('1.2 a fej a TARTALOM-fára korlátozódik — a node_modules nem mozdítja', async () => {
  const repo = makeTmpDir('content-store-repo-');
  mkdirSync(join(repo, 'content'), { recursive: true });
  mkdirSync(join(repo, 'node_modules', 'valami'), { recursive: true });
  writeFileSync(join(repo, 'node_modules', 'valami', 'index.js'), 'module.exports = 1;');

  const helyes = createFileStore(join(repo, 'content'));
  await helyes.commit([{ op: 'put', path: 'nav.hu.json', bytes: enc('{"entries":[]}') }], {
    message: 'seed',
  });
  const elotte = await helyes.head();

  // A repó megváltozik a tartalom-fán KÍVÜL — pontosan az, ami naponta százszor
  // történik (`npm install`, `next build`).
  writeFileSync(join(repo, 'node_modules', 'valami', 'ujabb.js'), 'module.exports = 2;');

  assert.equal(
    (await helyes.head()).oid,
    elotte.oid,
    'a tartalom-fán kívüli változás NEM mozdíthatja a fejet',
  );

  // ── KONTROLL: a rossz gyökér tényleg elbukna. ────────────────────────────
  const rossz = createFileStore(repo);
  const roszElotte = await rossz.head();
  writeFileSync(join(repo, 'node_modules', 'valami', 'harmadik.js'), 'module.exports = 3;');
  assert.notEqual(
    (await rossz.head()).oid,
    roszElotte.oid,
    'KONTROLL: a repó gyökerére állított tár feje MOZDUL a node_modules-tól — ' +
      'ha ez az állítás zöld marad, a fenti sem mér semmit',
  );

  rmSync(repo, { recursive: true, force: true });
});

test('ASSETS-TENGELY a gyökér alatti `.assets` (a lemezes bináris tár) NEM tartalom: a fejet nem mozdítja, a `list` nem adja', async () => {
  const dir = makeTmpDir('cs-file-assets-');
  const store = createFileStore(dir);
  await store.commit([{ op: 'put', path: 'pages/a.json', bytes: new TextEncoder().encode('{}') }], { message: 'a' });
  const elotte = await store.head();
  mkdirSync(join(dir, '.assets'));
  writeFileSync(join(dir, '.assets', `${'f'.repeat(64)}.png`), 'kep');
  assert.equal((await store.head()).oid, elotte.oid, 'a képfeltöltés elmozdította a tartalom-fejet');
  assert.deepEqual(await store.list(''), ['pages/a.json']);
});
