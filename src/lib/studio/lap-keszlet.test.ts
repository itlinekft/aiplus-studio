import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import { ContentStoreConflictError, type ContentStore } from '../content-store/contract.ts';
import { failingWrites, githubInternalError } from './__fixtures__/store-host-error.ts';
import { resolveCopy } from '../copy-resolver.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { allowFor } from '../blocks/templates.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import type { EditorRole, Subject, SubjectOrigin } from './types.ts';
import { lapKulcs, draftKulcs, type MentesFuggosegek } from './lap-mentes.ts';
import { keszletTerv, keszletVegrehajt, klonozAjton } from './lap-keszlet.ts';
import type { Locale } from '../../i18n/routing.ts';
import { locales } from '../../tenant/nyelvek.ts';

// ── Két nyelvű bérlőre írt állítások (hosted-tenants 1.6) ───────────────────────────────
// A nyelvi-változat gépezetét két nyelven méri; egy csak-magyar bérlőn (D12) nincs mit mérni,
// ezért ott KIHAGYVA — kimondva, nem némán zöldre hajlítva.
const ANGOL = 'en' as Locale;
const KETNYELVU = { skip: (locales as readonly string[]).includes('en') ? false : 'csak-magyar bérlő (hosted-tenants 1.6)' };

// SELFTEST — `studio-page-create` 2.1–2.3. Valódi file-tár egy ideiglenes könyvtárban.

const alany = (origin: SubjectOrigin, role: EditorRole = 'admin'): Subject => ({
  origin,
  editor: {
    id: origin === 'machine' ? 'agent-1' : 'ember-1',
    kind: 'human',
    email: 'a@pelda.hu',
    displayName: 'Próba',
    role,
    status: 'active',
    tokenVersion: 1,
    secrets: [],
  },
});

const FORRAS: PageDocument = {
  path: 'megoldasok/forras',
  template: 'l2-solution',
  allow: [...allowFor('l2-solution')],
  blocks: [{ id: 'faq', type: 'solution-faq', props: { items: [{ q: 'K?', a: 'V.' }] } }],
  seo: { title: 'Forrás', description: 'd' } as unknown as PageDocument['seo'],
  createdBy: 'eredeti-szerzo',
};

const bajt = (d: PageDocument) => new TextEncoder().encode(`${JSON.stringify(d, null, 2)}\n`);
const olvas = async (s: ContentStore, k: string) => {
  const d = await s.read(k);
  return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as PageDocument);
};

