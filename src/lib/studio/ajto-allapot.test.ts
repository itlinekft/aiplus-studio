import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import type { SubjectOrigin } from './types.ts';
import type { AjtoHiba, AjtoValasz, PropUt } from './ajto.ts';
import { letrehozSzerkesztoTar, NEM_SZERKESZTHETO_MEZOK, type DoorTr } from './ajto-allapot.ts';

// SELFTEST — `studio-ui` 2.3, 2.4, 2.6.
//
// A tárgy: az ajtó ÁLLAPOTOT ír, és a mentés a HÍVÁS pillanatának állapotát küldi.
// A 2.4 az egyetlen követelmény ebben a change-ben, ami ÉLES ADATVESZTÉSBŐL tanult
// (referencia, 2026-09-09: 85 mező, `{ok:true}`, néma veszteség) — a hozzá tartozó
// teszt ezért nem a sikert méri, hanem a HIBA ALAKZATÁT reprodukálja.

/** Út-olvasás a teszthez: a `props` `Record<string, unknown>`, nem tipizált fa. */
function ut(gyoker: unknown, ...p: (string | number)[]): unknown {
  let hol: unknown = gyoker;
  for (const k of p) hol = (hol as Record<string | number, unknown>)[k];
  return hol;
}

/** A hiba-ág kicsomagolása ÉS a szűkítés egy lépésben. */
function hibaja(v: AjtoValasz<Record<string, unknown>>): AjtoHiba {
  if (v.ok) throw new Error('sikert kaptunk, pedig hibát vártunk');
  return v;
}

const LAP = (): PageDocument => ({
  path: 'megoldasok/proba',
  template: 'l2-solution',
  allow: ['solution-definition', 'solution-faq', 'solution-cta'],
  blocks: [
    {
      id: 'definition',
      type: 'solution-definition',
      props: {
        def: { title: 'Cím', paragraphs: ['Első', 'Második'], glyph: 'system' },
      },
    },
    {
      id: 'faq',
      type: 'solution-faq',
      props: { items: [{ q: 'Kérdés?', a: 'Válasz.', id: 'q1' }], pad: 'py-16 md:py-24' },
    },
  ],
});

const MINTAK: Record<string, Record<string, unknown>> = {
  'solution-faq': { items: [{ q: '', a: '', id: 'uj' }] },
  'solution-cta': { title: '', href: '/kapcsolat' },
};

function tar(
  ment: (lap: PageDocument, eredet: SubjectOrigin) => Promise<AjtoValasz<{ uzenet?: string }>> = async () => ({
    ok: true,
  }),
) {
  return letrehozSzerkesztoTar({ lap: LAP(), mintaPropsok: MINTAK, ment });
}

// ── 2.3 — nevesített műveletek az ÁLLAPOTBA ─────────────────────────────────

test('mező-írás az állapotba, és a mentetlenség AZONNAL igaz', () => {
  const t = tar();
  assert.equal(t.allapot().mentetlen, false);

  assert.deepEqual(t.mezoIr('definition', ['def', 'title'], 'Új cím'), { ok: true });

  // ⚠ Ugyanabban a tickben kérdezzük — nem a render-kori képet.
  assert.equal(t.allapot().mentetlen, true);
  assert.equal(ut(t.lapMost(), 'blocks', 0, 'props', 'def', 'title'), 'Új cím');
});

test('tömb-elem írása index-úton', () => {
  const t = tar();
  assert.deepEqual(t.mezoIr('definition', ['def', 'paragraphs', 1], 'Átírva'), { ok: true });
  assert.deepEqual(ut(t.lapMost(), 'blocks', 0, 'props', 'def', 'paragraphs'), ['Első', 'Átírva']);
});

test('az írás NEM mutálja a kiindulási dokumentumot', () => {
  const kezdeti = LAP();
  const t = letrehozSzerkesztoTar({ lap: kezdeti, mintaPropsok: MINTAK, ment: async () => ({ ok: true }) });
  t.mezoIr('definition', ['def', 'title'], 'Más');
  assert.equal(ut(kezdeti, 'blocks', 0, 'props', 'def', 'title'), 'Cím', 'a kiindulási lap megváltozott');
});

