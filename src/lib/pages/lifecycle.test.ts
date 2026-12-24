import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { ContentStoreConflictError } from '../content-store/contract.ts';
import type {
  CommitOptions,
  ContentDoc,
  ContentStore,
  ContentVersion,
  ContentWrite,
} from '../content-store/contract.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import {
  PageOpError,
  confirm,
  documentPath,
  existingLocales,
  isLivePage,
  planAddLocale,
  planCreateFrom,
  planDelete,
  planPublish,
  planWithdraw,
} from './lifecycle.ts';

import type { Locale } from '../../i18n/routing.ts';
import { defaultLocale, locales } from '../../tenant/nyelvek.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';

// ── Két nyelvű bérlőre írt állítások (hosted-tenants 1.6) ───────────────────────────────
// A nyelvi-változat gépezetét két nyelven méri; egy csak-magyar bérlőn (D12) nincs mit mérni,
// ezért ott KIHAGYVA — kimondva, nem némán zöldre hajlítva.
const ANGOL = 'en' as Locale;
const KETNYELVU = { skip: (locales as readonly string[]).includes('en') ? false : 'csak-magyar bérlő (hosted-tenants 1.6)' };

// ── Nyelv-követő állítások (hosted-tenants 1.6a) ────────────────────────────────────────
// Ami NEM a nyelvi változatról szól, az a bérlő `locales`-ét követi: a fixtúra a bérlő
// nyelvein épül, az elvárt nyelv-lista a `locales`-ből jön (rendezve), nem `['hu', 'en']`-ből.
const NYELVEK = [...locales].sort() as Locale[];
const ALAP = defaultLocale as Locale;

// SELFTEST — `menu-and-page-lifecycle` 3.1–3.5.

const enc = new TextEncoder();
const dec = new TextDecoder();

/**
 * Memória-tár, aminek a FEJE MOZGATHATÓ.
 *
 * ⚠ A mozgatható fej nem kényelem, hanem a 3.2 egyetlen módja: az elavult tervet
 * csak úgy lehet mérni, ha a tár feje a terv és a megerősítés KÖZÖTT elmozdul.
 * Egy tár, aminek a feje sosem mozdul, zölden átengedné a hibás kódot is.
 */
function memoryStore(seed: Record<string, string>) {
  const files = new Map<string, string>(Object.entries(seed));
  let head = 1;
  /** Útvonalak, amiket „valaki más" írt az utolsó horgony óta. */
  let foreignWrites: string[] = [];

  const store: ContentStore = {
    async read(path: string): Promise<ContentDoc | null> {
      const raw = files.get(path);
      return raw === undefined
        ? null
        : { bytes: enc.encode(raw), version: { oid: `oid-${head}` } };
    },
    async list(prefix: string) {
      return [...files.keys()].filter((p) => p.startsWith(prefix)).sort();
    },
    async head(): Promise<ContentVersion> {
      return { oid: `oid-${head}` };
    },
    async commit(writes: readonly ContentWrite[], options: CommitOptions) {
      if (options.expectedVersion && options.expectedVersion.oid !== `oid-${head}`) {
        // D4 osztályozás: védett útvonal mozdult-e? A védett halmaz = írt ∪ dependent.
        const protectedPaths = new Set([
          ...writes.map((w) => w.path),
          ...(options.dependentPaths ?? []),
        ]);
        const contended = foreignWrites.filter((p) => protectedPaths.has(p));
        if (contended.length > 0) throw new ContentStoreConflictError(contended);
        // Egyébként újrapróbálás friss horgonnyal — a hívó ezt nem is látja.
      }
      for (const w of writes) {
        if (w.op === 'put') files.set(w.path, dec.decode(w.bytes));
        else files.delete(w.path);
      }
      head += 1;
      foreignWrites = [];
      return { oid: `oid-${head}` };
    },
  };

  /** „Valaki más" írt a tárba — a fej elmozdul. */
  const moveHead = (paths: string[], content = '{}') => {
    for (const p of paths) files.set(p, content);
    foreignWrites = paths;
    head += 1;
  };

  return { store, files, moveHead, headNow: () => `oid-${head}` };
}

const realDoc = (base: string) =>
  readFileSync(`tests/fixtures/tar/pages/${base}`, 'utf8');

/** Egy tár egy valódi lappal a bérlő MINDEN nyelvén, plusz a nav-dokumentumok. */
const seeded = () =>
  memoryStore(
    // ⚠ A TÁR kulcsai gyökér-relatívak (`pages/…`, `nav.…`) — a `content/` prefixet a
    // backend teszi hozzá. A `realDoc` ezzel szemben a LEMEZRŐL olvas, ott a `content/`
    // valódi könyvtár. A két alak KÜLÖNBÖZŐ, és korábban itt össze volt mosva: a fixtúra
    // a hibás kulcsokat használta, tehát a teszt EGYETÉRTETT a hibával.
    // hosted-tenants 1.6a: a fixtúra a `locales`-en épül — csak-magyar bérlőn csak `hu` van.
    Object.fromEntries(
      locales.flatMap((l) => [
        [`pages/megoldasok__gyartoszoftver.${l}.json`, realDoc(`megoldasok__gyartoszoftver.${l}.json`)],
        [`nav.${l}.json`, readFileSync(`tests/fixtures/tar/nav.${l}.json`, 'utf8')],
      ]),
    ),
  );

