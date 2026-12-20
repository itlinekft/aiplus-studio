import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import type { CommitOptions, ContentDoc, ContentStore, ContentVersion, ContentWrite } from '../content-store/contract.ts';
import { PAGES_ARCHIVE_PREFIX, archiveDocumentKey, documentKey, draftDocumentKey } from '../blocks/document-key.ts';
import {
  DESTRUKTIV_FAJTAK,
  ajtoTervbol,
  celBol,
  destruktivMuvelet,
  figyelmeztetes,
  figyelmeztetesReszek,
  reszekSzovege,
} from './ajto-terv.ts';
import { elhelyezesSzoveg } from './elerhetoseg.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { NEXT_STEP_OFFERS_SETTING } from './settings-registry.ts';
import { planArchive } from '../pages/lifecycle.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { lathatovaTeszLapot, type MentesFuggosegek } from './lap-mentes.ts';
import { cikkMuvelet } from './cikk-eletciklus.ts';
import type { Subject } from './types.ts';
import { locales } from '../../tenant/nyelvek.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';

// ── Nyelv-követő állítások (hosted-tenants 1.6a) ────────────────────────────────────────
// A fixtúra a bérlő `locales`-én épül, az elvárt nyelv-lista a `locales`-ből jön (rendezve) —
// így ugyanezek az állítások egy csak-magyar bérlőn (D12) is futnak, kihagyás nélkül.
const NYELVEK: string[] = [...locales].sort();

/** ⚠ EMBER-eredetű alany: a művelet-kapu őt terv nélkül is átengedi — itt a KÉTFÁZIST mérjük,
 *  nem a gép-kaput (azt az `authz.test.ts` és a `lap-mentes.test.ts` méri). */
const ALANY: Subject = {
  origin: 'human',
  editor: {
    id: 'ember-1',
    kind: 'human',
    email: 'a@pelda.hu',
    displayName: 'Próba',
    role: 'admin',
    status: 'active',
    tokenVersion: 1,
    secrets: [],
  },
};

// SELFTEST — `studio-destructive-ops` 3.1–3.5.
//
// ⚠ A TÁRGY nem az, hogy a művelet lefut, hanem hogy az ELSŐ fázis NEM ír, és hogy az
// elavult terv ELUTASÍTÁSRA kerül. Egy kétfázisú út, aminek az első fázisa ír, pontosan
// annyit ér, mint az egyfázisú.

const enc = new TextEncoder();
const real = (base: string) => readFileSync(`tests/fixtures/tar/pages/${base}`, 'utf8');
const LAP = 'megoldasok/gyartoszoftver';

/** ⚠ GÉP-eredet ugyanazzal a megbízó szerkesztővel — a napló ezt kell hogy megkülönböztesse. */
const GEP: Subject = { ...ALANY, origin: 'machine' };

function tar(alany: Subject = ALANY) {
  const files = new Map<string, string>(
    NYELVEK.flatMap((l): [string, string][] => [
      [documentKey(LAP, l), real(`megoldasok__gyartoszoftver.${l}.json`)],
      [`nav.${l}.json`, readFileSync(`tests/fixtures/tar/nav.${l}.json`, 'utf8')],
    ]),
  );
  let head = 1;
  let commitek = 0;
  const store: ContentStore = {
    async read(path) {
      const raw = files.get(path);
      return raw === undefined ? null : ({ bytes: enc.encode(raw), version: { oid: `oid-${head}` } } as ContentDoc);
    },
    async list(prefix) {
      return [...files.keys()].filter((p) => p.startsWith(prefix)).sort();
    },
    async head(): Promise<ContentVersion> {
      return { oid: `oid-${head}` };
    },
    async commit(writes: readonly ContentWrite[], _o: CommitOptions) {
      commitek += 1;
      for (const w of writes) {
        if (w.op === 'delete') files.delete(w.path);
        else files.set(w.path, new TextDecoder().decode(w.bytes));
      }
      head += 1;
      return { oid: `oid-${head}` };
    },
  };
  const naplo = createMemoryAuditBackend();
  const f: MentesFuggosegek = { store, subject: alany, audit: { backend: naplo } };
  return { store, files, f, naplo, headNow: () => head, commitek: () => commitek };
}

test('3.3 az ELSŐ fázis tervet ad, és a tárat NEM írja — se dokumentum, se fej', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const elotteFej = t.headNow();
  const elotteFajlok = new Map(t.files);

  const v = await destruktivMuvelet(t.f, { fajta: 'archivalas', cel: { tipus: 'lap', ut: LAP } }, undefined);

  assert.equal(v.fazis, 'terv');
  assert.equal(t.commitek(), 0, 'az első fázis COMMITOLT');
  assert.equal(t.headNow(), elotteFej, 'az első fázis elmozdította a tár fejét');
  assert.deepEqual([...t.files.keys()].sort(), [...elotteFajlok.keys()].sort(), 'az első fázis írt');
});

test('3.2 a terv HORDOZZA a szerver figyelmeztetését, a nyelvekkel és a hatókörrel', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const v = await destruktivMuvelet(t.f, { fajta: 'archivalas', cel: { tipus: 'lap', ut: LAP } }, undefined);
  assert.equal(v.fazis, 'terv');
  if (v.fazis !== 'terv') return;

  assert.match(v.terv.figyelmeztetes, /ARCHIVÁLÁSRA kerül/);
  // A nyelv-lista a figyelmeztetésben a bérlő sorrendjében (`hu, en`), szó szerint — nem elég
  // egy `hu` betűpár valahol a szövegben.
  assert.ok(v.terv.figyelmeztetes.includes(locales.join(', ')), `a figyelmeztetés nem sorolja a nyelveket: ${v.terv.figyelmeztetes}`);
  assert.match(v.terv.figyelmeztetes, /404/, 'a figyelmeztetés nem mondja meg, mi lesz az úttal');
  assert.match(v.terv.figyelmeztetes, /visszaállíthatók/, 'a visszafordíthatóság nincs kimondva');
  assert.ok(v.terv.tervAzonosito.length > 0);
  assert.deepEqual([...v.terv.nyelvek].sort(), NYELVEK);
});

test('3.3 a MÁSODIK fázis a kapott azonosítóval alkalmaz', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const elso = await destruktivMuvelet(t.f, { fajta: 'archivalas', cel: { tipus: 'lap', ut: LAP } }, undefined);
  assert.equal(elso.fazis, 'terv');
  if (elso.fazis !== 'terv') return;

  const masodik = await destruktivMuvelet(t.f, { fajta: 'archivalas', cel: { tipus: 'lap', ut: LAP } }, elso.terv.tervAzonosito);

  assert.equal(masodik.fazis, 'alkalmazva');
  assert.equal(t.commitek(), 1, 'nem pontosan egy commit');
  assert.equal(t.files.has(documentKey(LAP, 'hu')), false, 'a lap a pages/ alatt maradt');
  assert.ok(t.files.has(archiveDocumentKey(LAP, 'hu')), 'a lap nem került az archívumba');
});