test('nem létező mező ⇒ ok:false, az út megnevezve, az állapot VÁLTOZATLAN', () => {
  const t = tar();
  const elotte = JSON.stringify(t.lapMost());
  const h = hibaja(t.mezoIr('definition', ['def', 'nincsilyen'], 'x'));
  assert.equal(h.hiba, 'ismeretlen_mezo');
  assert.match(h.uzenet, /def\/nincsilyen/);
  assert.equal(JSON.stringify(t.lapMost()), elotte);
  assert.equal(t.allapot().mentetlen, false, 'egy elutasított írás mentetlenné tette a lapot');
});

test('ismeretlen blokk ⇒ a hibaüzenet felsorolja a létező blokkokat', () => {
  const h = hibaja(tar().mezoIr('nincs-ilyen', ['def', 'title'], 'x'));
  assert.equal(h.hiba, 'ismeretlen_blokk');
  assert.match(h.uzenet, /definition, faq/);
});

test('⚠ a nem-próza mezők nem írhatók — a lista MÉRT, nem becsült', () => {
  const t = tar();
  const tiltott: readonly (readonly [string, PropUt])[] = [
    ['definition', ['def', 'glyph']],
    ['faq', ['items', 0, 'id']],
    ['faq', ['pad']],
  ];
  for (const [blokk, u] of tiltott) {
    assert.equal(hibaja(t.mezoIr(blokk, u, 'x')).hiba, 'nem_szerkesztheto_mezo', `átcsúszott: ${u.join('/')}`);
  }
  // ⚠ ÉS a fordítottja: ami PRÓZA, az megy. A `basis`/`emphasis` mérés nélkül
  // szerkezeti névnek hangzik — a tiltásuk csendben szegényebbé tenné az ajtót.
  assert.deepEqual(t.mezoIr('faq', ['items', 0, 'a'], 'Új válasz.'), { ok: true });
});

test('nem szöveg mezőre írás elutasítva, a típus megnevezve', () => {
  const h = hibaja(tar().mezoIr('definition', ['def', 'paragraphs'], 'x'));
  assert.equal(h.hiba, 'nem_szerkesztheto_mezo');
  assert.match(h.uzenet, /tömb/);
});

test('az allapot() a szerkeszthető mezőket adja, a tiltottakat NEM', () => {
  const a = tar().allapot();
  const utak = a.blokkok.flatMap((b) => b.mezok.map((m) => m.ut));
  assert.ok(utak.includes('def/title'));
  assert.ok(utak.includes('def/paragraphs/0'));
  assert.ok(utak.includes('items/0/q'));
  assert.ok(!utak.includes('def/glyph'), 'az ikon-kulcs szerkeszthetőként jelent meg');
  assert.ok(!utak.includes('items/0/id'), 'az azonosító szerkeszthetőként jelent meg');
  assert.ok(!utak.includes('pad'), 'a layout-token szerkeszthetőként jelent meg');
});

// ── VÁLASZTHATÓ MEZŐK — `studio-door-1-7` D3 ───────────────────────────────
// A klón a minta eset-kártyáinak STÁTUSZÁT is viszi („Leszállítva"); az ajtó eddig elrejtette,
// tehát az agent a hibás állítást látta, de javítani nem tudta.

const ESETES = (): PageDocument => ({
  ...LAP(),
  allow: [...LAP().allow, 'solution-cases'],
  blocks: [
    ...LAP().blocks,
    {
      id: 'cases',
      type: 'solution-cases',
      props: { cases: [{ id: 'c1', key: 'c1', who: 'Gyártó, 40 fő', status: 'delivered', body: 'Leírás.' }] },
    },
  ],
});
const esetesTar = () => letrehozSzerkesztoTar({ lap: ESETES(), mintaPropsok: MINTAK, ment: async () => ({ ok: true }) });

test('VÁLASZTHATÓ (AC-7): az eset státusza LÁTSZIK a megengedett értékekkel, és ÍRHATÓ', () => {
  const t = esetesTar();
  const mezo = t.allapot().blokkok.find((b) => b.id === 'cases')?.mezok.find((m) => m.ut === 'cases/0/status');
  assert.deepEqual(mezo, { ut: 'cases/0/status', ertek: 'delivered', ertekek: ['delivered', 'quoted'] });
  assert.deepEqual(t.mezoIr('cases', ['cases', 0, 'status'], 'quoted'), { ok: true });
  assert.equal(ut(t.lapMost().blocks[2].props, 'cases', 0, 'status'), 'quoted');
});

