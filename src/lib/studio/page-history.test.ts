import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import type { ContentHistory, ContentHistoryEntry, ContentStore } from '../content-store/contract.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { locales } from '../../tenant/nyelvek.ts';
import { TEST_STORE_SKIP } from '../../../tests/fixtures/teszt-tar.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import type { MentesFuggosegek } from './lap-mentes.ts';
import { canReadHistory, historyReadRefusal, listPageVersions, pageVersionDiff, restorePageVersion, versionAsDraft, versionAuthors, versionDetails } from './page-history.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { versionActionLabel } from './page-history-view.ts';
import { getPageHistoryAnswer, oidWithKind, restorePageVersionAnswer } from './page-history-mcp.ts';
import type { EditorRole, Subject } from './types.ts';

// `page-version-history` 2.2 / 3.1 / 3.2 — the list, the diff and the restore on a throwaway copy of the fixture store,
// with an in-memory history in place of git (invented data; the git side is `store-git-history.test.ts`).

const UT = 'megoldasok/tartalom-agentekkel';
const PUB = (l: string) => `pages/${UT.replaceAll('/', '__')}.${l}.json`;
const DRAFT = (l: string) => `pages-draft/${UT.replaceAll('/', '__')}.${l}.json`;
const ADMIN: Subject = {
  origin: 'human',
  editor: { id: 'e-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};
const enc = (d: unknown) => new TextEncoder().encode(JSON.stringify(d));

function env() {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-history-'));
  cpSync('tests/fixtures/tar/pages', join(root, 'pages'), { recursive: true });
  for (const l of ['hu', 'en']) cpSync(`tests/fixtures/tar/nav.${l}.json`, join(root, `nav.${l}.json`));
  mkdirSync(join(root, 'pages-draft'));
  const file = createFileStore(root);
  const entries: ContentHistoryEntry[] = [];
  const blobs = new Map<string, Uint8Array>();
  const history: ContentHistory = {
    async versionsOf(keys, first) {
      const hit = entries.filter((e) => e.touched.some((k) => keys.includes(k)));
      return { entries: hit.slice(0, first), more: hit.length > first };
    },
    async readAt(key, oid) {
      return blobs.get(`${oid}:${key}`) ?? null;
    },
    async treeAt() {
      throw new Error('the page history does not read trees');
    },
  };
  const store: ContentStore = { ...file, history };
  const audit = createMemoryAuditBackend();
  const f: MentesFuggosegek = { store, subject: ADMIN, audit: { backend: audit } };
  const read = async (key: string) => {
    const d = await store.read(key);
    return d === null ? null : (JSON.parse(new TextDecoder().decode(d.bytes)) as PageDocument);
  };
  const addVersion = (oid: string, at: string, message: string, docs: Record<string, PageDocument | null>) => {
    const touched = Object.keys(docs);
    for (const [k, d] of Object.entries(docs)) if (d !== null) blobs.set(`${oid}:${k}`, enc(d));
    entries.push({ oid, at, message, touched, present: touched.filter((k) => docs[k] !== null) });
  };
  return { store, file, f, audit, read, addVersion, done: () => rmSync(root, { recursive: true, force: true }) };
}

/** Today's Hungarian page with the first block's text changed: an invented earlier version. */
async function olderHu(e: ReturnType<typeof env>, text: string): Promise<PageDocument> {
  const today = (await e.read(PUB('hu')))!;
  const [first, ...rest] = today.blocks;
  const props = first.props as { def: Record<string, unknown> };
  return { ...today, blocks: [{ ...first, props: { ...props, def: { ...props.def, text } } }, ...rest] } as PageDocument;
}

test('2.2 the list derives the kind, drops a discard, and names today’s document', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    const v1 = await olderHu(e, 'Régi szöveg.');
    e.addVersion('aaaaaaa3', '2026-11-03T10:00:00Z', 'studio: draft ELVETVE', { [DRAFT('hu')]: null });
    e.addVersion('aaaaaaa2', '2026-11-02T10:00:00Z', 'studio: draft KÖZZÉTÉVE', { [PUB('hu')]: v1, [DRAFT('hu')]: null });
    e.addVersion('aaaaaaa1', '2026-11-01T10:00:00Z', 'studio: mentve a draftba', { [DRAFT('hu')]: v1 });
    const r = await listPageVersions(e.store, { path: `/${UT}/` });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.deepEqual(
      r.versions.map((v) => [v.oid, v.kind]),
      [
        ['aaaaaaa2', 'published'],
        ['aaaaaaa1', 'draft'],
      ],
    );
    assert.equal(r.today, 'published');
    assert.equal(getPageHistoryAnswer(r).nextStep !== undefined, true);
  } finally {
    e.done();
  }
});