test('3.4 az ELAVULT terv elutasítva — a tár változatlan, és jön az ÚJ terv', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const elso = await destruktivMuvelet(t.f, { fajta: 'archivalas', cel: { tipus: 'lap', ut: LAP } }, undefined);
  assert.equal(elso.fazis, 'terv');
  if (elso.fazis !== 'terv') return;

  // Közben MÁS írta UGYANEZT a lapot.
  t.files.set(documentKey(LAP, 'hu'), JSON.stringify({ ...JSON.parse(t.files.get(documentKey(LAP, 'hu'))!), updatedBy: 'valaki-mas' }));

  const masodik = await destruktivMuvelet(t.f, { fajta: 'archivalas', cel: { tipus: 'lap', ut: LAP } }, elso.terv.tervAzonosito);

  assert.equal(masodik.fazis, 'elavult', 'az ELAVULT tervet alkalmazta');
  assert.equal(t.commitek(), 0, 'elavult tervre ÍRT');
  assert.ok(t.files.has(documentKey(LAP, 'hu')), 'a lap eltűnt egy elutasított művelettől');
  if (masodik.fazis === 'elavult') assert.ok(masodik.ujTerv.tervAzonosito !== elso.terv.tervAzonosito);
});

test('3.4 IDEGEN dokumentum írása NEM avítja el a tervet', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const elso = await destruktivMuvelet(t.f, { fajta: 'archivalas', cel: { tipus: 'lap', ut: LAP } }, undefined);
  assert.equal(elso.fazis, 'terv');
  if (elso.fazis !== 'terv') return;

  // Egy MÁSIK lap születik — a tár feje mozdul, de az érintett dokumentumok nem.
  t.files.set(documentKey('megoldasok/masik', 'hu'), JSON.stringify({ path: 'megoldasok/masik', template: 'l2-solution', allow: [], blocks: [] }));

  const masodik = await destruktivMuvelet(t.f, { fajta: 'archivalas', cel: { tipus: 'lap', ut: LAP } }, elso.terv.tervAzonosito);
  assert.equal(masodik.fazis, 'alkalmazva', 'egy IDEGEN lap írása elavította a tervet — livelock');
});

test('3.2 a láthatóvá tétel figyelmeztetése a KERESŐT és a visszautat is kimondja', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const v = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'lap', ut: LAP } }, undefined);
  assert.equal(v.fazis, 'terv');
  if (v.fazis !== 'terv') return;
  assert.match(v.terv.figyelmeztetes, /LÁTHATÓVÁ/);
  assert.match(v.terv.figyelmeztetes, /kereső/);
  assert.match(v.terv.figyelmeztetes, /Elrejtés/);
});

test('3.2 the hide warning says no redirect is made by itself, and names the frame redirect as the way out (page-redirects)', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const v = await destruktivMuvelet(t.f, { fajta: 'visszavonas', cel: { tipus: 'lap', ut: LAP } }, undefined);
  assert.equal(v.fazis, 'terv');
  if (v.fazis !== 'terv') return;
  assert.match(v.terv.figyelmeztetes, /ELREJTÉSRE/); // a gomb neve Elrejtés… (507f490)
  assert.match(v.terv.figyelmeztetes, /átirányítás magától nem lesz/);
  assert.match(v.terv.figyelmeztetes, /átirányítások listájára/);
});

test('3.2 a MENÜPONT a figyelmeztetésben szerepel, ha a lapra mutat', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const lapTerv = await planArchive(t.store, LAP);
  const szoveg = figyelmeztetes({ fajta: 'archivalas', cel: { tipus: 'lap', ut: LAP } }, lapTerv);
  if (lapTerv.menuEntries.length > 0) {
    assert.match(szoveg, /menüpont mutat/, 'a menüpontok nincsenek a figyelmeztetésben');
    for (const m of lapTerv.menuEntries) assert.ok(szoveg.includes(m), `hiányzó menüpont: ${m}`);
  } else {
    assert.doesNotMatch(szoveg, /menüpont mutat/, 'menüpont nélkül is menüpontot emleget');
  }
});

test('⚠ az archív előtag a tervben is látszik — a hívó tudja, hová kerül', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const v = await destruktivMuvelet(t.f, { fajta: 'archivalas', cel: { tipus: 'lap', ut: LAP } }, undefined);
  if (v.fazis !== 'terv') return assert.fail('nem terv');
  assert.ok(v.terv.erintettUtak.every((u) => !u.startsWith(PAGES_ARCHIVE_PREFIX)),
    'az érintett utak közt archív kulcs van — a terv a FORRÁS dokumentumokat nevezi meg');
});

// ── 4.5 A NAPLÓ: gép-eredet ÉS terv-azonosító, EGY soron ────────────────────────────────
//
// ⚠ A két mező külön semmit nem mond. Az `origin: 'machine'` önmagában annyi, hogy „nem
// ember írta"; a terv-azonosító önmagában annyi, hogy „volt terv". Amit utólag KÉRDEZNI
// szokás, az a kettő EGYÜTT: ez a gép-írás MIRE hivatkozva történt. Ezért egy soron mérjük.

test('4.5 a kétfázisú GÉP-művelet naplósora `machine` eredetet ÉS a terv-azonosítót viszi', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar(GEP);
  const terv = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'lap', ut: LAP } }, undefined);
  if (terv.fazis !== 'terv') return assert.fail(`nem terv: ${terv.fazis}`);
  const id = terv.terv.tervAzonosito;

  const alk = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'lap', ut: LAP } }, id);
  assert.equal(alk.fazis, 'alkalmazva', `a második fázis nem alkalmazott: ${JSON.stringify(alk)}`);

  const sorok = await t.naplo.list({ resource: LAP });
  assert.ok(sorok.length > 0, 'a művelet NAPLÓZATLAN maradt');
  for (const sor of sorok) {
    assert.equal(sor.origin, 'machine', 'a naplósor nem gép-eredetet rögzít');
    assert.equal(sor.tervAzonosito, id, `a naplósor terv-azonosítója nem a megerősítetté: ${sor.tervAzonosito}`);
  }
});