const PAGE = 'megoldasok/gyartoszoftver';
const parse = (s: string) => JSON.parse(s) as PageDocument;

// ── 3.1 A terv OLVAS, nem ír ────────────────────────────────────────────────

test('3.1 a terv felsorolja az útvonalakat, a nyelveket és a menüpontokat', { skip: TEST_STORE_SKIP }, async () => {
  const { store } = seeded();
  const plan = await planDelete(store, PAGE);

  // ⚠ `delete` → `archive` (`studio-destructive-ops` D2): a művelet MOZGAT, nem semmisít meg.
  assert.equal(plan.op, 'archive');
  assert.deepEqual([...plan.locales].sort(), NYELVEK);
  assert.deepEqual(
    [...plan.paths].sort(),
    NYELVEK.map((l) => documentPath(PAGE, l)).sort(),
  );
  // A lapra MUTAT egy menüpont — a terv ezt kimondja.
  assert.deepEqual(plan.menuEntries, ['/megoldasok/gyartoszoftver']);
  // MN-8: the fixture's entry sits under /megoldasok, so the plan says it is a sub-entry; the batch path carries it too.
  assert.equal(plan.menuOnlySub, true);
  const { lapIrasai } = await import('../studio/lap-mentes.ts');
  const batch = await lapIrasai(store, 'archivalas', PAGE);
  assert.ok(batch.ok && batch.menuOnlySub === true, JSON.stringify(batch.ok ? batch.menuOnlySub : batch));
});

test('3.1 a terv SEMMIT nem ír ki', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  const before = new Map(files);
  await planDelete(store, PAGE);
  await planWithdraw(store, PAGE);
  await planCreateFrom(store, { from: PAGE, to: 'megoldasok/uj-lap' });
  assert.deepEqual([...files.entries()].sort(), [...before.entries()].sort());
});

test('3.1 a terv a tár horgonyát viszi, és a confirm AZT adja vissza', { skip: TEST_STORE_SKIP }, async () => {
  const { store, headNow } = seeded();
  const plan = await planWithdraw(store, PAGE);
  assert.equal(plan.expectedVersion.oid, headNow());
  const after = await confirm(store, plan);
  assert.notEqual(after.oid, plan.expectedVersion.oid, 'a commit nem mozdította a fejet');
});

// ── 3.2 Elavult terv ────────────────────────────────────────────────────────

test('3.2 elavult tervre a megerősítés KONFLIKTUSSAL bukik, és megnevezi az útvonalat', { skip: TEST_STORE_SKIP }, async () => {
  const { store, moveHead } = seeded();
  const plan = await planWithdraw(store, PAGE);

  // Közben valaki más írta UGYANAZT a dokumentumot.
  moveHead([documentPath(PAGE, 'hu')]);

  await assert.rejects(
    () => confirm(store, plan),
    (err: unknown) => {
      assert.ok(err instanceof ContentStoreConflictError, 'nem konfliktus-hibát kaptunk');
      assert.deepEqual(err.contendedPaths, [documentPath(PAGE, 'hu')]);
      return true;
    },
  );
});

test('3.2 IDEGEN útvonal mozdulása NEM buktatja meg — a tár újrapróbál (D4)', { skip: TEST_STORE_SKIP }, async () => {
  const { store, moveHead } = seeded();
  const plan = await planWithdraw(store, PAGE);

  // Egy teljesen más fájl változott: nem érdemi konfliktus.
  moveHead(['pages/valami__mas.hu.json']);
  const after = await confirm(store, plan);
  assert.ok(after.oid, 'az idegen írás megbuktatta a megerősítést');
});

test('3.2 KONTROLL: friss terven a megerősítés átmegy', { skip: TEST_STORE_SKIP }, async () => {
  const { store } = seeded();
  const plan = await planWithdraw(store, PAGE);
  await confirm(store, plan); // nem dobhat
});

// ── 3.3 Létrehozás meglévőből ───────────────────────────────────────────────

test('3.3 a klón átveszi a template-et, az allow-ot és a blokk-fát', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  const plan = await planCreateFrom(store, { from: PAGE, to: 'megoldasok/uj-lap' });
  await confirm(store, plan);

  const src = parse(files.get(documentPath(PAGE, 'hu'))!);
  const clone = parse(files.get(documentPath('megoldasok/uj-lap', 'hu'))!);

  assert.equal(clone.template, src.template);
  assert.deepEqual(clone.allow, src.allow);
  assert.deepEqual(clone.blocks, src.blocks);
  assert.equal(clone.path, 'megoldasok/uj-lap');
  assert.ok(src.blocks.length > 0, 'üres blokk-fa — az egyenlőség semmit nem bizonyítana');
});

test('3.3 a klón NEM publikált: publishAt === null', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  await confirm(store, await planCreateFrom(store, { from: PAGE, to: 'megoldasok/uj-lap' }));
  for (const locale of NYELVEK) {
    const clone = parse(files.get(documentPath('megoldasok/uj-lap', locale))!);
    assert.equal(clone.publishAt, null);
  }
  assert.equal(await isLivePage(store, 'megoldasok/uj-lap', ALAP), false);
});

