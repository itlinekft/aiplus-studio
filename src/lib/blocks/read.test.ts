import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { resetContentStoreForTests } from '../content-store/server.ts';
import { createFileStore } from '../content-store/store-file.ts';
import {
  allowIgazitas,
  documentKey,
  draftDocumentKey,
  isUnpublishedDocument,
  readDocument,
  readDocumentSlugs,
  readPublishedDocument,
  readPublishedDocumentSlugs,
  readPublishedPagePaths,
  readDraftDocument,
  resolvePage,
  dropUnknownTenantBlocks,
  UNKNOWN_TENANT_BLOCK_SKIPPED,
  validateStoredDocument,
} from './read.ts';
import { parsePageDocument } from './parse-page.ts';
import { contentStore } from '../content-store/server.ts';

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

// SELFTEST — `content-store-activation` 3.5.
//
// ⚠ AMIT EZ MÉR: hogy a tár-oldali betöltő UGYANOLYAN HANGOS, mint a lemezes. A
// `null` KIZÁRÓLAG a nem-létezés lehet; a törött JSON, az `allow`-eltérés és az
// érvénytelen blokk MIND dobás. Egy elnyelt hiba itt 404-et adna egy LÉTEZŐ lapra —
// a tartalom eltűnne, a build pedig zöld maradna.

const enc = (s: string) => new TextEncoder().encode(s);

/** Érvényes `l2-solution` dokumentum — az `allow` a sablonéval EGYEZŐ. */
function validDoc() {
  return {
    path: 'megoldasok/proba',
    template: 'l2-solution',
    allow: [
      'solution-definition',
      'solution-situation',
      'solution-build',
      'solution-modules',
      'solution-not-included',
      'solution-cases',
      'solution-figure',
      'solution-proof',
      'solution-faq',
      'solution-cta',
      'solution-prose',
      'solution-why-separate',
      'solution-video',
    ],
    blocks: [],
  };
}

async function storeWith(files: Record<string, string>) {
  const dir = makeTmpDir('blocks-read-');
  process.env.STUDIO_CONTENT_BACKEND = 'file';
  process.env.STUDIO_CONTENT_DIR = dir;
  resetContentStoreForTests();
  const store = createFileStore(dir);
  // ⚠ Az ÜRES commitot a tár JOGGAL utasítja el (`store-file.ts`): egy művelet
  // legalább egy írás. A üres eset itt legitim — a `null`-teszt épp üres tárat kér.
  if (Object.keys(files).length === 0) return dir;
  await store.commit(
    Object.entries(files).map(([path, body]) => ({ op: 'put' as const, path, bytes: enc(body) })),
    { message: 'seed' },
  );
  return dir;
}

test('3.5 a NEM LÉTEZŐ dokumentum `null` — és CSAK az', async () => {
  await storeWith({});
  assert.equal(await readDocument('megoldasok/nincs', 'hu'), null);
});

test('3.5 a kulcs a TARTALOM-GYÖKÉRHEZ relatív — nem `content/` prefixes', () => {
  // ⚠ Ha ide `content/pages/…` kerülne, a `file`-ág `content/content/pages/…`-t
  // keresne, a `git`-ág pedig a tár-repó rossz mélységét. A két backend csak így
  // ad UGYANARRA a kulcsra ugyanazt.
  assert.equal(documentKey('megoldasok/x', 'hu'), 'pages/megoldasok__x.hu.json');
  assert.equal(documentKey('megoldasok', 'en'), 'pages/megoldasok.en.json');
});

test('3.5 az ÉRVÉNYES dokumentum végigmegy — a kapu nem csak dobni tud', async () => {
  // Ennek a párja az összes dobás-teszt alább: ha ez is bukna, a pirosak a betöltő
  // általános töröttségét mérnék, nem a hangos-hiba szabályt.
  await storeWith({ 'pages/megoldasok__proba.hu.json': JSON.stringify(validDoc()) });
  const doc = await readDocument('megoldasok/proba', 'hu');
  assert.equal(doc?.path, 'megoldasok/proba');
});

test('3.5 a TÖRÖTT JSON DOB — nem `null`', async () => {
  await storeWith({ 'pages/megoldasok__proba.hu.json': '{ ez nem json' });
  await assert.rejects(() => readDocument('megoldasok/proba', 'hu'), /nem értelmezhető JSON/);
});

