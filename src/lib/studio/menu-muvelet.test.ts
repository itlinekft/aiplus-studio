import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { LOCALES, navDoc, renameEntry, type NavDocs } from '../nav/menu-ops.ts';
import { MenuMuveletSchema } from './menu-mcp.ts';
import type { NavDocument } from '../nav/nav-document.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { MAR_MENTVE, TOP_LABEL_WARN, menuElokeszites, menuSzerkeszt, liftLine, tervezMenuMuveleteket, type MenuLift, type MenuMuvelet } from './menu-muvelet.ts';
import { agentPanelTab, menuTervOlvas, menuTervParam, menuTervUrl, tervNelkuliUrl } from './studio-tab.ts';

// F29: ezek a tesztek kétnyelvű menüt mérnek; csak magyar bérlő fáján kimaradnak (a csak magyar eset: `src/lib/nav/csak-magyar.test.ts`).
const KETNYELVU = { skip: LOCALES.includes('en') ? false : 'a bérlőnek nincs angol nyelve (F29)' };
import { mentNavot, type NavMentesFuggosegek } from './nav-mentes.ts';
import type { Subject, SubjectOrigin } from './types.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';

// SELFTEST — `site-structure-and-menu` 1.4. A valódi menü (content/nav.*.json) egy eldobható tárban.

const alany = (origin: SubjectOrigin): Subject => ({
  origin,
  editor: { id: 'ember-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
});

const REJTETT = '/megoldasok/proba-rejtett';
const LATHATO = '/megoldasok/proba-lathato';

function kornyezet(origin: SubjectOrigin = 'human') {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-menu-'));
  for (const l of ['hu', 'en']) writeFileSync(join(gyoker, `nav.${l}.json`), readFileSync(`tests/fixtures/tar/nav.${l}.json`));
  mkdirSync(join(gyoker, 'pages'));
  // A valódi menü TÁR-LAPRA is mutathat (2026-09-30: `/termekek`) — ezek dokumentuma is átjön,
  // különben a menü-validáció „nem létező lapra mutatna" hibával minden írást elutasítana.
  // PUBLIKÁLTKÉNT jön át: a próba a menü-műveletet méri, nem a valódi lapok láthatóságát —
  // a láthatóságot a saját `proba-rejtett` / `proba-lathato` pár méri.
  const navHrefek = (JSON.parse(readFileSync('tests/fixtures/tar/nav.hu.json', 'utf8')) as NavDocument).entries
    .map((e) => e.href)
    .filter((h): h is string => typeof h === 'string' && h !== '/');
  for (const href of navHrefek) {
    for (const l of ['hu', 'en']) {
      const fajl = `${href.slice(1).replace(/\//g, '__')}.${l}.json`;
      if (existsSync(join('tests/fixtures/tar', 'pages', fajl))) {
        const { publishAt: _rejtett, ...doc } = JSON.parse(readFileSync(join('tests/fixtures/tar', 'pages', fajl), 'utf8'));
        writeFileSync(join(gyoker, 'pages', fajl), JSON.stringify(doc));
      }
    }
  }
  for (const l of ['hu', 'en']) {
    writeFileSync(join(gyoker, 'pages', `megoldasok__proba-rejtett.${l}.json`), JSON.stringify({ path: 'megoldasok/proba-rejtett', publishAt: null, blocks: [] }));
    writeFileSync(join(gyoker, 'pages', `megoldasok__proba-lathato.${l}.json`), JSON.stringify({ path: 'megoldasok/proba-lathato', blocks: [] }));
  }
  const store = createFileStore(gyoker);
  const audit = createMemoryAuditBackend();
  const f: NavMentesFuggosegek = { store, subject: alany(origin), audit: { backend: audit } };
  const nav = (l: string): NavDocument => JSON.parse(readFileSync(join(gyoker, `nav.${l}.json`), 'utf8'));
  return { store, f, audit, nav, gyoker, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const BESZUR: MenuMuvelet = { fajta: 'beszur', szulo: '/megoldasok', href: LATHATO, label: { hu: 'Próba', en: 'Trial' } };

test('MENU-TERV terv-azonosító nélkül TERV jön, és a tár NEM változik', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    const elotte = [k.nav('hu'), k.nav('en')];
    const fej = await k.store.head();
    const v = await menuSzerkeszt(k.f, { muveletek: [BESZUR] });
    assert.equal(v.ok && v.fazis, 'terv', JSON.stringify(v));
    assert.deepEqual([k.nav('hu'), k.nav('en')], elotte, 'a terv írt');
    assert.deepEqual(await k.store.head(), fej);
    if (!v.ok || v.fazis !== 'terv') return;
    assert.deepEqual(v.terv.nyelvek, ['hu', 'en']);
    assert.equal(v.terv.sorok.length, 2, 'nyelvenként egy sor');
    assert.match(v.terv.figyelmeztetes, /„Próba" \(\/megoldasok\/proba-lathato\) → Megoldások, a végére/);
    assert.match(v.terv.figyelmeztetes, /„Trial"/);
  } finally {
    k.takarit();
  }
});

test('MENU-EGESZ-VAGY-SEMMI egy hibás művelet az egész listát elveti — kóddal és sorszámmal', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    const elotte = k.nav('hu');
    const v = await menuSzerkeszt(k.f, { muveletek: [BESZUR, { fajta: 'torol', cel: '/megoldasok' }] });
    assert.equal(!v.ok && v.kod, 'gyerekes-torles', JSON.stringify(v));
    assert.equal(!v.ok && v.index, 1);
    assert.match(!v.ok ? v.hiba : '', /2\. művelet.*A teljes lista elutasítva/s);
    assert.deepEqual(k.nav('hu'), elotte);
  } finally {
    k.takarit();
  }
});

test('MENU-CIMZES felirat-út (magyar ÉS angol) és nyelvenkénti térkép ugyanarra a szülőre old fel; az {id} elutasítva', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    for (const szulo of ['Megoldások', 'Solutions', { hu: 'Megoldások', en: 'Solutions' }]) {
      const v = await menuSzerkeszt(k.f, { muveletek: [{ ...BESZUR, szulo }] });
      assert.ok(v.ok && v.fazis === 'terv', `${JSON.stringify(szulo)}: ${JSON.stringify(v)}`);
      assert.equal(v.ok && v.terv.sorok[0].szulo, 'Megoldások');
    }
    const id = await menuSzerkeszt(k.f, { muveletek: [{ ...BESZUR, szulo: { id: 'x' } }] });
    assert.equal(!id.ok && id.kod, 'ervenytelen-keres');
    assert.match(!id.ok ? id.hiba : '', /nincs id-ja/);
  } finally {
    k.takarit();
  }
});