test('3.3 a klón SEO-ja NEM jön át — két azonos című lap mérhető SEO-kár', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  await confirm(store, await planCreateFrom(store, { from: PAGE, to: 'megoldasok/uj-lap' }));
  const src = parse(files.get(documentPath(PAGE, 'hu'))!);
  const clone = parse(files.get(documentPath('megoldasok/uj-lap', 'hu'))!);
  assert.ok(src.seo?.title, 'a forrásnak van SEO-címe — enélkül a teszt vak');
  assert.equal(clone.seo, undefined);
});

test('3.3 a blokk-fa MÉLY másolat: a klón írása nem érinti a forrást', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  await confirm(store, await planCreateFrom(store, { from: PAGE, to: 'megoldasok/uj-lap' }));
  const clonePath = documentPath('megoldasok/uj-lap', 'hu');
  const clone = parse(files.get(clonePath)!);
  (clone.blocks[0] as { props: Record<string, unknown> }).props.__probe = 'X';
  files.set(clonePath, JSON.stringify(clone));

  const src = parse(files.get(documentPath(PAGE, 'hu'))!);
  assert.equal((src.blocks[0] as { props: Record<string, unknown> }).props.__probe, undefined);
});

test('3.3 meglévő célra a klónozás BUKIK, nem ír felül', { skip: TEST_STORE_SKIP }, async () => {
  const { store } = seeded();
  await assert.rejects(
    () => planCreateFrom(store, { from: PAGE, to: PAGE }),
    (e: unknown) => e instanceof PageOpError && /már létezik/.test((e as Error).message),
  );
});

// ── 3.4 Közzététel / visszavonás / törlés ───────────────────────────────────

test('3.4 a visszavonás draftot csinál, a közzététel KIVESZI a mezőt', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  await confirm(store, await planWithdraw(store, PAGE));
  assert.equal(parse(files.get(documentPath(PAGE, 'hu'))!).publishAt, null);
  assert.equal(await isLivePage(store, PAGE, 'hu'), false);

  await confirm(store, await planPublish(store, PAGE));
  const doc = parse(files.get(documentPath(PAGE, 'hu'))!);
  // ⚠ A hiányzó mező = publikált. A `publishAt: undefined` NEM ugyanaz, mint a null.
  assert.ok(!('publishAt' in doc), 'a publishAt bent maradt a dokumentumban');
  assert.equal(await isLivePage(store, PAGE, 'hu'), true);
});

test('3.4 a törlés MINDEN nyelvi változatot elvisz', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  for (const l of NYELVEK) assert.ok(files.has(documentPath(PAGE, l)), `a ${l} fixtúra hiányzik — a teszt vak`);
  await confirm(store, await planDelete(store, PAGE));
  for (const l of NYELVEK) assert.equal(files.has(documentPath(PAGE, l)), false, `a ${l} változat maradt`);
  assert.deepEqual(await existingLocales(store, PAGE), []);
});

test('3.4 a lap törlése a MENÜPONTOT nem bántja (D3, a 2.6 tükre)', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  // ⚠ 1.6a: korábban `content/nav.hu.json`-t nézett — az a kulcs a tárban NINCS (a tár
  // gyökér-relatív), tehát `undefined === undefined` volt, vakon zöld. Most a valódi kulcs.
  const navElotte = NYELVEK.map((l) => files.get(`nav.${l}.json`));
  assert.ok(navElotte.every((n) => n !== undefined), 'a nav-fixtúra hiányzik — a teszt vak');
  const plan = await planDelete(store, PAGE);
  await confirm(store, plan);

  assert.deepEqual(NYELVEK.map((l) => files.get(`nav.${l}.json`)), navElotte, 'a lap-törlés átírta a menüt');
  // …de a terv KIMONDTA, hogy marad egy mutató nélküli menüpont.
  assert.deepEqual(plan.menuEntries, ['/megoldasok/gyartoszoftver']);
});

test('3.4 nem létező lap műveletére HIBA, nem csendes nem-csinálás', { skip: TEST_STORE_SKIP }, async () => {
  const { store } = seeded();
  await assert.rejects(() => planDelete(store, 'nincs/ilyen'), /nincs ilyen lap/);
});

// ── 3.5 Nyelvi változat EXPLICIT művelet ────────────────────────────────────

test('3.5 a nyelvi változat külön művelettel jön létre, DRAFT-ként', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const { store, files } = seeded();
  await confirm(store, await planDelete(store, PAGE, [ANGOL]));
  assert.deepEqual(await existingLocales(store, PAGE), ['hu']);

  await confirm(store, await planAddLocale(store, { page: PAGE, locale: ANGOL, from: 'hu' }));
  assert.deepEqual([...(await existingLocales(store, PAGE))].sort(), [ANGOL, 'hu']);
  assert.equal(parse(files.get(documentPath(PAGE, ANGOL))!).publishAt, null);
});