test('3.5 az `allow`-ELTÉRÉS DOB, és megnevezi a fölös/hiányzó típust', async () => {
  const doc = { ...validDoc(), allow: [...validDoc().allow, 'solution-branch-cards'] };
  await storeWith({ 'pages/megoldasok__proba.hu.json': JSON.stringify(doc) });
  await assert.rejects(
    () => readDocument('megoldasok/proba', 'hu'),
    /ELTÉR a sablonétól.*Fölös: solution-branch-cards/s,
  );
});

test('7.2 bérlő-típus eltérés: a téma listája az irányadó, a mag-típus eltérése továbbra is dob', () => {
  const doc = { ...validDoc(), allow: [...validDoc().allow, 'tenant-regi'] } as never as Parameters<typeof allowIgazitas>[0];
  const tema = [...validDoc().allow, 'tenant-nyito', 'tenant-projektek'];
  // The published page carries the old theme's tenant type; the preview's theme has two other ones.
  const igazitott = allowIgazitas(doc, 'megoldasok/proba', 'hu', tema);
  assert.deepEqual([...igazitott.allow].sort(), [...tema].sort());
  // Already equal: the same object comes back.
  const egyezo = { ...doc, allow: tema };
  assert.equal(allowIgazitas(egyezo, 'megoldasok/proba', 'hu', tema), egyezo);
  // A core type missing or extra still throws, by name.
  const hiany = { ...doc, allow: tema.filter((t) => t !== 'solution-definition') };
  assert.throws(() => allowIgazitas(hiany, 'megoldasok/proba', 'hu', tema), /Hiányzó: solution-definition/);
  const folos = { ...doc, allow: [...tema, 'solution-branch-cards'] };
  assert.throws(() => allowIgazitas(folos, 'megoldasok/proba', 'hu', tema), /Fölös: solution-branch-cards/);
});

test('3.5 az ISMERETLEN blokktípus DOB — a `validatePage` itt is lefut', async () => {
  const doc = { ...validDoc(), blocks: [{ id: 'b1', type: 'solution-kacsa', props: {} }] };
  await storeWith({ 'pages/megoldasok__proba.hu.json': JSON.stringify(doc) });
  await assert.rejects(() => readDocument('megoldasok/proba', 'hu'), /kacsa/);
});

test('3.5 a slug-lista a prefixre szűkít és RENDEZ', async () => {
  await storeWith({
    'pages/megoldasok__b.hu.json': JSON.stringify(validDoc()),
    'pages/megoldasok__a.hu.json': JSON.stringify(validDoc()),
    'pages/megoldasok__a.en.json': JSON.stringify(validDoc()),
    'pages/masik__c.hu.json': JSON.stringify(validDoc()),
    'pages/megoldasok.hu.json': JSON.stringify(validDoc()),
  });
  // ⚠ A nyelvi változatok EGY slugot adnak, a szülő-lap maga NEM slug, és a másik
  // fa nem szivárog be.
  assert.deepEqual(await readDocumentSlugs('megoldasok'), ['a', 'b']);
});

// ── NYILVÁNOS OLVASÁS — a draft és a visszavont lap a látogatónak NINCS ──────────────
//
// ⚠ AMIT EZ MÉR: a `publishAt: null` (draft, visszavont) és a jövőbeli dátum (ütemezett)
// a nyilvános olvasón `null`, a Studio olvasóján (`readDocument`) viszont MEGVAN. Előtte
// a nyilvános route a `readDocument`-et hívta, és a visszavont lap 200-zal élt tovább.

const NOW = new Date('2026-09-25T12:00:00Z');

test('PUB a HIÁNYZÓ `publishAt` publikált — a nyilvános olvasó visszaadja', async () => {
  await storeWith({ 'pages/megoldasok__proba.hu.json': JSON.stringify(validDoc()) });
  assert.equal((await readPublishedDocument('megoldasok/proba', 'hu', NOW))?.path, 'megoldasok/proba');
  assert.equal(await isUnpublishedDocument('megoldasok/proba', 'hu', NOW), false);
});

test('PUB a DRAFT (`publishAt: null`) a nyilvános olvasón `null`, a Studio-olvasón megvan', async () => {
  await storeWith({
    'pages/megoldasok__proba.hu.json': JSON.stringify({ ...validDoc(), publishAt: null }),
  });
  assert.equal(await readPublishedDocument('megoldasok/proba', 'hu', NOW), null);
  assert.notEqual(await readDocument('megoldasok/proba', 'hu'), null);
  assert.equal(await isUnpublishedDocument('megoldasok/proba', 'hu', NOW), true);
});

