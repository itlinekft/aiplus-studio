import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { auditNotes } from './audit/index.ts';
import { judgePageFields, setPageFields, MAX_FIELDS_PER_CALL, MAX_VALUE_CHARS } from './page-fields.ts';
import { setPageFieldsAnswer } from './page-fields-mcp.ts';
import { lapSzerkezetOlvas } from './lap-olvasas.ts';
import { PLUGIN_VERZIO_UT } from './plugin-marker.ts';
import { ruleListKey, type RuleListKind } from './rule-lists.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { routing } from '../../i18n/routing.ts';
import type { Subject } from './types.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';

// SELFTEST — `page-text-fields-tool` 2.1 / 2.3. The core's frozen fixture store, invented values only.

const UT = 'megoldasok/tartalom-agentekkel';
const LANDING = 'landing';
const alany = (role: string): Subject => ({
  origin: 'machine',
  editor: { id: 'g-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role, status: 'active', tokenVersion: 1, secrets: [] },
} as Subject);

function env(role = 'szerkeszto') {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-page-fields-'));
  cpSync('tests/fixtures/tar/pages', join(root, 'pages'), { recursive: true });
  for (const l of ['hu', 'en']) cpSync(`tests/fixtures/tar/nav.${l}.json`, join(root, `nav.${l}.json`));
  mkdirSync(join(root, 'pages-draft'));
  const store = createFileStore(root);
  const audit = { backend: createMemoryAuditBackend() };
  const f = { store, subject: alany(role), audit };
  return { store, f, audit, done: () => rmSync(root, { recursive: true, force: true }) };
}
const key = (dir: string, path: string, l: string) => `${dir}/${path.replaceAll('/', '__')}.${l}.json`;
async function read(k: ReturnType<typeof env>, k2: string): Promise<PageDocument | null> {
  const d = await k.store.read(k2);
  return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as PageDocument);
}
async function lists(k: ReturnType<typeof env>, path: 'shared' | 'per-tenant', names: string[], phrases: string[] = []) {
  const list = (kind: RuleListKind, entries: string[]) => ({
    op: 'put' as const,
    path: ruleListKey(kind),
    bytes: new TextEncoder().encode(JSON.stringify({ lista: kind, bejegyzesek: entries.map((szoveg) => ({ szoveg, hozzaadta: 'Admin', mikor: '2026-01-01' })) })),
  });
  await k.store.commit(
    [
      list('nevesitett-ugyfelek', names),
      list('jovahagyott-referenciak', []),
      list('tiltott-fordulatok', phrases),
      { op: 'put', path: PLUGIN_VERZIO_UT, bytes: new TextEncoder().encode(JSON.stringify({ verzio: '0.1.0', path })) },
    ],
    { message: 'lists', expectedVersion: await k.store.head() },
  );
}

test('PF-OK block, list item, choice, header and SEO fields go into the DRAFT in one commit; the published page is unchanged', { skip: TEST_STORE_SKIP }, async () => {
  const k = env();
  try {
    const published = JSON.stringify(await read(k, key('pages', UT, 'hu')));
    const before = await k.store.head();
    const r = await setPageFields(k.f, {
      path: UT,
      fields: {
        'situation/title': 'Ahol most tartunk',
        'situation/paragraphs/0': 'Kitalált bekezdés a próbához.',
        'cases/cases/0/status': 'quoted',
        'header/title': 'Kitalált nyitócím',
        'seo/title': 'Kitalált SEO-cím',
        'seo/description': 'Kitalált SEO-leírás a próbához.',
      },
    });
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    assert.deepEqual(r.written.length, 6);
    assert.deepEqual(r.unchanged, []);
    assert.ok(r.version && r.version !== before.oid, 'one commit');
    const draft = (await read(k, key('pages-draft', UT, 'hu')))!;
    const props = (id: string) => draft.blocks.find((b) => b.id === id)!.props as Record<string, any>;
    assert.equal(props('situation').title, 'Ahol most tartunk');
    assert.equal(props('situation').paragraphs[0], 'Kitalált bekezdés a próbához.');
    assert.equal(props('cases').cases[0].status, 'quoted');
    assert.equal((draft.header as Record<string, unknown>).title, 'Kitalált nyitócím');
    assert.equal(draft.seo?.title, 'Kitalált SEO-cím');
    assert.equal(JSON.stringify(await read(k, key('pages', UT, 'hu'))), published, 'the published page is untouched');
    const a = setPageFieldsAnswer(r);
    assert.equal(a.savedTo, 'draft');
    assert.equal(a.live, false);
    assert.equal(a.pendingPublish, true);
  } finally {
    k.done();
  }
});