test('3.5 amíg a nyelvi változat nincs meg, a lap azon a nyelven NEM létezik', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const { store } = seeded();
  await confirm(store, await planDelete(store, PAGE, [ANGOL]));
  // Ez az, amit a sitemapnak olvasnia kell: nem `huOnly` kapcsoló, hanem a
  // dokumentum LÉTEZÉSE dönt.
  assert.equal(await isLivePage(store, PAGE, ANGOL), false);
  assert.equal(await isLivePage(store, PAGE, 'hu'), true);
});

test('3.5 meglévő nyelvre a művelet BUKIK — egyszeri művelet', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const { store } = seeded();
  await assert.rejects(
    () => planAddLocale(store, { page: PAGE, locale: ANGOL, from: 'hu' }),
    /már létezik ezen a nyelven: en/,
  );
});

test('3.5 a forrás és a cél nyelv nem lehet ugyanaz', { skip: TEST_STORE_SKIP }, async () => {
  const { store } = seeded();
  await assert.rejects(
    () => planAddLocale(store, { page: PAGE, locale: 'hu', from: 'hu' }),
    /nem lehet ugyanaz/,
  );
});

// ── Kontroll: a confirm üres tervet nem fogad el ────────────────────────────

test('3.1 üres tervet nem lehet megerősíteni', { skip: TEST_STORE_SKIP }, async () => {
  const { store } = seeded();
  const plan = await planDelete(store, PAGE);
  await assert.rejects(
    () => confirm(store, { ...plan, writes: [] }),
    /nem ír semmit/,
  );
});

// ── `studio-page-create`: a draft-réteg (a `page-draft-layer` e modul UTÁN jött) ──

test('SPC a törlés a lap DRAFTJÁT is elviszi — különben a Studio élőnek mutatná', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  files.set('pages-draft/megoldasok__gyartoszoftver.hu.json', files.get(documentPath(PAGE, 'hu'))!);
  const terv = await planDelete(store, PAGE);
  assert.ok(terv.paths.includes('pages-draft/megoldasok__gyartoszoftver.hu.json'), 'a terv nem sorolja a draftot');
  await confirm(store, terv);
  assert.equal(files.has('pages-draft/megoldasok__gyartoszoftver.hu.json'), false);
});

test('SPC árva draft a cél-úton → a klónozás BUKIK (a draft-first olvasás felülírná a klónt)', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  files.set('pages-draft/megoldasok__uj.hu.json', '{}');
  await assert.rejects(
    () => planCreateFrom(store, { from: PAGE, to: 'megoldasok/uj' }),
    (e: unknown) => e instanceof PageOpError && /draft áll/.test((e as Error).message),
  );
});

test('SPC az `alakit` a validálás ELŐTT fut, és a kiírt klónba kerül', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  await confirm(
    store,
    await planCreateFrom(store, {
      from: PAGE,
      to: 'megoldasok/uj',
      alakit: (d) => ({ ...d, createdBy: 'proba' }) as PageDocument,
    }),
  );
  assert.equal((parse(files.get(documentPath('megoldasok/uj', 'hu'))!) as { createdBy?: string }).createdBy, 'proba');
});

test('landing-page-blocks 3.5 a főoldal nem vonható vissza és nem törölhető — a szövege igen', async () => {
  const doc = JSON.stringify({ path: 'landing', template: 'l1-landing', blocks: [] });
  const { store } = memoryStore({ 'pages/landing.hu.json': doc, 'pages/landing.en.json': doc });
  await assert.rejects(planWithdraw(store, 'landing'), /főoldal \(landing\) nem vonható vissza/);
  await assert.rejects(planDelete(store, 'landing'), /főoldal \(landing\) nem archiválható/);
});

test('MCP-OPTIONAL the connector page (/mcp) can be withdrawn and archived: its route answers 404 without it', {
  skip: existsSync('seed/pages/mcp.hu.json') ? false : 'seed/pages/mcp.hu.json is absent: no self-install seed in this tree',
}, async () => {
  // The self-install seed's own connector page, the one a self-install walk could neither hide nor archive.
  const seedDoc = (l: string) => (existsSync(`seed/pages/mcp.${l}.json`) ? readFileSync(`seed/pages/mcp.${l}.json`, 'utf8') : null);
  const files = Object.fromEntries(
    ['hu', 'en'].flatMap((l) => (seedDoc(l) === null ? [] : [[`pages/mcp.${l}.json`, seedDoc(l)!]])),
  );
  const { store } = memoryStore(files);
  const withdraw = await planWithdraw(store, 'mcp');
  assert.equal(withdraw.op, 'withdraw');
  // Every language the site has and the store holds (a Hungarian-only site plans `hu` alone), never none.
  assert.ok(withdraw.locales.length > 0);
  const archive = await planDelete(store, 'mcp');
  assert.equal(archive.page, 'mcp');
  assert.deepEqual(archive.locales, withdraw.locales);
});

// ── SEO-KAPU A LÁTHATÓVÁ TÉTELEN ────────────────────────────────────────────
//
// MÉRVE ÉLŐN 2026-09-26, a dev-hoszton: a Studióban klónozott, majd láthatóvá tett
// `megoldasok/becsles` (hu) **404**-et, (en) **HTTP 500**-at adott. Ok: a klón
// SZÁNDÉKOSAN `seo` nélkül születik (`planCreateFrom`), a nyilvános `<head>` viszont
// KÖVETELI a `seo.title`-t és a `seo.description`-t — és a kettő közt nem állt kapu.
// A tár 50 dokumentumából 4 volt ilyen, mind a kettő Studióban létrehozott lap.