test('MENU-FELIRAT a hiányzó nyelvű felirat `hianyzo-felirat`, nem kitalált', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    const v = await menuSzerkeszt(k.f, { muveletek: [{ ...BESZUR, label: { hu: 'Csak magyar' } }] });
    assert.equal(!v.ok && v.kod, 'hianyzo-felirat', JSON.stringify(v));
    assert.match(!v.ok ? v.hiba : '', /hiányzó felirat: en/);
  } finally {
    k.takarit();
  }
});

test('MENU-REJTETT a nem látható lapra mutató beszúrás terve kimondja: felül link nélkül, almenüben és láblécben nem látszik', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    const rejtett = await menuSzerkeszt(k.f, { muveletek: [{ ...BESZUR, href: REJTETT }] });
    assert.ok(rejtett.ok && rejtett.fazis === 'terv');
    assert.match(rejtett.ok ? rejtett.terv.figyelmeztetes : '', /Nem látható lap a menüben: \/megoldasok\/proba-rejtett.*link NÉLKÜL.*almenüben és a láblécben nem látszik/s);
    const lathato = await menuSzerkeszt(k.f, { muveletek: [BESZUR] });
    assert.doesNotMatch(lathato.ok ? lathato.terv.figyelmeztetes : '', /Nem látható lap/);
  } finally {
    k.takarit();
  }
});

const noChange = (lang: 'hu' | 'en' = 'hu') => resolveCopy('studio.menuPlan.noChange', {}, lang);

type MenuKornyezet = ReturnType<typeof kornyezet>;

/** A request that changes nothing: applied with no version, the one sentence as message and plan text, no commit. */
async function assertNoChange(k: MenuKornyezet, muveletek: MenuMuvelet[], tervAzonosito?: string, lang: 'hu' | 'en' = 'hu') {
  const head = await k.store.head();
  let commits = 0;
  const commit = k.store.commit;
  k.store.commit = (...args) => {
    commits += 1;
    return commit.apply(k.store, args);
  };
  try {
    const v = await menuSzerkeszt(k.f, { muveletek, tervAzonosito }, new Date(), lang);
    assert.ok(v.ok && v.fazis === 'alkalmazva', JSON.stringify(v));
    assert.equal(v.verzio, null);
    assert.equal(v.uzenet, noChange(lang));
    assert.equal(v.terv.figyelmeztetes, noChange(lang));
    assert.deepEqual(await k.store.head(), head);
    assert.equal(commits, 0);
    return v;
  } finally {
    k.store.commit = commit;
  }
}

/** The rename of `/megoldasok` to the labels it already has. */
const sameLabels = (k: MenuKornyezet): MenuMuvelet => {
  const label = (l: string) => k.nav(l).entries.find((e) => e.href === '/megoldasok')!.label;
  return { fajta: 'atnevez', cel: '/megoldasok', label: { hu: label('hu'), en: label('en') } };
};

test('MENU-VALTOZATLAN a list that leaves the menu as it is answers at once, on any call, with no commit', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    const m = sameLabels(k);
    const first = await assertNoChange(k, [m]);
    assert.doesNotMatch(first.terv.figyelmeztetes, /A MENÜ változik/);
    // A stale id is not `elavult-terv`, and the answer's own id writes nothing either.
    await assertNoChange(k, [m], 'stale-plan-id');
    await assertNoChange(k, [m], first.tervAzonosito);
    await assertNoChange(k, [m], undefined, 'en');
  } finally {
    k.takarit();
  }
});

test('MENU-VALTOZATLAN-HELY moving a top entry to its own place is no change', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kicsiKornyezet(smallDocs(KICSI));
  try {
    const at = topHrefs(k.nav('hu')).indexOf('/megoldasok');
    assert.ok(at >= 0);
    await assertNoChange(k, [{ fajta: 'mozgat', cel: '/megoldasok', szulo: null, pozicio: at }]);
  } finally {
    k.takarit();
  }
});

test('MENU-VALTOZATLAN-REJTETT on a menu holding a hidden page the no-change text has no hidden-page line', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    // The stored menu already points at the hidden page.
    for (const [l, label] of [['hu', 'Próba'], ['en', 'Trial']] as const) {
      const doc = k.nav(l);
      writeFileSync(join(k.gyoker, `nav.${l}.json`), JSON.stringify({ ...doc, entries: [...doc.entries, { href: REJTETT, label, parent: '/megoldasok', order: 99 }] }));
    }
    const real = await menuSzerkeszt(k.f, { muveletek: [{ fajta: 'atnevez', cel: REJTETT, label: { hu: 'Más', en: 'Other' } }] });
    assert.match(real.ok ? real.terv.figyelmeztetes : '', /Nem látható lap/, 'the fixture holds a hidden page');
    await assertNoChange(k, [{ fajta: 'atnevez', cel: REJTETT, label: { hu: 'Próba', en: 'Trial' } }]);
  } finally {
    k.takarit();
  }
});

test('MENU-VALTOZAS a changed English label alone, and a real move, still get a plan with its header', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kicsiKornyezet(smallDocs(KICSI));
  try {
    const hu = k.nav('hu').entries.find((e) => e.href === '/megoldasok')!.label;
    const changes: MenuMuvelet[] = [
      { fajta: 'atnevez', cel: '/megoldasok', label: { hu, en: 'Only the English label' } },
      { fajta: 'mozgat', cel: '/megoldasok', szulo: null, pozicio: 0 },
    ];
    for (const m of changes) {
      const v = await menuSzerkeszt(k.f, { muveletek: [m] });
      assert.ok(v.ok && v.fazis === 'terv', JSON.stringify(v));
      assert.match(v.terv.figyelmeztetes, /^A MENÜ változik/);
    }
  } finally {
    k.takarit();
  }
});

// Box 55: the move writes nothing beside the move itself, so a trip out and back is no change and nothing is committed.
test('MENU-KORUT one plan that moves a child out and back is answered as unchanged, with no commit', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kicsiKornyezet(smallDocs(KICSI));
  try {
    await assertNoChange(k, [
      { fajta: 'mozgat', cel: '/megoldasok/vallalatiranyitas', szulo: '/mibe-kerul' },
      { fajta: 'mozgat', cel: '/megoldasok/vallalatiranyitas', szulo: '/megoldasok', pozicio: 0 },
    ]);
  } finally {
    k.takarit();
  }
});

