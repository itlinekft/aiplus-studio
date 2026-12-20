import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import type { ContentStore } from '../content-store/contract.ts';
import type { ArticleDocument } from '../cms/article-document.ts';
import { articleKey } from '../cms/article-read.ts';
import { cikkAllapot, iroKontextus } from './iro-kontextus.ts';
import { STUDIO_TOOLS } from './tool-katalogus.ts';
import { studioMcpSources, studioToolSource } from './mcp-register/__fixtures__/source.ts';

/**
 * SELFTEST — A BELÉPŐ KONTEXTUS AZ ÍRÓ VÁLASZOKON — `studio-native-articles` 5b.1.
 *
 * A követelmény lényege nem az, hogy a kontextus ELŐÁLLÍTHATÓ, hanem hogy KÉRÉS NÉLKÜL
 * eljut a hívóhoz. Ezt két állítás tartja: (a) az összefoglaló alakja, (b) hogy a route
 * EGYETLEN sorosítási pontján át megy ki minden író válasz.
 */

const ORA = new Date('2026-09-25T10:00:00.000Z');

const DOC = (felul: Partial<ArticleDocument> = {}): ArticleDocument => ({
  slug: 'proba-cikk',
  title: 'Mérés',
  summary: 'Egy mondat.',
  body: '## Mérés\n\nA futás 26 változást hozott 7 óra alatt.\n',
  publishAt: null,
  updatedAt: null,
  type: 'article',
  ...felul,
});