test('SEO-kapu: seo NÉLKÜLI lap nem tehető láthatóvá, és az üzenet megmondja, hol javítható', { skip: TEST_STORE_SKIP }, async () => {
  const { store } = seeded();
  await confirm(store, await planCreateFrom(store, { from: PAGE, to: 'megoldasok/becsles' }));
  // A klónnak nincs `seo`-ja — ezt a 3.3 tesztje külön is méri.
  await assert.rejects(
    planPublish(store, 'megoldasok/becsles'),
    (e: unknown) =>
      e instanceof PageOpError &&
      /SEO-mezői hiányoznak/.test((e as Error).message) &&
      /tab=seo/.test((e as Error).message),
    'a seo nélküli lap láthatóvá tétele ÁTMENT — a nyilvános lapja HTTP 500-at adna',
  );
});

test('SEO-kapu: ÜRES seo-szöveg sem elég — az üres <title> is kár', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  await confirm(store, await planCreateFrom(store, { from: PAGE, to: 'megoldasok/becsles' }));
  for (const l of NYELVEK) {
    const doc = parse(files.get(documentPath('megoldasok/becsles', l))!);
    files.set(
      documentPath('megoldasok/becsles', l),
      JSON.stringify({ ...doc, seo: { title: '   ', description: 'van' } }),
    );
  }
  await assert.rejects(
    planPublish(store, 'megoldasok/becsles'),
    (e: unknown) => e instanceof PageOpError && /SEO-mezői üresek/.test((e as Error).message),
  );
});

test('SEO-kapu KONTROLL: seo-val a láthatóvá tétel ÁTMEGY', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  await confirm(store, await planCreateFrom(store, { from: PAGE, to: 'megoldasok/becsles' }));
  for (const l of NYELVEK) {
    const doc = parse(files.get(documentPath('megoldasok/becsles', l))!);
    files.set(
      documentPath('megoldasok/becsles', l),
      JSON.stringify({ ...doc, seo: { title: 'Becslés', description: 'A becslési lap leírása.' } }),
    );
  }
  await confirm(store, await planPublish(store, 'megoldasok/becsles'));
  for (const l of NYELVEK) assert.equal(await isLivePage(store, 'megoldasok/becsles', l), true);
});

test('SEO-kapu: a VISSZAVONÁS nem kapuzott — a hibás lapot mindig le lehessen venni', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  await confirm(store, await planCreateFrom(store, { from: PAGE, to: 'megoldasok/becsles' }));
  // A hibás állapot ELŐÁLLÍTÁSA: publikált (nincs `publishAt`) ÉS nincs `seo` — pontosan az,
  // ami élőn kint volt. A kapu előtti kódbázis ezt tudta létrehozni.
  for (const l of NYELVEK) {
    const { publishAt: _el, ...doc } = parse(files.get(documentPath('megoldasok/becsles', l))!);
    files.set(documentPath('megoldasok/becsles', l), JSON.stringify(doc));
  }
  assert.equal(await isLivePage(store, 'megoldasok/becsles', ALAP), true);
  await confirm(store, await planWithdraw(store, 'megoldasok/becsles'));
  for (const l of NYELVEK) assert.equal(await isLivePage(store, 'megoldasok/becsles', l), false);
});

// ── ARCHIVÁLÁS ÉS VISSZAÁLLÍTÁS — `studio-destructive-ops` D2, D4 ───────────
//
// ⚠ A „törlés" 2026-09-26 óta MOZGATÁS. A régi viselkedés (valódi `delete`) azért került ki,
// mert a felület archiválást ígért, a visszaút viszont csak a tár git-történetén át vezetett —
// ami a Studióból nem elérhető.

import {
  PAGES_ARCHIVE_PREFIX,
  archiveDocumentKey,
  archiveDraftKey,
  draftDocumentKey,
} from '../blocks/document-key.ts';
import { archivedLocales, listArchivedPages, planArchive, planRestore } from './lifecycle.ts';
import { siteDocKind, validateSiteDocument } from '../studio/site-snapshot.ts';
import { documentLabel } from '../studio/site-snapshot-view.ts';

const ARCH = 'megoldasok/gyartoszoftver';

test('ARCH a lap archiválva: a `pages/` alól eltűnik, a `pages-archive/` alatt BÁJTRA megvan', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  const elotte = new Map(NYELVEK.map((l) => [l, files.get(documentPath(ARCH, l))!]));
  for (const [l, b] of elotte) assert.ok(b, `a ${l} fixtúra hiányzik — a teszt vak`);

  await confirm(store, await planArchive(store, ARCH));

  for (const l of NYELVEK) {
    assert.equal(files.has(documentPath(ARCH, l)), false, `a ${l} dokumentum a pages/ alatt maradt`);
    assert.equal(
      files.get(archiveDocumentKey(ARCH, l)),
      elotte.get(l),
      `az archivált ${l} dokumentum NEM bájtazonos az eredetivel`,
    );
  }
});

