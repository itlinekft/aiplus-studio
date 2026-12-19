import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import type { ContentStore } from '../content-store/contract.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import type { Subject } from './types.ts';
import type { MentesFuggosegek } from './lap-mentes.ts';
import { generaljSablont } from './sablon-muvelet.ts';
import { requiredHeaderRefusal } from '../blocks/required-header.ts';
import { validateStoredDocument } from '../blocks/read.ts';
import { locales } from '../../tenant/nyelvek.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';

// ── Két nyelvű bérlőre írt állítások (hosted-tenants 1.6) ───────────────────────────────
// A SABL-NYELV a nyelvek KÖZTI különbséget méri (a hu minta szövege nem kerülhet az en lapra);
// egy csak-magyar bérlőn (D12) nincs két nyelv — ott KIHAGYVA, kimondva.
const KETNYELVU = { skip: (locales as readonly string[]).includes('en') ? false : 'csak-magyar bérlő (hosted-tenants 1.6)' };
// hosted-tenants 1.6a: a többi állítás a bérlő `locales`-ét követi, kihagyás nélkül.
const NYELVEK: string[] = [...locales].sort();

// SELFTEST — `page-read-create` 4.2. A valódi l2-es tár-lapok egy eldobható tárban.

const FORRAS = 'megoldasok/gyartoszoftver';
const MINTA = 'megoldasok/becsles';
const UJ = 'megoldasok/proba-kompozicio';
const kulcs = (ut: string, l: string) => `pages/${ut.replaceAll('/', '__')}.${l}.json`;

const ADMIN: Subject = {
  origin: 'human',
  editor: { id: 'e-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};

function kornyezet() {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-sabl-'));
  cpSync('tests/fixtures/tar/pages', join(gyoker, 'pages'), { recursive: true });
  for (const l of NYELVEK) cpSync(`tests/fixtures/tar/nav.${l}.json`, join(gyoker, `nav.${l}.json`));
  const store = createFileStore(gyoker);
  const f: MentesFuggosegek = { store, subject: ADMIN, audit: { backend: createMemoryAuditBackend() } };
  return { store, f, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

const olvas = async (s: ContentStore, ut: string, l: string): Promise<PageDocument | null> => {
  const d = await s.read(kulcs(ut, l));
  return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as PageDocument);
};

test('SABL-ELTRES elhagyás + mintából felvett blokk (üresítve, nyelvenként a minta saját nyelvéből) + sorrend, minden nyelven', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const e = await generaljSablont(k.f, {
      forrasUt: FORRAS,
      ujUt: UJ,
      sablon: 'l2-solution',
      eltres: {
        elhagy: ['figure', 'cases'],
        felvesz: [{ type: 'solution-faq', id: 'faq-2', utana: 'faq', mintaUt: MINTA, mintaBlokkId: 'faq' }],
        sorrend: ['definition', 'situation', 'build', 'faq-2', 'faq', 'not-included', 'cta'],
      },
    });
    assert.ok(e.ok, JSON.stringify(e));
    if (!e.ok) return;
    assert.deepEqual(e.diff, { dropped: ['figure', 'cases'], added: ['faq-2'] });
    for (const l of NYELVEK) {
      const d = await olvas(k.store, UJ, l);
      assert.ok(d, `nincs ${l}`);
      assert.deepEqual(d.blocks.map((b) => b.id), ['definition', 'situation', 'build', 'faq-2', 'faq', 'not-included', 'cta'], l);
      assert.equal(d.publishAt, null);
      assert.equal(d.template, 'l2-solution');
      const faq2 = d.blocks.find((b) => b.id === 'faq-2')!;
      const minta = (await olvas(k.store, MINTA, l))!.blocks.find((b) => b.id === 'faq')!;
      assert.equal((faq2.props.items as unknown[]).length, (minta.props.items as unknown[]).length, `${l}: a felvett blokk nem a mintáé`);
      assert.equal(JSON.stringify(faq2.props).includes((minta.props.items as { q: string }[])[0].q), false, `${l}: a felvett blokk szövege nem ürült`);
    }
  } finally {
    k.takarit();
  }
});

test('SABL-KULCS új sablon-kulcs: fejlesztői munka, semmi nem íródik', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const fej = (await k.store.head()).oid;
    const e = await generaljSablont(k.f, { forrasUt: FORRAS, ujUt: UJ, sablon: 'l9-uj-sablon' });
    assert.ok(!e.ok);
    assert.equal(!e.ok && e.error, 'template_create_failed');
    assert.match(!e.ok ? e.message : '', /fejlesztői munka/);
    assert.equal((await k.store.head()).oid, fej);
  } finally {
    k.takarit();
  }
});

