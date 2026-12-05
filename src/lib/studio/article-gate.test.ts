import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import type { ContentStore } from '../content-store/contract.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { alany, csendben, memoriaTar } from './__fixtures__/social-tar.ts';
import { auditNotes, checkAlt, checkArticleTexts, matchesName, matchesPhrase, readGateLists, unapprovedNameCount, type GateLists } from './article-gate.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { irCikkBlokkot, letrehozCikket, setArticleTags, type CikkFuggosegek } from './cikk-mentes.ts';
import { kepElhelyez } from './kep-elhelyezes.ts';
import { mediaKey, setImageAlt } from './media-list.ts';
import { PLUGIN_VERZIO_UT } from './plugin-marker.ts';
import { RULE_LIST_KINDS, ruleEntryKey, ruleListKey, type RuleListKind } from './rule-lists.ts';
import { posztKulcs } from './social-poszt.ts';
import { jovahagySocialPoszt, letrehozSocialPoszt, olvasSocialPoszt, type SocialFuggosegek } from './social-poszt-tar.ts';
import { readTenantKit } from './tenant-kit.ts';
import { toolFutas } from './tool-naplo.ts';
import type { Subject } from './types.ts';

// SELFTEST — `shared-studio-plugin` 4.5 (design D4). Invented lists and names only, a fresh temp store per test; nothing
// reads `src/tenant/*` or `services/`. Every refusal is checked for the matched value.

const CLIENT = 'Éjféli Bagoly Kft.';
const APPROVED = 'Hajnali Rigó Bt.';
const PHRASE = 'piacvezető';
const LISTS = {
  'nevesitett-ugyfelek': [CLIENT, APPROVED],
  'jovahagyott-referenciak': [APPROVED],
  'tiltott-fordulatok': [PHRASE],
} as const satisfies Record<RuleListKind, readonly string[]>;

const subject: Subject = {
  origin: 'machine',
  editor: { id: 'e-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba Elek', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};

const enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));

type SeedOptions = {
  path?: 'shared' | 'per-tenant';
  lists?: boolean;
  /** Other list entries than `LISTS`. */
  entries?: Record<RuleListKind, readonly string[]>;
  /** The marker's raw bytes, instead of the one `path` writes. */
  marker?: Uint8Array;
};

async function seed(store: ContentStore, o: SeedOptions) {
  const entries = o.entries ?? LISTS;
  const marker = o.marker ?? (o.path ? enc({ verzio: '0.1.0', path: o.path }) : null);
  const writes = [
    ...(o.lists === false
      ? []
      : RULE_LIST_KINDS.map((kind) => ({
          op: 'put' as const,
          path: ruleListKey(kind),
          bytes: enc({ lista: kind, bejegyzesek: entries[kind].map((szoveg) => ({ szoveg, hozzaadta: 'Admin', mikor: '2026-01-01' })) }),
        }))),
    ...(marker ? [{ op: 'put' as const, path: PLUGIN_VERZIO_UT, bytes: marker }] : []),
  ];
  if (writes.length > 0) await store.commit(writes, { message: 'seed', expectedVersion: await store.head() });
}