test('the MCP version list carries each row’s action word, never the raw version line', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    const v1 = await olderHu(e, 'Régi szöveg.');
    const lines = [
      'studio: /x (hu) mentve a draftba',
      'studio: draft KÖZZÉTÉVE — x (hu)',
      'studio: /x (hu) korábbi változat abc1234 a draftba',
      'valami egész más sor',
    ];
    e.addVersion('ccccccc1', '2026-11-01T10:00:00Z', lines[0], { [DRAFT('hu')]: v1 });
    e.addVersion('ccccccc2', '2026-11-02T10:00:00Z', lines[1], { [PUB('hu')]: v1, [DRAFT('hu')]: null });
    e.addVersion('ccccccc3', '2026-11-03T10:00:00Z', lines[2], { [DRAFT('hu')]: v1 });
    e.addVersion('ccccccc4', '2026-11-04T10:00:00Z', lines[3], { [DRAFT('hu')]: v1 });
    const r = await listPageVersions(e.store, { path: `/${UT}/` });
    assert.ok(r.ok);
    if (!r.ok) return;
    const answer = getPageHistoryAnswer(r) as { versions: Array<Record<string, unknown>> };
    const byOid = new Map(answer.versions.map((row) => [row.oid as string, row]));
    const expected = (line: string) => resolveCopy('studio.pageHistory.' + versionActionLabel(line), {}, 'hu');
    lines.forEach((line, i) => assert.equal(byOid.get(`ccccccc${i + 1}`)?.action, expected(line), line));
    assert.equal(byOid.get('ccccccc4')?.action, 'Módosítás');
    for (const row of answer.versions) assert.ok(!('message' in row));
    const json = JSON.stringify(answer.versions.map(({ oid: _oid, ...rest }) => rest));
    assert.ok(!json.includes('studio:'), json);
    assert.ok(!/[0-9a-f]{7}/.test(json), json);
  } finally {
    e.done();
  }
});

test('2.2 paging and its bounds; an unknown language is refused', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    const v = (await e.read(PUB('hu')))!;
    for (let i = 9; i >= 1; i--) e.addVersion(`bbbbbbb${i}`, `2026-11-0${i}T10:00:00Z`, `m${i}`, { [PUB('hu')]: v });
    const p2 = await listPageVersions(e.store, { path: UT, limit: 4, page: 2 });
    assert.ok(p2.ok);
    if (p2.ok) {
      assert.deepEqual(p2.versions.map((x) => x.oid), ['bbbbbbb5', 'bbbbbbb4', 'bbbbbbb3', 'bbbbbbb2']);
      assert.equal(p2.more, true);
    }
    const p3 = await listPageVersions(e.store, { path: UT, limit: 4, page: 3 });
    assert.ok(p3.ok && p3.more === false && p3.versions.length === 1);
    const tooFar = await listPageVersions(e.store, { path: UT, limit: 30, page: 4 });
    assert.equal(!tooFar.ok && tooFar.error, 'bad_request');
    const lang = await listPageVersions(e.store, { path: UT, locale: 'xx' });
    assert.equal(!lang.ok && lang.error, 'ismeretlen_nyelv');
  } finally {
    e.done();
  }
});