test('VÁLASZTHATÓ (AC-8): listán kívüli érték `rossz_argumentum`, a lista megnevezve, az állapot VÁLTOZATLAN', () => {
  const t = esetesTar();
  const h = hibaja(t.mezoIr('cases', ['cases', 0, 'status'], 'kész'));
  assert.equal(h.hiba, 'rossz_argumentum');
  assert.match(h.uzenet, /"delivered" \| "quoted"/);
  assert.equal(ut(t.lapMost().blocks[2].props, 'cases', 0, 'status'), 'delivered');
  assert.equal(t.allapot().mentetlen, false);
});

test('VÁLASZTHATÓ (AC-9): a regiszter KIVÉTEL, nem a tiltólista gyengítése — más típuson a `status` tiltott marad', () => {
  // A `faq` blokkra kézzel írt `status` NEM választható: a regiszter típushoz kötött.
  const lap = LAP();
  (lap.blocks[1].props as Record<string, unknown>).status = 'delivered';
  const t = letrehozSzerkesztoTar({ lap, mintaPropsok: MINTAK, ment: async () => ({ ok: true }) });
  assert.equal(hibaja(t.mezoIr('faq', ['status'], 'quoted')).hiba, 'nem_szerkesztheto_mezo');
  assert.equal(hibaja(t.mezoIr('definition', ['def', 'glyph'], 'x')).hiba, 'nem_szerkesztheto_mezo');
});

// ── blokk-műveletek ─────────────────────────────────────────────────────────

test('blokk mozgatása, és a lap két végén nevesített elutasítás', () => {
  const t = tar();
  assert.deepEqual(t.blokkMozgat('faq', 'fel'), { ok: true });
  assert.deepEqual(
    t.lapMost().blocks.map((b) => b.id),
    ['faq', 'definition'],
  );
  assert.equal(hibaja(t.blokkMozgat('faq', 'fel')).hiba, 'nem_tamogatott');
});

test('blokk felvétele csak az engedélylistáról, és csak mintával', () => {
  const t = tar();

  const jo = t.blokkFelvesz('solution-cta');
  assert.equal(jo.ok, true);
  const ujId = jo.ok ? jo.blokkId : '';
  assert.equal(t.lapMost().blocks.at(-1)?.type, 'solution-cta');
  assert.equal(t.lapMost().blocks.at(-1)?.id, ujId);

  // nincs az engedélylistán
  assert.equal(hibaja(t.blokkFelvesz('solution-proof')).hiba, 'nem_engedett_blokktipus');

  // ⚠ engedélyezett, DE nincs minta — külön eset, külön mondat (referencia 1.4.0)
  const mintaNelkul = hibaja(t.blokkFelvesz('solution-definition'));
  assert.equal(mintaNelkul.hiba, 'nem_engedett_blokktipus');
  assert.match(mintaNelkul.uzenet, /nincs hozzá minta/);
});

test('a felvett blokk propjai MÁSOLATOK — a minta nem oszlik meg', () => {
  const t = tar();
  const v = t.blokkFelvesz('solution-faq');
  assert.equal(v.ok, true);
  t.mezoIr(v.ok ? v.blokkId : '', ['items', 0, 'q'], 'Írás a példányba');
  assert.equal(ut(MINTAK, 'solution-faq', 'items', 0, 'q'), '', 'a minta megváltozott');
});

test('a felvehetoTipusok az engedélylista ∩ a minták', () => {
  assert.deepEqual(tar().allapot().felvehetoTipusok, ['solution-faq', 'solution-cta']);
});

test('blokk törlése', () => {
  const t = tar();
  assert.deepEqual(t.blokkTorol('faq'), { ok: true });
  assert.deepEqual(
    t.lapMost().blocks.map((b) => b.id),
    ['definition'],
  );
  assert.equal(t.blokkTorol('faq').ok, false);
});

// ── 2.6 — az eredet az AJTÓ TÉNYE ───────────────────────────────────────────

test('⚠ az eredet ragadós, és a hívó NEM írhatja vissza emberire', () => {
  const t = tar();
  assert.equal(t.allapot().eredet, 'human');

  t.jelolGepEredet();
  assert.equal(t.allapot().eredet, 'machine');

  // Ugyanabban a tickben — nem a render-kori kép.
  t.mezoIr('definition', ['def', 'title'], 'Gép írta');
  assert.equal(t.allapot().eredet, 'machine');

  // ⚠ SZERKEZETI állítás: nincs olyan művelet, amivel vissza lehetne venni.
  assert.equal(
    Object.keys(t).some((k) => /ember|human/i.test(k)),
    false,
    'megjelent egy ember-eredetet visszaállító művelet',
  );
  t.jelolGepEredet();
  assert.equal(t.allapot().eredet, 'machine');
});