async function env(o: SeedOptions = {}) {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-kapu-'));
  const store = createFileStore(root);
  const audit = createMemoryAuditBackend();
  const notes = auditNotes();
  const f: CikkFuggosegek = { store, subject, audit: { backend: audit }, lang: 'hu', selfHosted: false, notes };
  // A clean article to write blocks and tags into, made before the lists exist (no gate list applies yet).
  const made = await letrehozCikket(f, { slug: 'proba', title: 'Próba cikk', summary: 'Rövid összefoglaló.', body: 'Első bekezdés.\n\nMásodik bekezdés.' });
  assert.ok(made.ok, JSON.stringify(made));
  await seed(store, o);
  notes.codes.length = 0;
  return { store, f, audit, notes, block: made.ok ? made.blocks[0]!.id : '', cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

/** The given texts never appear in the answer. */
function noEcho(answer: unknown, ...values: string[]) {
  const s = JSON.stringify(answer);
  for (const v of values) assert.ok(!s.includes(v), `the answer echoes ${JSON.stringify(v)}: ${s}`);
}

test('GATE-01 a name with accented letters is matched at Unicode word boundaries, where the hook\'s \\b is not', () => {
  assert.equal(matchesName('Tavaly az Éjféli Bagoly Kft.-vel dolgoztunk.', CLIENT), true);
  assert.equal(matchesName('Ügyfelünk: éjféli   bagoly kft.', CLIENT), true, 'case and spacing are free');
  assert.equal(matchesName('Az Ébredés csapata', 'Ébredés'), true);
  assert.equal(matchesName('Az Ébredésnek szóló ajánlat', 'Ébredés'), false, 'a letter right after is no boundary');
  assert.equal(matchesName('AzÉbredés', 'Ébredés'), false, 'a letter right before is no boundary');
  // The hook's pattern misses the first case: JS `\b` treats É as a non-word character.
  assert.equal(/\bÉbredés\b/iu.test('Az Ébredés csapata'), false);
  // A phrase keeps an open end, so an inflected form still warns (the hook's `\b${term}`).
  assert.equal(matchesPhrase('a piacvezetők között', PHRASE), true);
  assert.equal(matchesPhrase('nempiacvezető', PHRASE), false);
});

test('GATE-01b a fullwidth or ligature spelling is folded (NFKC) on both sides; a Cyrillic homoglyph stays out of scope', () => {
  // Fullwidth letters and a fullwidth full stop match the plain entry.
  assert.equal(matchesName('Ügyfelünk az Ａｃｍｅ Kft．', 'Acme Kft.'), true);
  assert.equal(matchesName('Ügyfelünk az Acme Kft.', 'Ａｃｍｅ Kft.'), true, 'a fullwidth entry matches plain text');
  assert.equal(matchesName('a ﬁnom kávézó', 'finom kávézó'), true, 'a ligature folds to its letters');
  assert.equal(matchesPhrase('a ｐｉａｃvezetők között', PHRASE), true, 'a phrase folds too');
  assert.equal(matchesName('Ügyfelünk az Аcme Kft.', 'Acme Kft.'), false, 'a Cyrillic А is a homoglyph, not folded');
  assert.equal(matchesName('Az Ａｃｍｅｂ csapata', 'Acme'), false, 'a folded letter right after is no boundary');
});

test('GATE-02 shared: an unapproved named client in a new article is refused, nothing is stored, the audit row is failed with the code', async () => {
  const k = await env({ path: 'shared' });
  try {
    const head = (await k.store.head()).oid;
    const r = await toolFutas('cikk_letrehoz', subject, { resource: 'article/uj', notes: k.notes }, k.f.audit, () =>
      letrehozCikket(k.f, { slug: 'uj', title: 'Új cikk', summary: 'Összefoglaló.', body: `Az ${CLIENT} irodáját újítottuk fel.` }),
    );
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.error, 'named_client');
    assert.match(r.message, /nevesített ügyfelek listáján/);
    assert.match(r.message, /törzs/, 'the sentence names the field');
    assert.match(r.nextStep, /publikálója vagy adminja/, 'the way out names the role');
    assert.match(r.nextStep, /studio_add_rule_entry/);
    noEcho(r, CLIENT, 'Éjféli');
    assert.equal((await k.store.head()).oid, head, 'nothing was stored');
    const rows = await k.audit.list({ resource: 'article/uj' });
    const outcome = rows.find((a) => a.outcome !== 'pending');
    assert.equal(outcome?.outcome, 'failed');
    assert.deepEqual(outcome?.codes, ['named_client']);
    noEcho(rows, CLIENT, 'Éjféli');
  } finally {
    k.cleanup();
  }
});

test('GATE-03 shared: an unapproved named client in the tags is refused and nothing is stored', async () => {
  const k = await env({ path: 'shared' });
  try {
    const head = (await k.store.head()).oid;
    const r = await setArticleTags(k.f, { slug: 'proba', tags: ['felújítás', 'Éjféli Bagoly Kft.'] });
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.error, 'named_client');
    assert.match(r.message, /címkék/);
    noEcho(r, CLIENT, 'Éjféli');
    assert.equal((await k.store.head()).oid, head);
  } finally {
    k.cleanup();
  }
});

test('GATE-04 per-tenant: the same name is stored with a warning and an audit code', async () => {
  const k = await env({ path: 'per-tenant' });
  try {
    const r = await toolFutas('cikk_blokk_ir', subject, { resource: 'article/proba', notes: k.notes }, k.f.audit, () =>
      irCikkBlokkot(k.f, { slug: 'proba', blokkId: k.block, szoveg: `Az ${CLIENT} irodáját újítottuk fel.` }),
    );
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    assert.equal(r.warnings?.length, 1);
    assert.equal(r.warnings?.[0]?.code, 'named_client');
    assert.equal(r.warnings?.[0]?.list, 'nevesitett-ugyfelek');
    assert.equal(r.warnings?.[0]?.count, 1);
    noEcho(r.warnings, CLIENT, 'Éjféli');
    const outcome = (await k.audit.list({ resource: 'article/proba' })).find((a) => a.outcome !== 'pending');
    assert.equal(outcome?.outcome, 'ok');
    assert.deepEqual(outcome?.codes, ['named_client_warning']);
  } finally {
    k.cleanup();
  }
});