test('2.2 a store without history answers nincs_elozmeny_tar, with the way out, and invents nothing', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    const r = await listPageVersions(e.file, { path: UT });
    assert.equal(r.ok, false);
    if (r.ok) return;
    assert.equal(r.error, 'nincs_elozmeny_tar');
    assert.match(r.message, /Git/);
  } finally {
    e.done();
  }
});

test('2.2 the diff puts today first: a field the version has differently, and a block only the version has', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    const today = (await e.read(PUB('hu')))!;
    const old = await olderHu(e, 'Régi szöveg.');
    const withoutCta = { ...today, blocks: today.blocks.filter((b) => b.id !== 'cta') } as PageDocument;
    await e.store.commit([{ op: 'put', path: PUB('hu'), bytes: enc(withoutCta) }], { message: 'mai' });
    e.addVersion('ccccccc1', '2026-11-01T10:00:00Z', 'm', { [PUB('hu')]: old });
    const r = await pageVersionDiff(e.store, { path: UT, oid: 'ccccccc1', kind: 'published' });
    assert.ok(r.ok);
    if (!r.ok) return;
    const field = r.changes.find((c) => c.kind === 'mezo' && c.block === 'definition');
    assert.equal(field?.version, 'Régi szöveg.');
    assert.ok(r.changes.some((c) => c.kind === 'blokk-uj' && c.block === 'cta'), 'the version has the cta block today lacks');
    const missing = await pageVersionDiff(e.store, { path: UT, oid: 'ccccccc1', kind: 'draft' });
    assert.equal(!missing.ok && missing.error, 'not_found');
    assert.equal(oidWithKind({ oid: 'ccccccc1' }), false);
  } finally {
    e.done();
  }
});

test('3.1/3.2 a restore writes the DRAFT through the save: live page unchanged, today’s visibility kept, own audit word', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    const liveBefore = await e.read(PUB('hu'));
    const old = { ...(await olderHu(e, 'Régi szöveg.')), publishAt: null, createdBy: 'regi-szerzo' } as PageDocument;
    e.addVersion('ddddddd1', '2026-11-01T10:00:00Z', 'm', { [PUB('hu')]: old });
    const r = await restorePageVersion(e.f, { path: UT, oid: 'ddddddd1', kind: 'published' });
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    assert.equal(r.replacedDraft, false);
    const draft = (await e.read(DRAFT('hu')))!;
    assert.equal((draft.blocks[0].props as { def: { text: string } }).def.text, 'Régi szöveg.');
    assert.equal(draft.publishAt, liveBefore!.publishAt, 'the version’s hidden state does not come back');
    assert.equal(draft.createdBy, liveBefore!.createdBy);
    assert.deepEqual(await e.read(PUB('hu')), liveBefore, 'the live page is untouched');
    assert.ok(e.audit.entries.some((a) => a.action === 'lap.valtozat'));
    assert.ok(!e.audit.entries.some((a) => a.action === 'lap.visszaallitas'));
    const answer = restorePageVersionAnswer(r);
    assert.equal(answer.savedTo, 'draft');
    assert.equal(answer.live, false);

    // Again, now over an existing draft: the answer says the draft was replaced.
    const again = await restorePageVersion(e.f, { path: UT, oid: 'ddddddd1', kind: 'published' });
    assert.ok(again.ok && again.replacedDraft === true);
    if (again.ok) assert.match(again.message, /piszkozat/);
  } finally {
    e.done();
  }
});

test('3.2 a version with a block type the site no longer has is refused by name, and nothing is written', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    const today = (await e.read(PUB('hu')))!;
    const old = { ...today, blocks: [...today.blocks, { id: 'regi', type: 'megszunt-blokk', props: {} }] } as unknown as PageDocument;
    e.addVersion('eeeeeee1', '2026-11-01T10:00:00Z', 'm', { [PUB('hu')]: old });
    const r = await restorePageVersion(e.f, { path: UT, oid: 'eeeeeee1', kind: 'published' });
    assert.equal(!r.ok && r.error, 'regi_valtozat_ervenytelen');
    assert.equal(await e.read(DRAFT('hu')), null);
  } finally {
    e.done();
  }
});