test('a mentés a JELÖLT eredetet kapja, nem paramétert', async () => {
  const kapott: SubjectOrigin[] = [];
  const t = tar(async (_lap, eredet) => {
    kapott.push(eredet);
    return { ok: true };
  });
  await t.ment();
  t.jelolGepEredet();
  await t.ment();
  assert.deepEqual(kapott, ['human', 'machine']);
});

// ── a pillanatkép azonossága ────────────────────────────────────────────────

test('⚠ az allapot() változatlan állapotra UGYANAZT az objektumot adja', () => {
  // A `useSyncExternalStore` végtelen ciklusba fut, ha a getSnapshot minden
  // híváskor új objektumot ad. Nem mikro-optimalizálás: a 3. csoport feltétele.
  const t = tar();
  const elotte = t.allapot();
  assert.equal(t.allapot(), elotte);

  t.mezoIr('definition', ['def', 'title'], 'Más');
  const utana = t.allapot();
  assert.notEqual(utana, elotte, 'az írás után a pillanatkép nem frissült');
  assert.equal(t.allapot(), utana);
});

test('a feliratkozó minden íráskor értesül, és a leiratkozás elhallgattatja', () => {
  const t = tar();
  let n = 0;
  const le = t.feliratkoz(() => {
    n += 1;
  });
  t.mezoIr('definition', ['def', 'title'], 'a');
  t.blokkMozgat('faq', 'fel');
  t.jelolGepEredet();
  assert.equal(n, 3);
  le();
  t.mezoIr('definition', ['def', 'title'], 'b');
  assert.equal(n, 3);
});

// ── a draft visszatöltése (4.3) ─────────────────────────────────────────────

test('a draft visszatöltése cseréli a lapot, és mentetlennek jelöli', () => {
  const t = tar();
  const draft: PageDocument = { ...LAP(), blocks: [] };
  assert.deepEqual(t.visszatoltDraftot(draft), { ok: true });
  assert.equal(t.lapMost().blocks.length, 0);
  assert.equal(t.allapot().mentetlen, true);
});

test('⚠ MÁSIK lap draftja elutasítva — a kulcs stimmelhet, a dokumentum azonossága dönt', () => {
  const t = tar();
  const idegen: PageDocument = { ...LAP(), path: 'megoldasok/masik' };
  const h = hibaja(t.visszatoltDraftot(idegen));
  assert.equal(h.hiba, 'rossz_argumentum');
  assert.match(h.uzenet, /megoldasok\/masik/);
  assert.equal(t.lapMost().path, 'megoldasok/proba', 'idegen lap töltődött be');
});

test('a nem-dokumentum draft elutasítva, nem kivétel', () => {
  const t = tar();
  for (const rossz of [null, 'szöveg', 42, {}, { path: 'megoldasok/proba' }]) {
    assert.equal(hibaja(t.visszatoltDraftot(rossz as never)).hiba, 'rossz_argumentum');
  }
});

test('⚠ a visszatöltés NEM jelöl gép-eredetet, és NINCS az ajtón', () => {
  const t = tar();
  t.visszatoltDraftot({ ...LAP(), blocks: [] });
  assert.equal(t.allapot().eredet, 'human', 'a saját draft visszatöltése gép-eredetűvé tette a mentést');
});

// ── 2.4 — ⚠⚠ A HIBA ALAKZATA, REPRODUKÁLVA ──────────────────────────────────