test('PF-ALL-OR-NOTHING one unknown key among good ones: nothing written, the key named with its reason and its block\'s keys', { skip: TEST_STORE_SKIP }, async () => {
  const k = env();
  try {
    const before = await k.store.head();
    const r = await setPageFields(k.f, { path: UT, fields: { 'situation/title': 'Jó szöveg', 'situation/nincs-ilyen': 'x', 'nincsblokk/title': 'y' } });
    assert.ok(!r.ok);
    if (r.ok) return;
    assert.equal(r.error, 'nem_szerkesztheto_mezo');
    assert.deepEqual(r.rejected?.map((x) => x.field), ['situation/nincs-ilyen', 'nincsblokk/title']);
    assert.ok(r.editableFields?.includes('situation/title'), 'the block\'s editable keys are listed');
    assert.deepEqual(await k.store.head(), before, 'nothing committed');
    assert.equal(await k.store.read(key('pages-draft', UT, 'hu')), null, 'no draft');
    assert.match(String(setPageFieldsAnswer(r).nextStep), /editableFields/);
  } finally {
    k.done();
  }
});

test('PF-RULES structural field, wrong choice value, absent header field, empty header, unknown SEO key: each refused', { skip: TEST_STORE_SKIP }, async () => {
  const k = env();
  try {
    const doc = (await read(k, key('pages', UT, 'hu')))!;
    const j = judgePageFields(doc, {
      'cases/cases/0/id': 'mas-azonosito',
      'cases/cases/0/status': 'nem-letezo',
      'header/eyebrow': 'x',
      'header/title': '   ',
      'seo/ogImage': '/kep.png',
      situation: 'no path',
    });
    assert.deepEqual(
      j.rejected.map((x) => x.field).sort(),
      ['cases/cases/0/id', 'cases/cases/0/status', 'header/eyebrow', 'header/title', 'seo/ogImage', 'situation'].sort(),
    );
    assert.equal(j.written.length, 0);
    assert.ok(j.editableFields.includes('seo/title') && j.editableFields.includes('header/title'));
  } finally {
    k.done();
  }
});

test('PF-IMAGE a key under an image slot is refused and names the image tools', () => {
  const doc = {
    path: 'x',
    template: 'solution',
    allow: [],
    blocks: [{ id: 'prose', type: 'solution-prose', props: { paragraphs: ['a'], kep: { url: '/api/assets/a.png', szelesseg: 1, magassag: 1, alt: 'Régi alt', forras: 'feltoltes' } } }],
  } as unknown as PageDocument;
  const j = judgePageFields(doc, { 'prose/kep/alt': 'Kép.', 'prose/kep/url': '/api/assets/b.png', 'prose/paragraphs/0': 'új' });
  assert.deepEqual(j.rejected.map((x) => x.field), ['prose/kep/alt', 'prose/kep/url']);
  assert.match(j.rejected[0].reason, /set_block_image/);
});

test('PF-SEO-REMOVE an empty SEO value removes the field, as the editor\'s seoIr does', { skip: TEST_STORE_SKIP }, async () => {
  const k = env();
  try {
    const r = await setPageFields(k.f, { path: UT, fields: { 'seo/description': '' } });
    assert.ok(r.ok, JSON.stringify(r));
    const draft = (await read(k, key('pages-draft', UT, 'hu')))!;
    assert.equal(draft.seo?.description, undefined);
    assert.equal(typeof draft.seo?.title, 'string', 'the other SEO field stays');
  } finally {
    k.done();
  }
});