// The second language is the tenant's own (`src/tenant/nyelvek.ts`). On a Hungarian-only tenant `en` is
// `ismeretlen_nyelv`, so there is no structure lock to measure (hosted-tenants 1.6, as `lifecycle.test.ts` KETNYELVU).
const TWO_LANGUAGE_SKIP: false | string =
  TEST_STORE_SKIP || ((locales as readonly string[]).includes('en') ? false : 'Hungarian-only tenant: no second language (hosted-tenants 1.6)');

test('3.2 another language with an older structure is refused with szerkezet_zarolva', { skip: TWO_LANGUAGE_SKIP }, async () => {
  const e = env();
  try {
    const en = (await e.read(PUB('en')))!;
    const older = { ...en, blocks: en.blocks.filter((b) => b.id !== 'cta') } as PageDocument;
    e.addVersion('fffffff1', '2026-11-01T10:00:00Z', 'm', { [PUB('en')]: older });
    const r = await restorePageVersion(e.f, { path: UT, locale: 'en', oid: 'fffffff1', kind: 'published' });
    assert.equal(!r.ok && r.error, 'szerkezet_zarolva');
    assert.equal(await e.read(DRAFT('en')), null);
  } finally {
    e.done();
  }
});

// ── studio-ui-gaps-minors 4.3: the restore notice names the version by its time ─────────────────────────────────────

/** A 7-to-40 character hex word: what a commit hash looks like in a sentence. */
const HASH = /\b[0-9a-f]{7,40}\b/;

test('4.3 the restore notice names the version by its full Budapest date and time, never by a hash', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    // A version from another day than the restore; a winter date, so Budapest is UTC+1.
    e.addVersion('abcdef12', '2026-12-19T19:12:00Z', 'studio: draft KÖZZÉTÉVE — x (hu)', { [PUB('hu')]: await olderHu(e, 'Tegnapi szöveg.') });
    const r = await restorePageVersion(e.f, { path: UT, oid: 'abcdef12', kind: 'published' });
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    assert.match(r.message, /^A 2026\. 12\. 19\. 20:12 időpontú változat lett a lap piszkozata\./);
    assert.doesNotMatch(r.message, HASH);
    assert.ok(!r.message.includes('abcdef1'));
    // The MCP answer carries the same sentence.
    assert.equal(restorePageVersionAnswer(r).message, r.message);

    // The clock-change nights: the notice shows the Budapest wall time of the instant, on both sides of each change.
    const nights = [
      ['a0000001', '2026-03-29T00:30:00Z', '2026. 03. 29. 01:30'],
      ['a0000002', '2026-03-29T01:30:00Z', '2026. 03. 29. 03:30'],
      ['a0000003', '2026-10-25T00:30:00Z', '2026. 10. 25. 02:30'],
      ['a0000004', '2026-10-25T01:30:00Z', '2026. 10. 25. 02:30'],
    ] as const;
    for (const [oid, at, shown] of nights) {
      e.addVersion(oid, at, 'm', { [PUB('hu')]: await olderHu(e, `Szöveg ${oid}.`) });
      const night = await restorePageVersion(e.f, { path: UT, oid, kind: 'published' });
      assert.ok(night.ok, JSON.stringify(night));
      if (!night.ok) return;
      assert.ok(night.message.includes(shown), `${at}: ${night.message}`);
      assert.doesNotMatch(night.message, HASH);
    }

    // The English notice names the same time.
    e.addVersion('b0000001', '2026-12-19T19:12:00Z', 'm', { [PUB('hu')]: await olderHu(e, 'English notice.') });
    const en = await restorePageVersion({ ...e.f, lang: 'en' }, { path: UT, oid: 'b0000001', kind: 'published' });
    assert.ok(en.ok && en.message.startsWith('The version of 2026. 12. 19. 20:12 is now the page\'s draft.'), JSON.stringify(en));
  } finally {
    e.done();
  }
});