test('GATE-05 shared: an approved reference passes with no warning', async () => {
  const k = await env({ path: 'shared' });
  try {
    const r = await irCikkBlokkot(k.f, { slug: 'proba', blokkId: k.block, szoveg: `A ${APPROVED} műhelyét bővítettük.` });
    assert.ok(r.ok, JSON.stringify(r));
    if (r.ok) assert.equal(r.warnings, undefined);
  } finally {
    k.cleanup();
  }
});

test('GATE-06 a banned phrase is stored with a warning that names the list, never the phrase', async () => {
  const k = await env({ path: 'shared' });
  try {
    const r = await irCikkBlokkot(k.f, { slug: 'proba', blokkId: k.block, szoveg: `Mi vagyunk a ${PHRASE} műhely a környéken.` });
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    assert.deepEqual(r.warnings?.map((w) => [w.code, w.list, w.field, w.count]), [['banned_phrase', 'tiltott-fordulatok', 'block', 1]]);
    assert.match(r.warnings?.[0]?.message ?? '', /tiltott fordulatok listájáról/);
    noEcho(r.warnings, PHRASE);
    const stored = JSON.parse(new TextDecoder().decode((await k.store.read('articles-draft/proba.json'))!.bytes));
    assert.match(stored.body, new RegExp(PHRASE), 'the text was stored');
    assert.deepEqual(k.notes.codes, ['banned_phrase']);
  } finally {
    k.cleanup();
  }
});

test('GATE-07 unreadable lists: refused on a shared tenant, skipped with an audit code on a per-tenant one', async () => {
  const shared = await env({ path: 'shared', lists: false });
  try {
    const head = (await shared.store.head()).oid;
    const r = await irCikkBlokkot(shared.f, { slug: 'proba', blokkId: shared.block, szoveg: 'Egészen ártalmatlan mondat.' });
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.error, 'rule_lists_unreadable');
      assert.match(r.nextStep, /üzemeltetője/);
    }
    assert.equal((await shared.store.head()).oid, head);
    assert.deepEqual(shared.notes, { codes: ['rule_lists_unreadable'], refused: true });
  } finally {
    shared.cleanup();
  }
  const perTenant = await env({ path: 'per-tenant', lists: false });
  try {
    const r = await irCikkBlokkot(perTenant.f, { slug: 'proba', blokkId: perTenant.block, szoveg: `Az ${CLIENT} is itt volt.` });
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(perTenant.notes, { codes: ['rule_lists_skipped'], refused: false });
  } finally {
    perTenant.cleanup();
  }
  // A malformed document is as unreadable as a missing one.
  const malformed = await env({ path: 'shared' });
  try {
    await malformed.store.commit([{ op: 'put', path: ruleListKey('tiltott-fordulatok'), bytes: enc({ lista: 'tiltott-fordulatok' }) }], {
      message: 'broken',
      expectedVersion: await malformed.store.head(),
    });
    const r = await setArticleTags(malformed.f, { slug: 'proba', tags: ['felújítás'] });
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.error, 'rule_lists_unreadable');
  } finally {
    malformed.cleanup();
  }
});

test('GATE-08 a hidden or control character is refused on every tenant, whether or not the lists can be read', async () => {
  for (const o of [{ path: 'shared' as const }, { path: 'per-tenant' as const, lists: false }]) {
    const k = await env(o);
    try {
      const head = (await k.store.head()).oid;
      const r = await irCikkBlokkot(k.f, { slug: 'proba', blokkId: k.block, szoveg: 'Rejtett​utasítás a szövegben.' });
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.error, 'hidden_character');
      const c = await letrehozCikket(k.f, { slug: 'masik', title: 'Cím‮', summary: 'Ö.', body: 'Szöveg.' });
      assert.equal(c.ok, false);
      if (!c.ok) {
        assert.equal(c.error, 'hidden_character');
        assert.match(c.message, /cím/);
      }
      assert.equal((await k.store.head()).oid, head);
    } finally {
      k.cleanup();
    }
  }
});

test('GATE-09 the hook\'s body checks on a new article: an H1 line, an image URL, a whitespace-only body', async () => {
  const k = await env({ path: 'per-tenant' });
  try {
    const cases: [string, string][] = [
      ['# Főcím\n\nSzöveg.', 'h1_heading'],
      ['Szöveg.\n\n![kép](https://pelda.hu/x.jpg)', 'image_text'],
      ['   \n  ', 'empty_text'],
    ];
    for (const [body, code] of cases) {
      const r = await letrehozCikket(k.f, { slug: 'uj', title: 'Cím', summary: 'Ö.', body });
      assert.equal(r.ok, false, body);
      if (!r.ok) assert.equal(r.error, code);
    }
    assert.equal(await k.store.read('articles/uj.json'), null);
  } finally {
    k.cleanup();
  }
});