test('MENU-FOLLOW a rename plan of a parent that follows its label says the first row follows; a pinned or childless one does not', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const rename = (cel: string): MenuMuvelet => ({ fajta: 'atnevez', cel, label: { hu: 'Termekek', en: 'Goods' } });
  const sentence = (lang: 'hu' | 'en') => resolveCopy('studio.menuOps.renameFirstRowFollows', {}, lang);
  const following = smallDocs(KICSI);
  for (const l of ['hu', 'en']) delete following[l as 'hu']!.entries.find((e) => e.href === '/megoldasok')!.allLabel;
  const pinned = smallDocs(KICSI);
  for (const l of ['hu', 'en']) assert.ok(pinned[l as 'hu']!.entries.find((e) => e.href === '/megoldasok')!.allLabel, l);
  const planOf = async (docs: NavDocs, muveletek: MenuMuvelet[], lang: 'hu' | 'en' = 'hu') => {
    const k = kicsiKornyezet(docs);
    try {
      const r = await menuSzerkeszt(k.f, { muveletek }, new Date(), lang);
      assert.ok(r.ok && r.fazis === 'terv', JSON.stringify(r));
      return r.terv.figyelmeztetes;
    } finally {
      k.takarit();
    }
  };
  for (const lang of ['hu', 'en'] as const) {
    assert.ok((await planOf(following, [rename('/megoldasok')], lang)).includes(sentence(lang)), lang);
    assert.ok(!(await planOf(pinned, [rename('/megoldasok')], lang)).includes(sentence(lang)), lang);
  }
  assert.ok(!(await planOf(following, [rename('/mibe-kerul')])).includes(sentence('hu')), 'no children, no first row');
  // The same plan pins a text after the rename: the row does not follow in the menu it ends with.
  const pinnedLater = await planOf(following, [rename('/megoldasok'), { fajta: 'atnevez', cel: '/megoldasok', allLabel: 'Mind' }]);
  assert.ok(!pinnedLater.includes(sentence('hu')), pinnedLater);
});

// ── `design-import-complete` 3.1: a section target must name a block of its page (draft or published) ──
test('MENU-HORGONY a section of an existing block plans and saves; an unknown block is refused at the plan and at the save', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    // the page gets a block `ar` in its DRAFT only: the save accepts either layer
    const lap = { path: 'megoldasok/proba-lathato', blocks: [{ id: 'ar', type: 'x', props: {} }] };
    for (const l of ['hu', 'en']) {
      await k.store.commit([{ op: 'put', path: `pages-draft/megoldasok__proba-lathato.${l}.json`, bytes: new TextEncoder().encode(JSON.stringify(lap)) }], { message: 't', expectedVersion: await k.store.head() });
    }
    const jo = await menuSzerkeszt(k.f, { muveletek: [{ ...BESZUR, href: `${LATHATO}#ar` }] });
    assert.ok(jo.ok && jo.fazis === 'terv', JSON.stringify(jo));
    const rossz = await menuSzerkeszt(k.f, { muveletek: [{ ...BESZUR, href: `${LATHATO}#nincs-ilyen` }] });
    assert.equal(!rossz.ok && rossz.kod, 'nincs-blokk');
    assert.match(!rossz.ok ? rossz.hiba : '', /nincs-ilyen/);
    const nemLap = await menuSzerkeszt(k.f, { muveletek: [{ ...BESZUR, href: '/nincs-ilyen-lap#ar' }] });
    assert.equal(!nemLap.ok && nemLap.kod, 'nincs-lap');

    // the save (the Studio panel's path) checks the same, whatever the client sent
    const docs = (href: string): NavDocs =>
      Object.fromEntries(LOCALES.map((l) => [l, { entries: [{ href, label: l === 'hu' ? 'Ár' : 'Price', order: 1 }] }]));
    const ment = await mentNavot(k.f, { docs: docs(`${LATHATO}#nincs-ilyen`), expectedVersion: await k.store.head() });
    assert.equal(!ment.ok && ment.hiba, 'rossz_argumentum');
    assert.match(!ment.ok ? ment.uzenet : '', /nem létező szakaszra mutatna: \/megoldasok\/proba-lathato#nincs-ilyen/);
    const ok = await mentNavot(k.f, { docs: docs(`${LATHATO}#ar`), expectedVersion: await k.store.head() });
    assert.equal(ok.ok, true, JSON.stringify(ok));
    assert.ok(k.nav('hu').entries.some((e) => e.href === `${LATHATO}#ar`));
  } finally {
    k.takarit();
  }
});

// ── `design-import-complete` 3.3: the design's menu proposal ──
test('MENU-JAVASLAT the proposal is read, never live; a save from it writes the menu and marks it applied in one commit', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    const { menuJavaslatOlvas } = await import('../nav/menu-javaslat.ts');
    const javaslat = (l: string) => ({ entries: [{ href: LATHATO, label: l === 'hu' ? 'Próba' : 'Trial', order: 1 }] });
    await k.store.commit(
      LOCALES.map((l) => ({ op: 'put' as const, path: `design/menu-javaslat.${l}.json`, bytes: new TextEncoder().encode(JSON.stringify(javaslat(l))) })),
      { message: 'install', expectedVersion: await k.store.head() },
    );
    const hu = await menuJavaslatOlvas(k.store, 'hu');
    assert.deepEqual(hu, javaslat('hu'));
    const elotte = JSON.stringify(k.nav('hu'));
    assert.ok(!elotte.includes(LATHATO), 'ignoring the proposal leaves the live menu unchanged');

    const fej = await k.store.head();
    const docs = Object.fromEntries(LOCALES.map((l) => [l, javaslat(l)])) as NavDocs;
    const v = await mentNavot(k.f, { docs, expectedVersion: fej, javaslatbol: true });
    assert.equal(v.ok, true, JSON.stringify(v));
    assert.deepEqual(k.nav('hu'), javaslat('hu'));
    const utana = await menuJavaslatOlvas(k.store, 'hu');
    assert.match(utana?.alkalmazva ?? '', /^\d{4}-\d{2}-\d{2}T/);
    // one commit: the head moved exactly once past `fej`, and a stale save of the same is a conflict
    const ujra = await mentNavot(k.f, { docs, expectedVersion: fej, javaslatbol: true });
    assert.equal(!ujra.ok && ujra.hiba, 'konfliktus');
  } finally {
    k.takarit();
  }
});

// ── agent-view-person-steps ─────────────────────────────────────────────────

test('AV-01 the agent view knows its person-step panels; nothing else becomes one', () => {
  assert.equal(agentPanelTab('menu'), 'menu');
  assert.equal(agentPanelTab('kozossegi'), 'kozossegi');
  assert.equal(agentPanelTab('ceg'), 'ceg');
  assert.equal(agentPanelTab('keret'), 'keret', 'the frame publish is a person step (page-redirects 4.2)');
  for (const t of ['seo', 'lapok', '', null, 'menu ', 'x']) assert.equal(agentPanelTab(t as string | null), t === 'menu ' ? 'menu' : null);
});

