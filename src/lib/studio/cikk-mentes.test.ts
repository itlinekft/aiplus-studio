import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import { ContentStoreConflictError, ContentStoreOutcomeUnknownError, type ContentStore } from '../content-store/contract.ts';
import { failingWrites, githubInternalError } from './__fixtures__/store-host-error.ts';
import { resolveCopy } from '../copy-resolver.ts';
import type { ArticleDocument } from '../cms/article-document.ts';
import { articleDraftKey, articleKey } from '../cms/article-read.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { irCikkBlokkot, setArticleFields, setArticleTags, letrehozCikket, siteTags, type CikkFuggosegek } from './cikk-mentes.ts';
import { mcpNext } from './mcp-copy.ts';
import type { EditorRole, Subject, SubjectOrigin } from './types.ts';

/**
 * SELFTEST — A DRAFT-FEGYELEM — `studio-native-articles` 5.1–5.3.
 *
 * A tárgy nem az, hogy az írás sikerül. Az, hogy **publikálni nem lehet**, és hogy a
 * **publikált cikkhez gépi úton nem lehet hozzányúlni** — mindkettő a hívó oldaláról
 * NEVESÍTVE, mert egy puszta „nem szabad" mellett a hívó ugyanazt a bukó hívást ismétli.
 */

const alany = (origin: SubjectOrigin = 'machine', role: EditorRole = 'szerkeszto'): Subject => ({
  origin,
  editor: {
    id: origin === 'machine' ? 'agent-1' : 'ember-1',
    kind: 'human',
    email: 'a@pelda.hu',
    displayName: 'Próba Szerkesztő',
    role,
    status: 'active',
    tokenVersion: 1,
    secrets: [],
  },
});

/** ⚠ RÖGZÍTETT óra: enélkül az `updatedAt`-ra tett állítás a futási időt mérné. */
const ORA = new Date('2026-09-25T10:00:00.000Z');

const TORZS = ['## Első szakasz', '', 'A futás 26 változást hozott.', '', '## Második', '', 'Itt a vége.'].join('\n');

function kornyezet(subject: Subject = alany(), store?: ContentStore) {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-cikk-'));
  const valodi = store ?? createFileStore(gyoker);
  const backend = createMemoryAuditBackend();
  const f: CikkFuggosegek = { store: valodi, subject, audit: { backend }, most: () => ORA };
  return { gyoker, store: valodi, backend, f, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

async function olvas(store: ContentStore, slug: string): Promise<ArticleDocument | null> {
  const d = await store.read(articleKey(slug));
  return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as ArticleDocument);
}

async function olvasDraft(store: ContentStore, slug: string): Promise<ArticleDocument | null> {
  const d = await store.read(articleDraftKey(slug));
  return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as ArticleDocument);
}

/** Bájtok — a „változatlan maradt" állításokhoz. */
async function bajtok(store: ContentStore, slug: string): Promise<string> {
  const d = await store.read(articleKey(slug));
  return d === null ? '' : new TextDecoder().decode(d.bytes);
}

async function letezoCikk(
  k: ReturnType<typeof kornyezet>,
  felul: Partial<ArticleDocument> = {},
): Promise<void> {
  const doc: ArticleDocument = {
    slug: 'proba-cikk',
    title: 'Próba',
    summary: 'Egy mondat.',
    body: TORZS,
    publishAt: null,
    updatedAt: null,
    type: 'article',
    ...felul,
  };
  await k.store.commit(
    [
      {
        op: 'put',
        path: articleKey(doc.slug),
        bytes: new TextEncoder().encode(`${JSON.stringify(doc, null, 2)}\n`),
      },
    ],
    { message: 'teszt-előkészítés' },
  );
}

// ── 5.1 — AZ ÚJ CIKK DRAFTKÉNT SZÜLETIK ─────────────────────────────────────