test('ARCH a DRAFT is megy — árva draft nem maradhat a `pages-draft/` alatt', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  const draftBytes = JSON.stringify({ ...parse(files.get(documentPath(ARCH, 'hu'))!), publishAt: null });
  files.set(draftDocumentKey(ARCH, 'hu'), draftBytes);

  await confirm(store, await planArchive(store, ARCH));

  assert.equal(files.has(draftDocumentKey(ARCH, 'hu')), false, 'a draft a pages-draft/ alatt maradt');
  assert.equal(files.get(archiveDraftKey(ARCH, 'hu')), draftBytes, 'a draft nem az archívumba került');
});

test('ARCH a régi NÉV (`planDelete`) is archivál — a hívói nem törnek', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  const terv = await planDelete(store, ARCH);
  assert.equal(terv.op, 'archive', 'a planDelete még mindig töröl');
  await confirm(store, terv);
  assert.ok(files.has(archiveDocumentKey(ARCH, 'hu')), 'a planDelete nem archivált');
});

test('ARCH a visszaállítás visszahozza, de NEM LÁTHATÓAN (`publishAt: null`)', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  await confirm(store, await planArchive(store, ARCH));
  assert.deepEqual(await archivedLocales(store, ARCH), NYELVEK);

  await confirm(store, await planRestore(store, ARCH));

  for (const l of NYELVEK) {
    assert.ok(files.has(documentPath(ARCH, l)), `a ${l} dokumentum nem jött vissza`);
    assert.equal(
      parse(files.get(documentPath(ARCH, l))!).publishAt,
      null,
      `a visszaállított ${l} lap AZONNAL LÁTHATÓ lett — a hibát visszateszi a látogató elé`,
    );
    assert.equal(files.has(archiveDocumentKey(ARCH, l)), false, 'az archív példány bent maradt');
  }
  assert.equal(await isLivePage(store, ARCH, ALAP), false);
});

test('ARCH archive, restore, archive again: no draft is written over, and the restored draft can be opened', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  const draft = (title: string) => JSON.stringify({ ...parse(files.get(documentPath(ARCH, 'hu'))!), seo: { title, description: title } });
  const first = draft('first draft');
  files.set(draftDocumentKey(ARCH, 'hu'), first);
  await confirm(store, await planArchive(store, ARCH));

  await confirm(store, await planRestore(store, ARCH));
  assert.equal(files.get(draftDocumentKey(ARCH, 'hu')), first, 'the restored draft is not where the Studio opens it');
  assert.equal(parse(files.get(documentPath(ARCH, 'hu'))!).publishAt, null, 'the page came back visible');
  assert.equal(files.has(archiveDraftKey(ARCH, 'hu')), false);

  const second = draft('second draft');
  files.set(draftDocumentKey(ARCH, 'hu'), second);
  await confirm(store, await planArchive(store, ARCH));
  assert.equal(files.get(archiveDraftKey(ARCH, 'hu')), second);
});

test('ARCH a draft the earlier code left in the archive is neither restored over the page nor written over', { skip: TEST_STORE_SKIP }, async () => {
  // the stores written before this change: an old draft sits at the earlier key, the page was archived without one
  const { store, files } = seeded();
  const oldKey = `${PAGES_ARCHIVE_PREFIX}megoldasok__gyartoszoftver.hu.draft.json`;
  const left = JSON.stringify({ ...parse(files.get(documentPath(ARCH, 'hu'))!), seo: { title: 'left behind', description: 'left behind' } });
  files.set(oldKey, left);
  await confirm(store, await planArchive(store, ARCH));
  await confirm(store, await planRestore(store, ARCH));

  assert.equal(files.has(draftDocumentKey(ARCH, 'hu')), false, 'a stale draft came back over the newer page');
  assert.equal(files.get(oldKey), left);
});

test('ARCH a draft still at the archive key is moved aside when the path is archived again', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  const draft = (title: string) => JSON.stringify({ ...parse(files.get(documentPath(ARCH, 'hu'))!), seo: { title, description: title } });
  const stayed = draft('stayed');
  files.set(archiveDraftKey(ARCH, 'hu'), stayed);
  const next = draft('newer');
  files.set(draftDocumentKey(ARCH, 'hu'), next);
  await confirm(store, await planArchive(store, ARCH));

  assert.equal(files.get(archiveDraftKey(ARCH, 'hu')), next);
  const kept = [...files].filter(([path, body]) => path.startsWith(PAGES_ARCHIVE_PREFIX) && body === stayed);
  assert.equal(kept.length, 1, 'the earlier draft was written over');
  assert.deepEqual(await listArchivedPages(store), [{ lap: ARCH, nyelvek: NYELVEK }]);
});

test('ARCH a second archiving of a NEW page on the same path keeps the earlier archived document', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  const earlier = files.get(documentPath(ARCH, 'hu'))!;
  await confirm(store, await planArchive(store, ARCH));
  const newer = JSON.stringify({ ...parse(earlier), seo: { title: 'another page', description: 'another page' } });
  files.set(documentPath(ARCH, 'hu'), newer);
  await confirm(store, await planArchive(store, ARCH));

  assert.equal(files.get(archiveDocumentKey(ARCH, 'hu')), newer, 'a restore must bring back the page archived last');
  const kept = [...files].filter(([path, body]) => path.startsWith(PAGES_ARCHIVE_PREFIX) && body === earlier);
  assert.equal(kept.length, 1, 'the earlier archived document was written over');
  assert.deepEqual(await listArchivedPages(store), [{ lap: ARCH, nyelvek: NYELVEK }], 'the kept copy must not list as a page');
});