test('AV-02 the plan parameter round-trips accented labels and refuses garbage', () => {
  const m = [{ fajta: 'beszur', szulo: null, href: '/teli-faultetes', label: 'Téli faültetés' }];
  assert.deepEqual(menuTervOlvas(menuTervParam(m)), m);
  assert.match(menuTervParam(m), /^[A-Za-z0-9_-]+$/, 'not URL-safe');
  assert.equal(menuTervOlvas('nem-base64-json!!'), null);
  assert.equal(menuTervOlvas(menuTervParam({} as never)), null, 'an object is not a list');
  assert.match(menuTervUrl('https://x.hu/', m), /^https:\/\/x\.hu\/studio\/\?tab=menu&mod=agent&menuTerv=/);
});

test('AV-03 the pre-fill plans with the edit_menu core, writes nothing, and names a bad list', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    const fej = await k.store.head();
    const r = await menuElokeszites(k.store, [BESZUR]);
    assert.equal(r.ok, true, JSON.stringify(r));
    if (!r.ok) return;
    const t = await menuSzerkeszt(k.f, { muveletek: [BESZUR] });
    assert.ok(t.ok && t.fazis === 'terv');
    if (t.ok && t.fazis === 'terv') assert.equal(r.figyelmeztetes, t.terv.figyelmeztetes, 'not the same warning as edit_menu');
    assert.ok(JSON.stringify(r.ujDocs).includes(LATHATO));
    assert.deepEqual(await k.store.head(), fej, 'the pre-fill wrote');
    const rossz = await menuElokeszites(k.store, [{ fajta: 'robbant' }]);
    assert.equal(rossz.ok, false);
    const nincs = await menuElokeszites(k.store, [{ fajta: 'torol', cel: '/nincs-ilyen' }]);
    assert.equal(nincs.ok, false);
  } finally {
    k.takarit();
  }
});

test('AV-04: a saved plan leaves the link, and a reopened link says it is saved', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const link = menuTervUrl('https://x.hu', [BESZUR]);
  const tiszta = tervNelkuliUrl(link);
  assert.ok(!tiszta.includes('menuTerv='), tiszta);
  assert.match(tiszta, /tab=menu&mod=agent$/);
  assert.equal(tervNelkuliUrl('https://x.hu/studio/?tab=menu'), 'https://x.hu/studio/?tab=menu', 'no plan: unchanged');
  const k = kornyezet();
  try {
    // The saved state: the menu the plan produced is the live menu now.
    const elso = await menuElokeszites(k.store, [BESZUR]);
    assert.ok(elso.ok, JSON.stringify(elso));
    if (!elso.ok) return;
    for (const [l, doc] of Object.entries(elso.ujDocs)) writeFileSync(join(k.gyoker, `nav.${l}.json`), JSON.stringify(doc));
    const ujra = await menuElokeszites(k.store, [BESZUR]);
    assert.deepEqual(ujra, { ok: false, hiba: MAR_MENTVE });
    const nincs = await menuElokeszites(k.store, [{ fajta: 'torol', cel: '/nincs-ilyen' }]);
    assert.ok(!nincs.ok && nincs.hiba !== MAR_MENTVE, 'a different failure is not called saved');
  } finally {
    k.takarit();
  }
});

// ── studio-i18n-en 5.1: the menu answers in the reader's language ─────────────────────────────

const HU_BETU_RE = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/;
// The fixture menu's own Hungarian labels are content, not our copy: taken out before the letter test.
const HU_BETU = { test: (s: string) => HU_BETU_RE.test(s.replaceAll('Megoldások', '')) };
const ASCII_BESZUR: MenuMuvelet = { fajta: 'beszur', szulo: '/megoldasok', href: LATHATO, label: { hu: 'Proba', en: 'Trial' } };

test('ML-01 the pre-fill speaks the editor’s UI language: the warning and the refusals in English', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    const r = await menuElokeszites(k.store, [ASCII_BESZUR], new Date(), 'en');
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    assert.ok(!HU_BETU.test(r.figyelmeztetes), r.figyelmeztetes);
    assert.match(r.figyelmeztetes, /^The MENU changes/);
    assert.match(r.figyelmeztetes, /\+ "Proba" \(/, 'English quote marks');
    const rossz = await menuElokeszites(k.store, [{ fajta: 'robbant' }], new Date(), 'en');
    assert.ok(!rossz.ok && !HU_BETU.test(rossz.hiba), JSON.stringify(rossz));
    // A refusal from `menu-ops` (no such entry) comes through its catalogue key, in English too.
    const nincs = await menuElokeszites(k.store, [{ fajta: 'torol', cel: '/nincs-ilyen' }], new Date(), 'en');
    assert.ok(!nincs.ok && !HU_BETU.test(nincs.hiba), JSON.stringify(nincs));
    assert.match(nincs.ok ? '' : nincs.hiba, /operation 1: .*\/nincs-ilyen/);
  } finally {
    k.takarit();
  }
});

test('ML-02 edit_menu speaks the language it is given; Hungarian stays the old sentence', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    const en = await menuSzerkeszt(k.f, { muveletek: [] }, new Date(), 'en');
    assert.ok(!en.ok && !HU_BETU.test(en.hiba), JSON.stringify(en));
    const hu = await menuSzerkeszt(k.f, { muveletek: [] }, new Date(), 'hu');
    assert.equal(hu.ok ? '' : hu.hiba, "a `muveletek` nem üres tömb: [{ fajta: 'beszur' | 'atnevez' | 'mozgat' | 'torol', … }].");
    const nincsHu = await menuSzerkeszt(k.f, { muveletek: [{ fajta: 'torol', cel: '/nincs-ilyen' }] }, new Date(), 'hu');
    assert.equal(nincsHu.ok ? '' : nincsHu.hiba, 'a(z) 1. művelet: nincs ilyen menüpont: /nincs-ilyen A teljes lista elutasítva, a menü nem változott.');
    // PL-8: no refusal the person reads begins with, or holds, the internal `[menu]` tag.
    const nincsEn = await menuSzerkeszt(k.f, { muveletek: [{ fajta: 'torol', cel: '/nincs-ilyen' }] }, new Date(), 'en');
    for (const r of [hu, nincsHu, en, nincsEn]) assert.ok(!r.ok && !r.hiba.includes('[menu]'), JSON.stringify(r));
    const terv = await menuSzerkeszt(k.f, { muveletek: [ASCII_BESZUR] }, new Date(), 'en');
    assert.ok(terv.ok && terv.fazis === 'terv', JSON.stringify(terv));
    if (terv.ok) assert.ok(!HU_BETU.test(terv.terv.figyelmeztetes), terv.terv.figyelmeztetes);
  } finally {
    k.takarit();
  }
});