/** The image lines a text writer refuses: an outside `<img>`, an own markdown image, a HERO marker, and an outside `<img>` with a caption line under it (a paragraph to the block list, an image on the page). */
const IMAGE_LINES = [
  '<img src="https://example.com/a.png" alt="x">',
  '![x](/api/assets/a.png)',
  '<!-- HERO -->',
  '<!-- FIGURE: 1 -->',
  '<img src="https://example.com/a.png" alt="x">\nFelirat a kép alatt.',
];

test('GATE-09b article creation and the block writer refuse the same image lines, store nothing, and point at add_article_image', async () => {
  const k = await env({ path: 'per-tenant' });
  try {
    const head = (await k.store.head()).oid;
    for (const line of IMAGE_LINES) {
      const made = await letrehozCikket(k.f, { slug: 'kepes', title: 'Cím', summary: 'Ö.', body: `Szöveg.\n\n${line}` });
      assert.equal(made.ok, false, `created: ${line}`);
      if (!made.ok) {
        assert.equal(made.error, 'image_text', line);
        assert.match(made.nextStep ?? '', /add_article_image/u, line);
      }
      const written = await irCikkBlokkot(k.f, { slug: 'proba', blokkId: k.block, szoveg: line });
      assert.equal(written.ok, false, `written: ${line}`);
      if (!written.ok) {
        assert.equal(written.error, 'image_text', line);
        assert.match(written.nextStep ?? '', /add_article_image/u, line);
      }
    }
    assert.equal(await k.store.read('articles/kepes.json'), null);
    assert.equal((await k.store.head()).oid, head);
  } finally {
    k.cleanup();
  }
});

test('GATE-09c an image mentioned inside a sentence is text, and article creation stores it', async () => {
  const k = await env({ path: 'per-tenant' });
  try {
    const body = 'Szöveg egy ![nem kép](x) említéssel.\n\nA <img> címke is csak szó a mondatban.';
    const made = await letrehozCikket(k.f, { slug: 'emlites', title: 'Cím', summary: 'Ö.', body });
    assert.ok(made.ok, JSON.stringify(made));
    assert.deepEqual(made.ok && made.blocks.map((b) => b.type), ['paragraph', 'paragraph']);
  } finally {
    k.cleanup();
  }
});

test('GATE-10 a placeholder alt is refused, given directly and as the stored alt set_block_image falls back to', async () => {
  const name = `${'c'.repeat(64)}.jpg`;
  const k = await env({ path: 'per-tenant' });
  try {
    const assets = { exists: async (n: string) => n === name } as unknown as Parameters<typeof setImageAlt>[0]['assets'];
    const direct = await setImageAlt({ store: k.store, assets, subject, audit: k.f.audit, lang: 'hu', notes: k.notes }, { image: name, alt: 'Kép.' });
    assert.equal(direct.ok, false);
    if (!direct.ok) {
      assert.equal(direct.error, 'kep_alt_ervenytelen');
      assert.match(direct.message, /képernyőolvasóval/);
    }
    assert.equal(await k.store.read(mediaKey(name)), null, 'nothing was stored');

    await k.store.commit([{ op: 'put', path: mediaKey(name), bytes: enc({ alt: 'kép' }) }], { message: 'stored alt', expectedVersion: await k.store.head() });
    const head = (await k.store.head()).oid;
    const placed = await kepElhelyez({ store: k.store, assets, subject, audit: k.f.audit, lang: 'hu', notes: k.notes }, { path: 'rolunk', field: 'kep', imageUrl: `/api/assets/${name}` });
    assert.equal(placed.ok, false);
    if (!placed.ok) {
      assert.equal(placed.error, 'kep_alt_ervenytelen');
      assert.match(placed.message, /tárolt alt szövege/);
      assert.match(placed.nextStep ?? '', /studio_set_image_alt/);
    }
    assert.equal((await k.store.head()).oid, head);
    assert.deepEqual(k.notes, { codes: ['placeholder_alt'], refused: true });
    // A describing alt is not judged a placeholder.
    assert.equal(checkAlt('Kép a felújított konyháról', 'alt'), null);
  } finally {
    k.cleanup();
  }
});