test('PF-UNCHANGED the same call twice: the second lists every key as unchanged and makes no commit', { skip: TEST_STORE_SKIP }, async () => {
  const k = env();
  try {
    const fields = { 'situation/title': 'Második kör', 'header/title': 'Kitalált cím' };
    const first = await setPageFields(k.f, { path: UT, fields });
    assert.ok(first.ok && first.written.length === 2);
    const head = await k.store.head();
    const second = await setPageFields(k.f, { path: UT, fields });
    assert.ok(second.ok);
    if (!second.ok) return;
    assert.deepEqual(second.written, []);
    assert.deepEqual(second.unchanged.sort(), Object.keys(fields).sort());
    assert.deepEqual(await k.store.head(), head, 'no commit');
    assert.equal(setPageFieldsAnswer(second).savedTo, 'nothing');
  } finally {
    k.done();
  }
});

test('PF-LINK a link field is written when the target exists, refused by the save when it does not', { skip: TEST_STORE_SKIP }, async () => {
  const k = env();
  try {
    const good = await setPageFields(k.f, { path: LANDING, fields: { 'solutions/cards/0/href': '/megoldasok/gyartoszoftver' } });
    assert.ok(good.ok, JSON.stringify(good));
    const head = await k.store.head();
    const bad = await setPageFields(k.f, { path: LANDING, fields: { 'solutions/cards/1/href': '/nincs-ilyen-lap-sehol' } });
    assert.ok(!bad.ok);
    if (bad.ok) return;
    assert.equal(bad.error, 'link_ervenytelen');
    assert.deepEqual(await k.store.head(), head, 'nothing written');
  } finally {
    k.done();
  }
});

test('PF-CONFLICT a write that lands between the read and the save is not overwritten', { skip: TEST_STORE_SKIP }, async () => {
  const k = env();
  try {
    // A store whose head is read before someone else commits: the save must see the moved head.
    const real = k.store;
    let moved = false;
    const racing = Object.create(real) as typeof real;
    racing.head = async () => {
      const h = await real.head();
      if (!moved) {
        moved = true;
        await setPageFields({ ...k.f, store: real }, { path: UT, fields: { 'situation/title': 'Közben a Studióból' } });
      }
      return h;
    };
    const r = await setPageFields({ ...k.f, store: racing }, { path: UT, fields: { 'situation/title': 'Az agent szövege' } });
    assert.ok(!r.ok);
    if (r.ok) return;
    assert.equal(r.error, 'draft_conflict');
    const draft = (await read(k, key('pages-draft', UT, 'hu')))!;
    assert.equal((draft.blocks.find((b) => b.id === 'situation')!.props as Record<string, unknown>).title, 'Közben a Studióból');
    assert.match(String(setPageFieldsAnswer(r).nextStep), /get_page_layout/);
  } finally {
    k.done();
  }
});

// The other language comes from the tree's own locales: a single-language tenant tree has none (core-tests-run-in-tenant-trees).
const OTHER = (routing.locales as readonly string[]).find((l) => l !== routing.defaultLocale);

test('PF-LOCALE the other language\'s document gets the text; an unknown language is refused', { skip: TEST_STORE_SKIP || (OTHER === undefined && 'a single-language tree') }, async () => {
  const k = env();
  try {
    const r = await setPageFields(k.f, { path: UT, locale: OTHER, fields: { 'situation/title': 'Where we are now' } });
    assert.ok(r.ok, JSON.stringify(r));
    const en = (await read(k, key('pages-draft', UT, OTHER!)))!;
    assert.equal((en.blocks.find((b) => b.id === 'situation')!.props as Record<string, unknown>).title, 'Where we are now');
    assert.equal(await k.store.read(key('pages-draft', UT, routing.defaultLocale)), null, 'the default language\'s draft is not written');
    const bad = await setPageFields(k.f, { path: UT, locale: 'xx', fields: { 'situation/title': 'x' } });
    assert.ok(!bad.ok && bad.error === 'bad_request');
  } finally {
    k.done();
  }
});