test('PUB az ÜTEMEZETT (jövőbeli `publishAt`) lap még nem nyilvános', async () => {
  await storeWith({
    'pages/megoldasok__proba.hu.json': JSON.stringify({ ...validDoc(), publishAt: '2026-12-01T00:00:00Z' }),
  });
  assert.equal(await readPublishedDocument('megoldasok/proba', 'hu', NOW), null);
});

test('PUB a dokumentum NÉLKÜLI (kódban élő) lap nem „nem publikált" — a sitemap nem ejti ki', async () => {
  await storeWith({});
  assert.equal(await isUnpublishedDocument('oktatas', 'hu', NOW), false);
});

test('PUB a publikált slug-lista NYELVENKÉNT szűr', async () => {
  await storeWith({
    'pages/megoldasok__a.hu.json': JSON.stringify(validDoc()),
    'pages/megoldasok__a.en.json': JSON.stringify({ ...validDoc(), publishAt: null }),
    'pages/megoldasok__b.hu.json': JSON.stringify({ ...validDoc(), publishAt: null }),
  });
  assert.deepEqual(await readPublishedDocumentSlugs('megoldasok', 'hu', NOW), ['a']);
  assert.deepEqual(await readPublishedDocumentSlugs('megoldasok', 'en', NOW), []);
});

test('2.2 a publikált lap-utak az EGÉSZ fáról, nyelvenként; draft és ütemezett kimarad', async () => {
  const c = (path: string, extra: object = {}) => JSON.stringify({ ...validDoc(), path, ...extra });
  await storeWith({
    'pages/megoldasok.hu.json': c('megoldasok'),
    'pages/megoldasok__a.hu.json': c('megoldasok/a'),
    'pages/megoldasok__a.en.json': c('megoldasok/a'),
    'pages/oktatas__melyebb__lap.hu.json': c('oktatas/melyebb/lap'),
    'pages/vazlat.hu.json': c('vazlat', { publishAt: null }),
    'pages/kesobb.hu.json': c('kesobb', { publishAt: '2026-12-01T00:00:00Z' }),
  });
  assert.deepEqual(await readPublishedPagePaths('hu', NOW), ['megoldasok', 'megoldasok/a', 'oktatas/melyebb/lap']);
  assert.deepEqual(await readPublishedPagePaths('en', NOW), ['megoldasok/a']);
});

// ── page-draft-layer 1.2, 1.3 ────────────────────────────────────────────────────────────

/** A memoizált tár `read`-hívásainak kulcsai — a „nem olvas" állítás EZT méri, nem az eredményt. */
function olvasasNaplo(): string[] {
  const naplo: string[] = [];
  const { store } = contentStore();
  const eredeti = store.read.bind(store);
  (store as { read: typeof store.read }).read = async (k: string) => {
    naplo.push(k);
    return eredeti(k);
  };
  return naplo;
}

const kozepes = (cim: string) => JSON.stringify({ ...validDoc(), seo: { title: cim, description: 'd' } });

test('D1 a draft-kulcs lapos, a publikált fájlnevével, `pages-draft/` előtaggal', () => {
  assert.equal(draftDocumentKey('megoldasok/gyartoszoftver', 'hu'), 'pages-draft/megoldasok__gyartoszoftver.hu.json');
  assert.equal(documentKey('/megoldasok/gyartoszoftver/', 'hu'), 'pages/megoldasok__gyartoszoftver.hu.json');
});

test('1.2 draft van → a feloldó a draftot adja, `source: draft`', async () => {
  await storeWith({
    'pages/megoldasok__proba.hu.json': kozepes('publikált'),
    'pages-draft/megoldasok__proba.hu.json': kozepes('draft'),
  });
  const r = await resolvePage('megoldasok/proba', 'hu', { draft: true });
  assert.equal(r?.source, 'draft');
  assert.equal(r?.doc.seo?.title, 'draft');
  assert.equal((await readDraftDocument('megoldasok/proba', 'hu'))?.seo?.title, 'draft');
});

test('1.2 draft nincs → a feloldó a publikáltat adja, hiba nélkül (AC-6)', async () => {
  await storeWith({ 'pages/megoldasok__proba.hu.json': kozepes('publikált') });
  const r = await resolvePage('megoldasok/proba', 'hu', { draft: true });
  assert.equal(r?.source, 'published');
  assert.equal(r?.doc.seo?.title, 'publikált');
});