// ── A VISSZAVONT GOMBNEVEK — `studio-ui`, tulajdonosi átnevezés (`507f490`) ────────────────
//
// ⚠⚠ MIÉRT KAPU, ÉS MIÉRT ITT. A `muvelet-sav.test.ts` már tiltja a régi feliratokat — de CSAK a
// `muvelet-sav.tsx` forrásában. A figyelmeztető szövegek viszont a SZERVEREN készülnek (D3), és
// mérve 2026-09-27 pontosan itt maradtak régiek: a „láthatóvá tétel" és a „Visszavonás" olyan
// gombra küldte a szerkesztőt, ami már nem létezik — épp egy destruktív művelet előtt.
//
// A kapu MIND A NÉGY fajta szövegét végigméri, nem egy kiválasztottat: egy művelet szövege
// külön-külön avul el, és amelyikre nem mérünk, az marad a régi.
// ── studio-door-1-7 — VISSZAÁLLÍTÁS és EGYESÍTETT TERV ─────────────────────

/** Kétfázisú futtatás: terv, majd a kapott azonosítóval alkalmazás. */
async function ketLepes(f: MentesFuggosegek, muvelet: Parameters<typeof destruktivMuvelet>[1]) {
  const elso = await destruktivMuvelet(f, muvelet, undefined);
  assert.equal(elso.fazis, 'terv', `a(z) ${muvelet.fajta} első fázisa nem terv: ${JSON.stringify(elso)}`);
  if (elso.fazis !== 'terv') throw new Error('nem terv');
  return { terv: elso.terv, eredmeny: await destruktivMuvelet(f, muvelet, elso.terv.tervAzonosito) };
}

test('RESTORE 1.4 a visszaállítás terve NEM ír; az alkalmazás rejtetten hozza vissza, egy commitban', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  await ketLepes(t.f, { fajta: 'archivalas', cel: { tipus: 'lap', ut: LAP } });
  const commitElotte = t.commitek();
  const fajlokElotte = new Map(t.files);

  const elso = await destruktivMuvelet(t.f, { fajta: 'visszaallitas', cel: { tipus: 'lap', ut: LAP } }, undefined);
  assert.equal(elso.fazis, 'terv');
  assert.deepEqual(new Map(t.files), fajlokElotte, 'a visszaállítás TERVE írt a tárba');
  if (elso.fazis !== 'terv') return;
  assert.match(elso.terv.figyelmeztetes, /REJTETTEN/, 'a figyelmeztetés nem mondja ki, hogy a lap rejtett marad');

  const masodik = await destruktivMuvelet(t.f, { fajta: 'visszaallitas', cel: { tipus: 'lap', ut: LAP } }, elso.terv.tervAzonosito);
  assert.equal(masodik.fazis, 'alkalmazva', JSON.stringify(masodik));
  assert.equal(t.commitek(), commitElotte + 1, 'nem pontosan egy commit');
  for (const l of NYELVEK) {
    const vissza = JSON.parse(t.files.get(documentKey(LAP, l)) ?? 'null');
    assert.ok(vissza !== null, `a(z) ${l} dokumentum nem jött vissza`);
    assert.equal(vissza.publishAt, null, `a visszaállított ${l} lap AZONNAL LÁTHATÓ lett`);
    assert.equal(t.files.has(archiveDocumentKey(LAP, l)), false, 'az archív példány bent maradt');
  }
});

test('RESTORE 1.4 nem archivált útra NEVESÍTETT hiba (`ervenytelen_ut`), nem kivétel — és nincs írás', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const v = await destruktivMuvelet(t.f, { fajta: 'visszaallitas', cel: { tipus: 'lap', ut: 'megoldasok/nincs-ilyen' } }, undefined);
  assert.equal(v.fazis, 'hiba');
  assert.equal(v.fazis === 'hiba' && !v.valasz.ok && v.valasz.hiba, 'ervenytelen_ut', JSON.stringify(v));
  assert.equal(t.commitek(), 0);
});

test('PUBLIVE 3.4 egy terv, egy commit: a draft szövege ÉLŐ és LÁTHATÓ, draft nem marad', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  // Rejtett lap, a bérlő minden nyelvén draftal — a draft szövege más, és van SEO-ja.
  for (const l of NYELVEK) {
    const pub = JSON.parse(t.files.get(documentKey(LAP, l))!);
    t.files.set(documentKey(LAP, l), JSON.stringify({ ...pub, publishAt: null }));
    t.files.set(
      draftDocumentKey(LAP, l),
      JSON.stringify({ ...pub, publishAt: null, header: { ...pub.header, title: `DRAFT-CÍM ${l}` } }),
    );
  }
  const { terv, eredmeny } = await ketLepes(t.f, { fajta: 'kozzetetel-elesites', cel: { tipus: 'lap', ut: LAP } });
  assert.match(terv.figyelmeztetes, /LÁTHATÓVÁ/);
  assert.match(terv.figyelmeztetes, /PISZKOZATA/);
  assert.equal(eredmeny.fazis, 'alkalmazva', JSON.stringify(eredmeny));
  assert.equal(t.commitek(), 1, 'nem EGY commit — a köztes állapot látszana');
  for (const l of NYELVEK) {
    const uj = JSON.parse(t.files.get(documentKey(LAP, l))!);
    assert.equal(uj.header.title, `DRAFT-CÍM ${l}`, `a(z) ${l} nem a draft szövegét kapta`);
    assert.equal('publishAt' in uj, false, `a(z) ${l} lap NEM látható (publishAt: ${uj.publishAt})`);
    assert.equal(t.files.has(draftDocumentKey(LAP, l)), false, `a(z) ${l} draft megmaradt`);
  }
});

test('PUBLIVE 3.4 draft nélkül NEVESÍTETT hiba, ami a `lathatova()`-t nevezi meg — és nincs írás', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const { eredmeny } = await ketLepes(t.f, { fajta: 'kozzetetel-elesites', cel: { tipus: 'lap', ut: LAP } });
  assert.equal(eredmeny.fazis, 'hiba');
  if (eredmeny.fazis !== 'hiba' || eredmeny.valasz.ok) return;
  assert.equal(eredmeny.valasz.hiba, 'nincs_draft');
  assert.match(eredmeny.valasz.uzenet, /lathatova\(\)/);
  assert.equal(t.commitek(), 0);
});