async function kornyezet(subject: Subject = alany('human')) {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-keszlet-'));
  const store = createFileStore(gyoker);
  await store.commit(
    [
      { op: 'put', path: lapKulcs(FORRAS.path, 'hu'), bytes: bajt(FORRAS) },
      { op: 'put', path: 'nav.hu.json', bytes: new TextEncoder().encode('{"schema":1,"entries":[]}\n') },
    ],
    { message: 'seed' },
  );
  const f: MentesFuggosegek = { store, subject, audit: { backend: createMemoryAuditBackend() } };
  return { store, f, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const UJ = { muvelet: 'letrehozas' as const, forras: 'megoldasok/forras', ut: 'megoldasok/uj-lap' };

test('2.1 a terv NEM ír: a tár feje és a cél-dokumentum változatlan', async () => {
  const k = await kornyezet();
  try {
    const fej = (await k.store.head()).oid;
    const v = await keszletTerv(k.f, UJ);
    assert.ok(v.ok, JSON.stringify(v));
    assert.deepEqual(v.terv.dokumentumok, [lapKulcs('megoldasok/uj-lap', 'hu')]);
    assert.equal(v.terv.horgony, fej);
    assert.equal((await k.store.head()).oid, fej);
    assert.equal(await olvas(k.store, lapKulcs('megoldasok/uj-lap', 'hu')), null);
  } finally {
    k.takarit();
  }
});

test('2.1 megerősítés után a klón létezik, NEM publikált, a létrehozó a szerkesztő, SEO nélkül', async () => {
  const k = await kornyezet();
  try {
    const t = await keszletTerv(k.f, UJ);
    assert.ok(t.ok);
    const v = await keszletVegrehajt(k.f, UJ, t.terv);
    assert.ok(v.ok, JSON.stringify(v));
    const klon = await olvas(k.store, lapKulcs('megoldasok/uj-lap', 'hu'));
    assert.equal(klon?.publishAt, null);
    assert.equal(klon?.path, 'megoldasok/uj-lap');
    assert.equal(klon?.createdBy, 'ember-1', 'a forrás szerzője nem öröklődhet');
    assert.equal(klon?.seo, undefined);
  } finally {
    k.takarit();
  }
});

test('2.1 a jóváhagyott dokumentum-lista eltér → NEM ír, konfliktus', async () => {
  const k = await kornyezet();
  try {
    const t = await keszletTerv(k.f, UJ);
    assert.ok(t.ok);
    const v = await keszletVegrehajt(k.f, UJ, { horgony: t.terv.horgony, dokumentumok: ['pages/mas.hu.json'] });
    assert.equal(v.ok, false);
    assert.equal(!v.ok && v.hiba, 'konfliktus');
    assert.equal(await olvas(k.store, lapKulcs('megoldasok/uj-lap', 'hu')), null);
  } finally {
    k.takarit();
  }
});

test('2.1 meglévő útra a létrehozás elutasítva, nem ír felül', async () => {
  const k = await kornyezet();
  try {
    const v = await keszletTerv(k.f, { ...UJ, ut: 'megoldasok/forras' });
    assert.equal(!v.ok && v.hiba, 'ervenytelen_ut');
  } finally {
    k.takarit();
  }
});

test('2.3 szerkeszto szerep → nincs_jogosultsag (a terv sem készül el)', async () => {
  const k = await kornyezet(alany('human', 'szerkeszto'));
  try {
    const v = await keszletTerv(k.f, UJ);
    assert.equal(!v.ok && v.hiba, 'nincs_jogosultsag');
  } finally {
    k.takarit();
  }
});

// ⚠⚠ ÁTÍRVA 2026-09-26 (`studio-destructive-ops` D1). Korábban azt mérte, hogy a gép-alany a
// klónozásnál is `nincs_jogosultsag`-ot kap — de az a védelem a `MACHINE_DENIED` MELLÉKHATÁSA
// volt, nem célzott döntés: a klón NEM rombol (új utat hoz létre, `publishAt: null`, felülírást
// a terv maga tilt), és a tulajdonosi döntés (2026-09-25) épp azt mondta ki, hogy az agent
// LÉTREHOZHAT. A korlát a DESTRUKTÍV ágra költözött, és a mérés is oda megy.
test('2.3 gép-alany KLÓNOZHAT (nem rombol), de a lap NEM publikált', async () => {
  const k = await kornyezet(alany('machine', 'admin'));
  try {
    const v = await klonozAjton(k.f, { forras: UJ.forras, ut: UJ.ut });
    assert.ok(v.ok, v.ok ? '' : v.uzenet);
    assert.equal((await olvas(k.store, lapKulcs('megoldasok/uj-lap', 'hu')))?.publishAt, null);
  } finally {
    k.takarit();
  }
});

test('2.3 ⚠⚠ a gép-alany TÖRLÉSE viszont MEGERŐSÍTÉS nélkül elakad, és a tár nem változik', async () => {
  const k = await kornyezet(alany('machine', 'admin'));
  try {
    const fej = (await k.store.head()).oid;
    // ⚠ Üres horgony = nincs megerősítés-bizonyíték. A `keszletVegrehajt` destruktív ága ezen áll meg.
    const v = await keszletVegrehajt(
      k.f,
      { muvelet: 'torles', lap: FORRAS.path },
      { horgony: '', dokumentumok: [] },
    );
    assert.equal(v.ok, false, 'a gép-alany megerősítés NÉLKÜL törölt');
    assert.equal(!v.ok && v.hiba, 'nem_tamogatott');
    assert.equal((await k.store.head()).oid, fej, 'az elutasított törlés mozdította a tárat');
  } finally {
    k.takarit();
  }
});

test('2.1 az ajtó klónja egy lépésben kész, nem publikált', async () => {
  const k = await kornyezet();
  try {
    const v = await klonozAjton(k.f, { forras: UJ.forras, ut: UJ.ut });
    assert.ok(v.ok, JSON.stringify(v));
    assert.equal((await olvas(k.store, lapKulcs('megoldasok/uj-lap', 'hu')))?.publishAt, null);
  } finally {
    k.takarit();
  }
});

test('2.1 a törlés terve a draftot is sorolja, és a publikált lapra figyelmeztet', async () => {
  const k = await kornyezet();
  try {
    await k.store.commit([{ op: 'put', path: draftKulcs(FORRAS.path, 'hu'), bytes: bajt(FORRAS) }], { message: 'd' });
    const b = { muvelet: 'torles' as const, lap: FORRAS.path };
    const t = await keszletTerv(k.f, b);
    assert.ok(t.ok);
    assert.deepEqual(t.terv.dokumentumok, [lapKulcs(FORRAS.path, 'hu'), draftKulcs(FORRAS.path, 'hu')].sort());
    assert.ok(t.terv.figyelmeztetesek.some((x) => /404/.test(x)), 'a publikált lap törlése figyelmeztetés nélkül');
    const v = await keszletVegrehajt(k.f, b, t.terv);
    assert.ok(v.ok, JSON.stringify(v));
    assert.equal(await olvas(k.store, lapKulcs(FORRAS.path, 'hu')), null);
    assert.equal(await olvas(k.store, draftKulcs(FORRAS.path, 'hu')), null);
  } finally {
    k.takarit();
  }
});

test('2.1 nyelvi változat: az en dokumentum a hu klónja, nem publikált', KETNYELVU, async () => {
  const k = await kornyezet();
  try {
    const b = { muvelet: 'nyelvi-valtozat' as const, lap: FORRAS.path, nyelv: ANGOL, forrasNyelv: 'hu' as const };
    const t = await keszletTerv(k.f, b);
    assert.ok(t.ok, JSON.stringify(t));
    const v = await keszletVegrehajt(k.f, b, t.terv);
    assert.ok(v.ok, JSON.stringify(v));
    assert.equal((await olvas(k.store, lapKulcs(FORRAS.path, ANGOL)))?.publishAt, null);
  } finally {
    k.takarit();
  }
});

// ── A PANEL A TÉNYLEGES MŰVELETET MONDJA — éjszakai E2E, 2026-09-27 ────────────
// A „törlés" ARCHIVÁL (`planDelete = planArchive`), a panel párbeszéde mégis végleges törlést
// és „Törlöm" gombot írt — hamis állítás egy destruktív művelet előtt.
test('PANEL a lap-panelen NINCS archiváló út, és hamis törlés-szöveg sem', async () => {
  const { readFileSync } = await import('node:fs');
  const f = readFileSync(new URL('../../components/studio/lap-keszlet-panel.tsx', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\{\s*\}/g, ' ');
  for (const hamis of ['Törlöm', 'Törlés…', 'tárból törli', 'Mi törlődik', "'Törlődik'"]) {
    assert.equal(f.includes(hamis), false, `hamis törlés-szöveg a panelen: ${hamis}`);
  }
  // ⚠ `studio-door-1-7` D4 (tulajdonosi döntés, 2026-09-27): a panelen NINCS archiválás — a sáv kétfázisú
  // Archiválás… gombja az EGY út. Két gomb két megerősítéssel két műveletnek látszott.
  for (const regi of ['Archiválás…', 'Archiválom', "'torles'", 'data-keszlet-megerosites']) {
    assert.equal(f.includes(regi), false, `a panelen maradt archiváló út: ${regi}`);
  }
});

// ── A KLÓN ÉS AZ ARCHIVÁLÁS SIKERE MONDAT, NEM COMMIT-ÜZENET — éjszakai E2E, 2026-09-27 ──
// hosted-tenants 1.6a: SZÉTVÁLASZTVA — a klón / archiválás / visszaállítás mondata a bérlő
// nyelveit sorolja (nyelv-követő, csak-magyaron is fut); a nyelvi változat mondata két nyelvet
// kíván, az KIHAGYVA marad a csak-magyar bérlőn.
test('SIKER klón / archiválás / visszaállítás: szerkesztői mondat, a mai gombnevekkel, a bérlő nyelveivel', async () => {
  const { sikerUzenet } = await import('./lap-keszlet.ts');
  const ny = [...locales] as Locale[];
  const lista = ny.join(', ');
  const klon = sikerUzenet({ muvelet: 'letrehozas', forras: 'megoldasok/a', ut: 'proba/b' }, ny);
  const arch = sikerUzenet({ muvelet: 'torles', lap: 'proba/b' }, ny);
  const vissza = sikerUzenet({ muvelet: 'visszaallitas', lap: 'proba/b' }, ny);
  assert.ok(vissza.startsWith(`Visszaállítva: /proba/b (${lista}) — REJTETTEN`), vissza);
  // ⚠ Az archiválás mondata MÁR NEM állíthatja, hogy a visszaállítás nem Studio-gomb.
  assert.doesNotMatch(arch, /nem Studio-gomb/);
  assert.ok(klon.startsWith(`Létrejött: /proba/b (${lista})`), klon);
  assert.match(klon, /MINDEN nyelven/);
  assert.match(klon, /Publikálás… és Élesítés/);
  assert.match(arch, /^Archiválva: \/proba\/b/);
  for (const u of [klon, arch, vissza]) assert.doesNotMatch(u, /studio:|ARCHIVÁLVA|KÖZZÉTÉVE/, `commit-üzenet: ${u}`);
});

test('SIKER nyelvi változat: szerkesztői mondat, nem commit-üzenet', KETNYELVU, async () => {
  const { sikerUzenet } = await import('./lap-keszlet.ts');
  const nyelv = sikerUzenet({ muvelet: 'nyelvi-valtozat', lap: 'proba/b', nyelv: ANGOL, forrasNyelv: 'hu' }, [ANGOL]);
  assert.match(nyelv, /^Létrejött a\(z\) en változat/);
  assert.doesNotMatch(nyelv, /studio:|ARCHIVÁLVA|KÖZZÉTÉVE/, `commit-üzenet: ${nyelv}`);
});

test('SIKER-EN the editor’s sentences in English, with the English button names (studio-i18n-en 5.1)', async () => {
  const { sikerUzenet } = await import('./lap-keszlet.ts');
  const ny = ['hu', 'en'] as Locale[];
  const klon = sikerUzenet({ muvelet: 'letrehozas', forras: 'megoldasok/a', ut: 'proba/b' }, ny, 'en');
  const ures = sikerUzenet({ muvelet: 'letrehozas', forras: 'megoldasok/a', ut: 'proba/b', szovegUritve: true }, ny, 'en');
  const arch = sikerUzenet({ muvelet: 'torles', lap: 'proba/b' }, ny, 'en');
  const vissza = sikerUzenet({ muvelet: 'visszaallitas', lap: 'proba/b' }, ny, 'en');
  const nyelv = sikerUzenet({ muvelet: 'nyelvi-valtozat', lap: 'proba/b', nyelv: ANGOL, forrasNyelv: 'hu' }, [ANGOL], 'en');
  assert.ok(klon.startsWith('Created: /proba/b (hu, en)'), klon);
  assert.match(klon, /then Publish… and Go live\.$/);
  assert.match(ures, /EMPTY texts/);
  assert.match(arch, /^Archived: \/proba\/b/);
  assert.match(vissza, /^Restored: \/proba\/b/);
  assert.match(nyelv, /^Created the en version: \/proba\/b/);
  for (const u of [klon, ures, arch, vissza, nyelv]) assert.doesNotMatch(u, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, u);
});

test('PLAN-EN the pane’s plan and answer in the editor’s language: English warnings and success', async () => {
  const k = await kornyezet();
  try {
    // Hungarian stays the old sentence.
    const hu = await keszletTerv(k.f, { muvelet: 'letrehozas', forras: FORRAS.path, ut: 'proba/hu' }, 'hu');
    assert.ok(hu.ok && hu.terv.figyelmeztetesek.includes('A lap nem publikált: az Élesítésig a látogató nem látja, és a sitemapben sincs.'), JSON.stringify(hu));
    const b = { muvelet: 'torles' as const, lap: FORRAS.path };
    const t = await keszletTerv(k.f, b, 'en');
    assert.ok(t.ok, JSON.stringify(t));
    assert.ok(t.terv.figyelmeztetesek.some((x) => /^The page is published \(hu\): after the delete/.test(x)), t.terv.figyelmeztetesek.join(' | '));
    for (const x of t.terv.figyelmeztetesek) assert.doesNotMatch(x, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, x);
    const v = await keszletVegrehajt(k.f, b, t.terv, 'en');
    assert.ok(v.ok && /^Archived: /.test(v.uzenet ?? ''), JSON.stringify(v));
  } finally {
    k.takarit();
  }
});

// ── `selfhost-design-handover-fixes` 1.5: a failed store write reaches the person as a catalogue sentence ──

test('RD-1 a page-set write shows the store sentence; a refusal and a conflict keep their own', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const k = await kornyezet();
  try {
    const plan = await keszletTerv(k.f, UJ, 'hu');
    assert.ok(plan.ok);
    const failed = await keszletVegrehajt({ ...k.f, store: failingWrites(k.store, githubInternalError()) }, UJ, plan.terv, 'hu');
    assert.deepEqual(failed, { ok: false, hiba: 'mentes_sikertelen', uzenet: resolveCopy('studio.save.storeFailed', null, 'hu') });

    const conflict = await keszletVegrehajt({ ...k.f, store: failingWrites(k.store, new ContentStoreConflictError(['pages/a.hu.json'])) }, UJ, plan.terv, 'hu');
    assert.equal(!conflict.ok && conflict.hiba, 'konfliktus');
    const refused = await keszletTerv(k.f, { ...UJ, ut: FORRAS.path }, 'hu');
    assert.equal(!refused.ok && refused.hiba, 'ervenytelen_ut');
  } finally {
    k.takarit();
  }
});