test('1.2 `{ draft: false }` a draft-kulcsra NEM olvas', async () => {
  await storeWith({
    'pages/megoldasok__proba.hu.json': kozepes('publikált'),
    'pages-draft/megoldasok__proba.hu.json': kozepes('draft'),
  });
  const naplo = olvasasNaplo();
  const r = await resolvePage('megoldasok/proba', 'hu', { draft: false });
  assert.equal(r?.source, 'published');
  assert.deepEqual(naplo.filter((k) => k.startsWith('pages-draft/')), [], 'a draft: false draftot olvasott');
});

test('1.3 a NYILVÁNOS út draftos lapon 0 `pages-draft/` olvasást indít (AC-3)', async () => {
  await storeWith({
    'pages/megoldasok__proba.hu.json': kozepes('publikált'),
    'pages-draft/megoldasok__proba.hu.json': kozepes('draft'),
  });
  const naplo = olvasasNaplo();
  const doc = await readPublishedDocument('megoldasok/proba', 'hu', NOW);
  await readPublishedPagePaths('hu', NOW);
  assert.equal(doc?.seo?.title, 'publikált');
  assert.ok(naplo.length > 0, 'a napló nem mért semmit — a hám nem kapaszkodott a tárra');
  assert.deepEqual(naplo.filter((k) => k.startsWith('pages-draft/')), [], 'a nyilvános út draftot olvasott');
});

test('HP-01 a hidden page is not validated on the public path; the editor path still throws', async () => {
  // the design installer's hidden copy on a site being built: block types only the unreleased design knows
  const hidden = { ...validDoc(), path: 'rejtett', publishAt: null, blocks: [{ id: 'a', type: 'tenant-ismeretlen', props: {} }] };
  const published = { ...validDoc(), path: 'kint', blocks: [{ id: 'a', type: 'tenant-ismeretlen', props: {} }] };
  await storeWith({
    [documentKey('rejtett', 'hu')]: JSON.stringify(hidden),
    [documentKey('kint', 'hu')]: JSON.stringify(published),
    [documentKey('megoldasok/proba', 'hu')]: JSON.stringify(validDoc()),
  });
  assert.equal(await readPublishedDocument('rejtett', 'hu'), null);
  assert.equal(await isUnpublishedDocument('rejtett', 'hu'), true);
  await assert.rejects(readDocument('rejtett', 'hu'), /tenant-ismeretlen/);
  // `live-block-types` D5: the PUBLISHED page with the same block no longer fails the public read (it is returned
  // without the block, measured below); the editor path and `isUnpublishedDocument` stay strict.
  await assert.rejects(readDocument('kint', 'hu'), /tenant-ismeretlen/);
  await assert.rejects(isUnpublishedDocument('kint', 'hu'), /tenant-ismeretlen/);
  const warnings = await capturedWarnings(async () => {
    assert.deepEqual((await readPublishedDocument('kint', 'hu'))?.blocks, []);
    assert.deepEqual(await readPublishedPagePaths('hu'), ['kint', 'megoldasok/proba']);
  });
  assert.equal(warnings.length, 2);
});

// ── LBT = live-block-types 2.2 (design D5): the public read drops unknown tenant blocks, and nothing else ──────────────
//
// What this measures: a published page whose stored document holds a tenant block the running build does not have
// (the Studio build knows it, the live build not yet) is returned WITHOUT that block, with one log line. Everything
// 3.5 says stays true: an unknown core type, broken JSON, an allow-list drift and a duplicate id still throw, and the
// Studio read and the draft write do not tolerate the block. Type names and texts here are made up.

/** Runs `run` with `console.warn` captured; the lines it wrote come back, and the real one is put back. */
async function capturedWarnings(run: () => Promise<void>): Promise<string[]> {
  const lines: string[] = [];
  const real = console.warn;
  console.warn = (...args: unknown[]) => void lines.push(args.map(String).join(' '));
  try {
    await run();
  } finally {
    console.warn = real;
  }
  return lines;
}

const KEY = 'pages/megoldasok__proba.hu.json';
const known = (id: string) => ({ id, type: 'solution-definition', props: { title: 'Known section' } });
const unknownTenant = (id: string, type = 'tenant-meretek') => ({ id, type, props: { title: 'Invented size chart text' } });