test('SABL-TIPUS a sablon által nem engedett blokktípus missingBlockTypes-szal bukik, írás nélkül', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const fej = (await k.store.head()).oid;
    const e = await generaljSablont(k.f, { forrasUt: FORRAS, ujUt: UJ, sablon: 'l5-materials' });
    assert.ok(!e.ok);
    assert.ok(!e.ok && e.missingBlockTypes?.includes('solution-faq'), JSON.stringify(e));
    assert.equal((await k.store.head()).oid, fej);
    assert.equal(await olvas(k.store, UJ, 'hu'), null);
  } finally {
    k.takarit();
  }
});

test('SABL-SORREND hiányos sorrend, ismeretlen elhagyandó, foglalt id, rossz minta-típus — nevesítve, írás nélkül', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const fej = (await k.store.head()).oid;
    const esetek: [Parameters<typeof generaljSablont>[1]['eltres'], RegExp][] = [
      [{ sorrend: ['definition'] }, /MINDEN blokkot/],
      [{ elhagy: ['nincs-ilyen'] }, /nincs elhagyható "nincs-ilyen"/],
      [{ felvesz: [{ type: 'solution-faq', id: 'faq', mintaUt: MINTA, mintaBlokkId: 'faq' }] }, /"faq" id már foglalt/],
      [{ felvesz: [{ type: 'solution-cta', id: 'x', mintaUt: MINTA, mintaBlokkId: 'faq' }] }, /típusa "solution-faq"/],
    ];
    for (const [eltres, minta] of esetek) {
      const e = await generaljSablont(k.f, { forrasUt: FORRAS, ujUt: UJ, sablon: 'l2-solution', eltres });
      assert.ok(!e.ok, JSON.stringify(eltres));
      assert.match(!e.ok ? e.message : '', minta);
    }
    assert.equal((await k.store.head()).oid, fej);
  } finally {
    k.takarit();
  }
});

test('SABL-NYELV szöveg-megtartással a felvett blokk NYELVENKÉNT a minta saját nyelvének szövegét viszi', { skip: TEST_STORE_SKIP || KETNYELVU.skip }, async () => {
  const k = kornyezet();
  try {
    const e = await generaljSablont(k.f, {
      forrasUt: FORRAS,
      ujUt: UJ,
      sablon: 'l2-solution',
      uresSzovegekkel: false,
      eltres: { felvesz: [{ type: 'solution-faq', id: 'faq-2', mintaUt: MINTA, mintaBlokkId: 'faq' }] },
    });
    assert.ok(e.ok, JSON.stringify(e));
    const q = (d: PageDocument | null) => ((d!.blocks.find((b) => b.id === 'faq-2') ?? d!.blocks.find((b) => b.id === 'faq'))!.props.items as { q: string }[])[0].q;
    const mintaHu = q(await olvas(k.store, MINTA, 'hu'));
    const mintaEn = q(await olvas(k.store, MINTA, 'en'));
    assert.notEqual(mintaHu, mintaEn, 'a minta két nyelve azonos — a próba üres');
    assert.equal(q(await olvas(k.store, UJ, 'hu')), mintaHu);
    assert.equal(q(await olvas(k.store, UJ, 'en')), mintaEn, 'az en lap a hu minta szövegét kapta');
  } finally {
    k.takarit();
  }
});

test('SABL-UTANA sorrend nélkül a felvett blokk KÖZVETLENÜL az `utana` blokk mögé kerül', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const e = await generaljSablont(k.f, {
      forrasUt: FORRAS,
      ujUt: UJ,
      sablon: 'l2-solution',
      eltres: { felvesz: [{ type: 'solution-faq', id: 'faq-2', utana: 'situation', mintaUt: MINTA, mintaBlokkId: 'faq' }] },
    });
    assert.ok(e.ok, JSON.stringify(e));
    const idk = (await olvas(k.store, UJ, 'hu'))!.blocks.map((b) => b.id);
    assert.equal(idk[idk.indexOf('situation') + 1], 'faq-2', idk.join(', '));
  } finally {
    k.takarit();
  }
});

test('SM-EN template-ops error messages speak EN when lang is "en" (studio-i18n-en 5.1)', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const r = await generaljSablont({ ...k.f, lang: 'en' as const }, {
      forrasUt: FORRAS,
      ujUt: UJ,
      sablon: 'nincs-ilyen-sablon',
    });
    assert.ok(!r.ok);
    assert.doesNotMatch(r.message, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, 'unknownTemplate not EN');
  } finally {
    k.takarit();
  }
});