test('PUBLIVE 3.4 a SEO-kapu a DRAFTON mér: SEO nélküli draft elutasítva, nyelvvel', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  // 1.6a: a nyelv a bérlő UTOLSÓ nyelve — kétnyelvűn `en` (mint eddig), csak-magyaron `hu`.
  const NY = locales[locales.length - 1];
  const pub = JSON.parse(t.files.get(documentKey(LAP, NY))!);
  const { seo: _nincs, ...seoNelkul } = pub;
  t.files.set(draftDocumentKey(LAP, NY), JSON.stringify({ ...seoNelkul, publishAt: null }));
  const { eredmeny } = await ketLepes(t.f, { fajta: 'kozzetetel-elesites', cel: { tipus: 'lap', ut: LAP } });
  assert.equal(eredmeny.fazis, 'hiba', JSON.stringify(eredmeny));
  if (eredmeny.fazis !== 'hiba' || eredmeny.valasz.ok) return;
  assert.match(eredmeny.valasz.uzenet, new RegExp(`lap \\(${NY}\\) SEO-mezői hiányoznak`));
  assert.equal(t.commitek(), 0, 'SEO nélkül is írt');
});

test('⚠ EGYETLEN figyelmeztetés sem használ VISSZAVONT gombnevet', () => {
  // ⚠ KÖZVETLENÜL a `figyelmeztetes()`-t mérjük, nem a terv-fázison át: a `kozzetetel` ága
  // draftot kíván a tárban, és egy fixtúra-draft felállítása itt csak zaj — a szöveg EGY
  // forrásból jön (D3), és a terv-válasz szó szerint ezt viszi.
  const VISSZAVONT = ['Közzététel', 'Láthatóvá tétel', 'láthatóvá tétel', 'Visszavonás', 'nem közzétett'];
  for (const fajta of DESTRUKTIV_FAJTAK) {
    const szoveg = figyelmeztetes({ fajta, cel: { tipus: 'lap', ut: LAP } }, { locales: ['hu', 'en'], menuEntries: ['Megoldások'] });
    assert.ok(szoveg.length > 40, `a(z) ${fajta} figyelmeztetése gyanúsan rövid — nem mérnénk semmit`);
    for (const regi of VISSZAVONT) {
      assert.ok(
        !szoveg.includes(regi),
        `a(z) ${fajta} figyelmeztetése a VISSZAVONT „${regi}" feliratot használja — ` +
          'a mai nevek: Publikálás… · Élesítés · Elrejtés… · Archiválás…',
      );
    }
  }
});

// ── article-lifecycle 3.1: a TÍPUSOS célpont — ugyanaz a gépezet, a cikk terv-építőjével ──
const CIKK = 'proba-cikk';
const cikkJson = (publishAt: string | null, title = 'Próba cikk') =>
  JSON.stringify({ slug: CIKK, title, summary: 'Egy mondat.', body: 'Szöveg.\n', publishAt, updatedAt: null });

test('CÉL: az `articles/<szlug>` út (a `.html`-lel is) CIKK, minden más LAP', () => {
  assert.deepEqual(celBol('articles/x'), { tipus: 'cikk', ut: 'x' });
  assert.deepEqual(celBol('/articles/x.html'), { tipus: 'cikk', ut: 'x' });
  assert.deepEqual(celBol('/megoldasok/gyartoszoftver/'), { tipus: 'lap', ut: 'megoldasok/gyartoszoftver' });
});

test('CIKK 3.1 az Élesítés terve NEM ír és a cikket nevezi meg; azonosítóval a `publishAt` DÁTUM lesz', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  t.files.set(`articles/${CIKK}.json`, cikkJson(null));
  const fajlokElotte = new Map(t.files);
  const elso = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'cikk', ut: CIKK } }, undefined);
  assert.equal(elso.fazis, 'terv', JSON.stringify(elso));
  assert.deepEqual(new Map(t.files), fajlokElotte, 'a cikk TERVE írt a tárba');
  if (elso.fazis !== 'terv') return;
  assert.match(elso.terv.figyelmeztetes, /\/articles\/proba-cikk\.html cikk/);
  // ⚠ A CIKK szövege, nem a lapé átcímkézve: a megjelenési dátumot kimondja, nyelveket és menüt nem sorol.
  assert.match(elso.terv.figyelmeztetes, /megjelenési dátuma a MOSTANI időpont/);
  assert.doesNotMatch(elso.terv.figyelmeztetes, /nyelven/);
  assert.deepEqual(elso.terv.erintettUtak, [`articles/${CIKK}.json`]);

  const masodik = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'cikk', ut: CIKK } }, elso.terv.tervAzonosito);
  assert.equal(masodik.fazis, 'alkalmazva', JSON.stringify(masodik));
  const elo = JSON.parse(t.files.get(`articles/${CIKK}.json`)!);
  assert.ok(typeof elo.publishAt === 'string' && !Number.isNaN(Date.parse(elo.publishAt)), 'a publishAt nem dátum');
  assert.equal(t.naplo.entries.at(-1)?.action, 'cikk.lathatova');
});

test('CIKK 3.1 a kapu (üres összefoglaló) és a nem létező cikk NEVESÍTETT hiba, nincs írás', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  t.files.set(`articles/${CIKK}.json`, JSON.stringify({ ...JSON.parse(cikkJson(null)), summary: '' }));
  const v = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'cikk', ut: CIKK } }, undefined);
  assert.equal(v.fazis === 'hiba' && !v.valasz.ok && v.valasz.hiba, 'ervenytelen_ut', JSON.stringify(v));
  const n = await destruktivMuvelet(t.f, { fajta: 'archivalas', cel: { tipus: 'cikk', ut: 'nincs' } }, undefined);
  assert.equal(n.fazis === 'hiba' && !n.valasz.ok && n.valasz.hiba, 'ervenytelen_ut', JSON.stringify(n));
  assert.equal(t.commitek(), 0);
});

// ── reachability-notice 2.1–2.3: az élesítő terv megmondja, ha semmi nem hivatkozik a célra ──
const UJ = 'proba/uj-lap';
/** Egy tár-lap, amit se a nav, se a lap-tábla, se élő lap nem ismer — a valódi lap szövegével. */
/** `publish-menu-placement`: a kampány-kivétel — a hivatkozás nélküli lap EZZEL élesíthető. */
const KIVETEL = { indok: 'kampany', ki: 'proba', mikor: '2026-10-04T12:00:00.000Z' } as const;

function ujLap(t: ReturnType<typeof tar>, kulcs: (ut: string, l: string) => string = documentKey, kivetel = false) {
  for (const l of NYELVEK) {
    const d = JSON.parse(real(`megoldasok__gyartoszoftver.${l}.json`));
    t.files.set(kulcs(UJ, l), JSON.stringify({ ...d, path: UJ, publishAt: null, ...(kivetel ? { menuKivetel: KIVETEL } : {}) }));
  }
}