test('4.3 a version outside the history window, or an unreadable listing, is „the chosen version”: no time, no hash, no failure', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    e.addVersion('c0000001', '2026-12-19T19:12:00Z', 'm', { [PUB('hu')]: await olderHu(e, 'Ablakon kívüli szöveg.') });
    const history = e.store.history!;
    const listings: Record<string, typeof history.versionsOf> = {
      outside: async () => ({ entries: [], more: true }),
      unreadable: async () => {
        throw new Error('the listing is down');
      },
    };
    for (const [name, versionsOf] of Object.entries(listings)) {
      const f = { ...e.f, store: { ...e.store, history: { ...history, versionsOf } } };
      const r = await restorePageVersion(f, { path: UT, oid: 'c0000001', kind: 'published' });
      assert.ok(r.ok, `${name}: ${JSON.stringify(r)}`);
      if (!r.ok) return;
      assert.match(r.message, /^A kiválasztott változat lett a lap piszkozata\./, name);
      assert.doesNotMatch(r.message, HASH, name);
      assert.doesNotMatch(r.message, /\d{4}\. \d{2}\./, name);
    }
  } finally {
    e.done();
  }
});

test('3.2 on a Hungarian-only tenant a restore in another language is refused with ismeretlen_nyelv, and nothing is written', {
  skip: TEST_STORE_SKIP || ((locales as readonly string[]).includes('en') ? 'the tenant has a second language: the structure lock is measured above' : false),
}, async () => {
  const e = env();
  try {
    const hu = (await e.read(PUB('hu')))!;
    e.addVersion('fffffff2', '2026-11-01T10:00:00Z', 'm', { [PUB('en')]: hu });
    const r = await restorePageVersion(e.f, { path: UT, locale: 'en', oid: 'fffffff2', kind: 'published' });
    assert.equal(!r.ok && r.error, 'ismeretlen_nyelv');
    assert.equal(await e.read(DRAFT('en')), null);
  } finally {
    e.done();
  }
});

test('3.2 versionAsDraft keeps today’s path, visibility, menu exception and author', () => {
  const today = { path: 'a', template: 'l2-x', allow: [], blocks: [], publishAt: '2026-12-01T08:00:00Z', menuKivetel: { rejtett: true }, createdBy: 'ma' } as unknown as PageDocument;
  const version = { path: 'regi', template: 'l2-y', allow: ['b'], blocks: [], publishAt: null, createdBy: 'regi', updatedBy: 'regi' } as unknown as PageDocument;
  const d = versionAsDraft(version, today);
  assert.equal(d.path, 'a');
  assert.equal(d.template, 'l2-y');
  assert.equal(d.publishAt, '2026-12-01T08:00:00Z');
  assert.deepEqual(d.menuKivetel, { rejtett: true });
  assert.equal(d.createdBy, 'ma');
  assert.equal(d.updatedBy, undefined);
});

const subjectOf = (role: EditorRole): Subject => ({
  origin: 'human',
  editor: { ...ADMIN.editor, id: `e-${role}`, role },
});

test('studio-ui-gaps D3 versionAuthors: the last editor of each listed version, legacy for a missing trace, and the list is unchanged', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    const today = (await e.read(PUB('hu')))!;
    const byAnna = { ...today, updatedBy: 'e-anna' } as PageDocument;
    const noTrace = { ...today } as PageDocument;
    delete (noTrace as { updatedBy?: string }).updatedBy;
    e.addVersion('ddddddd2', '2026-11-02T10:00:00Z', 'studio: draft KÖZZÉTÉVE', { [PUB('hu')]: byAnna, [DRAFT('hu')]: null });
    e.addVersion('ddddddd1', '2026-11-01T10:00:00Z', 'studio: mentve a draftba', { [DRAFT('hu')]: noTrace });
    const before = await listPageVersions(e.store, { path: UT });
    assert.ok(before.ok);
    if (!before.ok) return;
    const authors = await versionAuthors(e.store, { path: UT, locale: 'hu' }, before.versions);
    assert.deepEqual(authors, [{ kind: 'known', editorId: 'e-anna' }, { kind: 'legacy' }]);
    // the list function is untouched: asking for the authors does not change what it answers
    assert.deepEqual(await listPageVersions(e.store, { path: UT }), before);
  } finally {
    e.done();
  }
});

