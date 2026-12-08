import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { CommitOptions, ContentDoc, ContentStore, ContentWrite } from '../content-store/contract.ts';
import { ContentStoreConflictError } from '../content-store/contract.ts';
import { documentKey, draftDocumentKey } from '../blocks/document-key.ts';
import { allowForBerlo } from '../blocks/berlo-tipusok.ts';
import { defaultLocale, locales } from '../../tenant/nyelvek.ts';
import type { Locale } from '../../i18n/routing.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { DRAFT_WAITS_KEY, confirm, goLiveState } from '../pages/lifecycle.ts';
import { planArticleShow } from '../cms/article-lifecycle.ts';
import { elesitesEllenorzes, type ElesitesBemenet } from '../oldal/elesites.ts';
import { elesitesBemenet } from '../oldal/elesites-gyujto.ts';
import { resolveGoLive } from '../oldal/golive-copy.ts';
import { DRAFT_WAITING_FINDING, blockersLeft, rereadAfterGoLive } from '../oldal/waiting-drafts.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { destruktivMuvelet, kotegesMuvelet } from './ajto-terv.ts';
import { cikkMuvelet } from './cikk-eletciklus.ts';
import { lathatovaTeszLapot, type MentesFuggosegek } from './lap-mentes.ts';
import { campaignGoLive, saveMenuAndGoLive } from './menu-go-live.ts';
import type { Subject } from './types.ts';

// golive-waits-for-draft, the second review's findings (2026-12-08): behaviour, not source text.