test('⚠⚠ 5.1 — a létrehozott cikk `publishAt`-ja NULL, és `type: article`', async () => {
  const k = kornyezet();
  try {
    const v = await letrehozCikket(k.f, {
      slug: 'uj-cikk',
      title: 'Új cikk',
      summary: 'Lead.',
      body: TORZS,
    });
    assert.equal(v.ok, true, `a létrehozás bukott: ${JSON.stringify(v)}`);

    const doc = await olvas(k.store, 'uj-cikk');
    assert.ok(doc !== null, 'a dokumentum nem került a tárba');
    assert.equal(doc.publishAt, null, 'a létrehozott cikk NEM draft — ez az 5.1 bukása');
    assert.equal(doc.updatedAt, null);
    assert.equal(doc.type, 'article');
    assert.equal(doc.body, TORZS, 'a törzs nem bájtazonos a kapottal');
  } finally {
    k.takarit();
  }
});

test('⚠⚠ 5.1 — a `publishAt` NEM PARAMÉTER: a forrásban egyetlen értéke van, a `null`', () => {
  /*
   * Ez a teszt az, ami a 5.1-et SZERKEZETILEG tartja. A fenti állítás egy ELLENŐRZÉSSEL
   * is teljesülne („ha jött publishAt, utasítsd el") — és egy ellenőrzést a következő
   * szerző kikerülhetne egy második belépési ponttal. A hiányzó paramétert nem lehet
   * kikerülni, csak megírni.
   */
  const forras = readFileSync(new URL('./cikk-mentes.ts', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

  // ⚠ SOR ELEJI értékadás: a `publishAt:` a hiba-ÜZENETBEN is szerepel (az elutasítás
  // kiírja a cikk publikálási dátumát), és az nem értékadás.
  const ertekadasok = [...forras.matchAll(/^\s*publishAt:\s*([^,\n]+)/gm)].map((m) => m[1].trim());
  assert.deepEqual(ertekadasok, ['null'], `a publishAt más értéket is kap: ${ertekadasok.join(' | ')}`);
  assert.ok(!/publishAt\??:/.test(forras.split('export async function letrehozCikket')[1]?.split('): Promise')[0] ?? ''),
    'a létrehozó BEMENETE hordoz publishAt mezőt');
});

test('5.1 — a válasz FRISS blokk-listát hordoz, hogy a hívó azonnal javíthasson', async () => {
  const k = kornyezet();
  try {
    const v = await letrehozCikket(k.f, { slug: 'uj-cikk', title: 'C', summary: 'L.', body: TORZS });
    assert.equal(v.ok, true);
    if (!v.ok) return;
    assert.deepEqual(v.blocks.map((b) => b.id), ['elso-szakasz', 'p2', 'masodik', 'p4']);
    assert.ok(v.verzio.length > 0, 'nincs tár-verzió a válaszban');
  } finally {
    k.takarit();
  }
});

test('⚠ a rossz alakú szlug NEVESÍTVE elutasítva — a `.html` a route-é', async () => {
  const k = kornyezet();
  try {
    for (const rossz of ['proba.html', 'Proba', 'két szó', '-vezeto-kotojel']) {
      const v = await letrehozCikket(k.f, { slug: rossz, title: 'C', summary: 'L.', body: TORZS });
      assert.equal(v.ok, false, `${rossz}: átment`);
      if (v.ok) continue;
      assert.equal(v.error, 'invalid_slug');
      assert.match(v.nextStep, /kiterjesztés/i, 'a kilábalás nem mondja meg, mi a helyes alak');
    }
  } finally {
    k.takarit();
  }
});

test('⚠⚠ a LÉTEZŐ szlugra írás elutasítva — a felülírás NÉMA adatvesztés volna', async () => {
  const k = kornyezet();
  try {
    await letezoCikk(k);
    const elotte = await bajtok(k.store, 'proba-cikk');

    const v = await letrehozCikket(k.f, {
      slug: 'proba-cikk',
      title: 'Másik',
      summary: 'Másik lead.',
      body: '## Teljesen más\n',
    });
    assert.equal(v.ok, false);
    if (v.ok) return;
    assert.equal(v.error, 'article_exists');
    assert.match(v.nextStep, /blokk/i, 'a kilábalás nem nevezi meg a helyes eszközt');
    assert.equal(await bajtok(k.store, 'proba-cikk'), elotte, 'a létező cikk MEGVÁLTOZOTT');
  } finally {
    k.takarit();
  }
});

// ── 5.2 — A PUBLIKÁLT ÉS AZ ÜTEMEZETT CIKK ÉRINTHETETLEN ────────────────────

// ── article-lifecycle D3 — A PUBLIKÁLT CIKK ÍRÁSA A DRAFTBA MEGY (BREAKING, szándékos) ──
// Korábban elutasított volt, és a kilábalás „rejtsék el" volt — egy elírás miatt tűnt volna el a
// cikk a látogató elől. A spec MÓDOSULT (`content-articles` „Az új cikk draftként születik").

for (const [nev, publishAt] of [
  ['PUBLIKÁLT', '2026-01-01T00:00:00.000Z'],
  ['ÜTEMEZETT', '2027-01-01T00:00:00.000Z'],
] as const) {
  test(`AC-1 a ${nev} cikk írása a DRAFTBA megy — az élő cikk BÁJTRA változatlan`, async () => {
    const k = kornyezet();
    try {
      await letezoCikk(k, { publishAt });
      const elotte = await bajtok(k.store, 'proba-cikk');

      const v = await irCikkBlokkot(k.f, { slug: 'proba-cikk', blokkId: 'p2', szoveg: 'Új szöveg.' });
      assert.equal(v.ok, true, JSON.stringify(v));
      if (!v.ok) return;
      assert.equal(v.draft, true);
      assert.match(v.uzenet ?? '', /élő cikk változatlan/);
      assert.match(v.uzenet ?? '', /Publikálás…/, 'a válasz nem nevezi meg a következő lépést');

      assert.equal(await bajtok(k.store, 'proba-cikk'), elotte, 'az ÉLŐ cikk megváltozott');
      const draft = await olvasDraft(k.store, 'proba-cikk');
      assert.ok(draft !== null, 'nem keletkezett draft');
      assert.match(draft.body, /Új szöveg\./);
      assert.equal(draft.publishAt, publishAt, 'a draft a láthatóságot is megváltoztatta');
    } finally {
      k.takarit();
    }
  });
}

test('AC-1 a második írás a DRAFTRA épül — az első írás nem vész el', async () => {
  const k = kornyezet();
  try {
    await letezoCikk(k, { publishAt: '2026-01-01T00:00:00.000Z' });
    assert.equal((await irCikkBlokkot(k.f, { slug: 'proba-cikk', blokkId: 'p2', szoveg: 'Első javítás.' })).ok, true);
    assert.equal((await irCikkBlokkot(k.f, { slug: 'proba-cikk', blokkId: 'p4', szoveg: 'Második javítás.' })).ok, true);
    const draft = await olvasDraft(k.store, 'proba-cikk');
    assert.match(draft?.body ?? '', /Első javítás\./, 'a második írás az ÉLŐBŐL indult, és törölte az elsőt');
    assert.match(draft?.body ?? '', /Második javítás\./);
  } finally {
    k.takarit();
  }
});

// ── A BLOKK-ÍRÁS, DRAFTON ───────────────────────────────────────────────────

test('a DRAFT cikk blokkja átírható, és minden MÁS blokk bájtazonos marad', async () => {
  const k = kornyezet();
  try {
    await letezoCikk(k);
    const v = await irCikkBlokkot(k.f, {
      slug: 'proba-cikk',
      blokkId: 'p2',
      szoveg: 'A futás 26 változást hozott 7 óra alatt.',
    });
    assert.equal(v.ok, true, `a draft-írás bukott: ${JSON.stringify(v)}`);

    const doc = await olvasDraft(k.store, 'proba-cikk');
    assert.ok(doc !== null, 'az írás nem a draftba ment');
    assert.equal((await olvas(k.store, 'proba-cikk'))?.body, TORZS, 'az élő cikk megváltozott');
    assert.equal(
      doc.body,
      TORZS.replace('A futás 26 változást hozott.', 'A futás 26 változást hozott 7 óra alatt.'),
    );
    // ⚠ A `updatedAt` a BEADOTT órából jön, nem a futás idejéből.
    assert.equal(doc.updatedAt, ORA.toISOString());
    assert.equal(doc.publishAt, null, 'az írás publikálta a draftot');
  } finally {
    k.takarit();
  }
});

test('⚠ a blokk-szintű elutasítások VÁLTOZATLANUL jutnak a hívóhoz', async () => {
  const k = kornyezet();
  try {
    await letezoCikk(k);
    const esetek: [string, string, string][] = [
      ['nincs-ilyen-blokk', 'Szöveg.', 'unknown_block'],
      ['p2', '   ', 'empty_text'],
      ['p2', 'Egy.\n\nKettő.', 'blank_line'],
    ];
    for (const [blokkId, szoveg, kod] of esetek) {
      const v = await irCikkBlokkot(k.f, { slug: 'proba-cikk', blokkId, szoveg });
      assert.equal(v.ok, false, `${kod}: átment`);
      if (v.ok) continue;
      assert.equal(v.error, kod);
      assert.ok(v.nextStep.length > 0, `${kod}: nincs kilábalás`);
    }
    // ⚠ Egyik elutasítás sem nyúlt a dokumentumhoz.
    const doc = await olvas(k.store, 'proba-cikk');
    assert.equal(doc?.body, TORZS);
  } finally {
    k.takarit();
  }
});

test('⚠ az ISMERETLEN cikk írása nevesítve bukik, és a létrehozásra irányít', async () => {
  const k = kornyezet();
  try {
    const v = await irCikkBlokkot(k.f, { slug: 'nincs-ilyen', blokkId: 'p1', szoveg: 'Szöveg.' });
    assert.equal(v.ok, false);
    if (v.ok) return;
    assert.equal(v.error, 'unknown_article');
    assert.match(v.nextStep, /hozd\s+létre/i);
  } finally {
    k.takarit();
  }
});

// ── A JOG ÉS A TÁR FALAI ────────────────────────────────────────────────────

test('⚠ `content.write` NÉLKÜL egyik művelet sem ír — és a válasz nem dobás', async () => {
  const k = kornyezet(alany('human', 'olvaso'));
  try {
    const a = await letrehozCikket(k.f, { slug: 'uj', title: 'C', summary: 'L.', body: TORZS });
    assert.equal(a.ok, false);
    if (!a.ok) assert.equal(a.error, 'nincs_jogosultsag');

    const b = await irCikkBlokkot(k.f, { slug: 'uj', blokkId: 'p1', szoveg: 'X.' });
    assert.equal(b.ok, false);
    if (!b.ok) assert.equal(b.error, 'nincs_jogosultsag');

    assert.equal(await olvas(k.store, 'uj'), null, 'jog nélkül is keletkezett dokumentum');
  } finally {
    k.takarit();
  }
});

test('⚠ a GÉP-alany ÍRHAT (ez a felület lényege) — csak publikálni nem tud', async () => {
  const k = kornyezet(alany('machine', 'admin'));
  try {
    const v = await letrehozCikket(k.f, { slug: 'gepi', title: 'C', summary: 'L.', body: TORZS });
    assert.equal(v.ok, true, 'a gép-alany nem tudott draftot létrehozni');
    const doc = await olvas(k.store, 'gepi');
    // ⚠ ADMIN szerep, GÉP eredet: a `content.publish` a feloldásban esik ki, tehát a
    // publikálás akkor sem történhet meg, ha a megbízó ember admin.
    assert.equal(doc?.publishAt, null);
  } finally {
    k.takarit();
  }
});

test('⚠ a TÁR-KONFLIKTUS nevesített válasz lesz, nem felszálló kivétel', async () => {
  const k = kornyezet();
  try {
    await letezoCikk(k);
    const utkozo: ContentStore = {
      read: (p) => k.store.read(p),
      list: (p) => k.store.list(p),
      head: () => k.store.head(),
      commit: () => Promise.reject(new ContentStoreConflictError([articleKey('proba-cikk')])),
    };
    const f: CikkFuggosegek = { ...k.f, store: utkozo };

    const v = await irCikkBlokkot(f, { slug: 'proba-cikk', blokkId: 'p2', szoveg: 'Új szöveg.' });
    assert.equal(v.ok, false);
    if (v.ok) return;
    assert.equal(v.error, 'konfliktus');
    assert.match(v.nextStep, /olvasd\s+újra/i, 'a kilábalás nem mondja, hogy újra kell olvasni');
  } finally {
    k.takarit();
  }
});

// ── A NAPLÓ ─────────────────────────────────────────────────────────────────

test('⚠ MINDKÉT író művelet naplósort hagy — a sikeres és a bukott is', async () => {
  const k = kornyezet();
  try {
    await letrehozCikket(k.f, { slug: 'naplo', title: 'C', summary: 'L.', body: TORZS });
    await irCikkBlokkot(k.f, { slug: 'nincs-ilyen', blokkId: 'p1', szoveg: 'X.' });

    const sorok = await k.backend.list({});
    const akciok = sorok.map((s) => s.action);
    // ⚠ A `withAudit` műveletenként TÖBB sort ír (kezdés és kimenetel). Itt nem a
    // darabszám a tárgy — az a napló-modulé —, hanem hogy MINDKÉT művelet megjelenik,
    // beleértve a BUKOTTAT is: a nyomvonal a kísérletről szól, nem az eredményről.
    assert.deepEqual([...new Set(akciok)].sort(), ['cikk.blokk-iras', 'cikk.letrehozas']);
  } finally {
    k.takarit();
  }
});

test('CM-EN article-save messages speak EN when lang is "en" (studio-i18n-en 5.1)', async () => {
  const k = kornyezet();
  try {
    // unknownArticle error in EN
    const u = await irCikkBlokkot({ ...k.f, lang: 'en' as const }, { slug: 'nincs-ilyen', blokkId: 'b1', szoveg: 'Text.' });
    assert.ok(!u.ok && u.error === 'unknown_article', JSON.stringify(u));
    if (!u.ok) assert.doesNotMatch(u.message, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, `unknownArticle not EN: ${u.message}`);
    // invalidSlug error in EN (ASCII-only slug, so the message prose is checkable)
    const s = await letrehozCikket({ ...k.f, lang: 'en' as const }, { slug: 'INVALID SLUG', title: 'T', summary: 'S.', body: 'B.' });
    assert.ok(!s.ok && s.error === 'invalid_slug', JSON.stringify(s));
    if (!s.ok) assert.doesNotMatch(s.message, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, `invalidSlug not EN: ${s.message}`);
    // articleExists error in EN
    await letrehozCikket({ ...k.f, lang: 'en' as const }, { slug: 'cm-en-dupe', title: 'T', summary: 'S.', body: 'B.' });
    const d = await letrehozCikket({ ...k.f, lang: 'en' as const }, { slug: 'cm-en-dupe', title: 'T', summary: 'S.', body: 'B.' });
    assert.ok(!d.ok && d.error === 'article_exists', JSON.stringify(d));
    if (!d.ok) assert.doesNotMatch(d.message, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, `articleExists not EN: ${d.message}`);
  } finally {
    k.takarit();
  }
});

// ── article-tags D2 — THE TAG LIST GOES INTO THE DRAFT ────────────────────────

test('AT-1 a new article takes its tags, normalised (duplicates dropped, trimmed)', async () => {
  const k = kornyezet();
  try {
    const v = await letrehozCikket(k.f, { slug: 'uj-cikk', title: 'Új', summary: 'Lead.', body: TORZS, tags: [' akvarell ', 'Papír', 'akvarell'] });
    assert.equal(v.ok, true, JSON.stringify(v));
    const doc = await olvas(k.store, 'uj-cikk');
    assert.deepEqual(doc?.tags, ['akvarell', 'Papír']);
  } finally {
    k.takarit();
  }
});

test('AT-1 a new article without tags stores no `tags` field', async () => {
  const k = kornyezet();
  try {
    assert.equal((await letrehozCikket(k.f, { slug: 'uj-cikk', title: 'Új', summary: 'Lead.', body: TORZS, tags: [] })).ok, true);
    const doc = await olvas(k.store, 'uj-cikk');
    assert.equal(doc !== null && 'tags' in doc, false);
  } finally {
    k.takarit();
  }
});

test('AT-2 a new tag reuses the spelling another article already carries', async () => {
  const k = kornyezet();
  try {
    await letezoCikk(k, { tags: ['Akvarell'] });
    assert.deepEqual(await siteTags(k.store), ['Akvarell']);
    assert.equal((await letrehozCikket(k.f, { slug: 'masik', title: 'Más', summary: 'Lead.', body: TORZS, tags: ['akvarell'] })).ok, true);
    assert.deepEqual((await olvas(k.store, 'masik'))?.tags, ['Akvarell']);
  } finally {
    k.takarit();
  }
});

test('AT-3 tags of a LIVE article go into the draft — the live article stays byte-identical, the answer warns', async () => {
  const k = kornyezet();
  try {
    await letezoCikk(k, { publishAt: '2026-01-01T00:00:00.000Z' });
    const before = await bajtok(k.store, 'proba-cikk');
    const v = await setArticleTags(k.f, { slug: 'proba-cikk', tags: ['akvarell', 'kezdőknek'] });
    assert.equal(v.ok, true, JSON.stringify(v));
    if (!v.ok) return;
    assert.equal(v.changed, true);
    assert.match(v.message, /élő cikk változatlan/);
    assert.match(v.message, /Publikálás…/);
    assert.equal(await bajtok(k.store, 'proba-cikk'), before, 'the LIVE article changed');
    const draft = await olvasDraft(k.store, 'proba-cikk');
    assert.deepEqual(draft?.tags, ['akvarell', 'kezdőknek']);
    assert.equal(draft?.publishAt, '2026-01-01T00:00:00.000Z');
    assert.equal(draft?.updatedAt, ORA.toISOString());
  } finally {
    k.takarit();
  }
});

test('AT-3 a second tag write builds on the draft, and an empty list clears the tags', async () => {
  const k = kornyezet();
  try {
    await letezoCikk(k, { publishAt: '2026-01-01T00:00:00.000Z' });
    assert.equal((await irCikkBlokkot(k.f, { slug: 'proba-cikk', blokkId: 'p2', szoveg: 'Javítás.' })).ok, true);
    assert.equal((await setArticleTags(k.f, { slug: 'proba-cikk', tags: ['papír'] })).ok, true);
    const d1 = await olvasDraft(k.store, 'proba-cikk');
    assert.match(d1?.body ?? '', /Javítás\./, 'the tag write started from the live article and dropped the draft');
    assert.deepEqual(d1?.tags, ['papír']);
    const v = await setArticleTags(k.f, { slug: 'proba-cikk', tags: [] });
    assert.equal(v.ok, true);
    if (v.ok) assert.match(v.message, /törölve/);
    const d2 = await olvasDraft(k.store, 'proba-cikk');
    assert.equal(d2 !== null && 'tags' in d2, false);
  } finally {
    k.takarit();
  }
});

test('AT-4 an unchanged list writes nothing', async () => {
  const k = kornyezet();
  try {
    await letezoCikk(k, { tags: ['akvarell'] });
    const headBefore = await k.store.head();
    const v = await setArticleTags(k.f, { slug: 'proba-cikk', tags: [' akvarell'] });
    assert.equal(v.ok, true, JSON.stringify(v));
    if (!v.ok) return;
    assert.equal(v.changed, false);
    assert.equal(v.version, null);
    assert.deepEqual(await k.store.head(), headBefore, 'an unchanged list made a commit');
    assert.equal(await olvasDraft(k.store, 'proba-cikk'), null);
  } finally {
    k.takarit();
  }
});

for (const [name, tags, pattern] of [
  ['too many', ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], /legfeljebb 8 címke/],
  ['too long', ['x'.repeat(41)], /legfeljebb 40 karakter/],
  ['a # in it', ['#akvarell'], /# vagy sortörés/],
  ['a line break in it', ['akva\nrell'], /# vagy sortörés/],
] as const) {
  test(`AT-5 a list with ${name} is refused by name, and nothing is written`, async () => {
    const k = kornyezet();
    try {
      await letezoCikk(k);
      const headBefore = await k.store.head();
      const v = await setArticleTags(k.f, { slug: 'proba-cikk', tags: [...tags] });
      assert.equal(v.ok, false);
      if (v.ok) return;
      assert.equal(v.error, 'invalid_tags');
      assert.match(v.message, pattern);
      assert.match(v.message, /Semmi nem íródott/);
      assert.deepEqual(await k.store.head(), headBefore);
      const c = await letrehozCikket(k.f, { slug: 'uj-cikk', title: 'Új', summary: 'Lead.', body: TORZS, tags: [...tags] });
      assert.equal(c.ok, false);
      if (!c.ok) assert.equal(c.error, 'invalid_tags');
      assert.equal(await olvas(k.store, 'uj-cikk'), null, 'a refused create still wrote the article');
    } finally {
      k.takarit();
    }
  });
}

test('AT-6 tags of an unknown article are refused by name; the audit records the tag write', async () => {
  const k = kornyezet();
  try {
    const v = await setArticleTags(k.f, { slug: 'nincs-ilyen', tags: ['a'] });
    assert.equal(v.ok, false);
    if (!v.ok) assert.equal(v.error, 'unknown_article');
    await letezoCikk(k);
    assert.equal((await setArticleTags(k.f, { slug: 'proba-cikk', tags: ['a'] })).ok, true);
    const actions = new Set((await k.backend.list({})).map((s) => s.action));
    assert.ok(actions.has('article.tags'), 'the tag write left no audit row');
  } finally {
    k.takarit();
  }
});

// `article-text-fields-tool`: the title and the summary into the draft, never the live article.
const LIVE = { publishAt: '2026-01-01T00:00:00.000Z' };

test('article fields: a new summary goes into the draft with its length; the live article is untouched', async () => {
  const k = kornyezet();
  try {
    await letezoCikk(k, LIVE);
    const before = await bajtok(k.store, 'proba-cikk');
    const v = await setArticleFields(k.f, { slug: 'proba-cikk', summary: '  Rövidebb\nösszefoglaló.  ' });
    assert.equal(v.ok, true, JSON.stringify(v));
    if (!v.ok) return;
    assert.equal(v.changed, true);
    assert.equal(v.summary, 'Rövidebb összefoglaló.');
    assert.equal(v.summaryLength, 'Rövidebb összefoglaló.'.length);
    assert.equal(v.title, 'Próba');
    assert.match(v.message, /élő cikk változatlan/);
    assert.match(v.message, /Publikálás…/);
    assert.equal(await bajtok(k.store, 'proba-cikk'), before, 'the LIVE article changed');
    const draft = await olvasDraft(k.store, 'proba-cikk');
    assert.equal(draft?.summary, 'Rövidebb összefoglaló.');
    assert.equal(draft?.updatedAt, ORA.toISOString());
    assert.equal(draft?.publishAt, LIVE.publishAt);
  } finally {
    k.takarit();
  }
});

test('article fields: the write starts from the draft, and the same values again write nothing', async () => {
  const k = kornyezet();
  try {
    await letezoCikk(k, LIVE);
    assert.equal((await irCikkBlokkot(k.f, { slug: 'proba-cikk', blokkId: 'p2', szoveg: 'Javítás.' })).ok, true);
    assert.equal((await setArticleFields(k.f, { slug: 'proba-cikk', title: 'Új cím' })).ok, true);
    const draft = await olvasDraft(k.store, 'proba-cikk');
    assert.match(draft?.body ?? '', /Javítás\./);
    assert.equal(draft?.title, 'Új cím');
    const head = await k.store.head();
    const again = await setArticleFields(k.f, { slug: 'proba-cikk', title: 'Új cím' });
    assert.equal(again.ok, true);
    if (again.ok) assert.equal(again.changed, false);
    assert.deepEqual(await k.store.head(), head);
  } finally {
    k.takarit();
  }
});

test('article fields: an empty value, no field, an unknown article and a hidden character write nothing', async () => {
  const k = kornyezet();
  try {
    await letezoCikk(k);
    const head = await k.store.head();
    const cases = [
      [{ slug: 'proba-cikk', summary: ' \n ' }, 'bad_request'],
      [{ slug: 'proba-cikk' }, 'bad_request'],
      [{ slug: 'nincs-ilyen', title: 'Cím' }, 'unknown_article'],
      [{ slug: 'proba-cikk', title: 'Rej​tett' }, 'hidden_character'],
    ] as const;
    for (const [input, error] of cases) {
      const v = await setArticleFields(k.f, input);
      assert.equal(v.ok, false, JSON.stringify(input));
      if (!v.ok) assert.equal(v.error, error, JSON.stringify(v));
    }
    assert.deepEqual(await k.store.head(), head);
  } finally {
    k.takarit();
  }
});

test('article fields: no write capability, no write', async () => {
  const k = kornyezet(alany('machine', 'olvaso' as EditorRole));
  try {
    const v = await setArticleFields(k.f, { slug: 'proba-cikk', title: 'Cím' });
    assert.equal(v.ok, false);
  } finally {
    k.takarit();
  }
});

test('a slug that climbs out of the draft key writes nothing, in every writer of an existing article', async () => {
  const k = kornyezet();
  try {
    await letezoCikk(k, LIVE);
    const before = await bajtok(k.store, 'proba-cikk');
    const slug = '../articles/proba-cikk';
    for (const v of [
      await setArticleFields(k.f, { slug, summary: 'Más.' }),
      await setArticleTags(k.f, { slug, tags: ['papír'] }),
      await irCikkBlokkot(k.f, { slug, blokkId: 'p2', szoveg: 'Más.' }),
    ]) {
      assert.equal(v.ok, false);
      if (!v.ok) assert.equal(v.error, 'unknown_article');
    }
    assert.equal(await bajtok(k.store, 'proba-cikk'), before);
  } finally {
    k.takarit();
  }
});

// ── `selfhost-design-handover-fixes` 1.5: a failed store write reaches the person as a catalogue sentence ──

test('RD-1 an article write shows the store sentence; an unknown outcome never says the article is unchanged', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const k = kornyezet();
  try {
    await letezoCikk(k);
    const write = (error: Error) =>
      irCikkBlokkot({ ...k.f, store: failingWrites(k.store, error) }, { slug: 'proba-cikk', blokkId: 'p2', szoveg: 'Új szöveg.' });
    assert.deepEqual(await write(githubInternalError()), {
      ok: false,
      error: 'iras_sikertelen',
      message: resolveCopy('studio.save.storeFailed', null, 'hu'),
      nextStep: mcpNext('article.writeFailed'),
    });
    assert.deepEqual(await write(new ContentStoreOutcomeUnknownError()), {
      ok: false,
      error: 'iras_sikertelen',
      message: resolveCopy('studio.save.storeOutcomeUnknown', null, 'hu'),
      nextStep: mcpNext('article.conflict'),
    });
  } finally {
    k.takarit();
  }
});