test('GATE-11 social on a shared site: an unapproved named client is a blocking finding; the draft is stored and approval is refused', async () => {
  for (const path of ['shared'] as const) {
    const tar = memoriaTar();
    await seed(tar.store, { path });
    const f: SocialFuggosegek = {
      store: tar.store,
      subject: alany('machine'),
      audit: { backend: createMemoryAuditBackend() },
      siteUrl: 'https://www.pelda.hu',
      nyelvek: ['hu'],
      szovegEllenor: () => [],
      demo: false,
      selfHosted: false,
      lang: 'hu',
      most: () => new Date('2026-11-07T10:00:00Z'),
    };
    const v = await csendben(() => letrehozSocialPoszt(f, { platform: 'facebook', nyelv: 'hu', szoveg: `Kész az ${CLIENT} új irodája.`, hashtagek: [] }));
    assert.ok(v.ok, JSON.stringify(v));
    if (!v.ok) continue;
    assert.equal(tar.json(v.poszt.id).allapot, 'draft', 'the draft is stored');
    const finding = v.blokkolo.find((b) => b.code === 'named_client');
    assert.ok(finding, `${path}: no blocking named_client finding`);
    assert.match(finding.message, /poszt szövege/);
    noEcho(v.findings, CLIENT, 'Éjféli');
    // Approval re-reads the lists in its own call and refuses.
    const g: SocialFuggosegek = { ...f, subject: alany('human') };
    const plan = await csendben(() => jovahagySocialPoszt(g, { id: v.poszt.id }, 'https://pelda-studio.example'));
    assert.ok(plan.ok && plan.fazis === 'terv', JSON.stringify(plan));
    if (!plan.ok || plan.fazis !== 'terv') continue;
    assert.equal(plan.jovahagyhato, false);
    const r = await csendben(() => jovahagySocialPoszt(g, { id: v.poszt.id, tervAzonosito: plan.tervAzonosito }, 'https://pelda-studio.example'));
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.error, 'named_client');
      // The refusal carries the post itself as `terv` (to show the person unchanged); the sentences never name the client.
      noEcho([r.message, r.nextStep], CLIENT, 'Éjféli');
    }
    assert.equal(tar.json(v.poszt.id).allapot, 'draft');
  }
});

test('GATE-12 social on a shared site with unreadable lists: a blocking finding, the draft still stored', async () => {
  const tar = memoriaTar();
  await seed(tar.store, { path: 'shared', lists: false });
  const f: SocialFuggosegek = {
    store: tar.store,
    subject: alany('machine'),
    audit: { backend: createMemoryAuditBackend() },
    siteUrl: 'https://www.pelda.hu',
    nyelvek: ['hu'],
    szovegEllenor: () => [],
    demo: false,
    selfHosted: false,
    lang: 'hu',
    most: () => new Date('2026-11-07T10:00:00Z'),
  };
  const v = await csendben(() => letrehozSocialPoszt(f, { platform: 'facebook', nyelv: 'hu', szoveg: 'Kész az új iroda.', hashtagek: [] }));
  assert.ok(v.ok, JSON.stringify(v));
  if (v.ok) assert.deepEqual(v.blokkolo.map((b) => b.code), ['rule_lists_unreadable']);
});

test('GATE-13 the pure gate: hard checks before warnings, a shared refusal carries no warnings, no entry in any message', () => {
  const lists = { nevesitettUgyfelek: [CLIENT], jovahagyottReferenciak: [], tiltottFordulatok: [PHRASE] };
  const shared: GateLists = { path: 'shared', lists };
  const r = checkArticleTexts(shared, [{ field: 'title', text: `${PHRASE} és ${CLIENT}` }], 'en');
  assert.equal(r.refusal?.error, 'named_client');
  assert.equal(r.warnings.length, 0);
  assert.match(r.refusal?.message ?? '', /approved-references list/);
  noEcho(r, CLIENT, PHRASE);
  const perTenant = checkArticleTexts({ path: 'per-tenant', lists }, [{ field: 'title', text: `${PHRASE} és ${CLIENT}` }], 'en');
  assert.equal(perTenant.refusal, null);
  assert.deepEqual(perTenant.warnings.map((w) => w.code), ['named_client', 'banned_phrase']);
  assert.deepEqual(perTenant.auditCodes, ['named_client_warning', 'banned_phrase']);
  noEcho(perTenant, CLIENT, PHRASE);
  // An empty approved list questions every watched name; an empty watched list checks nothing.
  assert.equal(checkArticleTexts({ path: 'shared', lists: { ...lists, nevesitettUgyfelek: [] } }, [{ field: 'body', text: CLIENT }]).refusal, null);
});

const socialDeps = (store: ContentStore): SocialFuggosegek => ({
  store,
  subject: alany('machine'),
  audit: { backend: createMemoryAuditBackend() },
  siteUrl: 'https://www.pelda.hu',
  nyelvek: ['hu'],
  szovegEllenor: () => [],
  demo: false,
  selfHosted: false,
  lang: 'hu',
  most: () => new Date('2026-11-07T10:00:00Z'),
});