function kornyezet() {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-kontextus-'));
  const store = createFileStore(gyoker);
  return { store, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

async function ir(store: ContentStore, doc: ArticleDocument): Promise<void> {
  await store.commit(
    [
      {
        op: 'put',
        path: articleKey(doc.slug),
        bytes: new TextEncoder().encode(`${JSON.stringify(doc, null, 2)}\n`),
      },
    ],
    { message: 'teszt' },
  );
}

test('5b.1 — az összefoglaló DARABSZÁMOT, ÁLLAPOTOT és a teljes képet adó TOOLT nevez meg', async () => {
  const k = kornyezet();
  try {
    await ir(k.store, DOC());
    await ir(k.store, DOC({ slug: 'masik' }));

    const ctx = await iroKontextus(k.store, { doc: DOC(), most: () => ORA });
    assert.equal(ctx.cikkek, 2);
    assert.equal(ctx.lapok, 0);
    assert.ok(ctx.ezACikk !== undefined);
    assert.equal(ctx.ezACikk.szlug, 'proba-cikk');
    assert.equal(ctx.ezACikk.allapot, 'draft');
    assert.equal(ctx.ezACikk.blokkok, 2);
    assert.equal(typeof ctx.ezACikk.auditPontszam, 'number');
    // no origin, no link; with the Studio origin, the article view's whole address.
    assert.equal(ctx.ezACikk.studioUrl, undefined);
    const linkkel = await iroKontextus(k.store, { doc: DOC(), most: () => ORA, studioOrigin: 'https://pelda-studio.example' });
    assert.equal(linkkel.ezACikk?.studioUrl, 'https://pelda-studio.example/studio/?cikk=proba-cikk&mod=agent');

    // ⚠ A SZÁMOK ÖNMAGUKBAN ZSÁKUTCÁK: a teljes képet adó tool NEVE is ott van.
    assert.match(ctx.teljesKep ?? "", /cikk_audit/);
    assert.match(ctx.emberiLepes ?? "", /publikálás/i);
    // ⚠ `article-lifecycle` 5.1: a Studióban MA VAN cikk-nézet a gombokkal — a szöveg arra küld, és
    // nem a régi „fejlesztői lépés"-re (az akkor igaz volt, ma félrevezetne).
    // the view's whole address comes in `ezACikk.studioUrl`, and the step says to hand it over.
    assert.match(ctx.emberiLepes ?? "", /ezACikk\.studioUrl/);
    assert.match(ctx.emberiLepes ?? "", /Publikálás…/);
    assert.doesNotMatch(ctx.emberiLepes ?? "", /fejlesztői lépés|NINCS cikk-publikáló gomb/);
  } finally {
    k.takarit();
  }
});

test('SM-11 — the `site` scope (a menu write) has no article-writer sentences; the default scope is unchanged', async () => {
  const k = kornyezet();
  try {
    await ir(k.store, DOC());
    const site = await iroKontextus(k.store, { scope: 'site', most: () => ORA });
    assert.equal(site.cikkek, 1);
    assert.equal(site.lapok, 0);
    assert.equal('teljesKep' in site, false);
    assert.equal('emberiLepes' in site, false);
    const sorosan = JSON.stringify(site);
    assert.doesNotMatch(sorosan, /cikk_audit|ezACikk|tervAzonosito|DRAFTJÁ/);
    // the voice warning stays with the site scope
    const hibas = await iroKontextus(k.store, {
      scope: 'site',
      hangnemOlvaso: () => {
        throw new Error('olvasasi-hiba');
      },
    });
    assert.match(hibas.figyelmeztetes ?? '', /olvasasi-hiba/);
    assert.equal('teljesKep' in hibas, false);

    // the default scope keeps both sentences, with and without a document
    for (const ctx of [await iroKontextus(k.store, { doc: DOC(), most: () => ORA }), await iroKontextus(k.store, { most: () => ORA })]) {
      assert.match(ctx.teljesKep ?? '', /cikk_audit/);
      assert.match(ctx.emberiLepes ?? '', /publikálás/i);
    }
    assert.equal(JSON.stringify(await iroKontextus(k.store, { most: () => ORA })), JSON.stringify(await iroKontextus(k.store, { scope: 'article', most: () => ORA })));
  } finally {
    k.takarit();
  }
});

test('⚠ ÖSSZEFOGLALÓ, nem másolat: a TÖRZS nincs benne, és a cikk-lista sem', async () => {
  // A követelmény kimondja: egy teljes kép minden írás-válaszon az agent kontextusát
  // égetné el — tehát a következő írása lenne rosszabb tőle.
  const k = kornyezet();
  try {
    const doc = DOC({ body: '## Hosszú\n\nEgy nagyon egyedi mondat, ami a törzsben áll.\n' });
    await ir(k.store, doc);
    const sorosan = JSON.stringify(await iroKontextus(k.store, { doc, most: () => ORA }));

    assert.ok(!sorosan.includes('egyedi mondat'), 'a TÖRZS beszivárgott az összefoglalóba');
    assert.ok(!sorosan.includes('articles/'), 'a cikk-LISTA beszivárgott az összefoglalóba');
    assert.ok(sorosan.length < 900, `az összefoglaló túl nagy: ${sorosan.length} bájt`);
  } finally {
    k.takarit();
  }
});

test('⚠ a három állapot a MAI naphoz mérve dől el', () => {
  assert.equal(cikkAllapot(DOC(), ORA), 'draft');
  assert.equal(cikkAllapot(DOC({ publishAt: '2026-01-01T00:00:00.000Z' }), ORA), 'publikalt');
  assert.equal(cikkAllapot(DOC({ publishAt: '2027-01-01T00:00:00.000Z' }), ORA), 'utemezett');
});

test('⚠⚠ a kontextus SOSEM DOB — egy tár-hiba nem tehet bukottá egy SIKERES írást', async () => {
  /*
   * Ez a legfontosabb állítás a modulról. Ha a darabszám előállítása felszálló kivételt
   * adna, a hívó egy SIKERESEN megírt cikk után hibát kapna — és megismételné az írást.
   * A kísérő információ hiánya nem ok a művelet elvesztésére.
   */
  const rossz: ContentStore = {
    read: () => Promise.reject(new Error('tár-hiba')),
    list: () => Promise.reject(new Error('tár-hiba')),
    head: () => Promise.reject(new Error('tár-hiba')),
    commit: () => Promise.reject(new Error('tár-hiba')),
  };
  const ctx = await iroKontextus(rossz, { doc: DOC(), most: () => ORA });
  // ⚠ -1, nem 0: a nulla AZT ÁLLÍTANÁ, hogy megnéztük és üres volt.
  assert.equal(ctx.cikkek, -1);
  assert.equal(ctx.lapok, -1);
  assert.ok(ctx.ezACikk !== undefined, 'a kézben lévő dokumentum mérése is elveszett');
});

test('⚠ dokumentum nélkül (bukott írás) is megy kontextus — az elakadt hívó is rászorul', async () => {
  const k = kornyezet();
  try {
    const ctx = await iroKontextus(k.store, { most: () => ORA });
    assert.equal(ctx.ezACikk, undefined);
    assert.match(ctx.teljesKep ?? "", /cikk_audit/);
  } finally {
    k.takarit();
  }
});

test('⚠⚠ a hangnem-lista hibája NEM viszi el a SIKERES írást — csak kimondja', async () => {
  /*
   * A szólisták olvasója DOB, ha nincs mit olvasnia — a `cikk_audit`-on HELYESEN: ott a
   * mérés maga a termék. ITT viszont a lánc VÉGÉN járunk: a tár-írás MÁR megtörtént. Egy
   * felszálló kivétel tehát egy sikeres írást tenne bukott tool-hívássá, a hívó pedig
   * megismételné — második blokk-írás, vagy `article_exists`.
   *
   * ⚠ És a csonkaság KIMONDVA van: egy néma, hangnem nélküli pontszám épp az a
   * „zöldnek látszó nem-mérés", ami ellen az olvasó dob.
   */
  const k = kornyezet();
  try {
    const ctx = await iroKontextus(k.store, {
      doc: DOC(),
      most: () => ORA,
      hangnemOlvaso: () => {
        throw new Error('[voice] a szólisták nem olvashatók: /nincs/ilyen');
      },
    });
    assert.ok(ctx.ezACikk !== undefined, 'a cikk mérése elveszett a lista hibájától');
    assert.match(ctx.figyelmeztetes ?? '', /HANGNEM\s+NÉLKÜL/);
    assert.match(ctx.figyelmeztetes ?? '', /ÍRÁS ettől függetlenül megtörtént/);
  } finally {
    k.takarit();
  }
});

test('⚠ hiba nélkül NINCS figyelmeztetés — a mező nem dísz', async () => {
  const k = kornyezet();
  try {
    const ctx = await iroKontextus(k.store, { doc: DOC(), most: () => ORA, hangnemOlvaso: () => [] });
    assert.equal(ctx.figyelmeztetes, undefined);
  } finally {
    k.takarit();
  }
});

// ── A FOJTÓPONT — ez teszi „kérés nélkülivé" ────────────────────────────────

test('⚠⚠ 5b.1 — MINDEN író tool válasza EGYETLEN sorosítási ponton megy ki', () => {
  /*
   * A követelmény szava: „kérés nélkül". Ezt nem a kezelők fegyelme tartja, hanem az,
   * hogy egyetlen hely sorosít. Ha egy ÚJ író tool a saját kezén adna vissza JSON-t, a
   * kontextus NÉMÁN maradna le róla — a hívás sikeres maradna.
   */
  const route = studioMcpSources();

  const irok = STUDIO_TOOLS.filter((t) => !t.readOnly).map((t) => t.name);
  assert.ok(irok.length > 0, 'nincs író tool — a mérésnek nincs tárgya');

  /*
   * ⚠ A HÍVÁS NEVE DARABOKBAN ÁLL, és ennek MÉRT oka van: a `check:mcp-leltar` a
   * FORRÁSSZÖVEGBEN keresi a regisztrációkat, és megköveteli, hogy a tool neve sima
   * sztring-literál legyen. Egy itt egyben kiírt hívás-név egy „számított nevű
   * regisztrációnak" látszana, és a kapu — helyesen — elbuktatná a láncot.
   */
  for (const nev of irok) {
    // A regisztrációs hívás szövege (a hívás saját záró `);`-jéig).
    const szakasz = studioToolSource(nev);

    assert.ok(szakasz.includes('iroValasz('), `${nev}: nem a közös sorosítón megy ki`);
    assert.ok(
      !szakasz.includes('JSON.stringify'),
      `${nev}: saját kezén sorosít — a kontextus némán lemaradna róla`,
    );
  }

  // És a közös sorosító TÉNYLEG csatolja a kontextust.
  const iroValasz = route.slice(route.indexOf('async function iroValasz'));
  assert.ok(iroValasz.includes('iroKontextus('), 'a közös sorosító nem kér kontextust');
  assert.ok(iroValasz.includes('kontextus:'), 'a kontextus nem kerül a válasz-objektumba');
});