test('BH-26: refuses 0-block zombie pages and instantiates l4-content blocks (content-table, content-section) from skeletons with valid header', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const src = (await olvas(k.store, FORRAS, 'hu'))!;
    const allIds = src.blocks.map((b) => b.id);
    // 1. Dropping every block without adding any must fail with no write
    const fej = (await k.store.head()).oid;
    const empty = await generaljSablont(k.f, {
      forrasUt: FORRAS,
      ujUt: 'arlista',
      sablon: 'l4-content',
      eltres: { elhagy: allIds },
    });
    assert.equal(empty.ok, false);
    if (!empty.ok) assert.match(empty.message, /0 blokkos/);
    assert.equal((await k.store.head()).oid, fej);

    // 2. Incomplete sample pair (mintaUt without mintaBlokkId) must fail
    const half = await generaljSablont(k.f, {
      forrasUt: FORRAS,
      ujUt: 'arlista',
      sablon: 'l4-content',
      eltres: { elhagy: allIds, felvesz: [{ type: 'content-table', id: 'prices', mintaUt: FORRAS }] },
    });
    assert.equal(half.ok, false);

    // 3. Instantiating l4-content blocks without any existing l4-content seed page succeeds with valid header.backdrop
    const created = await generaljSablont(k.f, {
      forrasUt: FORRAS,
      ujUt: 'arlista',
      sablon: 'l4-content',
      eltres: {
        elhagy: allIds,
        felvesz: [
          { type: 'content-section', id: 'intro' },
          { type: 'content-table', id: 'prices' },
        ],
      },
    });
    assert.equal(created.ok, true, JSON.stringify(created));
    if (!created.ok) return;
    assert.deepEqual(created.blokkok, [
      { id: 'intro', type: 'content-section' },
      { id: 'prices', type: 'content-table' },
    ]);
    const huDoc = (await olvas(k.store, 'arlista', 'hu'))!;
    assert.equal(huDoc.template, 'l4-content');
    assert.equal(typeof (huDoc.header as { backdrop?: unknown })?.backdrop, 'string');
    assert.equal(requiredHeaderRefusal({ ...huDoc, header: { ...(huDoc.header as object), title: 'Árlista' } }, 'arlista', 'hu'), null);
    const tableProps = huDoc.blocks[1]!.props as { columns: string[]; rows: { key: string; name: string; what: string }[]; repoBase?: string };
    assert.equal(tableProps.repoBase, undefined, 'generic table skeleton has no GitHub repoBase');
    assert.equal(tableProps.columns.length, 2);
    assert.equal(tableProps.rows.length, 1);
  } finally {
    k.takarit();
  }
});

test('SABL-FIELDS the title lands from `fields` and is reported in writtenFields', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const e = await generaljSablont(k.f, {
      forrasUt: FORRAS,
      ujUt: 'uj-cimes',
      sablon: 'l2-solution',
      fields: { 'header/title': 'Új cím' },
    });
    assert.equal(e.ok, true, JSON.stringify(e));
    if (!e.ok) return;
    assert.deepEqual(e.refusedFields, []);
    assert.ok(e.writtenFields?.some((w) => w.startsWith('header/title (')), JSON.stringify(e.writtenFields));
    for (const l of NYELVEK) {
      const d = (await olvas(k.store, 'uj-cimes', l))!;
      assert.equal((d.header as { title?: string }).title, 'Új cím');
    }
  } finally {
    k.takarit();
  }
});

test('SABL-FIELDS a source with no string header title refuses header/title, naming it', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    // The home page has no header, so the copy has none and the title has nowhere to land.
    const e = await generaljSablont(k.f, {
      forrasUt: 'landing',
      ujUt: 'uj-fejlec-nelkul',
      sablon: 'l1-landing',
      fields: { 'header/title': 'Új cím' },
    });
    assert.equal(e.ok, true, JSON.stringify(e));
    if (!e.ok) return;
    assert.ok(e.refusedFields?.some((r) => r.field === 'header/title' && r.reason !== ''), JSON.stringify(e.refusedFields));
    assert.deepEqual(e.writtenFields, []);
  } finally {
    k.takarit();
  }
});

test('SABL-FIELDS an empty content page made from the home page passes page validation, with the title', { skip: TEST_STORE_SKIP }, async () => {
  const k = kornyezet();
  try {
    const src = (await olvas(k.store, 'landing', 'hu'))!;
    const e = await generaljSablont(k.f, {
      forrasUt: 'landing',
      ujUt: 'uj-ures-lap',
      sablon: 'l4-content',
      uresSzovegekkel: true,
      eltres: { elhagy: src.blocks.map((b) => b.id), felvesz: [{ type: 'content-section', id: 'section-1' }] },
      fields: { 'header/title': 'Üres lap' },
    });
    assert.equal(e.ok, true, JSON.stringify(e));
    if (!e.ok) return;
    assert.deepEqual(e.refusedFields, []);
    for (const l of NYELVEK) {
      const d = (await olvas(k.store, 'uj-ures-lap', l))!;
      assert.equal(d.template, 'l4-content');
      assert.deepEqual(d.blocks.map((b) => b.id), ['section-1']);
      assert.equal((d.header as { title?: string }).title, 'Üres lap');
      assert.equal(requiredHeaderRefusal(d, 'uj-ures-lap', l), null);
      validateStoredDocument(d, 'uj-ures-lap', l);
    }
  } finally {
    k.takarit();
  }
});