test('GATE-14 the gate reads a malformed or unreadable marker as shared; only a missing marker or one with no path as per-tenant', async () => {
  const cases: { name: string; marker?: Uint8Array; throws?: boolean; gate: 'shared' | 'per-tenant'; kitWarns: boolean }[] = [
    { name: 'missing', gate: 'per-tenant', kitWarns: false },
    { name: 'no path field', marker: enc({ verzio: '0.1.0' }), gate: 'per-tenant', kitWarns: false },
    { name: 'per-tenant', marker: enc({ verzio: '0.1.0', path: 'per-tenant' }), gate: 'per-tenant', kitWarns: false },
    { name: 'shared', marker: enc({ verzio: '0.1.0', path: 'shared' }), gate: 'shared', kitWarns: false },
    { name: 'not JSON', marker: new TextEncoder().encode('{"path": '), gate: 'shared', kitWarns: true },
    { name: 'not UTF-8', marker: new Uint8Array([0xff, 0xfe, 0x7b]), gate: 'shared', kitWarns: true },
    { name: 'an array', marker: enc(['shared']), gate: 'shared', kitWarns: true },
    { name: 'an unknown path', marker: enc({ verzio: '0.1.0', path: 'kozos' }), gate: 'shared', kitWarns: true },
    { name: 'unreadable', throws: true, gate: 'shared', kitWarns: true },
  ];
  for (const c of cases) {
    const tar = memoriaTar();
    await seed(tar.store, c.marker ? { marker: c.marker } : {});
    const store: Pick<ContentStore, 'read'> = c.throws
      ? { read: async (p: string) => (p === PLUGIN_VERZIO_UT ? Promise.reject(new Error('EIO')) : tar.store.read(p)) }
      : tar.store;
    assert.equal((await readGateLists(store, false)).path, c.gate, `${c.name}: the gate's path`);
    // The kit's own answer is unchanged (task 3.3): a broken marker is a warning plus per-tenant.
    const kit = await readTenantKit(store, false);
    assert.equal(kit.path, c.gate === 'shared' && !c.kitWarns ? 'shared' : 'per-tenant', `${c.name}: the kit's path`);
    assert.equal(kit.warnings.some((w) => w.code === 'plugin_marker_malformed'), c.kitWarns, `${c.name}: the kit's warning`);
  }
});

test('GATE-15 a malformed marker fails closed end to end: a named client is refused and nothing is stored', async () => {
  const k = await env({ marker: new TextEncoder().encode('nem json') });
  try {
    const head = (await k.store.head()).oid;
    const r = await irCikkBlokkot(k.f, { slug: 'proba', blokkId: k.block, szoveg: `Az ${CLIENT} irodáját újítottuk fel.` });
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.error, 'named_client');
    assert.equal((await k.store.head()).oid, head);
    noEcho(r, CLIENT, 'Éjféli');
  } finally {
    k.cleanup();
  }
});

test('GATE-16 the article slug is gated like the title; the refusal names the field, never the value', async () => {
  const entries = { 'nevesitett-ugyfelek': ['Acme Kft', 'Zord'], 'jovahagyott-referenciak': [], 'tiltott-fordulatok': [] } as const;
  const k = await env({ path: 'shared', entries });
  try {
    for (const slug of ['acme-kft-esettanulmany', 'zord-felujitas']) {
      const head = (await k.store.head()).oid;
      const r = await letrehozCikket(k.f, { slug, title: 'Felújítás', summary: 'Rövid összefoglaló.', body: 'Egy bekezdés.' });
      assert.equal(r.ok, false, slug);
      if (!r.ok) {
        assert.equal(r.error, 'named_client');
        assert.match(r.message, /Érintett mező: webcím\./);
        noEcho([r.message, r.nextStep], slug, 'acme', 'Acme', 'Zord', 'zord');
      }
      assert.equal((await k.store.head()).oid, head, `${slug}: nothing stored`);
    }
    // A word that only contains a watched name is not a match.
    const ok = await letrehozCikket(k.f, { slug: 'zordon-tel', title: 'Tél', summary: 'Rövid összefoglaló.', body: 'Egy bekezdés.' });
    assert.ok(ok.ok, JSON.stringify(ok));
  } finally {
    k.cleanup();
  }
  const perTenant = await env({ path: 'per-tenant', entries });
  try {
    const r = await letrehozCikket(perTenant.f, { slug: 'zord-felujitas', title: 'Felújítás', summary: 'Rövid összefoglaló.', body: 'Egy bekezdés.' });
    assert.ok(r.ok, JSON.stringify(r));
    if (r.ok) assert.deepEqual(r.warnings?.map((w) => [w.code, w.field]), [['named_client', 'slug']]);
  } finally {
    perTenant.cleanup();
  }
});