const ALANY: Subject = {
  origin: 'human',
  editor: { id: 'ember-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};
const enc = new TextEncoder();
const dec = new TextDecoder();
const OTHER = (locales as readonly string[]).find((l) => l !== defaultLocale) as Locale | undefined;
const HU = defaultLocale as Locale;
const twoLanguages = { skip: OTHER === undefined ? 'one-language tenant' : false } as const;

const page = (publishAt?: string | null, title = 'T'): string =>
  JSON.stringify({ path: 'proba', template: 'l2-solution', allow: [...allowForBerlo('l2-solution')], blocks: [], ...(publishAt === undefined ? {} : { publishAt }), seo: { title, description: 'D' } });
const article = (publishAt: string | null, title = 'Próba cikk'): string =>
  JSON.stringify({ slug: 'proba-cikk', title, summary: 'Egy mondat.', body: 'Szöveg.\n', publishAt, updatedAt: null });

/** A memory store that keeps the store's conflict rule for the written and the dependent paths. */
function memory(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  const changed = new Map<string, number>();
  let head = 1;
  for (const l of locales as readonly string[]) {
    if (!files.has(`nav.${l}.json`)) files.set(`nav.${l}.json`, JSON.stringify({ entries: [{ href: '/proba', label: 'Próba', order: 1 }] }));
  }
  const write = (writes: readonly ContentWrite[]) => {
    head += 1;
    for (const w of writes) {
      if (w.op === 'delete') files.delete(w.path);
      else files.set(w.path, dec.decode(w.bytes));
      changed.set(w.path, head);
    }
    return { oid: String(head) };
  };
  const store: ContentStore = {
    async read(path) {
      const raw = files.get(path);
      return raw === undefined ? null : ({ bytes: enc.encode(raw), version: { oid: String(head) } } as ContentDoc);
    },
    async list(prefix) {
      return [...files.keys()].filter((p) => p.startsWith(prefix)).sort();
    },
    async head() {
      return { oid: String(head) };
    },
    async commit(writes: readonly ContentWrite[], o: CommitOptions) {
      const guarded = [...writes.map((w) => w.path), ...(o.dependentPaths ?? [])];
      const expected = o.expectedVersion!;
      const contended = guarded.filter((p) => (changed.get(p) ?? 0) > Number(expected.oid));
      if (contended.length > 0) throw new ContentStoreConflictError(contended);
      return write(writes);
    },
  };
  const f: MentesFuggosegek = { store, subject: ALANY, audit: { backend: createMemoryAuditBackend() } };
  const put = (path: string, text: string) => write([{ op: 'put', path, bytes: enc.encode(text) }]);
  return { files, store, f, put };
}

const SENTENCE_HU = resolveCopy(DRAFT_WAITS_KEY, {}, 'hu');

// ── Finding 1: the one-step plan names every language it makes live ─────────────────────────────

test('GOLIVE-DRAFT-07 the one-step plan lists a language that exists only as a draft, and the apply publishes it', twoLanguages, async () => {
  const t = memory({ [documentKey('proba', HU)]: page(null), [draftDocumentKey('proba', OTHER as Locale)]: page(undefined, 'EN') });
  const request = { fajta: 'kozzetetel-elesites' as const, cel: { tipus: 'lap' as const, ut: 'proba' } };
  const planned = await destruktivMuvelet(t.f, request, undefined);
  assert.equal(planned.fazis, 'terv', JSON.stringify(planned));
  if (planned.fazis !== 'terv') return;
  assert.deepEqual([...planned.terv.nyelvek].sort(), [HU, OTHER].sort());
  assert.ok(planned.terv.figyelmeztetes.includes(OTHER as string), planned.terv.figyelmeztetes);
  const applied = await destruktivMuvelet(t.f, request, planned.terv.tervAzonosito);
  assert.equal(applied.fazis, 'alkalmazva', JSON.stringify(applied));
  assert.ok(t.files.has(documentKey('proba', OTHER as Locale)));
});

// ── Finding 2: the person reads the sentence, with no code and no prefix ────────────────────────

test('GOLIVE-DRAFT-08 a refused go-live on the page button and the article button answers with the sentence only', async () => {
  const t = memory({
    [documentKey('proba', HU)]: page(null),
    [draftDocumentKey('proba', HU)]: page(),
    'articles/proba-cikk.json': article(null),
    'articles-draft/proba-cikk.json': article(null, 'Új'),
  });
  for (const answer of [await lathatovaTeszLapot(t.f, { page: 'proba' }), await cikkMuvelet(t.f, { fajta: 'lathatova', slug: 'proba-cikk' })]) {
    assert.ok(!answer.ok, JSON.stringify(answer));
    if (answer.ok) continue;
    assert.equal(answer.uzenet, SENTENCE_HU);
    // the bar's line, as the catalogue composes it
    assert.equal(resolveCopy('studio.actionBar.errorLine', { error: answer.hiba, message: answer.uzenet }, 'hu'), SENTENCE_HU);
  }
});

// ── Findings 2 and 7: the door plan and the batch speak the caller's language ───────────────────

test('GOLIVE-DRAFT-05 the door plans and the batch answer in the caller’s language', async () => {
  const t = memory({
    [documentKey('proba', HU)]: page(null),
    [draftDocumentKey('proba', HU)]: page(),
    'articles/proba-cikk.json': article(null),
    'articles-draft/proba-cikk.json': article(null, 'Új'),
  });
  const en = resolveCopy(DRAFT_WAITS_KEY, {}, 'en');
  assert.notEqual(en, SENTENCE_HU);
  for (const cel of [{ tipus: 'lap' as const, ut: 'proba' }, { tipus: 'cikk' as const, ut: 'proba-cikk' }]) {
    const v = await destruktivMuvelet(t.f, { fajta: 'lathatova', cel }, undefined, 'en');
    assert.equal(v.fazis, 'hiba', JSON.stringify(v));
    if (v.fazis === 'hiba' && !v.valasz.ok) assert.equal(v.valasz.uzenet, en);
  }
  const batch = await kotegesMuvelet(t.f, { fajta: 'lathatova', utak: ['proba'] }, undefined, 'en');
  assert.equal(batch.fazis, 'hiba', JSON.stringify(batch));
  assert.ok(JSON.stringify(batch).includes(JSON.stringify(en).slice(1, -1)), JSON.stringify(batch));
});

// ── Finding 3: the whole-site first go-live ─────────────────────────────────────────────────────

const LINK = { sajatHostok: [], kodLapok: new Map() } as const;
const collect = (store: ContentStore) =>
  elesitesBemenet(store, { renderelt: [], nyelvek: [HU], alapNyelv: HU, link: LINK, renderedFrame: [], ownLine: false });

test('GOLIVE-DRAFT-10 the go-live check names every visible page and article with a waiting draft, and no hidden one', async () => {
  const t = memory({
    [documentKey('latszik', HU)]: page(),
    [draftDocumentKey('latszik', HU)]: page(),
    [documentKey('rejtett', HU)]: page(null),
    [draftDocumentKey('rejtett', HU)]: page(),
    [documentKey('tiszta', HU)]: page(),
    'articles/elo-cikk.json': article('2026-01-01T00:00:00Z'),
    'articles-draft/elo-cikk.json': article(null, 'Új'),
    'articles/rejtett-cikk.json': article(null),
    'articles-draft/rejtett-cikk.json': article(null, 'Új'),
  });
  const input: ElesitesBemenet = await collect(t.store);
  const finding = elesitesEllenorzes(input).blokkolo.find((x) => x.kod === DRAFT_WAITING_FINDING);
  assert.deepEqual(finding?.hol, ['articles/elo-cikk', `latszik (${HU})`]);
});

test('GOLIVE-DRAFT-11 the person clears the finding by saying the site goes live without those drafts, and only those', async () => {
  const t = memory({ [documentKey('latszik', HU)]: page(), [draftDocumentKey('latszik', HU)]: page() });
  const result = resolveGoLive(elesitesEllenorzes(await collect(t.store)), 'hu');
  const finding = result.blokkolo.find((x) => x.kod === DRAFT_WAITING_FINDING);
  assert.ok(finding?.uzenet.includes('Publikálás…'), finding?.uzenet);
  const left = (accepted: readonly string[]) => blockersLeft(result.blokkolo, accepted).map((x) => x.kod);
  assert.ok(left([]).includes(DRAFT_WAITING_FINDING));
  assert.ok(!left([`latszik (${HU})`]).includes(DRAFT_WAITING_FINDING));
  assert.ok(left([`masik (${HU})`]).includes(DRAFT_WAITING_FINDING), 'a draft the person did not see still blocks');
});

// ── Finding 5: the article race ─────────────────────────────────────────────────────────────────

test('GOLIVE-DRAFT-12 a draft written between the article plan’s reads makes the confirm conflict', async () => {
  const t = memory({ 'articles/proba-cikk.json': article(null) });
  let written!: () => void;
  const draftWritten = new Promise<void>((resolve) => {
    written = resolve;
  });
  const racing: ContentStore = {
    ...t.store,
    async read(path) {
      const found = await t.store.read(path);
      if (path === 'articles-draft/proba-cikk.json') {
        t.put(path, article(null, 'Közben írt'));
        written();
      }
      return found;
    },
    // the head answers after the draft write when the two are asked together; asked first, it does not wait
    async head() {
      await Promise.race([draftWritten, new Promise((resolve) => setTimeout(resolve, 50))]);
      return t.store.head();
    },
  };
  const plan = await planArticleShow(racing, 'proba-cikk');
  await assert.rejects(() => confirm(t.store, plan), ContentStoreConflictError);
});

// ── Findings 6 and 7: the Menu tab ──────────────────────────────────────────────────────────────

test('GOLIVE-DRAFT-13 an already live page with a draft needs no go-live and is not refused', async () => {
  const live = memory({ [documentKey('proba', HU)]: page(), [draftDocumentKey('proba', HU)]: page() });
  assert.deepEqual(await goLiveState(live.store, 'proba'), { live: true, refusal: null });
  for (const publishAt of [null, '2999-01-01T00:00:00Z']) {
    const hidden = memory({ [documentKey('proba', HU)]: page(publishAt), [draftDocumentKey('proba', HU)]: page() });
    assert.deepEqual(await goLiveState(hidden.store, 'proba'), { live: false, refusal: SENTENCE_HU });
  }
  const clean = memory({ [documentKey('proba', HU)]: page(null) });
  assert.deepEqual(await goLiveState(clean.store, 'proba'), { live: false, refusal: null });
});

test('GOLIVE-DRAFT-14 a page live in one language and hidden in another is not yet visible', twoLanguages, async () => {
  const t = memory({
    [documentKey('proba', HU)]: page(),
    [documentKey('proba', OTHER as Locale)]: page(null),
    [draftDocumentKey('proba', HU)]: page(),
  });
  assert.deepEqual(await goLiveState(t.store, 'proba'), { live: false, refusal: SENTENCE_HU });
});

function menu(check: { ok: boolean; live?: boolean }) {
  const calls: string[] = [];
  const step = (name: string, answer: object) => async () => {
    calls.push(name);
    return answer as never;
  };
  const deps = {
    draftCheck: step('check', check.ok ? { ok: true, live: check.live, uzenet: '', verzio: '1' } : { ok: false, hiba: 'nem_tamogatott', uzenet: SENTENCE_HU }),
    save: step('save', { ok: true, uzenet: 'mentve', verzio: '2' }),
    recordException: step('exception', { ok: true, uzenet: '', verzio: '2' }),
    goLive: step('golive', { ok: true, uzenet: 'élesítve', verzio: '3' }),
  };
  return { calls, deps };
}

test('GOLIVE-DRAFT-04 the Menu tab writes nothing when a draft waits on a page it would make visible', async () => {
  const saving = menu({ ok: false });
  assert.deepEqual(await saveMenuAndGoLive(saving.deps, true), { step: 'refused', message: SENTENCE_HU });
  assert.deepEqual(saving.calls, ['check']);
  const campaign = menu({ ok: false });
  assert.deepEqual(await campaignGoLive(campaign.deps), { step: 'refused', message: SENTENCE_HU });
  assert.deepEqual(campaign.calls, ['check']);
});

test('GOLIVE-DRAFT-15 the Menu tab saves and puts a hidden page live; a live page is only saved', async () => {
  const hidden = menu({ ok: true, live: false });
  assert.deepEqual(await saveMenuAndGoLive(hidden.deps, true), { step: 'live', message: 'élesítve' });
  assert.deepEqual(hidden.calls, ['check', 'save', 'golive']);
  const live = menu({ ok: true, live: true });
  assert.deepEqual(await saveMenuAndGoLive(live.deps, true), { step: 'saved', message: 'mentve' });
  assert.deepEqual(live.calls, ['check', 'save']);
  const notInMenu = menu({ ok: true });
  assert.deepEqual(await saveMenuAndGoLive(notInMenu.deps, false), { step: 'saved', message: 'mentve' });
  assert.deepEqual(notInMenu.calls, ['save']);
  const liveCampaign = menu({ ok: true, live: true });
  assert.deepEqual(await campaignGoLive(liveCampaign.deps), { step: 'saved', message: '' });
  assert.deepEqual(liveCampaign.calls, ['check', 'exception']);
});

// ── Third review, R1: a stale „Indulás” tab ─────────────────────────────────────────────────────

test('GOLIVE-DRAFT-18 the tab re-reads the checks after a refusal, so the new draft and its tick show', () => {
  assert.equal(rereadAfterGoLive({ ok: true }), true);
  assert.equal(rereadAfterGoLive({ ok: false, hiba: 'blokkolva' }), true);
  assert.equal(rereadAfterGoLive({ ok: false, hiba: 'konfliktus' }), true);
  assert.equal(rereadAfterGoLive({ ok: false, hiba: 'nincs_jogosultsag' }), false);
});