test('⚠⚠ N írás + mentés EGY tickben — a TÁRBÓL visszaolvasva mind az N megvan', async () => {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-ajto-'));
  try {
    const store = createFileStore(gyoker);
    const KULCS = 'pages/megoldasok__proba.hu.json';

    /*
     * ⚠ A RENDER-KORI KÉP, szimulálva. A referencia hibája pontosan ez volt: a
     * mentő akció ebből dolgozott, és ez a tick végéig nem frissült. Ha a `ment`
     * ezt küldené, a teszt bukna — ezért a teszt nem triviálisan zöld.
     */
    let renderKep: PageDocument | null = null;

    const t = letrehozSzerkesztoTar({
      lap: LAP(),
      mintaPropsok: MINTAK,
      ment: async (lap) => {
        await store.commit(
          [{ op: 'put', path: KULCS, bytes: new TextEncoder().encode(JSON.stringify(lap)) }],
          { message: 'ajtó-mentés' },
        );
        return { ok: true };
      },
    });

    // A „React": a render-kori kép csak egy makrotask múlva frissül.
    t.feliratkoz(() => {
      setTimeout(() => {
        renderKep = t.lapMost();
      }, 0);
    });

    // ── EGY TICK: N írás, majd RÖGTÖN mentés, közte NINCS await ──────────────
    const N = 12;
    for (let i = 0; i < N; i += 1) {
      assert.equal(t.mezoIr('faq', ['items', 0, 'q'], `kérdés-${i}`).ok, true, `a ${i}. írás elbukott`);
    }
    t.mezoIr('definition', ['def', 'title'], 'utolsó cím');
    assert.equal(renderKep, null, 'a render-kori kép frissült — a teszt nem a hibát méri');

    const valasz = await t.ment();
    assert.equal(valasz.ok, true);

    // ── ÉS A TÁRBÓL, nem az állapotból ──────────────────────────────────────
    const doc = await store.read(KULCS);
    assert.notEqual(doc, null, 'a mentés nem tett semmit a tárba');
    const tarolt = JSON.parse(new TextDecoder().decode(doc!.bytes)) as PageDocument;
    assert.equal(
      ut(tarolt, 'blocks', 1, 'props', 'items', 0, 'q'),
      `kérdés-${N - 1}`,
      '⚠⚠ a tárba a beírás ELŐTTI lap ment — ez a 85-mezős hiba alakzata',
    );
    assert.equal(ut(tarolt, 'blocks', 0, 'props', 'def', 'title'), 'utolsó cím');
  } finally {
    rmSync(gyoker, { recursive: true, force: true });
  }
});

test('a tiltólista nem üres — az üres halmaz NEM zöld', () => {
  assert.ok(NEM_SZERKESZTHETO_MEZOK.size >= 9);
  for (const k of ['id', 'type', 'glyph', 'pad']) {
    assert.ok(NEM_SZERKESZTHETO_MEZOK.has(k), `kiesett a tiltólistáról: ${k}`);
  }
  assert.ok(!NEM_SZERKESZTHETO_MEZOK.has('href'), '`link-target-edit` D4: href is a link field now');
});

test('link-target-edit 2.4: the door writes a link after its form check; a clone keeps the link', () => {
  const t = letrehozSzerkesztoTar({
    lap: {
      path: 'megoldasok/proba',
      template: 'l2-solution',
      allow: ['solution-faq'],
      blocks: [{ id: 'faq', type: 'solution-faq', props: { items: [{ q: 'K', a: 'V', key: 'k', href: '/regi' }] } }],
    },
    mintaPropsok: {},
    ment: async () => ({ ok: true }),
  });
  for (const rossz of ['javascript:alert(1)', 'http://pelda.hu', '/hu/termekek', 'termekek']) {
    const v = t.mezoIr('faq', ['items', 0, 'href'], rossz);
    assert.equal(v.ok, false, rossz);
    assert.equal((v as AjtoHiba).hiba, 'link_ervenytelen', rossz);
  }
  const jo = t.mezoIr('faq', ['items', 0, 'href'], '/termekek/adatlap-b');
  assert.equal(jo.ok, true, JSON.stringify(jo));
  assert.equal(t.allapot().blokkok[0].mezok.some((m) => JSON.stringify(m.ut) === JSON.stringify(['items', 0, 'href']) || String(m.ut) === 'items/0/href'), true, 'the link is listed as an editable field');
});

test('studio-editor-fields 1.2: az elem-kulcs (key) az ajtón át nem írható', () => {
  const t = letrehozSzerkesztoTar({
    lap: {
      path: 'megoldasok/proba',
      template: 'l2-solution',
      allow: ['solution-faq'],
      blocks: [{ id: 'faq', type: 'solution-faq', props: { items: [{ q: 'K', a: 'V', key: 'k' }] } }],
    },
    mintaPropsok: {},
    ment: async () => ({ ok: true }),
  });
  const v = t.mezoIr('faq', ['items', 0, 'key'], 'mas');
  assert.equal(v.ok, false);
  assert.equal((v as AjtoHiba).hiba, 'nem_szerkesztheto_mezo');
  assert.ok(NEM_SZERKESZTHETO_MEZOK.has('key'));
});