test('REACH-ÜRES az élesítés terve kimondja, ha semmi nem hivatkozik a lapra', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  ujLap(t);
  const v = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'lap', ut: UJ } }, undefined);
  assert.equal(v.fazis, 'terv', JSON.stringify(v));
  if (v.fazis !== 'terv') return;
  assert.deepEqual(v.terv.elerhetoseg?.forrasok, []);
  assert.match(v.terv.figyelmeztetes, /ELÉRHETŐSÉG/);
  assert.match(v.terv.figyelmeztetes, /Menü paneljén/);
});

test('REACH-FORRÁS a menüben és a lap-táblában álló lap élesítése NEM figyelmeztet', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const v = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'lap', ut: LAP } }, undefined);
  assert.equal(v.fazis, 'terv');
  if (v.fazis !== 'terv') return;
  assert.ok((v.terv.elerhetoseg?.forrasok.length ?? 0) > 0, 'a bekötött lapnak nincs forrása');
  assert.doesNotMatch(v.terv.figyelmeztetes, /ELÉRHETŐSÉG/);
});

test('REACH-CSAK-ÉLESÍTŐ a nem élesítő művelet tervén az elérhetőség null, és nincs figyelmeztetés', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  ujLap(t);
  const v = await destruktivMuvelet(t.f, { fajta: 'archivalas', cel: { tipus: 'lap', ut: UJ } }, undefined);
  assert.equal(v.fazis, 'terv');
  if (v.fazis !== 'terv') return;
  assert.equal(v.terv.elerhetoseg, null);
  assert.doesNotMatch(v.terv.figyelmeztetes, /ELÉRHETŐSÉG/);
});

// ⚠ `publish-menu-placement` (2026-10-04) FELÜLÍRTA a „soha nem blokkol" szabályt LAPRA: a régi
// REACH-NEM-BLOKKOL helyén ez áll. Cikkre a tájékoztatás marad (REACH-GOMB-CIKK).
test('MENÜ-KAPU-AJTÓ elhelyezetlen lap az igen után sem élesedik; kivétellel igen', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  ujLap(t);
  const elso = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'lap', ut: UJ } }, undefined);
  assert.equal(elso.fazis, 'terv');
  if (elso.fazis !== 'terv') return;
  const masodik = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'lap', ut: UJ } }, elso.terv.tervAzonosito);
  assert.equal(masodik.fazis === 'hiba' && !masodik.valasz.ok && masodik.valasz.hiba, 'menu_hely_kell', `MENÜ-KAPU-ÁTENGED ${JSON.stringify(masodik)}`);
  assert.equal(JSON.parse(t.files.get(documentKey(UJ, 'hu'))!).publishAt, null, 'MENÜ-KAPU-ÍRT: a bukott élesítés írt');

  const k = tar();
  ujLap(k, documentKey, true);
  const terv = await destruktivMuvelet(k.f, { fajta: 'lathatova', cel: { tipus: 'lap', ut: UJ } }, undefined);
  assert.equal(terv.fazis, 'terv');
  if (terv.fazis !== 'terv') return;
  const alk = await destruktivMuvelet(k.f, { fajta: 'lathatova', cel: { tipus: 'lap', ut: UJ } }, terv.terv.tervAzonosito);
  assert.equal(alk.fazis, 'alkalmazva', JSON.stringify(alk));
  assert.equal(JSON.parse(k.files.get(documentKey(UJ, 'hu'))!).publishAt, undefined, 'a kivételes lap nem élesedett');
});

test('REACH-EGYESÍTETT a Publikálás + Élesítés terve is figyelmeztet', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  ujLap(t);
  ujLap(t, draftDocumentKey);
  const v = await destruktivMuvelet(t.f, { fajta: 'kozzetetel-elesites', cel: { tipus: 'lap', ut: UJ } }, undefined);
  assert.equal(v.fazis, 'terv', JSON.stringify(v));
  if (v.fazis !== 'terv') return;
  assert.deepEqual(v.terv.elerhetoseg?.forrasok, []);
  assert.match(v.terv.figyelmeztetes, /ELÉRHETŐSÉG/);
});

test('REACH-CIKK a cikk élesítése a gyűjtőlapot javasolja, ami MÁSIK cikkre hivatkozik', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  t.files.set(`articles/${CIKK}.json`, cikkJson(null));
  t.files.set('pages/tudastar.hu.json', JSON.stringify({ path: 'tudastar', blocks: [{ props: { items: [{ href: '/articles/regi.html' }] } }] }));
  const v = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'cikk', ut: CIKK } }, undefined);
  assert.equal(v.fazis, 'terv', JSON.stringify(v));
  if (v.fazis !== 'terv') return;
  assert.deepEqual(v.terv.elerhetoseg?.javaslat, ['/tudastar']);
  assert.match(v.terv.figyelmeztetes, /innen érhető el: \/tudastar/);
});

test('REACH-LEKÉPEZÉS az ajtó-terv VÁLTOZATLANUL viszi az elérhetőséget', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  ujLap(t);
  const v = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'lap', ut: UJ } }, undefined);
  assert.equal(v.fazis, 'terv');
  if (v.fazis !== 'terv') return;
  const ajto = ajtoTervbol(v.terv);
  assert.deepEqual(ajto.elerhetoseg, v.terv.elerhetoseg);
  assert.equal(ajto.figyelmeztetes, v.terv.figyelmeztetes);
});

// ── reachability-notice 3.1: az emberi Élesítés gomb tervet nem mutat — a sikerüzenet szól ──
test('REACH-GOMB a lap Élesítés gombjának sikerüzenete kimondja, ha semmi nem hivatkozik rá', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  ujLap(t, documentKey, true);
  const v = await lathatovaTeszLapot(t.f, { page: UJ });
  assert.ok(v.ok, JSON.stringify(v));
  assert.match(v.uzenet ?? '', /^Élesítve/);
  assert.match(v.uzenet ?? '', /ELÉRHETŐSÉG/);
});

test('REACH-GOMB-CIKK a cikk Élesítés gombjának sikerüzenete is kimondja', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  t.files.set(`articles/${CIKK}.json`, cikkJson(null));
  const v = await cikkMuvelet(t.f, { fajta: 'lathatova', slug: CIKK });
  assert.ok(v.ok, JSON.stringify(v));
  assert.match(v.uzenet ?? '', /ELÉRHETŐSÉG/);
});