test('ARCH every file the archive keeps is one a site snapshot can restore, named by its page', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  const original = files.get(documentPath(ARCH, 'hu'))!;
  const version = (title: string) => JSON.stringify({ ...parse(original), seo: { title, description: title } });
  // the same path archived twice, with a saved draft both times: an earlier document and an earlier draft are kept
  files.set(draftDocumentKey(ARCH, 'hu'), version('first draft'));
  await confirm(store, await planArchive(store, ARCH));
  files.set(documentPath(ARCH, 'hu'), version('second page'));
  files.set(draftDocumentKey(ARCH, 'hu'), version('second draft'));
  await confirm(store, await planArchive(store, ARCH));

  const kept = [...files].filter(([path]) => path.startsWith(PAGES_ARCHIVE_PREFIX) && path.includes('.hu.'));
  assert.equal(kept.length, 4, kept.map(([path]) => path).join(', '));
  for (const [path, body] of kept) {
    assert.equal(siteDocKind(path), 'page', `${path} is outside the snapshot's scope`);
    validateSiteDocument(path, new TextEncoder().encode(body));
    const label = documentLabel({ key: path, kind: 'page' }, true);
    assert.deepEqual([label.vars, label.locale], [{ path: ARCH }, 'hu'], `${path} is not named by its page`);
  }
});

test('ARCH FOGLALT útra a visszaállítás nevesített hibával áll meg, és SEMMIT nem ír felül', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  await confirm(store, await planArchive(store, ARCH));

  // Időközben ÚJ lap jött erre az útra — ezt egy visszaállítás csendben elvinné.
  const ujLap = JSON.stringify({ path: ARCH, template: 'l2-solution', allow: [], blocks: [], publishAt: null });
  files.set(documentPath(ARCH, 'hu'), ujLap);

  await assert.rejects(
    planRestore(store, ARCH),
    (e: unknown) => e instanceof PageOpError && /már áll lap/.test((e as Error).message),
    'a visszaállítás FELÜLÍRTA a közben létrejött lapot',
  );
  assert.equal(files.get(documentPath(ARCH, 'hu')), ujLap, 'a közben létrejött lap megváltozott');
});

test('ARCHÍVUM-LEGÁR (studio-door-1-7 1.1): az archivált lap az útjával és a nyelveivel, a draft NEM nyelv', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  assert.deepEqual(await listArchivedPages(store), [], 'üres archívumra is lista kell, nem hiba');
  files.set(draftDocumentKey(ARCH, ALAP), JSON.stringify(parse(files.get(documentPath(ARCH, ALAP))!)));
  await confirm(store, await planArchive(store, ARCH));

  // ⚠ Az archivált draft (`.hu.draft.json`) is a pages-archive/ alatt ül — nem lehet belőle nyelv.
  assert.deepEqual(await listArchivedPages(store), [{ lap: ARCH, nyelvek: NYELVEK }]);

  await confirm(store, await planRestore(store, ARCH));
  assert.deepEqual(await listArchivedPages(store), [], 'a visszaállított lap a legárban maradt');
});

test('ARCH az archivált lap NEM szerepel a lap-leltárban (a `pages/` prefix ejti ki)', { skip: TEST_STORE_SKIP }, async () => {
  const { store } = seeded();
  await confirm(store, await planArchive(store, ARCH));
  const maradt = await store.list(PAGES_ARCHIVE_PREFIX);
  assert.ok(maradt.length > 0, 'nem került semmi az archívumba');
  assert.deepEqual(await existingLocales(store, ARCH), [], 'a lap még mindig létezőnek látszik');
});

// ── A SEO-HIÁNY LINKJE A NYELVET IS VISZI — éjszakai E2E, 2026-09-27 ─────────
// Klónozott lapon az Élesítés az ANGOL hiányon akadt el, a link pedig nyelv nélkül a magyar
// SEO-fülre vitt vissza.
test('SEO-link: nem-alapnyelven /<nyelv>/studio, alapnyelven /studio', KETNYELVU, async () => {
  const { seoHianyUzenet } = await import('../blocks/block-model.ts');
  assert.match(seoHianyUzenet('nincs', 'proba/x', ANGOL), /`\/en\/studio\?lap=proba\/x&tab=seo`/);
  const hu = seoHianyUzenet('nincs', 'proba/x', 'hu');
  assert.match(hu, /`\/studio\?lap=proba\/x&tab=seo`/);
  assert.doesNotMatch(hu, /\/hu\/studio/);
});

// ── scheduled-publish 2.1: the go-live with a time ──────────────────────────────────────

