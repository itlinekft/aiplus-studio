import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import type { ContentStore } from '../content-store/contract.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import type { NavDocument } from '../nav/nav-document.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import type { EditorRole, Subject, SubjectOrigin } from './types.ts';
import type { MentesFuggosegek } from './lap-mentes.ts';
import { alkalmazMezok, letrehozLapot, szuloBecsles, uritLapot } from './lap-letrehozas.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { lapSzerkezetOlvas } from './lap-olvasas.ts';
import { menuSzerkeszt } from './menu-muvelet.ts';
import { locales } from '../../tenant/nyelvek.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';

// ── Nyelv-követő állítások (hosted-tenants 1.6a) ────────────────────────────────────────
// A „minden nyelven" a bérlő `locales`-e — csak-magyar bérlőn (D12) is fut, kihagyás nélkül.
const NYELVEK: string[] = [...locales].sort();

// SELFTEST — `page-read-create` 2.3. A valódi tár-lapok és menü egy eldobható tárban.

const FORRAS = 'megoldasok/gyartoszoftver';
const UJ = 'megoldasok/proba-uj';
const MOST = new Date('2026-09-29T02:00:00Z');

const alany = (origin: SubjectOrigin = 'human', role: EditorRole = 'admin'): Subject => ({
  origin,
  editor: { id: `${origin}-1`, kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role, status: 'active', tokenVersion: 1, secrets: [] },
});

function kornyezet(subject: Subject = alany()) {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-letr-'));
  cpSync('tests/fixtures/tar/pages', join(gyoker, 'pages'), { recursive: true });
  for (const l of NYELVEK) cpSync(`tests/fixtures/tar/nav.${l}.json`, join(gyoker, `nav.${l}.json`));
  const store = createFileStore(gyoker);
  const f: MentesFuggosegek = { store, subject, audit: { backend: createMemoryAuditBackend() } };
  return { store, f, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const doc = async (s: ContentStore, ut: string, l: string): Promise<PageDocument | null> => {
  const d = await s.read(`pages/${ut.replaceAll('/', '__')}.${l}.json`);
  return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as PageDocument);
};
const navBajt = async (s: ContentStore, l: string) => new TextDecoder().decode((await s.read(`nav.${l}.json`))!.bytes);
const forrasDoc = (l: string): PageDocument => JSON.parse(readFileSync(`tests/fixtures/tar/pages/${FORRAS.replaceAll('/', '__')}.${l}.json`, 'utf8'));

test('LETR-URES alapból üres szöveg (fejléc is), minden nyelven, rejtetten, SEO nélkül; a forrás érintetlen', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const e = await letrehozLapot(k.f, { forras: FORRAS, ujUt: UJ }, MOST);
    assert.ok(e.ok, JSON.stringify(e));
    if (!e.ok) return;
    assert.deepEqual([...e.nyelvek].sort(), NYELVEK);
    assert.equal(e.szovegUritve, true);
    for (const l of NYELVEK) {
      const d = await doc(k.store, UJ, l);
      assert.ok(d, `nincs ${l} dokumentum`);
      assert.equal(d.publishAt, null, 'nem rejtett');
      assert.equal(d.seo, undefined, 'a SEO átjött');
      assert.equal((d.header as Record<string, unknown> | undefined)?.title ?? '', '', `a ${l} H1 nem üres`);
      const r = await lapSzerkezetOlvas(k.store, { ut: UJ, nyelv: l, elemek: true });
      assert.ok(r.ok);
      const kitoltott = r.ok ? r.lap.editableFields.filter((m) => !m.ertekek && m.baseValue !== '') : [];
      assert.deepEqual(kitoltott.map((m) => m.path), [], `${l}: maradt szöveg`);
    }
    assert.deepEqual(await doc(k.store, FORRAS, 'hu'), forrasDoc('hu'), 'a forrás megváltozott');
    assert.match(e.uzenet, /ÜRES/);
  } finally {
    k.takarit();
  }
});

test('LETR-SZOVEG `uresSzovegekkel: false` a forrás szövegét viszi (a lapKlonoz viselkedése)', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const e = await letrehozLapot(k.f, { forras: FORRAS, ujUt: UJ, uresSzovegekkel: false }, MOST);
    assert.ok(e.ok);
    const d = await doc(k.store, UJ, 'hu');
    assert.equal((d?.header as Record<string, unknown>).title, (forrasDoc('hu').header as Record<string, unknown>).title);
  } finally {
    k.takarit();
  }
});