test('SM-4 versionDetails: a published version says whether the visitor sees it; a draft, and a failed read, say nothing', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    const today = (await e.read(PUB('hu')))!;
    const now = new Date('2026-12-20T12:00:00Z');
    const live = { ...today, updatedBy: 'e-anna' } as PageDocument;
    delete (live as { publishAt?: unknown }).publishAt;
    const hidden = { ...today, publishAt: null, updatedBy: 'e-anna' } as PageDocument;
    const scheduled = { ...today, publishAt: '2027-01-05T08:00:00.000Z' } as PageDocument;
    const pastSchedule = { ...today, publishAt: '2026-12-01T08:00:00.000Z' } as PageDocument;
    e.addVersion('fffffff5', '2026-12-05T10:00:00Z', 'studio: draft KÖZZÉTÉVE', { [PUB('hu')]: live, [DRAFT('hu')]: null });
    e.addVersion('fffffff4', '2026-12-04T10:00:00Z', 'studio: lap IDŐZÍTVE', { [PUB('hu')]: scheduled, [DRAFT('hu')]: null });
    e.addVersion('fffffff3', '2026-12-03T10:00:00Z', 'studio: lap IDŐZÍTVE', { [PUB('hu')]: pastSchedule, [DRAFT('hu')]: null });
    e.addVersion('fffffff2', '2026-12-02T10:00:00Z', 'studio: új lap a (b klónja, hu)', { [PUB('hu')]: hidden, [DRAFT('hu')]: null });
    // a draft over a hidden published document: the row is the draft's, and a draft has no visibility
    e.addVersion('fffffff1', '2026-12-01T10:00:00Z', 'studio: mentve a draftba', { [DRAFT('hu')]: hidden });
    const listed = await listPageVersions(e.store, { path: UT });
    assert.ok(listed.ok);
    if (!listed.ok) return;
    assert.deepEqual(listed.versions.map((v) => v.kind), ['published', 'published', 'published', 'published', 'draft']);
    const details = await versionDetails(e.store, { path: UT, locale: 'hu' }, listed.versions, now);
    assert.deepEqual(details.map((d) => d.visibility), ['live', 'scheduled', 'live', 'hidden', null]);
    // the same read still names the last editor, and `versionAuthors` is that column of it
    assert.deepEqual(details[0]!.author, { kind: 'known', editorId: 'e-anna' });
    assert.deepEqual(await versionAuthors(e.store, { path: UT, locale: 'hu' }, listed.versions), details.map((d) => d.author));
    // a store without history: no visibility is claimed
    assert.deepEqual((await versionDetails(e.file, { path: UT }, listed.versions, now)).map((d) => d.visibility), [null, null, null, null, null]);
  } finally {
    e.done();
  }
});

test('studio-ui-gaps D3 versionAuthors: a failing read gives legacy for that row and never throws', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    const today = (await e.read(PUB('hu')))!;
    e.addVersion('eeeeeee2', '2026-11-02T10:00:00Z', 'm', { [PUB('hu')]: { ...today, updatedBy: 'e-anna' } as PageDocument });
    e.addVersion('eeeeeee1', '2026-11-01T10:00:00Z', 'm', { [PUB('hu')]: { ...today, updatedBy: 'e-bela' } as PageDocument });
    const listed = await listPageVersions(e.store, { path: UT });
    assert.ok(listed.ok);
    if (!listed.ok) return;
    const failing: ContentStore = {
      ...e.store,
      history: {
        ...e.store.history!,
        async readAt(key, oid) {
          if (oid === 'eeeeeee2') throw new Error('network down');
          return e.store.history!.readAt(key, oid);
        },
      },
    };
    const authors = await versionAuthors(failing, { path: UT, locale: 'hu' }, listed.versions);
    assert.deepEqual(authors, [{ kind: 'legacy' }, { kind: 'known', editorId: 'e-bela' }]);
    // a store without history, and an unparsable document, are legacy rows too
    assert.deepEqual(await versionAuthors(e.file, { path: UT }, listed.versions), [{ kind: 'legacy' }, { kind: 'legacy' }]);
  } finally {
    e.done();
  }
});