test('PF-BOUNDS no page, no fields, too many fields', { skip: TEST_STORE_SKIP }, async () => {
  const k = env();
  try {
    const none = await setPageFields(k.f, { path: 'nincs/ilyen-lap', fields: { 'a/b': 'c' } });
    assert.ok(!none.ok && none.error === 'no_such_page');
    const empty = await setPageFields(k.f, { path: UT, fields: {} });
    assert.ok(!empty.ok && empty.error === 'bad_request');
    const many = Object.fromEntries(Array.from({ length: MAX_FIELDS_PER_CALL + 1 }, (_, i) => [`situation/x${i}`, 'v']));
    const over = await setPageFields(k.f, { path: UT, fields: many });
    assert.ok(!over.ok && over.error === 'bad_request');
    const long = await setPageFields(k.f, { path: UT, fields: { 'situation/title': 'x'.repeat(MAX_VALUE_CHARS + 1) } });
    assert.ok(!long.ok && long.error === 'bad_request');
  } finally {
    k.done();
  }
});

test('PF-GATE a hidden character is refused; a named client is refused on a shared plugin and warned on a tenant\'s own, never echoed', { skip: TEST_STORE_SKIP }, async () => {
  const name = 'Éjféli Bagoly Kft.';
  const hidden = env();
  try {
    const r = await setPageFields(hidden.f, { path: UT, fields: { 'situation/title': 'Rejtett​jel' } });
    assert.ok(!r.ok && r.error === 'hidden_character', JSON.stringify(r));
  } finally {
    hidden.done();
  }
  const shared = env();
  try {
    await lists(shared, 'shared', [name]);
    const head = await shared.store.head();
    const notes = auditNotes();
    const r = await setPageFields({ ...shared.f, selfHosted: false, notes }, { path: UT, fields: { 'situation/title': `Az ${name} esete` } });
    assert.ok(!r.ok && r.error === 'named_client', JSON.stringify(r));
    if (!r.ok) assert.deepEqual(r.rejected?.map((x) => x.field), ['situation/title'], 'the refusal names the key');
    assert.deepEqual(await shared.store.head(), head, 'nothing written');
    assert.ok(!JSON.stringify(r).includes('Éjféli'), 'the refusal echoes the name');
  } finally {
    shared.done();
  }
  const own = env();
  try {
    await lists(own, 'per-tenant', [name]);
    const r = await setPageFields({ ...own.f, selfHosted: false }, { path: UT, fields: { 'seo/title': `Az ${name} esete` } });
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    assert.deepEqual(r.warnings?.map((w) => [w.code, w.key, w.count]), [['named_client', 'seo/title', 1]]);
    assert.ok(!JSON.stringify(r.warnings).includes('Éjféli'));
  } finally {
    own.done();
  }
});

test('PF-AUTHZ a reader cannot write, and the gate does not run for them', { skip: TEST_STORE_SKIP }, async () => {
  const k = env('olvaso');
  try {
    const head = await k.store.head();
    const r = await setPageFields(k.f, { path: UT, fields: { 'situation/title': 'x' } });
    assert.ok(!r.ok && r.error === 'nincs_jogosultsag', JSON.stringify(r));
    assert.deepEqual(await k.store.head(), head);
  } finally {
    k.done();
  }
});

test('PF-READ get_page_layout lists the two SEO keys with their values, and every listed key is accepted by the write', { skip: TEST_STORE_SKIP }, async () => {
  const k = env();
  try {
    const r = await lapSzerkezetOlvas(k.store, { ut: UT });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.deepEqual(r.lap.seoFields.map((s) => s.path), ['seo/title', 'seo/description']);
    const doc = (await read(k, key('pages', UT, 'hu')))!;
    const all = Object.fromEntries(
      [...r.lap.editableFields.map((m) => [m.path, m.ertekek?.[0] ?? `${m.baseValue}!`]), ...r.lap.fej.map((h) => [h.path, `${h.baseValue}!`]), ...r.lap.seoFields.map((s) => [s.path, `${s.baseValue}!`])],
    );
    const j = judgePageFields(doc, all);
    // An image's fields are listed by the read but belong to the image tools.
    assert.deepEqual(j.rejected.filter((x) => !x.field.split('/').includes('kep')), [], 'the read and the write agree on every text key');
  } finally {
    k.done();
  }
});