test('LETR-MEZOK előtöltés nyelvenként és stringgel; a rossz mező visszautasítva okkal — a lap attól létrejön', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const olv = await lapSzerkezetOlvas(k.store, { ut: FORRAS });
    assert.ok(olv.ok);
    if (!olv.ok) return;
    const mezo = olv.lap.editableFields.find((m) => !m.ertekek);
    assert.ok(mezo, 'a forráson nincs szabad mező — a próba üres');
    const e = await letrehozLapot(
      k.f,
      {
        forras: FORRAS,
        ujUt: UJ,
        mezok: {
          // A nyelvenkénti érték a bérlő nyelvein épül (1.6a) — nyelvenként MÁS szöveg.
          'header/title': Object.fromEntries(NYELVEK.map((l) => [l, `Cím ${l}`])),
          [mezo.path]: 'Mindkét nyelven',
          'nincs-blokk/title': 'x',
          [`${mezo.blockId}/nincs-ilyen-mezo`]: 'x',
          'header/eyebrow2': 'x',
          'header/lede': { de: 'x' },
        },
      },
      MOST,
    );
    assert.ok(e.ok, JSON.stringify(e));
    if (!e.ok) return;
    for (const l of NYELVEK) {
      const d = await doc(k.store, UJ, l);
      assert.equal((d?.header as Record<string, unknown>).title, `Cím ${l}`, `a(z) ${l} cím nem a saját nyelvi értéke`);
      const r = await lapSzerkezetOlvas(k.store, { ut: UJ, nyelv: l });
      assert.equal(r.ok && r.lap.editableFields.find((m) => m.path === mezo.path)?.baseValue, 'Mindkét nyelven', l);
      assert.ok(e.irtMezok.includes(`header/title (${l})`), e.irtMezok.join());
    }
    const okok = Object.fromEntries(e.elutasitottMezok.map((x) => [x.mezo, x.ok]));
    assert.match(okok['nincs-blokk/title'] ?? '', /nincs "nincs-blokk" blokk/);
    assert.match(okok[`${mezo.blockId}/nincs-ilyen-mezo`] ?? '', /nincs ilyen szerkeszthető/);
    assert.match(okok['header/eyebrow2'] ?? '', /fejléc-mező/);
    assert.match(okok['header/lede'] ?? '', /ismeretlen nyelv: de/);
    assert.equal(e.elutasitottMezok.length, 4, 'nyelvenként duplikált visszautasítás');
  } finally {
    k.takarit();
  }
});

test('LETR-FOGLALT foglalt útra semmi nem íródik, és a hiba nevesített', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const fej = (await k.store.head()).oid;
    const e = await letrehozLapot(k.f, { forras: FORRAS, ujUt: 'megoldasok/becsles' }, MOST);
    assert.ok(!e.ok);
    assert.equal(!e.ok && e.hiba, 'ervenytelen_ut');
    assert.equal((await k.store.head()).oid, fej, 'a tár megváltozott');
  } finally {
    k.takarit();
  }
});

test('LETR-JOG szerkesztő szerep elutasítva; gép-eredetű admin terv nélkül is létrehoz (nem destruktív)', { skip: TEST_STORE_SKIP }, async () => {
  const sz = kornyezet(alany('human', 'szerkeszto'));
  try {
    const e = await letrehozLapot(sz.f, { forras: FORRAS, ujUt: UJ }, MOST);
    assert.equal(!e.ok && e.hiba, 'nincs_jogosultsag');
    assert.equal(await doc(sz.store, UJ, 'hu'), null);
  } finally {
    sz.takarit();
  }
  const gep = kornyezet(alany('machine'));
  try {
    const e = await letrehozLapot(gep.f, { forras: FORRAS, ujUt: UJ }, MOST);
    assert.ok(e.ok, JSON.stringify(e));
  } finally {
    gep.takarit();
  }
});

test('LETR-MENU-ELUT a menü-terv elutasítása nem viszi a lapot: a lap megvan, a menü kóddal és kiúttal mondja', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const e = await letrehozLapot(k.f, { forras: FORRAS, ujUt: UJ, menu: { szulo: '/nincs-ilyen-szulo' } }, MOST);
    assert.ok(e.ok, JSON.stringify(e));
    if (!e.ok) return;
    assert.ok(await doc(k.store, UJ, 'hu'), 'a lap nem jött létre');
    assert.ok(e.menu && !e.menu.ok);
    assert.equal(e.menu && !e.menu.ok && e.menu.kod, 'nincs-cel');
    assert.match(e.menu?.kovetkezoLepes ?? '', /get_site_structure/);
    assert.equal(e.menu?.parentSource, 'megadott');
  } finally {
    k.takarit();
  }
});

test('LETR-SZULO a szülő csak egyértelmű találatra becsült; egyszegmensű út a gyökér', () => {
  const nav: NavDocument = {
    entries: [
      { href: '/megoldasok', label: 'M', order: 1 },
      { href: '/ketszer', label: 'A', order: 2 },
      { href: '/ketszer', label: 'B', order: 3 },
    ],
  };
  assert.deepEqual(szuloBecsles('megoldasok/x', nav), { szulo: '/megoldasok', forras: 'becsult' });
  assert.deepEqual(szuloBecsles('ketszer/x', nav), { szulo: null, forras: 'gyoker' });
  assert.deepEqual(szuloBecsles('nincs/x', nav), { szulo: null, forras: 'gyoker' });
  assert.deepEqual(szuloBecsles('egyszegmens', nav), { szulo: null, forras: 'gyoker' });
});