test('studio-ui-gaps D1 canReadHistory follows content.read', () => {
  assert.equal(canReadHistory(subjectOf('admin')), true);
  assert.equal(canReadHistory(subjectOf('publikalo')), true);
  assert.equal(canReadHistory(subjectOf('olvaso')), true);
  // a subject without content.read: an editor who is not active (an unaccepted invitation, a revoked one) holds nothing
  const revoked: Subject = { origin: 'human', editor: { ...ADMIN.editor, status: 'revoked' } };
  assert.equal(canReadHistory(revoked), false);
  const unknownRole = { origin: 'human', editor: { ...ADMIN.editor, role: 'nincs' as unknown as EditorRole } } as Subject;
  assert.equal(canReadHistory(unknownRole), false);
});

test('studio-ui-gaps-minors 3.3 historyReadRefusal: a subject without content.read is refused with its own sentence per kind, one with it gets null', () => {
  const revoked: Subject = { origin: 'human', editor: { ...ADMIN.editor, status: 'revoked' } };
  const history = historyReadRefusal(revoked, 'hu', 'history');
  const snapshot = historyReadRefusal(revoked, 'hu', 'snapshot');
  assert.ok(history !== null && snapshot !== null);
  for (const r of [history, snapshot]) {
    assert.equal(r.ok, false);
    assert.equal(r.error, 'nincs_jogosultsag');
    assert.ok(r.message.length > 0);
  }
  // each kind keeps its own sentence
  assert.notEqual(history.message, snapshot.message);
  assert.match(history.message, /változatait/);
  assert.match(snapshot.message, /content\.read/);
  // the sentence follows the language
  const en = historyReadRefusal(revoked, 'en', 'history');
  assert.ok(en !== null && en.message.length > 0 && en.message !== history.message);
  // with the right: no refusal, for either kind
  for (const role of ['admin', 'publikalo', 'olvaso'] as const) {
    assert.equal(historyReadRefusal(subjectOf(role), 'hu', 'history'), null);
    assert.equal(historyReadRefusal(subjectOf(role), 'hu', 'snapshot'), null);
  }
});

// ── studio-pane-leftovers 3.2: a version refusal names the version by its time, never by a hash ──────────────────────

test('3.2 a version with a block the site no longer has: the restore refusal carries the Budapest time, no hash', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    const today = (await e.read(PUB('hu')))!;
    const old = { ...today, blocks: [...today.blocks, { id: 'regi', type: 'megszunt-blokk', props: {} }] } as unknown as PageDocument;
    e.addVersion('eeeeeee3', '2026-12-19T19:12:00Z', 'm', { [PUB('hu')]: old });
    const r = await restorePageVersion(e.f, { path: UT, oid: 'eeeeeee3', kind: 'published' });
    assert.ok(!r.ok);
    if (r.ok) return;
    assert.equal(r.error, 'regi_valtozat_ervenytelen');
    assert.match(r.message, /^A 2026\. 12\. 19\. 20:12 időpontú változat a mai oldalon már nem állítható vissza/);
    assert.doesNotMatch(r.message, HASH);
    assert.ok(!r.message.includes('eeeeeee'));
    assert.ok(!r.message.includes('{'));
  } finally {
    e.done();
  }
});