test('MN-7 a top-level label past TOP_LABEL_WARN characters is named in the plan; a short one and a sub-entry are not', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    for (const l of ['hu', 'en']) writeFileSync(join(k.gyoker, `nav.${l}.json`), JSON.stringify({ entries: [{ href: LATHATO, label: l === 'hu' ? 'Próba' : 'Trial', order: 1 }] }));
    const hosszu = 'Rólam és a műhely, ahol a pólók készülnek, kézzel';
    const terv = await menuElokeszites(k.store, [{ fajta: 'atnevez', cel: LATHATO, label: { hu: hosszu, en: 'About' } }]);
    assert.ok(terv.ok && terv.figyelmeztetes.includes('Hosszú felirat a fejléc felső szintjén') && terv.figyelmeztetes.includes(hosszu), JSON.stringify(terv));
    const rovid = await menuElokeszites(k.store, [{ fajta: 'atnevez', cel: LATHATO, label: { hu: 'x'.repeat(TOP_LABEL_WARN), en: 'About' } }]);
    assert.ok(rovid.ok && !rovid.figyelmeztetes.includes('Hosszú felirat'), JSON.stringify(rovid));
    const al = await menuElokeszites(k.store, [{ fajta: 'beszur', szulo: LATHATO, href: REJTETT, label: { hu: hosszu, en: 'About' } }]);
    assert.ok(al.ok && !al.figyelmeztetes.includes('Hosszú felirat'), JSON.stringify(al));
    const en = await menuElokeszites(k.store, [{ fajta: 'atnevez', cel: LATHATO, label: { hu: hosszu, en: 'About' } }], new Date(), 'en');
    assert.ok(en.ok && /A long label on the header's top level/.test(en.figyelmeztetes), JSON.stringify(en));
    // Review finding 3: a long label in the other language is named too.
    const enHosszu = await menuElokeszites(k.store, [{ fajta: 'atnevez', cel: LATHATO, label: { hu: 'Rólam', en: 'About me and the workshop where every shirt is made' } }]);
    assert.ok(enHosszu.ok && enHosszu.figyelmeztetes.includes('About me and the workshop'), JSON.stringify(enHosszu));
    // Review finding 2: a long sub-entry moved to the top level is named; an old long top label the plan leaves alone is not.
    for (const l of ['hu', 'en']) {
      writeFileSync(join(k.gyoker, `nav.${l}.json`), JSON.stringify({ entries: [
        { href: LATHATO, label: l === 'hu' ? hosszu : 'A very long old top-level label for the header bar', order: 1 },
        { href: REJTETT, label: l === 'hu' ? 'Egy nagyon hosszú almenüpont felirat, ami felkerül' : 'A long sub-entry label that moves up to the top', parent: LATHATO, order: 1 },
      ] }));
    }
    const fel = await menuElokeszites(k.store, [{ fajta: 'mozgat', cel: REJTETT, szulo: null }]);
    assert.ok(fel.ok && fel.figyelmeztetes.includes('Egy nagyon hosszú almenüpont'), JSON.stringify(fel));
    const sor = fel.ok ? fel.figyelmeztetes.split('\n').find((x) => x.includes('Hosszú felirat')) ?? '' : '';
    assert.ok(sor !== '' && !sor.includes(hosszu) && !sor.includes('A very long old'), sor);
  } finally {
    k.takarit();
  }
});

test('KT-01 a top-level entry on the contact page warns that Contact would show twice; another entry does not', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    for (const l of ['hu', 'en']) writeFileSync(join(k.gyoker, 'pages', `kapcsolat.${l}.json`), JSON.stringify({ path: 'kapcsolat', blocks: [] }));
    // A small bar, so the seat cap does not refuse the insert before the warning is built.
    for (const l of ['hu', 'en']) writeFileSync(join(k.gyoker, `nav.${l}.json`), JSON.stringify({ entries: [{ href: LATHATO, label: l === 'hu' ? 'Próba' : 'Trial', order: 1 }] }));
    const kapcsolat = await menuElokeszites(k.store, [{ fajta: 'beszur', szulo: null, href: '/kapcsolat', label: { hu: 'Kapcsolat', en: 'Contact' } }]);
    assert.ok(kapcsolat.ok, JSON.stringify(kapcsolat));
    if (kapcsolat.ok) assert.match(kapcsolat.figyelmeztetes, /Kapcsolat kétszer látszik/);
    const masik = await menuElokeszites(k.store, [{ fajta: 'atnevez', cel: LATHATO, label: { hu: 'Próba 2', en: 'Trial 2' } }]);
    assert.ok(masik.ok && !/Kapcsolat kétszer/.test(masik.figyelmeztetes), JSON.stringify(masik));
    const en = await menuElokeszites(k.store, [{ fajta: 'beszur', szulo: null, href: '/kapcsolat', label: { hu: 'Kapcsolat', en: 'Contact' } }], new Date(), 'en');
    assert.ok(en.ok && /Contact then shows twice/.test(en.figyelmeztetes), JSON.stringify(en));
  } finally {
    k.takarit();
  }
});

test('KT-02 a fragment, a move to the top, a rename and a duplicate the menu already has are all named', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    for (const l of ['hu', 'en']) writeFileSync(join(k.gyoker, 'pages', `kapcsolat.${l}.json`), JSON.stringify({ path: 'kapcsolat', blocks: [] }));
    const tiszta = (l: string) => ({
      entries: [
        { href: LATHATO, label: l === 'hu' ? 'Próba' : 'Trial', order: 1 },
        { href: '/rolunk', label: l === 'hu' ? 'Rólunk' : 'About', order: 2 },
        { href: '/kapcsolat', label: l === 'hu' ? 'Kapcsolat' : 'Contact', parent: '/rolunk', order: 1 },
      ],
    });
    for (const l of ['hu', 'en']) writeFileSync(join(k.gyoker, `nav.${l}.json`), JSON.stringify(tiszta(l)));
    // A fragment on the contact page, inserted at the top.
    const fragment = await menuElokeszites(k.store, [{ fajta: 'beszur', szulo: null, href: '/kapcsolat#lablec', label: { hu: 'Elérhetőség', en: 'Reach us' } }]);
    assert.ok(fragment.ok && /Kapcsolat kétszer/.test(fragment.figyelmeztetes) && fragment.figyelmeztetes.includes('(/kapcsolat#lablec)'), JSON.stringify(fragment));
    // The sub-menu entry moved to the top.
    const mozgat = await menuElokeszites(k.store, [{ fajta: 'mozgat', cel: '/kapcsolat', szulo: null }]);
    assert.ok(mozgat.ok && /Kapcsolat kétszer/.test(mozgat.figyelmeztetes), JSON.stringify(mozgat));
    // Untouched, it stays quiet: a sub-menu entry is not in the bar.
    const csend = await menuElokeszites(k.store, [{ fajta: 'atnevez', cel: LATHATO, label: { hu: 'Próba 2', en: 'Trial 2' } }]);
    assert.ok(csend.ok && !/Kapcsolat kétszer/.test(csend.figyelmeztetes), JSON.stringify(csend));
    // A duplicate the menu already has is named in a plan about something else, and on a rename of it.
    for (const l of ['hu', 'en']) {
      const d = tiszta(l);
      d.entries[2] = { href: '/kapcsolat', label: l === 'hu' ? 'Kapcsolat' : 'Contact', order: 3 } as (typeof d.entries)[number];
      writeFileSync(join(k.gyoker, `nav.${l}.json`), JSON.stringify(d));
    }
    const mas = await menuElokeszites(k.store, [{ fajta: 'atnevez', cel: LATHATO, label: { hu: 'Próba 3', en: 'Trial 3' } }]);
    assert.ok(mas.ok && mas.figyelmeztetes.includes('„Kapcsolat" (/kapcsolat)'), JSON.stringify(mas));
    const atnevez = await menuElokeszites(k.store, [{ fajta: 'atnevez', cel: '/kapcsolat', label: { hu: 'Írj nekünk', en: 'Write to us' } }]);
    assert.ok(atnevez.ok && atnevez.figyelmeztetes.includes('„Írj nekünk" (/kapcsolat)'), JSON.stringify(atnevez));
  } finally {
    k.takarit();
  }
});