// ── studio-menu-structure 3.3: a SEO-mező (belső, nem ajtó) ─────────────────

test('seoIr: szöveg ír, üres szöveg TÖRÖL, noindex logikai; mentetlenné tesz', () => {
  const t = tar();
  assert.equal(t.allapot().mentetlen, false);
  assert.deepEqual(t.seoIr('title', 'Új cím | Példa'), { ok: true });
  assert.equal((t.lapMost().seo as Record<string, unknown>).title, 'Új cím | Példa');
  assert.equal(t.allapot().mentetlen, true);
  assert.deepEqual(t.seoIr('noindex', true), { ok: true });
  assert.equal((t.lapMost().seo as Record<string, unknown>).noindex, true);
  t.seoIr('title', '');
  t.seoIr('noindex', false);
  assert.equal('title' in (t.lapMost().seo ?? {}), false, 'az üres cím mező maradt');
  assert.equal('noindex' in (t.lapMost().seo ?? {}), false, 'a hamis noindex mező maradt');
});

test('seoIr: rossz típus és ismeretlen mező elutasítva, a lap változatlan', () => {
  const t = tar();
  const elotte = JSON.stringify(t.lapMost());
  assert.equal(hibaja(t.seoIr('noindex', 'igen')).hiba, 'rossz_argumentum');
  assert.equal(hibaja(t.seoIr('title', true)).hiba, 'rossz_argumentum');
  assert.equal(hibaja(t.seoIr('kulcsszavak' as never, 'x')).hiba, 'ismeretlen_mezo');
  assert.equal(JSON.stringify(t.lapMost()), elotte);
});

// ── A FEJLÉC (hero) — `fejIr`, ajtó 1.5.0 ─────────────────────────────────────
//
// ⚠ Mérve 2026-09-26: a lap főcíme (`header.title`) dokumentum-szintű, és sem az
// `allapot()`, sem a `mezoIr` nem érte el — a klónok a forrás főcímével ragadtak.

const FEJES = (): PageDocument => ({
  ...LAP(),
  header: { title: 'A terv és a gép között kézi munka van', lede: 'Bevezető.', backdrop: 'circuit' },
});

test('FEJ allapot().fej: a meglévő SZÖVEG-mezőket sorolja, a layout-tokent nem', () => {
  const t = letrehozSzerkesztoTar({ lap: FEJES(), mintaPropsok: MINTAK, ment: async () => ({ ok: true }) });
  assert.deepEqual(t.allapot().fej, [
    { mezo: 'title', ertek: 'A terv és a gép között kézi munka van', shownAs: 'headline' },
    { mezo: 'lede', ertek: 'Bevezető.', shownAs: 'lead' },
  ]);
  // Fejléc nélküli lapon üres — nem dob.
  assert.deepEqual(tar().allapot().fej, []);
});

test('FEJ fejIr: a főcímet írja, mentetlenné tesz, a többi fejléc-mező érintetlen', () => {
  const t = letrehozSzerkesztoTar({ lap: FEJES(), mintaPropsok: MINTAK, ment: async () => ({ ok: true }) });
  assert.deepEqual(t.fejIr('title', 'Bérszámfejtés a gyártásban'), { ok: true });
  assert.equal(t.allapot().mentetlen, true);
  assert.deepEqual(t.lapMost().header, {
    title: 'Bérszámfejtés a gyártásban',
    lede: 'Bevezető.',
    backdrop: 'circuit',
  });
  assert.equal(t.allapot().fej[0].ertek, 'Bérszámfejtés a gyártásban');
});

test('FEJ fejIr: hiányzó mező, layout-token, üres és nem-szöveg érték elutasítva; a lap változatlan', () => {
  const t = letrehozSzerkesztoTar({ lap: FEJES(), mintaPropsok: MINTAK, ment: async () => ({ ok: true }) });
  const elotte = JSON.stringify(t.lapMost());
  assert.equal(hibaja(t.fejIr('eyebrow', 'x')).hiba, 'ismeretlen_mezo'); // nincs a lapon — nem hoz létre
  assert.equal(hibaja(t.fejIr('backdrop' as never, 'grid')).hiba, 'ismeretlen_mezo'); // layout-token
  assert.equal(hibaja(t.fejIr('title', '   ')).hiba, 'rossz_argumentum'); // a H1 nem tűnhet el
  assert.equal(hibaja(t.fejIr('title', 5 as never)).hiba, 'rossz_argumentum');
  assert.equal(JSON.stringify(t.lapMost()), elotte);
  assert.equal(t.allapot().mentetlen, false);
});