test('REACH-TŰRŐ ha az elérhetőség számítása elbukik, az élesítés SIKERES, csak a figyelmeztetés marad el', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  ujLap(t, documentKey, true);
  // ⚠ CSAK az elérhetőség olvasása bukik (a lapok listája) — a törött nav nem jó próba: azt a
  // `planPublish` maga is olvassa, és elutasít, mielőtt ez a kód lefutna.
  const eredeti = t.store.list.bind(t.store);
  t.store.list = async (prefix: string) => {
    if (prefix === 'pages/') throw new Error('lista-hiba');
    return eredeti(prefix);
  };
  const v = await lathatovaTeszLapot(t.f, { page: UJ });
  assert.ok(v.ok, JSON.stringify(v));
  assert.doesNotMatch(v.uzenet ?? '', /ELÉRHETŐSÉG/);
  assert.equal(JSON.parse(t.files.get(documentKey(UJ, 'hu'))!).publishAt, undefined);
});

// ── publish-menu-placement 3.4: a terv KÖTELEZŐ elhelyezési lépése (Cowork) ──
test('ELHELYEZÉS-TERV elhelyezetlen lap élesítő terve kötelező lépést ad (szülők + kivétel); a menüs lapé null', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  ujLap(t);
  const v = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'lap', ut: UJ } }, undefined);
  assert.equal(v.fazis, 'terv');
  if (v.fazis !== 'terv') return;
  assert.equal(v.terv.elhelyezes?.kotelezo, true, `ELHELYEZÉS-HIÁNYZIK ${JSON.stringify(v.terv.elhelyezes)}`);
  assert.equal(v.terv.elhelyezes?.kivetel, 'kampany');
  const szulok = v.terv.elhelyezes?.szulok ?? [];
  assert.ok(szulok.some((s) => s.href === '/megoldasok'), 'ELHELYEZÉS-SZÜLŐ-HIÁNY: a Megoldások nem választható szülő');
  assert.equal(szulok.at(-1)?.label, 'Fő menüsor', 'a legfelső szint nem választható');
  assert.match(v.terv.figyelmeztetes, /MENÜ-HELY KELL/, 'ELHELYEZÉS-NÉMA: a figyelmeztetés nem mondja ki');
  assert.deepEqual(ajtoTervbol(v.terv).elhelyezes, v.terv.elhelyezes, 'az ajtó-terv nem viszi át');

  const m = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'lap', ut: LAP } }, undefined);
  assert.equal(m.fazis === 'terv' && m.terv.elhelyezes, null, 'ELHELYEZÉS-HAMIS: a menüs lap kötelező lépést kapott');
  const a = await destruktivMuvelet(t.f, { fajta: 'archivalas', cel: { tipus: 'lap', ut: UJ } }, undefined);
  assert.equal(a.fazis === 'terv' && a.terv.elhelyezes, null, 'a nem élesítő művelet elhelyezést kapott');
});

test('ELHELYEZÉS-KIVÉTEL-AJTÓ a menuKivetel kétfázisú: terv nem ír, alkalmazás után az élesítő terv már szabad', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  ujLap(t);
  const terv = await destruktivMuvelet(t.f, { fajta: 'menu-kivetel', cel: { tipus: 'lap', ut: UJ } }, undefined);
  assert.equal(terv.fazis, 'terv', JSON.stringify(terv));
  if (terv.fazis !== 'terv') return;
  for (const l of NYELVEK) assert.equal(JSON.parse(t.files.get(documentKey(UJ, l))!).menuKivetel, undefined, 'a terv írt');
  assert.deepEqual([...terv.terv.erintettUtak].sort(), NYELVEK.map((l) => documentKey(UJ, l)).sort());
  const alk = await destruktivMuvelet(t.f, { fajta: 'menu-kivetel', cel: { tipus: 'lap', ut: UJ } }, terv.terv.tervAzonosito);
  assert.equal(alk.fazis, 'alkalmazva', JSON.stringify(alk));
  for (const l of NYELVEK) assert.equal(JSON.parse(t.files.get(documentKey(UJ, l))!).menuKivetel?.indok, 'kampany', `a(z) ${l} nem kapta meg a kivételt`);
  const uj = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'lap', ut: UJ } }, undefined);
  assert.equal(uj.fazis === 'terv' && uj.terv.elhelyezes, null, 'a kivétel után is kötelező lépés maradt');
});

// ── studio-i18n-en D3: one composition, two languages ─────────────────────────────────────────────────────────
//
// The agent's `figyelmeztetes` is composed in the AI-surface language; the pane's archive and restore dialog resolves
// the same `figyelmeztetesReszek` in the UI language. "The same sentence" is now: the string equals the parts resolved
// in the AI language and joined as the plan joins them, plus the agent-only placement postscript.
test('SAME-SENTENCE the agent string is the parts resolved with aiLang and joined, plus the placement postscript', { skip: TEST_STORE_SKIP }, async () => {
  for (const aiLang of ['hu', 'en'] as const) {
    const t = tar();
    ujLap(t);
    const v = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel: { tipus: 'lap', ut: UJ } }, undefined, aiLang);
    assert.equal(v.fazis, 'terv', JSON.stringify(v));
    if (v.fazis !== 'terv') return;
    assert.ok(v.terv.figyelmeztetesReszek.length >= 2, 'the base sentence and the reachability parts');
    assert.equal(
      v.terv.figyelmeztetes,
      reszekSzovege(v.terv.figyelmeztetesReszek, aiLang) + elhelyezesSzoveg(v.terv.elhelyezes, aiLang),
      aiLang,
    );
    // The placement postscript speaks to the agent („kérj ÚJ tervet”): never among the pane's parts.
    assert.ok(!v.terv.figyelmeztetesReszek.some((r) => r.kod.includes('placement')));
    assert.deepEqual(ajtoTervbol(v.terv).figyelmeztetesReszek, v.terv.figyelmeztetesReszek);
  }
});

test('SAME-SENTENCE archive and restore: a hu AI surface and an English pane read the same parts', () => {
  for (const fajta of ['archivalas', 'visszaallitas'] as const) {
    const muvelet = { fajta, cel: { tipus: 'lap' as const, ut: 'megoldasok/proba' } };
    const hatokor = { locales: ['hu', 'en'], menuEntries: ['Megoldások > Próba'] };
    const reszek = figyelmeztetesReszek(muvelet, hatokor);
    const agent = figyelmeztetes(muvelet, hatokor, 'hu');
    const pane = reszekSzovege(reszek, 'en');
    assert.equal(agent, reszekSzovege(reszek, 'hu'), fajta);
    assert.match(agent, fajta === 'archivalas' ? /ARCHIVÁLÁSRA kerül/ : /VISSZAKERÜL az archívumból/);
    assert.match(pane, fajta === 'archivalas' ? /is ARCHIVED/ : /COMES BACK from the archive/);
    assert.match(pane, /Megoldások > Próba/, 'the menu clause travels as a part');
    // Any single accented letter outside the tenant's own menu label (a variable, not the catalogue's text) fails (6.6).
    const paneOwn = pane.replaceAll('Megoldások > Próba', '');
    assert.doesNotMatch(paneOwn, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, `${fajta}: the English pane text holds Hungarian`);
  }
});