test('LBT-2.2 an unknown tenant block is dropped on the public read, the rest is returned, one log line says so', async () => {
  // The Studio build stored the page with its own allow list, the tenant type included.
  const doc = { ...validDoc(), allow: [...validDoc().allow, 'tenant-meretek'], blocks: [known('a'), unknownTenant('b'), known('c'), unknownTenant('d')] };
  await storeWith({ [KEY]: JSON.stringify(doc) });
  const warnings = await capturedWarnings(async () => {
    const read = await readPublishedDocument('megoldasok/proba', 'hu', NOW);
    assert.deepEqual(read?.blocks.map((b) => b.id), ['a', 'c']);
    assert.ok(!(read?.allow as readonly string[]).includes('tenant-meretek'), "the allow list is the running build's");
  });
  assert.equal(warnings.length, 1, 'one line per read, not one per block');
  assert.ok(warnings[0].includes(UNKNOWN_TENANT_BLOCK_SKIPPED));
  assert.match(warnings[0], /path=megoldasok\/proba locale=hu count=2 types=tenant-meretek$/);
  assert.ok(!warnings[0].includes('Invented'), 'the log line carries no content of the block');
});

test('LBT-2.2 a page without a tenant block is returned as before, with no log line', async () => {
  await storeWith({ [KEY]: JSON.stringify({ ...validDoc(), blocks: [known('a')] }) });
  const warnings = await capturedWarnings(async () => {
    assert.deepEqual((await readPublishedDocument('megoldasok/proba', 'hu', NOW))?.blocks.map((b) => b.id), ['a']);
  });
  assert.deepEqual(warnings, []);
});

test('LBT-2.2 a legacy `berlo-` name is mapped first, then dropped and logged under its `tenant-` name', async () => {
  await storeWith({ [KEY]: JSON.stringify({ ...validDoc(), blocks: [known('a'), unknownTenant('b', 'berlo-meretek')] }) });
  const warnings = await capturedWarnings(async () => {
    assert.deepEqual((await readPublishedDocument('megoldasok/proba', 'hu', NOW))?.blocks.map((b) => b.id), ['a']);
  });
  assert.match(warnings[0], /count=1 types=tenant-meretek$/);
});

test('LBT-2.2 a type name outside the tenant name shape is dropped too, and never written to the log', async () => {
  await storeWith({ [KEY]: JSON.stringify({ ...validDoc(), blocks: [known('a'), unknownTenant('b', 'tenant-Invented Free Text')] }) });
  const warnings = await capturedWarnings(async () => {
    assert.deepEqual((await readPublishedDocument('megoldasok/proba', 'hu', NOW))?.blocks.map((b) => b.id), ['a']);
  });
  assert.match(warnings[0], /count=1 types=tenant-\(malformed\)$/);
  assert.ok(!warnings[0].includes('Invented'));
});

test('LBT-2.2 a tenant type the build registers but the template does not allow is dropped; a registered and allowed one stays', () => {
  // Pure, with its own lists: the reference tenant registers no tenant type, so the store path cannot produce this case.
  const doc = parsePageDocument(
    JSON.stringify({ ...validDoc(), blocks: [known('a'), unknownTenant('b', 'tenant-size-chart'), unknownTenant('c', 'tenant-gallery'), unknownTenant('d', 'tenant-nowhere')] }),
  );
  const registered = [...validDoc().allow, 'tenant-size-chart', 'tenant-gallery'];
  const allowed = [...validDoc().allow, 'tenant-gallery'];
  const { doc: kept, dropped } = dropUnknownTenantBlocks(doc, registered, allowed);
  assert.deepEqual(kept.blocks.map((b) => b.id), ['a', 'c']);
  assert.deepEqual(dropped, ['tenant-size-chart', 'tenant-nowhere']);
  // Nothing to drop: the same object comes back.
  const clean = parsePageDocument(JSON.stringify({ ...validDoc(), blocks: [known('a'), unknownTenant('c', 'tenant-gallery')] }));
  assert.equal(dropUnknownTenantBlocks(clean, registered, allowed).doc, clean);
});

test('LBT-2.2 an unknown CORE type is never dropped: pure and on the public read it still throws', async () => {
  const typo = { id: 'b', type: 'solution-faqq', props: {} };
  const pure = parsePageDocument(JSON.stringify({ ...validDoc(), blocks: [known('a'), typo] }));
  assert.equal(dropUnknownTenantBlocks(pure, validDoc().allow, validDoc().allow).doc, pure);

  await storeWith({ [KEY]: JSON.stringify({ ...validDoc(), blocks: [known('a'), typo] }) });
  await assert.rejects(() => readPublishedDocument('megoldasok/proba', 'hu', NOW), /Ismeretlen blokktípus: "solution-faqq"/);
  await assert.rejects(() => readPublishedPagePaths('hu', NOW), /solution-faqq/);

  // Next to an unknown tenant block too: the tenant block goes, the typo still fails the page.
  await storeWith({ [KEY]: JSON.stringify({ ...validDoc(), blocks: [known('a'), unknownTenant('t'), typo] }) });
  await capturedWarnings(async () => {
    await assert.rejects(() => readPublishedDocument('megoldasok/proba', 'hu', NOW), /solution-faqq/);
  });
});