test('scheduled-publish 2.1 a time on a hidden page is written as publishAt, and the page is live only from then', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  await confirm(store, await planWithdraw(store, PAGE));
  const at = new Date(Date.now() + 3_600_000).toISOString();
  const plan = await planPublish(store, PAGE, undefined, at);
  assert.match(plan.message, /IDŐZÍTVE/);
  await confirm(store, plan);
  const doc = parse(files.get(documentPath(PAGE, ALAP))!);
  assert.equal(doc.publishAt, at);
  assert.equal(await isLivePage(store, PAGE, ALAP), false, 'a scheduled page is not live before its time');
});

test('scheduled-publish 2.1 a time on a LIVE page is refused by name (it would hide the page until then)', { skip: TEST_STORE_SKIP }, async () => {
  const { store } = seeded();
  const at = new Date(Date.now() + 3_600_000).toISOString();
  await assert.rejects(() => planPublish(store, PAGE, undefined, at), (e: unknown) => e instanceof PageOpError && /már élő/.test((e as Error).message));
});

test('scheduled-publish 2.1 a scheduled page may be rescheduled, and the plain go-live still removes the field', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  await confirm(store, await planWithdraw(store, PAGE));
  await confirm(store, await planPublish(store, PAGE, undefined, new Date(Date.now() + 3_600_000).toISOString()));
  const later = new Date(Date.now() + 7_200_000).toISOString();
  await confirm(store, await planPublish(store, PAGE, undefined, later));
  assert.equal(parse(files.get(documentPath(PAGE, ALAP))!).publishAt, later);
  await confirm(store, await planPublish(store, PAGE));
  assert.ok(!('publishAt' in parse(files.get(documentPath(PAGE, ALAP))!)));
});

// `golive-waits-for-draft`: the page half of the same hole. A draft in ANY language blocks the go-live,
// a language that exists only as a draft included, because Élesítés would leave it behind unseen.
test('GOLIVE-DRAFT-03 planPublish refuses a page with a waiting draft; withdraw does not care', async () => {
  const doc = JSON.stringify({
    path: 'proba', template: 'l2-solution', allow: [], blocks: [], publishAt: null, seo: { title: 'T', description: 'D' },
  });
  const store = memoryStore({ [documentPath('proba', ALAP)]: doc, [draftDocumentKey('proba', ALAP)]: doc }).store;
  await assert.rejects(() => planPublish(store, 'proba'), (e: unknown) => e instanceof PageOpError && /Publikálás…/.test(e.message));
  await assert.rejects(
    () => planPublish(store, 'proba', undefined, new Date(Date.now() + 86_400_000).toISOString()),
    PageOpError,
  );
  await planWithdraw(store, 'proba');
});

// A restore after a design was discarded (measured 2026-12-08 on a demo tenant): the archived page's template still
// allowed a block type the registry no longer has, and the person was shown the developer's `[blocks.model]` text.
const GONE_TYPE = 'tenant-left-by-a-discarded-design';

test('ARCH a removed block type on the archived ALLOW list does not block the restore: the list follows today\'s design', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  await confirm(store, await planArchive(store, ARCH));
  for (const l of NYELVEK) {
    const doc = parse(files.get(archiveDocumentKey(ARCH, l))!);
    files.set(archiveDocumentKey(ARCH, l), JSON.stringify({ ...doc, allow: [...doc.allow, GONE_TYPE] }));
  }
  const blocksBefore = parse(files.get(archiveDocumentKey(ARCH, 'hu'))!).blocks;

  await confirm(store, await planRestore(store, ARCH));

  const restored = parse(files.get(documentPath(ARCH, 'hu'))!);
  assert.equal(restored.publishAt, null);
  assert.equal(restored.allow.includes(GONE_TYPE), false, 'the removed type stayed on the allow list');
  // the allow list is the template's property, not content: every block came back
  assert.deepEqual(restored.blocks, blocksBefore);
});

test('ARCH a BLOCK of a removed type refuses the restore with a fixed sentence, and the archive is untouched', { skip: TEST_STORE_SKIP }, async () => {
  const { store, files } = seeded();
  await confirm(store, await planArchive(store, ARCH));
  const doc = parse(files.get(archiveDocumentKey(ARCH, 'hu'))!);
  const archived = JSON.stringify({ ...doc, allow: [...doc.allow, GONE_TYPE], blocks: [...doc.blocks, { id: 'gone', type: GONE_TYPE, props: {} }] });
  files.set(archiveDocumentKey(ARCH, 'hu'), archived);

  for (const lang of ['hu', 'en'] as const) {
    await assert.rejects(planRestore(store, ARCH, undefined, lang), (e: unknown) => {
      assert.ok(e instanceof PageOpError, 'not the named refusal: the caller would show a failed save');
      const text = (e as Error).message;
      assert.doesNotMatch(text, /blocks\.model|blocks\.read|registry\.ts|BlockPropsByType|KNOWN_TYPES/, `${lang}: the developer text reached the person`);
      assert.doesNotMatch(text, new RegExp(GONE_TYPE), `${lang}: the sentence echoes the stored type`);
      return true;
    });
  }
  assert.equal(files.get(archiveDocumentKey(ARCH, 'hu')), archived, 'the archived document changed');
  assert.equal(files.has(documentPath(ARCH, 'hu')), false, 'a refused restore wrote the page');
});