// ── scheduled-publish 2.2: the go-live with a time, through the two-phase door ───────────────────────

/** The fixture page hidden on every language, so a time may be given. */
function rejtettLap(t: ReturnType<typeof tar>) {
  for (const l of NYELVEK) {
    const k = documentKey(LAP, l);
    t.files.set(k, JSON.stringify({ ...JSON.parse(t.files.get(k)!), publishAt: null }));
  }
}
const holnap = () => new Date(Date.now() + 86_400_000);
/** An ISO time with the Budapest winter offset, the way the person's Claude sends it. */
const budapesti = (d: Date) => new Date(d.getTime() + 3_600_000).toISOString().replace(/\.\d{3}Z$/, '+01:00');

test('IDŐZÍTÉS a lap terve kimondja az időt, és az alkalmazás azt írja be; a napló viszi', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  rejtettLap(t);
  const ido = budapesti(holnap());
  const muvelet = { fajta: 'lathatova', cel: { tipus: 'lap', ut: LAP }, idopont: ido } as const;
  const { terv, eredmeny } = await ketLepes(t.f, muvelet);
  assert.match(terv.figyelmeztetes, /\(Europe\/Budapest\)/);
  assert.match(terv.figyelmeztetes, /addig rejtve marad/);
  assert.ok(terv.idopont !== null && terv.idopont.endsWith(':00.000Z'), `the plan's idopont is not a UTC minute: ${terv.idopont}`);
  assert.equal(eredmeny.fazis, 'alkalmazva', JSON.stringify(eredmeny));
  for (const l of NYELVEK) assert.equal(JSON.parse(t.files.get(documentKey(LAP, l))!).publishAt, terv.idopont);
  const sor = t.naplo.entries.at(-1);
  assert.equal(sor?.action, 'lap.lathatova');
  assert.equal(sor?.scheduledFor, terv.idopont);
});

test('IDŐZÍTÉS más idővel vagy idő nélkül a terv ELAVULT, és nincs írás', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  rejtettLap(t);
  const cel = { tipus: 'lap', ut: LAP } as const;
  const elso = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel, idopont: budapesti(holnap()) }, undefined);
  assert.equal(elso.fazis, 'terv');
  if (elso.fazis !== 'terv') return;
  const masIdo = budapesti(new Date(holnap().getTime() + 3_600_000));
  assert.equal((await destruktivMuvelet(t.f, { fajta: 'lathatova', cel, idopont: masIdo }, elso.terv.tervAzonosito)).fazis, 'elavult');
  assert.equal((await destruktivMuvelet(t.f, { fajta: 'lathatova', cel }, elso.terv.tervAzonosito)).fazis, 'elavult');
  assert.equal(t.commitek(), 0);
});

test('IDŐZÍTÉS múltbeli idő, élő lap és más fajta: nevesített hiba, nincs írás', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const cel = { tipus: 'lap', ut: LAP } as const;
  const mult = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel, idopont: '2020-01-01T09:00:00+01:00' }, undefined);
  assert.equal(mult.fazis, 'hiba');
  if (mult.fazis === 'hiba') assert.equal(!mult.valasz.ok && mult.valasz.hiba, 'idopont_mult');
  const elo = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel, idopont: budapesti(holnap()) }, undefined);
  assert.equal(elo.fazis, 'hiba', 'a time on a LIVE page must be refused');
  const masFajta = await destruktivMuvelet(t.f, { fajta: 'archivalas', cel, idopont: budapesti(holnap()) }, undefined);
  assert.equal(masFajta.fazis, 'hiba');
  if (masFajta.fazis === 'hiba') assert.equal(!masFajta.valasz.ok && masFajta.valasz.hiba, 'rossz_argumentum');
  assert.equal(t.commitek(), 0);
});

test('IDŐZÍTÉS a cikk terve az időt nevezi meg; alkalmazva a publishAt az idő, és átütemezhető', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  t.files.set(`articles/${CIKK}.json`, cikkJson(null));
  const cel = { tipus: 'cikk', ut: CIKK } as const;
  const { terv, eredmeny } = await ketLepes(t.f, { fajta: 'lathatova', cel, idopont: budapesti(holnap()) });
  assert.match(terv.figyelmeztetes, /\(Europe\/Budapest\)/);
  assert.equal(eredmeny.fazis, 'alkalmazva', JSON.stringify(eredmeny));
  assert.equal(JSON.parse(t.files.get(`articles/${CIKK}.json`)!).publishAt, terv.idopont);
  const ujra = await ketLepes(t.f, { fajta: 'lathatova', cel, idopont: budapesti(new Date(holnap().getTime() + 7_200_000)) });
  assert.equal(ujra.eredmeny.fazis, 'alkalmazva', JSON.stringify(ujra.eredmeny));
  assert.equal(JSON.parse(t.files.get(`articles/${CIKK}.json`)!).publishAt, ujra.terv.idopont);
});

test('IDŐZÍTÉS az alkalmazáskor újra mér: az idő után megerősített terv idopont_mult, nem élesít most', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  rejtettLap(t);
  const v = await lathatovaTeszLapot(t.f, { page: LAP, idopont: new Date(Date.now() - 60_000).toISOString() });
  assert.equal(v.ok, false);
  if (!v.ok) assert.equal(v.hiba, 'idopont_mult');
  assert.equal(t.commitek(), 0);
  for (const l of NYELVEK) assert.equal(JSON.parse(t.files.get(documentKey(LAP, l))!).publishAt, null);
});

// ── next-step-server-hint 2.1 — the offer on the door's applied result ─────────────────

const offerText = (lang: 'hu' | 'en') => resolveCopy('mcp.next.step.offerAfterChange', null, lang);
/** Without a step reader the field names the tool to call (`studio-computed-next-step` D5). */
const offerCall = (lang: 'hu' | 'en') => ({ rule: offerText(lang), call: 'studio_get_next_step' });
const switchOffersOff = (t: ReturnType<typeof tar>) => t.files.set(NEXT_STEP_OFFERS_SETTING.storagePath, 'next-step-offers: off\n');
const archive = { fajta: 'archivalas', cel: { tipus: 'lap', ut: LAP } } as const;