// ── A MENTÉS UTÁN A MENTETLENSÉG AZONNAL HAMIS — éjszakai E2E, 2026-09-27 ─────
test('MENT sikeres mentés után a mentetlen AZONNAL false; bukás után marad; a mentés ALATTI írás mentetlen marad', async () => {
  let felold: (v: AjtoValasz<{ uzenet?: string }>) => void = () => {};
  const t = letrehozSzerkesztoTar({
    lap: LAP(),
    mintaPropsok: MINTAK,
    ment: () => new Promise((r) => (felold = r)),
  });
  t.mezoIr('definition', ['def', 'title'], 'Első');
  const folyamatban = t.ment();
  t.mezoIr('definition', ['def', 'title'], 'Közben'); // a mentés ALATT
  felold({ ok: true });
  await folyamatban;
  assert.equal(t.allapot().mentetlen, true, 'a mentés alatti írás elveszett a mentetlenségből');
  const masodik = t.ment();
  felold({ ok: true });
  await masodik;
  assert.equal(t.allapot().mentetlen, false, 'sikeres mentés után is mentetlen');
  t.mezoIr('definition', ['def', 'title'], 'Harmadik');
  const bukott = t.ment();
  felold({ ok: false, hiba: 'mentes_sikertelen', uzenet: 'x' } as AjtoValasz<{ uzenet?: string }>);
  await bukott;
  assert.equal(t.allapot().mentetlen, true, 'bukott mentés után nem mentetlen');
});

test('AA-EN letrehozSzerkesztoTar: English with tr injected, Hungarian unchanged without tr', () => {
  // Build a simple EN catalogue lookup (just the keys we pin)
  const enKeys: Record<string, string> = {
    'studio.doorState.noBlockList': 'Block not found on this page.',
    'studio.doorState.emptyFieldPath': 'The path is empty — the block root is not a text field.',
    'studio.doorState.valueNotString': 'The value must be a string.',
    'studio.doorState.blockNotAllowed': 'Block type is not on the allow list.',
  };
  const tr: DoorTr = (key, _vars) => enKeys[key] ?? key;
  const tEn = letrehozSzerkesztoTar({ lap: LAP(), mintaPropsok: MINTAK, ment: async () => ({ ok: true }), tr });
  const tHu = letrehozSzerkesztoTar({ lap: LAP(), mintaPropsok: MINTAK, ment: async () => ({ ok: true }) });

  // With tr injected: response should use EN (no Hungarian accents)
  const enNoBlockList = tEn.mezoIr('nincsilyen', ['title'], 'x');
  assert.ok(!enNoBlockList.ok);
  assert.doesNotMatch((enNoBlockList as { uzenet: string }).uzenet, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, 'EN noBlockList has accents');
  assert.match((enNoBlockList as { uzenet: string }).uzenet, /Block not found on this page/);

  const enEmptyPath = tEn.mezoIr('definition', [], 'x');
  assert.ok(!enEmptyPath.ok);
  assert.doesNotMatch((enEmptyPath as { uzenet: string }).uzenet, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/);
  assert.match((enEmptyPath as { uzenet: string }).uzenet, /path is empty/);

  const enBlockNotAllowed = tEn.blokkFelvesz('nincs-ilyen');
  assert.ok(!enBlockNotAllowed.ok);
  assert.doesNotMatch((enBlockNotAllowed as { uzenet: string }).uzenet, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/);
  assert.match((enBlockNotAllowed as { uzenet: string }).uzenet, /allow list/);

  // Without tr: response must be byte-for-byte Hungarian
  const huNoBlockList = tHu.mezoIr('nincsilyen', ['title'], 'x');
  assert.ok(!huNoBlockList.ok);
  assert.equal(
    (huNoBlockList as { uzenet: string }).uzenet,
    'Nincs "nincsilyen" azonosítójú blokk a lapon. A lap blokkjai: definition, faq.',
  );

  const huEmptyPath = tHu.mezoIr('definition', [], 'x');
  assert.ok(!huEmptyPath.ok);
  assert.equal(
    (huEmptyPath as { uzenet: string }).uzenet,
    'Az út üres — a blokk propjainak GYÖKERE nem szöveg-mező.',
  );
});