/** A stored clean post, then an image with an alt naming the client, written straight into the draft. */
async function postWithAlt(path: 'shared' | 'per-tenant', alt: string) {
  const tar = memoriaTar();
  await seed(tar.store, { path });
  const f = socialDeps(tar.store);
  const v = await csendben(() => letrehozSocialPoszt(f, { platform: 'facebook', nyelv: 'hu', szoveg: 'Kész az új iroda.', hashtagek: [] }));
  assert.ok(v.ok, JSON.stringify(v));
  if (!v.ok) throw new Error('unreachable');
  const kep = `${'d'.repeat(64)}.jpg`;
  await tar.kulsoIras(posztKulcs(v.poszt.id), { ...tar.json(v.poszt.id), kep, kepek: [kep], altok: { [kep]: alt } });
  return { f, id: v.poszt.id };
}

test('GATE-17 social: an image alt text naming an unapproved client is an imageAlt finding', async () => {
  const { f, id } = await postWithAlt('shared', `Az ${CLIENT} új irodája`);
  const r = await csendben(() => olvasSocialPoszt(f, id));
  assert.ok(r.ok, JSON.stringify(r));
  if (!r.ok) return;
  const finding = r.blokkolo.find((b) => b.code === 'named_client');
  assert.ok(finding, JSON.stringify(r.findings));
  assert.match(finding.message, /kép alt szövege/);
  noEcho(r.findings, CLIENT, 'Éjféli');
  // An approved reference in the alt text is no finding.
  const clean = await postWithAlt('shared', `A ${APPROVED} új irodája`);
  const c = await csendben(() => olvasSocialPoszt(clean.f, clean.id));
  assert.ok(c.ok && !c.findings.some((x) => x.code === 'named_client'), JSON.stringify(c));
});

test('GATE-18 social on a per-tenant site: a named client is a non-blocking warning, and approval may go ahead', async () => {
  const tar = memoriaTar();
  await seed(tar.store, { path: 'per-tenant' });
  const f = socialDeps(tar.store);
  const v = await csendben(() => letrehozSocialPoszt(f, { platform: 'facebook', nyelv: 'hu', szoveg: `Kész az ${CLIENT} új irodája.`, hashtagek: [] }));
  assert.ok(v.ok, JSON.stringify(v));
  if (!v.ok) return;
  assert.deepEqual(v.blokkolo, [], 'nothing blocks approval');
  const warning = v.findings.find((x) => x.code === 'named_client_warning');
  assert.equal(warning?.severity, 'warn');
  assert.match(warning?.message ?? '', /jóváhagyható/);
  noEcho(v.findings, CLIENT, 'Éjféli');
  const plan = await csendben(() => jovahagySocialPoszt({ ...f, subject: alany('human') }, { id: v.poszt.id }, 'https://pelda-studio.example'));
  assert.ok(plan.ok && plan.fazis === 'terv', JSON.stringify(plan));
  if (plan.ok && plan.fazis === 'terv') assert.equal(plan.jovahagyhato, true);
});

test('GATE-19 studio_set_image_alt checks the capability before the alt gate', async () => {
  const name = `${'e'.repeat(64)}.jpg`;
  const k = await env({ path: 'per-tenant' });
  try {
    const assets = { exists: async (n: string) => n === name } as unknown as Parameters<typeof setImageAlt>[0]['assets'];
    const reader = alany('human', 'olvaso');
    for (const alt of ['Kép.', 'Rejtett\u200bjel']) {
      const r = await setImageAlt({ store: k.store, assets, subject: reader, audit: k.f.audit, lang: 'hu', notes: k.notes }, { image: name, alt });
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.error, 'nincs_jogosultsag', JSON.stringify(r));
    }
    assert.deepEqual(k.notes, { codes: [], refused: false }, 'the alt gate did not run');
    assert.equal(await k.store.read(mediaKey(name)), null);
  } finally {
    k.cleanup();
  }
});

test('GATE-20 the approval comparison collapses whitespace like the match patterns', () => {
  assert.equal(ruleEntryKey('  Hajnali \t Rigó\n Bt.  '), ruleEntryKey('hajnali rigó bt.'));
  const lists = { nevesitettUgyfelek: ['Hajnali Rigó Bt.'], jovahagyottReferenciak: ['Hajnali  Rigó   Bt.'], tiltottFordulatok: [] };
  assert.equal(unapprovedNameCount('A Hajnali Rigó Bt. irodája.', lists), 0, 'the approved spelling with extra spaces exempts the watched name');
  assert.equal(unapprovedNameCount('A Hajnali Rigó Bt. irodája.', { ...lists, jovahagyottReferenciak: [] }), 1);
});