test('3.2 a version that cannot be read as a page: the diff refusal carries the time; no time found → „ez a változat”', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    e.addVersion('eeeeeee4', '2026-12-19T19:12:00Z', 'm', { [PUB('hu')]: { nem: 'oldal' } as unknown as PageDocument });
    const r = await pageVersionDiff(e.store, { path: UT, oid: 'eeeeeee4', kind: 'published' });
    assert.ok(!r.ok);
    if (r.ok) return;
    assert.equal(r.error, 'regi_valtozat_ervenytelen');
    assert.match(r.message, /^A 2026\. 12\. 19\. 20:12 időpontú változat/);
    assert.doesNotMatch(r.message, HASH);

    // The listing is down: the same refusal without a time.
    const history = e.store.history!;
    const down = { ...e.store, history: { ...history, versionsOf: async () => { throw new Error('the listing is down'); } } };
    const noTime = await pageVersionDiff(down, { path: UT, oid: 'eeeeeee4', kind: 'published' });
    assert.ok(!noTime.ok);
    if (noTime.ok) return;
    assert.match(noTime.message, /^Ez a változat a mai oldalon már nem állítható vissza/);
    assert.doesNotMatch(noTime.message, HASH);

    // The restore path, with the time unknown (outside the window), says the same.
    const today = (await e.read(PUB('hu')))!;
    const old = { ...today, blocks: [...today.blocks, { id: 'regi', type: 'megszunt-blokk', props: {} }] } as unknown as PageDocument;
    e.addVersion('eeeeeee5', '2026-12-19T19:12:00Z', 'm', { [PUB('hu')]: old });
    const outside = { ...e.f, store: { ...e.store, history: { ...history, versionsOf: async () => ({ entries: [], more: true }) } } };
    const restored = await restorePageVersion(outside, { path: UT, oid: 'eeeeeee5', kind: 'published' });
    assert.ok(!restored.ok);
    if (restored.ok) return;
    assert.match(restored.message, /^Ez a változat a mai oldalon már nem állítható vissza/);
  } finally {
    e.done();
  }
});

test('3.2 an absent draft or published document in a version says „piszkozat” / „publikált”, never the layer word', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    e.addVersion('ccccccc2', '2026-11-01T10:00:00Z', 'm', { [PUB('hu')]: await olderHu(e, 'Régi szöveg.') });
    const draft = await pageVersionDiff(e.store, { path: UT, oid: 'ccccccc2', kind: 'draft' });
    assert.ok(!draft.ok);
    if (draft.ok) return;
    assert.equal(draft.error, 'not_found');
    assert.match(draft.message, /piszkozat/);
    assert.doesNotMatch(draft.message, /\bdraft\b|published/);
    assert.doesNotMatch(draft.message, HASH);

    e.addVersion('ccccccc3', '2026-11-02T10:00:00Z', 'm', { [DRAFT('hu')]: await olderHu(e, 'Piszkozat.') });
    const published = await pageVersionDiff(e.store, { path: UT, oid: 'ccccccc3', kind: 'published' });
    assert.ok(!published.ok);
    if (published.ok) return;
    assert.match(published.message, /publikált/);
    assert.doesNotMatch(published.message, /\bdraft\b|published/);
    assert.doesNotMatch(published.message, HASH);
  } finally {
    e.done();
  }
});

test('3.2 a successful diff makes no history listing (the time is read after a failure only)', { skip: TEST_STORE_SKIP }, async () => {
  const e = env();
  try {
    e.addVersion('ccccccc4', '2026-11-01T10:00:00Z', 'm', { [PUB('hu')]: await olderHu(e, 'Régi szöveg.') });
    const history = e.store.history!;
    let listings = 0;
    const counting = {
      ...e.store,
      history: {
        ...history,
        versionsOf: async (...a: Parameters<typeof history.versionsOf>) => {
          listings += 1;
          return history.versionsOf(...a);
        },
      },
    };
    const r = await pageVersionDiff(counting, { path: UT, oid: 'ccccccc4', kind: 'published' });
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(listings, 0);
  } finally {
    e.done();
  }
});

test('the Restore button hands the save everything, the image store included', () => {
  // A hand-picked subset dropped `assets`, and the image guard then refused the restore of any page with an image.
  const actions = readFileSync('src/app/[locale]/(studio)/studio/actions.ts', 'utf8');
  assert.match(actions, /await restorePageVersion\(f, \{ path, locale, oid, kind \}\)/);
});