test('next-step offer: every applied result carries it while the offers are on, a plan does not', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  for (const fajta of ['archivalas', 'visszaallitas'] as const) {
    const planned = await destruktivMuvelet(t.f, { fajta, cel: archive.cel }, undefined);
    assert.equal(planned.fazis, 'terv', JSON.stringify(planned));
    assert.equal('nextStepOffer' in planned, false);
    if (planned.fazis !== 'terv') return;
    const applied = await destruktivMuvelet(t.f, { fajta, cel: archive.cel }, planned.terv.tervAzonosito);
    assert.equal(applied.fazis, 'alkalmazva', JSON.stringify(applied));
    assert.deepEqual(applied.fazis === 'alkalmazva' && applied.nextStepOffer, offerCall('hu'));
  }
});

test('next-step offer: a publish with go-live through the door carries it', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  for (const l of NYELVEK) {
    const pub = JSON.parse(t.files.get(documentKey(LAP, l))!);
    t.files.set(documentKey(LAP, l), JSON.stringify({ ...pub, publishAt: null }));
    t.files.set(draftDocumentKey(LAP, l), JSON.stringify({ ...pub, publishAt: null }));
  }
  const { eredmeny } = await ketLepes(t.f, { fajta: 'kozzetetel-elesites', cel: { tipus: 'lap', ut: LAP } });
  assert.equal(eredmeny.fazis, 'alkalmazva', JSON.stringify(eredmeny));
  assert.deepEqual(eredmeny.fazis === 'alkalmazva' && eredmeny.nextStepOffer, offerCall('hu'));
});

test('next-step offer: the text follows the AI-surface language', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const planned = await destruktivMuvelet(t.f, archive, undefined, 'en');
  assert.equal(planned.fazis, 'terv', JSON.stringify(planned));
  if (planned.fazis !== 'terv') return;
  const applied = await destruktivMuvelet(t.f, archive, planned.terv.tervAzonosito, 'en');
  assert.deepEqual(applied.fazis === 'alkalmazva' && applied.nextStepOffer, offerCall('en'));
});

test('next-step offer: switched off, the applied result has no such field', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  switchOffersOff(t);
  const { eredmeny } = await ketLepes(t.f, archive);
  assert.equal(eredmeny.fazis, 'alkalmazva', JSON.stringify(eredmeny));
  assert.equal('nextStepOffer' in eredmeny, false);
});

test('next-step offer: a guide document that cannot be read leaves the operation applied, without the field', { skip: TEST_STORE_SKIP }, async (c) => {
  c.mock.method(console, 'warn', () => {});
  const t = tar();
  const read = t.store.read.bind(t.store);
  t.store.read = async (path) => {
    if (path === NEXT_STEP_OFFERS_SETTING.storagePath) throw new Error('unreadable');
    return read(path);
  };
  const { eredmeny } = await ketLepes(t.f, archive);
  assert.equal(eredmeny.fazis, 'alkalmazva', JSON.stringify(eredmeny));
  assert.equal('nextStepOffer' in eredmeny, false);
});

test('next-step offer: a confirmed operation that fails carries none', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar({ ...ALANY, editor: { ...ALANY.editor, role: 'szerkeszto' } });
  const { eredmeny } = await ketLepes(t.f, { fajta: 'visszavonas', cel: archive.cel });
  assert.equal(eredmeny.fazis, 'hiba', JSON.stringify(eredmeny));
  assert.equal(JSON.stringify(eredmeny).includes('nextStepOffer'), false);
});

test('next-step offer: with a step reader the applied result carries the computed step, read after the write', { skip: TEST_STORE_SKIP }, async () => {
  const t = tar();
  const computed = { step: { id: 'menu', key: 'menu', say: 's' }, then: null, optOut: 'o' };
  const seen: boolean[] = [];
  const readStep = async () => {
    seen.push(t.files.has(documentKey(LAP, NYELVEK[0]!)));
    return computed;
  };
  const planned = await destruktivMuvelet(t.f, archive, undefined, 'hu', readStep);
  assert.equal(planned.fazis, 'terv', JSON.stringify(planned));
  assert.equal(seen.length, 0, 'a plan computes nothing');
  if (planned.fazis !== 'terv') return;
  const applied = await destruktivMuvelet(t.f, archive, planned.terv.tervAzonosito, 'hu', readStep);
  assert.deepEqual(applied.fazis === 'alkalmazva' && applied.nextStepOffer, { rule: offerText('hu'), ...computed });
  assert.deepEqual(seen, [false], 'the state is read once, after the page was archived');
});

test('next-step offer: no applicable step leaves the field out; a reader that throws leaves the call, the operation applied', { skip: TEST_STORE_SKIP }, async (c) => {
  c.mock.method(console, 'warn', () => {});
  const none = tar();
  const planned = await destruktivMuvelet(none.f, archive, undefined, 'hu', async () => null);
  if (planned.fazis !== 'terv') return assert.fail(JSON.stringify(planned));
  const applied = await destruktivMuvelet(none.f, archive, planned.terv.tervAzonosito, 'hu', async () => null);
  assert.equal(applied.fazis, 'alkalmazva', JSON.stringify(applied));
  assert.equal('nextStepOffer' in applied, false);
  const broken = tar();
  const failing = async () => {
    throw new Error('down');
  };
  const again = await destruktivMuvelet(broken.f, archive, undefined, 'hu', failing);
  if (again.fazis !== 'terv') return assert.fail(JSON.stringify(again));
  const done = await destruktivMuvelet(broken.f, archive, again.terv.tervAzonosito, 'hu', failing);
  assert.deepEqual(done.fazis === 'alkalmazva' && done.nextStepOffer, offerCall('hu'));
});

// `actions.ts` is a 'use server' file `node --test` cannot import, and both actions build their answer field by field:
// without this pin the field would stop at the server and the agent would never see it.
test('next-step offer: both door actions pass the field into the answer they build (source pin)', () => {
  const src = readFileSync('src/app/[locale]/(studio)/studio/actions.ts', 'utf8').replace(/\r\n/g, '\n');
  for (const name of ['destruktivAjtonAction', 'kotegesAjtonAction']) {
    const start = src.indexOf(`export async function ${name}(`);
    assert.notEqual(start, -1, `${name} is gone`);
    const body = src.slice(start, src.indexOf('\n}\n', start));
    assert.match(body, /return \{ ok: true, fazis: 'alkalmazva', [^}]*nextStepOffer: v\.nextStepOffer \};/, name);
    // and hands the door the step reader, so the field can carry the computed step
    assert.match(body, /resultLang\(aiSurfaceLanguage\(\)\), await stepReader\(f\.store, refresh\)\)/, name);
    // the pages are refreshed after the answer as well, when the offers are off and no step was read
    assert.match(body, /const refresh = once\([\s\S]*\n {4}refresh\(\);\n {4}return \{ ok: true, fazis: 'alkalmazva'/, name);
  }
});