test('PF-COPY every new sentence resolves in hu and en, and the English carries no Hungarian letter', () => {
  const keys = [
    'mcp.pageFields.badLocale',
    'mcp.pageFields.noFields',
    'mcp.pageFields.tooMany',
    'mcp.pageFields.noPage',
    'mcp.pageFields.rejected',
    'mcp.pageFields.noSuchSeoField',
    'mcp.pageFields.headerEmpty',
    'mcp.pageFields.draftConflict',
    'mcp.pageFields.imageField',
    'mcp.pageFields.tooLong',
    'mcp.next.pageFields.rejected',
    'mcp.next.pageFields.conflict',
    'mcp.next.pageFields.fixRequest',
    'mcp.next.pageFields.unchanged',
    'mcp.articleGate.field.pageField',
  ];
  const vars = { locale: 'xx', locales: 'hu, en', max: 60, path: 'a/b', count: 2 };
  for (const k of keys) {
    for (const l of ['hu', 'en'] as const) {
      const m = resolveCopy(k, vars, l);
      assert.ok(m && m !== k, `${k} (${l}) missing`);
      if (l === 'en') assert.doesNotMatch(m, /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/, `${k} not EN: ${m}`);
    }
  }
});

test('BH-26b: sequential array append on base locale grows content-table rows and string lists, while refusing gaps, unknown keys, non-base locale, and fixed branches', () => {
  const doc = {
    path: 'arak',
    template: 'l4-content',
    allow: ['content-table'],
    blocks: [
      {
        id: 'table',
        type: 'content-table',
        props: {
          title: 'Árlista',
          rows: [{ name: 'Első', what: '1000 Ft', note: '', key: 'sor-1' }],
          paragraphs: ['Bevezető'],
          figure: { rows: [{ nodes: [{ label: 'A' }] }] },
        },
      },
    ],
  } as unknown as PageDocument;

  // Out-of-order sequential indices (rows/2 before rows/1) still grow cleanly in one call.
  const ok = judgePageFields(
    doc,
    {
      'table/rows/0/name': 'Egyedi póló',
      'table/rows/0/what': '7 900 Ft',
      'table/rows/2/name': 'Sapka',
      'table/rows/2/what': '4 500 Ft',
      'table/rows/1/name': 'Pulóver',
      'table/rows/1/what': '14 900 Ft',
      'table/paragraphs/1': 'Áraink az ÁFÁ-t tartalmazzák.',
    },
    'hu',
    { allowAppend: true },
  );
  assert.deepEqual(ok.rejected, []);
  const rows = (ok.doc.blocks[0]!.props as { rows: { name: string; what: string; key: string }[] }).rows;
  assert.equal(rows.length, 3);
  assert.deepEqual(
    rows.map((r) => [r.name, r.what]),
    [
      ['Egyedi póló', '7 900 Ft'],
      ['Pulóver', '14 900 Ft'],
      ['Sapka', '4 500 Ft'],
    ],
  );
  assert.equal(new Set(rows.map((r) => r.key)).size, 3, 'every appended row gets a unique stable key');
  assert.deepEqual((ok.doc.blocks[0]!.props as { paragraphs: string[] }).paragraphs, [
    'Bevezető',
    'Áraink az ÁFÁ-t tartalmazzák.',
  ]);

  // Refusals: gap index, unknown sub-field, forbidden key field, fixed branch, and non-base locale (allowAppend: false).
  const bad = judgePageFields(
    doc,
    {
      'table/rows/5/name': 'Gap',
      'table/rows/1/nonexistent': 'Bad field',
      'table/rows/1/key': 'forged',
      'table/figure/rows/1/nodes/0/label': 'Fixed',
    },
    'hu',
    { allowAppend: true },
  );
  assert.equal(bad.rejected.length, 4);

  const nonBase = judgePageFields(doc, { 'table/rows/1/name': 'Hoodie' }, 'en', { allowAppend: false });
  assert.equal(nonBase.rejected.length, 1);
});