// ── `studio-ui-gaps` 2.7: `atnevez` takes the drop-down's first row (`allLabel`) beside, or instead of, `label` ──────────

/** The fixture menu links `/slop`, which the fixture store has no page for: a save of the whole menu would refuse it. */
function withSlopPage(k: ReturnType<typeof kornyezet>): void {
  for (const l of ['hu', 'en']) writeFileSync(join(k.gyoker, 'pages', `slop.${l}.json`), JSON.stringify({ path: 'slop', blocks: [] }));
}

test('UG-ALLLABEL an atnevez with only allLabel plans the first-row line and applies it, the label unchanged', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  withSlopPage(k);
  try {
    const labelBefore = k.nav('hu').entries.find((e) => e.href === '/megoldasok')!.label;
    const m: MenuMuvelet = { fajta: 'atnevez', cel: '/megoldasok', allLabel: { hu: 'Minden megoldás', en: 'Every solution' } };
    const terv = await menuSzerkeszt(k.f, { muveletek: [m] });
    assert.ok(terv.ok && terv.fazis === 'terv', JSON.stringify(terv));
    assert.match(terv.terv.figyelmeztetes, /~ „Megoldások" első sor → „Minden megoldás"/);
    assert.equal(terv.terv.sorok.filter((r) => r.firstRow).length, 2, 'one first-row line per language');
    assert.equal(k.nav('hu').entries.find((e) => e.href === '/megoldasok')!.allLabel, 'Összes megoldás', 'a plan writes nothing');
    const v = await menuSzerkeszt(k.f, { muveletek: [m], tervAzonosito: terv.tervAzonosito });
    assert.ok(v.ok && v.fazis === 'alkalmazva', JSON.stringify(v));
    const hu = k.nav('hu').entries.find((e) => e.href === '/megoldasok')!;
    assert.equal(hu.allLabel, 'Minden megoldás');
    assert.equal(hu.label, labelBefore);
    assert.equal(k.nav('en').entries.find((e) => e.href === '/megoldasok')!.allLabel, 'Every solution');
    // The English plan line says „first row".
    const en = await menuSzerkeszt(k.f, { muveletek: [{ ...m, allLabel: { hu: 'Más', en: 'Else' } }] }, new Date(), 'en');
    assert.ok(en.ok && en.fazis === 'terv');
    assert.match(en.terv.figyelmeztetes, /~ "Megoldások" first row → "Más"/);
  } finally {
    k.takarit();
  }
});

test('UG-ALLLABEL a string goes to every language; null deletes the first row so the header uses the label', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  withSlopPage(k);
  try {
    const set: MenuMuvelet = { fajta: 'atnevez', cel: '/megoldasok', allLabel: 'Mind' };
    const a = await menuSzerkeszt(k.f, { muveletek: [set] });
    assert.ok(a.ok && a.fazis === 'terv');
    await menuSzerkeszt(k.f, { muveletek: [set], tervAzonosito: a.tervAzonosito });
    for (const l of ['hu', 'en']) assert.equal(k.nav(l).entries.find((e) => e.href === '/megoldasok')!.allLabel, 'Mind');
    const del: MenuMuvelet = { fajta: 'atnevez', cel: '/megoldasok', allLabel: null };
    const b = await menuSzerkeszt(k.f, { muveletek: [del] });
    assert.ok(b.ok && b.fazis === 'terv');
    await menuSzerkeszt(k.f, { muveletek: [del], tervAzonosito: b.tervAzonosito });
    for (const l of ['hu', 'en']) assert.equal(k.nav(l).entries.find((e) => e.href === '/megoldasok')!.allLabel, undefined, l);
  } finally {
    k.takarit();
  }
});

test('UG-ALLLABEL label and allLabel in one operation both apply', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  withSlopPage(k);
  try {
    const m: MenuMuvelet = { fajta: 'atnevez', cel: '/megoldasok', label: { hu: 'Szolgáltatások', en: 'Services' }, allLabel: { hu: 'Minden szolgáltatás', en: 'All services' } };
    const terv = await menuSzerkeszt(k.f, { muveletek: [m] });
    assert.ok(terv.ok && terv.fazis === 'terv', JSON.stringify(terv));
    assert.match(terv.terv.figyelmeztetes, /~ „Megoldások" → „Szolgáltatások"/);
    assert.match(terv.terv.figyelmeztetes, /~ „Szolgáltatások" első sor → „Minden szolgáltatás"/);
    await menuSzerkeszt(k.f, { muveletek: [m], tervAzonosito: terv.tervAzonosito });
    const hu = k.nav('hu').entries.find((e) => e.href === '/megoldasok')!;
    assert.deepEqual([hu.label, hu.allLabel], ['Szolgáltatások', 'Minden szolgáltatás']);
  } finally {
    k.takarit();
  }
});