test('LETR-SZULO-MELY a guessed parent on the second level falls back to the nearest ancestor with room', () => {
  const nav: NavDocument = {
    entries: [
      { href: '/polok', label: 'Pólók', order: 1 },
      { href: '/polok/gyerek', label: 'Gyerek', parent: '/polok', order: 1 },
    ],
  };
  // Top level: it can take a child, so it is the guess.
  assert.deepEqual(szuloBecsles('polok/x', nav), { szulo: '/polok', forras: 'becsult' });
  // Second level: a child would be a third level, so the guess moves up to the top entry.
  assert.deepEqual(szuloBecsles('polok/gyerek/x', nav), { szulo: '/polok', forras: 'becsult' });
  // A stored third-level entry as the guess also ends at the top entry.
  const stored: NavDocument = { entries: [...nav.entries, { href: '/polok/gyerek/kapucnis', label: 'Kapucnis', parent: '/polok/gyerek', order: 1 }] };
  assert.deepEqual(szuloBecsles('polok/gyerek/kapucnis/csikos', stored), { szulo: '/polok', forras: 'becsult' });
  // A stored cycle ends at the top level instead of looping.
  const cycle: NavDocument = {
    entries: [
      { href: '/a', label: 'A', parent: '/b', order: 1 },
      { href: '/b', label: 'B', parent: '/a', order: 1 },
    ],
  };
  assert.deepEqual(szuloBecsles('a/x', cycle), { szulo: null, forras: 'gyoker' });
});

test('PAGE-CREATE-EN: the field refusals are English, and the Hungarian is pinned byte for byte', () => {
  const t = (key: string, lang: 'hu' | 'en', v: Record<string, string> = {}) => resolveCopy(`mcp.pageCreate.${key}`, v, lang);
  assert.equal(t('unknownLang', 'hu', { langs: 'xx' }), 'ismeretlen nyelv: xx');
  assert.equal(t('notString', 'hu'), 'az érték csak szöveg lehet');
  assert.equal(t('noSuchHeaderField', 'hu'), 'nincs ilyen szöveges fejléc-mező ezen a lapon');
  assert.equal(t('missingFieldPath', 'hu'), 'hiányzik a mező-út');
  assert.equal(t('noSuchBlock', 'hu', { id: 'b' }), 'nincs "b" blokk');
  assert.equal(t('noSuchEditableField', 'hu'), 'nincs ilyen szerkeszthető szöveg-mező ebben a blokkban');
  assert.equal(t('enumField', 'hu', { values: 'a | b' }), 'választható mező: a | b');
  for (const key of ['unknownLang', 'notString', 'noSuchHeaderField', 'missingFieldPath', 'noSuchBlock', 'noSuchEditableField', 'enumField']) {
    const en = t(key, 'en', { langs: 'xx', id: 'b', values: 'a | b' });
    assert.ok(en.length > 0 && !/[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/.test(en), `en: ${key}: ${en}`);
  }
  const doc = { blocks: [], header: {} } as unknown as PageDocument;
  const r = alkalmazMezok(doc, 'hu', { 'nincs/x': 'v', valami: { xx: 'v' } }, 'en');
  assert.deepEqual(r.elutasitott.map((e) => e.ok), ['no block "nincs"', 'unknown language: xx']);
});

// `intro` and `definition` are the hero's texts in a list and an object; no door writes them, so a copy drops them.
const HERO_SOURCE = 'kinek-nem-valo';

test('LETR-HERO an emptied page copy keeps none of the hero texts, the subtitle (`header.intro`) included', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const source = (await doc(k.store, HERO_SOURCE, 'hu'))!.header as Record<string, unknown>;
    assert.ok(Array.isArray(source.intro), 'the source page has no hero subtitle');
    const e = await letrehozLapot(k.f, { forras: HERO_SOURCE, ujUt: 'proba-hero' }, MOST);
    assert.ok(e.ok, JSON.stringify(e));
    for (const l of NYELVEK) {
      const header = (await doc(k.store, 'proba-hero', l))!.header as Record<string, unknown>;
      assert.equal(header.intro, undefined, `${l}: the subtitle was copied`);
    }
  } finally {
    k.takarit();
  }
});

test('LETR-HERO-DEF the hero definition is dropped, the layout tokens stay', () => {
  const emptied = uritLapot({
    path: 'a',
    template: 'l3-explainer',
    allow: [],
    blocks: [],
    header: { title: 'T', backdrop: 'lattice', intro: [{ key: 'lede', tone: 'muted-lead', text: 'Sub' }], definition: { serviceName: 'S', text: 'D' } },
  } as unknown as PageDocument);
  assert.deepEqual(emptied.header, { title: '', backdrop: 'lattice' });
});