test('LBT-2.2 every other fault still throws on the public read: broken JSON, allow drift, a duplicate id', async () => {
  await storeWith({ [KEY]: '{ this is not json' });
  await assert.rejects(() => readPublishedDocument('megoldasok/proba', 'hu', NOW), /nem értelmezhető JSON/);
  await assert.rejects(() => readPublishedPagePaths('hu', NOW), /nem értelmezhető JSON/);

  const drift = { ...validDoc(), allow: [...validDoc().allow, 'solution-branch-cards'], blocks: [unknownTenant('t')] };
  await storeWith({ [KEY]: JSON.stringify(drift) });
  await capturedWarnings(async () => {
    await assert.rejects(() => readPublishedDocument('megoldasok/proba', 'hu', NOW), /Fölös: solution-branch-cards/);
  });

  await storeWith({ [KEY]: JSON.stringify({ ...validDoc(), blocks: [known('a'), unknownTenant('t'), known('a')] }) });
  await capturedWarnings(async () => {
    await assert.rejects(() => readPublishedDocument('megoldasok/proba', 'hu', NOW), /ÜTKÖZŐ blokk-azonosító: "a"/);
  });

  // A block that is not an object is not this step's to judge: the read throws, it does not return a page.
  await storeWith({ [KEY]: JSON.stringify({ ...validDoc(), blocks: [null, unknownTenant('t')] }) });
  await capturedWarnings(async () => {
    await assert.rejects(() => readPublishedDocument('megoldasok/proba', 'hu', NOW));
  });
});

test('LBT-2.2 the Studio read and the draft write stay strict on the same document', async () => {
  const doc = { ...validDoc(), blocks: [known('a'), unknownTenant('b')] };
  await storeWith({ [KEY]: JSON.stringify(doc), 'pages-draft/megoldasok__proba.hu.json': JSON.stringify(doc) });
  const warnings = await capturedWarnings(async () => {
    await assert.rejects(() => readDocument('megoldasok/proba', 'hu'), /Ismeretlen blokktípus: "tenant-meretek"/);
    await assert.rejects(() => readDraftDocument('megoldasok/proba', 'hu'), /Ismeretlen blokktípus: "tenant-meretek"/);
    await assert.rejects(() => resolvePage('megoldasok/proba', 'hu', { draft: false }), /tenant-meretek/);
    // the draft write runs this same validation
    assert.throws(() => validateStoredDocument(parsePageDocument(JSON.stringify(doc)), 'megoldasok/proba', 'hu'), /tenant-meretek/);
  });
  assert.deepEqual(warnings, [], 'a strict read drops nothing, so it logs no drop');
});

test('LBT-2.2 the published path list keeps the page; `isUnpublishedDocument` stays strict', async () => {
  const c = (path: string, extra: object = {}) => JSON.stringify({ ...validDoc(), path, ...extra });
  await storeWith({
    'pages/megoldasok__a.hu.json': c('megoldasok/a', { blocks: [known('a'), unknownTenant('b')] }),
    'pages/megoldasok__b.hu.json': c('megoldasok/b'),
    // hidden: decided before the tolerant step, so nothing is dropped or logged for it
    'pages/megoldasok__c.hu.json': c('megoldasok/c', { publishAt: null, blocks: [unknownTenant('b')] }),
  });
  const warnings = await capturedWarnings(async () => {
    assert.deepEqual(await readPublishedPagePaths('hu', NOW), ['megoldasok/a', 'megoldasok/b']);
    assert.deepEqual(await readPublishedDocumentSlugs('megoldasok', 'hu', NOW), ['a', 'b']);
  });
  assert.equal(warnings.length, 2);
  assert.ok(warnings.every((w) => w.includes('path=megoldasok/a ')));
  // It is asked only after the public read returned null, which it does not for this page; asked anyway, it throws.
  await assert.rejects(() => isUnpublishedDocument('megoldasok/a', 'hu', NOW), /tenant-meretek/);
  assert.equal(await isUnpublishedDocument('megoldasok/c', 'hu', NOW), true);
});