test('UG-ALLLABEL an atnevez with neither field, a record missing a locale, and a childless entry are refused', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    const before = [k.nav('hu'), k.nav('en')];
    const neither = await menuSzerkeszt(k.f, { muveletek: [{ fajta: 'atnevez', cel: '/megoldasok' }] });
    assert.equal(!neither.ok && neither.kod, 'hianyzo-felirat', JSON.stringify(neither));
    assert.equal(!neither.ok && neither.index, 0);
    const missing = await menuSzerkeszt(k.f, { muveletek: [{ fajta: 'atnevez', cel: '/megoldasok', allLabel: { hu: 'Csak magyar' } }] });
    assert.equal(!missing.ok && missing.kod, 'hianyzo-felirat', JSON.stringify(missing));
    assert.match(!missing.ok ? missing.hiba : '', /hiányzó felirat: en/);
    const childless = await menuSzerkeszt(k.f, { muveletek: [{ fajta: 'atnevez', cel: '/mibe-kerul', allLabel: 'Mind' }] });
    assert.equal(!childless.ok && childless.kod, 'no-children', JSON.stringify(childless));
    assert.match(!childless.ok ? childless.hiba : '', /nincs almenüpont/);
    assert.deepEqual([k.nav('hu'), k.nav('en')], before);
  } finally {
    k.takarit();
  }
});

test('PL-8 the internal `[menu]` tag stays in menu-ops (source match), only the person-facing hiba drops it', () => {
  const src = readFileSync(join(import.meta.dirname, '../nav/menu-ops.ts'), 'utf8');
  assert.ok(src.includes("'[menu]"), "menu-ops.ts lost its internal '[menu] tag");
});

// ── studio-menu-delete-children-same-answer 1.6: `liftChildren` on a `torol` ─────────────────────────────────────────

/** A small menu cut from the fixture's: the entries with these hrefs (a parent keeps its drop-down row only with children), orders renumbered. */
function smallNav(l: 'hu' | 'en', hrefs: readonly string[], reparent: Readonly<Record<string, string>> = {}): NavDocument {
  const all = JSON.parse(readFileSync(`tests/fixtures/tar/nav.${l}.json`, 'utf8')) as NavDocument;
  const entries = all.entries
    .filter((e) => e.href !== undefined && hrefs.includes(e.href))
    .map((e) => ({ ...e, ...(reparent[e.href!] !== undefined ? { parent: reparent[e.href!] } : {}) }));
  const seen = new Map<string, number>();
  for (const e of entries) {
    const at = (seen.get(e.parent ?? '') ?? 0) + 1;
    seen.set(e.parent ?? '', at);
    e.order = at;
    if (!entries.some((c) => c.parent === e.href)) delete e.allLabel;
  }
  return { entries };
}

const smallDocs = (hrefs: readonly string[], reparent: Readonly<Record<string, string>> = {}): NavDocs => ({
  hu: smallNav('hu', hrefs, reparent),
  en: smallNav('en', hrefs, reparent),
});

/** The store of `kornyezet()` with the menu replaced by the small one (the shared fixture's top row is already past the seat limit). */
function kicsiKornyezet(docs: NavDocs) {
  const k = kornyezet();
  for (const l of ['hu', 'en'] as const) writeFileSync(join(k.gyoker, `nav.${l}.json`), JSON.stringify(docs[l]));
  return k;
}

const KICSI = ['/termekek', '/megoldasok', '/megoldasok/vallalatiranyitas', '/megoldasok/ugyviteli-rend', '/mibe-kerul'];
const KICSI_GYEREKEK = 'Vállalatirányítás és kereskedelem, Ügyviteli rend kis cégnek';
const TOROL_SZULO: MenuMuvelet = { fajta: 'torol', cel: '/megoldasok' };
const topHrefs = (d: NavDocument) => d.entries.filter((e) => e.parent === undefined).sort((a, b) => a.order - b.order).map((e) => e.href);

test('LC-a a bare torol of a parent stays refused, names the lift, and changes nothing', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kicsiKornyezet(smallDocs(KICSI));
  try {
    const before = [k.nav('hu'), k.nav('en')];
    const r = await menuSzerkeszt(k.f, { muveletek: [TOROL_SZULO] });
    assert.equal(!r.ok && r.kod, 'gyerekes-torles', JSON.stringify(r));
    assert.match(!r.ok ? r.hiba : '', /Előbb feljebb kerülhetnek a helyére/);
    assert.deepEqual([k.nav('hu'), k.nav('en')], before);
  } finally {
    k.takarit();
  }
});

test('LC-b liftChildren: the children land on the parent’s level where it was, the plan counts one operation and names them second', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const docs = smallDocs(KICSI);
  const op: MenuMuvelet = { ...TOROL_SZULO, liftChildren: true } as MenuMuvelet;
  const t = tervezMenuMuveleteket(docs, [op], new Set());
  assert.ok(t.ok, JSON.stringify(t));
  if (!t.ok) return;
  assert.deepEqual(topHrefs(navDoc(t.ujDocs, 'hu')), ['/termekek', '/megoldasok/vallalatiranyitas', '/megoldasok/ugyviteli-rend', '/mibe-kerul']);
  assert.deepEqual(topHrefs(navDoc(t.ujDocs, 'en')), topHrefs(navDoc(t.ujDocs, 'hu')));
  assert.ok(!navDoc(t.ujDocs, 'hu').entries.some((e) => e.href === '/megoldasok'));
  assert.equal(t.sorok.filter((s) => s.nyelv === 'hu').length, 1, 'no per-child rows');
  const k = kicsiKornyezet(docs);
  try {
    const before = [k.nav('hu'), k.nav('en')];
    const r = await menuSzerkeszt(k.f, { muveletek: [op] });
    assert.ok(r.ok && r.fazis === 'terv', JSON.stringify(r));
    if (!r.ok || r.fazis !== 'terv') return;
    const lines = r.terv.figyelmeztetes.split('\n');
    assert.match(lines[0], /\(1 /, 'the header counts one operation');
    assert.equal(lines[1], `A(z) „Megoldások" helyére feljebb kerülnek az almenüpontjai: ${KICSI_GYEREKEK}.`);
    assert.deepEqual([k.nav('hu'), k.nav('en')], before, 'the plan wrote');
  } finally {
    k.takarit();
  }
});

test('LC-c two explicit mozgat to the parent’s level plus the torol say the children moved up to its level, not into its place', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const docs = smallDocs(KICSI);
  const muveletek: MenuMuvelet[] = [
    { fajta: 'mozgat', cel: '/megoldasok/vallalatiranyitas', szulo: null },
    { fajta: 'mozgat', cel: '/megoldasok/ugyviteli-rend', szulo: null },
    TOROL_SZULO,
  ];
  const k = kicsiKornyezet(docs);
  try {
    const r = await menuSzerkeszt(k.f, { muveletek });
    assert.ok(r.ok && r.fazis === 'terv', JSON.stringify(r));
    if (!r.ok || r.fazis !== 'terv') return;
    assert.match(r.terv.figyelmeztetes, new RegExp(`A\\(z\\) „Megoldások" törlése előtt az almenüpontjai feljebb kerülnek, az ő szintjére: ${KICSI_GYEREKEK}\\.`));
    assert.doesNotMatch(r.terv.figyelmeztetes, /helyére/);
    const allowed = new Set(['nyelv', 'index', 'fajta', 'cel', 'szulo', 'pozicio', 'regiFelirat', 'ujFelirat', 'href', 'firstRow']);
    for (const sor of r.terv.sorok) for (const f of Object.keys(sor)) assert.ok(allowed.has(f), `a new field on a plan row: ${f}`);
  } finally {
    k.takarit();
  }
});