test('GATE-21 the slug match folds accents: a name is caught in its ASCII slug form, and approval folds the same way', () => {
  const lists = { nevesitettUgyfelek: ['Árvíztűrő Kft.'], jovahagyottReferenciak: [] as string[], tiltottFordulatok: [] as string[] };
  const slugText = 'arvizturo-kft-esettanulmany'.replace(/-/gu, ' ');
  assert.equal(unapprovedNameCount(slugText, lists), 0, 'unfolded, the ASCII slug does not match the accented name (the gap)');
  assert.equal(unapprovedNameCount(slugText, lists, { slugFold: true }), 1, 'folded, it does');
  assert.equal(unapprovedNameCount(slugText, { ...lists, jovahagyottReferenciak: ['árvíztűrő  kft'] }, { slugFold: true }), 0, 'an accented approved spelling exempts it');
  // The other direction: an ASCII list entry still matches the slug, and a body keeps its accents.
  assert.equal(unapprovedNameCount(slugText, { ...lists, nevesitettUgyfelek: ['Arvizturo Kft'] }, { slugFold: true }), 1);
  assert.equal(unapprovedNameCount('Az Arvizturo Kft. irodája.', lists), 0, 'a body is not folded');
  assert.equal(unapprovedNameCount('Az Árvíztűrő Kft. irodája.', lists), 1);
});

test('GATE-22 shared: an alt naming an unapproved client is refused by both image tools, the name never echoed, nothing stored', async () => {
  const name = `${'f'.repeat(64)}.jpg`;
  const k = await env({ path: 'shared' });
  try {
    const assets = { exists: async (n: string) => n === name } as unknown as Parameters<typeof setImageAlt>[0]['assets'];
    const alt = `Az ${CLIENT} irodája`;
    const direct = await setImageAlt({ store: k.store, assets, subject, audit: k.f.audit, lang: 'hu', selfHosted: false, notes: k.notes }, { image: name, alt });
    assert.equal(direct.ok, false);
    if (!direct.ok) assert.equal(direct.error, 'named_client');
    noEcho(direct, CLIENT, 'Éjféli');
    assert.equal(await k.store.read(mediaKey(name)), null, 'nothing was stored');
    assert.deepEqual(k.notes, { codes: ['named_client'], refused: true });

    k.notes.codes.length = 0;
    k.notes.refused = false;
    await k.store.commit([{ op: 'put', path: mediaKey(name), bytes: enc({ alt }) }], { message: 'stored alt', expectedVersion: await k.store.head() });
    const head = (await k.store.head()).oid;
    const placed = await kepElhelyez(
      { store: k.store, assets, subject, audit: k.f.audit, lang: 'hu', selfHosted: false, notes: k.notes },
      { path: 'rolunk', field: 'kep', imageUrl: `/api/assets/${name}` },
    );
    assert.equal(placed.ok, false);
    if (!placed.ok) {
      assert.equal(placed.error, 'named_client');
      assert.match(placed.message, /tárolt alt/i);
    }
    noEcho(placed, CLIENT, 'Éjféli');
    assert.equal((await k.store.head()).oid, head);
    assert.deepEqual(k.notes, { codes: ['named_client'], refused: true });

    // An approved reference passes the gate.
    const ok = await setImageAlt({ store: k.store, assets, subject, audit: k.f.audit, lang: 'hu', selfHosted: false, notes: k.notes }, { image: name, alt: `A ${APPROVED} műhelye` });
    assert.ok(ok.ok, JSON.stringify(ok));
  } finally {
    k.cleanup();
  }
});

test('GATE-23 per-tenant: an alt naming an unapproved client is stored with a warning and an audit code', async () => {
  const name = `${'0'.repeat(64)}.jpg`;
  const k = await env({ path: 'per-tenant' });
  try {
    const assets = { exists: async (n: string) => n === name } as unknown as Parameters<typeof setImageAlt>[0]['assets'];
    const r = await setImageAlt({ store: k.store, assets, subject, audit: k.f.audit, lang: 'hu', selfHosted: false, notes: k.notes }, { image: name, alt: `Az ${CLIENT} irodája` });
    assert.ok(r.ok, JSON.stringify(r));
    if (r.ok) {
      assert.equal(r.warnings?.length, 1);
      assert.deepEqual({ ...r.warnings![0], message: '' }, { code: 'named_client', list: 'nevesitett-ugyfelek', field: 'alt', count: 1, message: '' });
    }
    noEcho(r.ok ? r.warnings : r, CLIENT, 'Éjféli');
    assert.notEqual(await k.store.read(mediaKey(name)), null, 'the alt was stored');
    assert.deepEqual(k.notes, { codes: ['named_client_warning'], refused: false });
  } finally {
    k.cleanup();
  }
});