test('LC-d liftChildren on an entry without children is a plain delete: no lift line', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const t = tervezMenuMuveleteket(smallDocs(KICSI), [{ fajta: 'torol', cel: '/mibe-kerul', liftChildren: true }], new Set());
  assert.ok(t.ok, JSON.stringify(t));
  if (!t.ok) return;
  assert.deepEqual(topHrefs(navDoc(t.ujDocs, 'hu')), ['/termekek', '/megoldasok']);
  assert.deepEqual(t.lifts, []);
  const k = kicsiKornyezet(smallDocs(KICSI));
  try {
    const r = await menuElokeszites(k.store, [{ fajta: 'torol', cel: '/mibe-kerul', liftChildren: true }]);
    assert.ok(r.ok, JSON.stringify(r));
    if (r.ok) assert.doesNotMatch(r.figyelmeztetes, /feljebb kerülnek/);
  } finally {
    k.takarit();
  }
});

test('LC-e a liftChildren that is not the boolean true (the door runs no schema) keeps the refusal', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kicsiKornyezet(smallDocs(KICSI));
  try {
    const before = [k.nav('hu'), k.nav('en')];
    const r = await menuSzerkeszt(k.f, { muveletek: [{ ...TOROL_SZULO, liftChildren: 'igen' as never }] });
    assert.equal(!r.ok && r.kod, 'gyerekes-torles', JSON.stringify(r));
    assert.deepEqual([k.nav('hu'), k.nav('en')], before);
  } finally {
    k.takarit();
  }
});

test('LC-f a lift that would pass the seat limit is refused with sav-plafon and changes nothing', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  // Five top-level entries (the limit) and a parent with three children: the lift alone overflows the top row.
  const k = kicsiKornyezet(
    smallDocs(['/termekek', '/megoldasok', '/megoldasok/vallalatiranyitas', '/megoldasok/ugyviteli-rend', '/megoldasok/agent-vezerelt-feluletek', '/oktatas', '/open-source', '/mibe-kerul']),
  );
  try {
    const before = [k.nav('hu'), k.nav('en')];
    const r = await menuSzerkeszt(k.f, { muveletek: [{ ...TOROL_SZULO, liftChildren: true } as MenuMuvelet] });
    assert.equal(!r.ok && r.kod, 'sav-plafon', JSON.stringify(r));
    assert.equal(!r.ok && r.index, 0);
    assert.deepEqual([k.nav('hu'), k.nav('en')], before);
  } finally {
    k.takarit();
  }
});

test('LC-g a second-level parent lifts its children into its own parent, and the line says „a helyére"', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  // A menu saved with three levels: Megoldások > Vállalatirányítás > two children.
  const docs = smallDocs(
    ['/termekek', '/megoldasok', '/megoldasok/vallalatiranyitas', '/megoldasok/ugyviteli-rend', '/megoldasok/agent-vezerelt-feluletek'],
    { '/megoldasok/ugyviteli-rend': '/megoldasok/vallalatiranyitas', '/megoldasok/agent-vezerelt-feluletek': '/megoldasok/vallalatiranyitas' },
  );
  const k = kicsiKornyezet(docs);
  try {
    const r = await menuElokeszites(k.store, [{ fajta: 'torol', cel: '/megoldasok/vallalatiranyitas', liftChildren: true }]);
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    const kids = navDoc(r.ujDocs, 'hu').entries.filter((e) => e.parent === '/megoldasok').sort((a, b) => a.order - b.order).map((e) => e.href);
    assert.deepEqual(kids, ['/megoldasok/ugyviteli-rend', '/megoldasok/agent-vezerelt-feluletek'], 'into the grandparent, in order');
    assert.deepEqual(topHrefs(navDoc(r.ujDocs, 'hu')), ['/termekek', '/megoldasok'], 'not the top level');
    assert.match(r.figyelmeztetes, /A\(z\) „Vállalatirányítás és kereskedelem" helyére feljebb kerülnek az almenüpontjai: Ügyviteli rend kis cégnek, Agent-vezérelt felületek\./);
  } finally {
    k.takarit();
  }
});

test('LC-h the Menü tab’s pre-fill (menuElokeszites) carries the childrenLifted line', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kicsiKornyezet(smallDocs(KICSI));
  try {
    const r = await menuElokeszites(k.store, [{ ...TOROL_SZULO, liftChildren: true }]);
    assert.ok(r.ok, JSON.stringify(r));
    if (r.ok) assert.equal(r.figyelmeztetes.split('\n')[1], `A(z) „Megoldások" helyére feljebb kerülnek az almenüpontjai: ${KICSI_GYEREKEK}.`);
    const en = await menuElokeszites(k.store, [{ ...TOROL_SZULO, liftChildren: true }], new Date(), 'en');
    assert.ok(en.ok, JSON.stringify(en));
    if (en.ok) assert.equal(en.figyelmeztetes.split('\n')[1], 'The sub-items of "Solutions" move up into its place: Business management & trade, Back-office order for small firms.');
  } finally {
    k.takarit();
  }
});

test('LC-i the liftChildren flag survives the schema and the plan link round trip', () => {
  const list: unknown[] = MenuMuveletSchema.array().parse([{ fajta: 'torol', cel: '/megoldasok', liftChildren: true }]);
  const back = menuTervOlvas(menuTervParam(list));
  assert.deepEqual(back, [{ fajta: 'torol', cel: '/megoldasok', liftChildren: true }]);
  const viaUrl = menuTervOlvas(new URL(menuTervUrl('https://x.hu', list)).searchParams.get('menuTerv'));
  assert.deepEqual(viaUrl, back);
});

test('MD-9 a lift line in the English UI on a site without English names the canonical labels, never drops the line', () => {
  const x = { index: 0, kind: 'liftChildren' as const, label: { hu: 'Szolgáltatások' }, labels: { hu: ['Szakdolgozat-kötés'] } } as unknown as MenuLift;
  assert.deepEqual(liftLine(x, 'en'), ['The sub-items of "Szolgáltatások" move up into its place: Szakdolgozat-kötés.']);
  assert.deepEqual(liftLine(x, 'hu'), ['A(z) „Szolgáltatások" helyére feljebb kerülnek az almenüpontjai: Szakdolgozat-kötés.']);
  const none = { ...x, labels: { hu: [] } } as unknown as MenuLift;
  assert.deepEqual(liftLine(none, 'en'), []);
});
