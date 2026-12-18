import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import { allowFor } from '../blocks/templates.ts';
import type { ContentStore, ContentWrite } from '../content-store/contract.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { PageOpError, confirm, isLivePage, planPublish } from '../pages/lifecycle.ts';
import type { TenantBlockType } from '../tenant-szerzodes.ts';
import { berlo } from '../../tenant/index.ts';
import { defaultLocale, locales } from '../../tenant/nyelvek.ts';
import type { Locale } from '../../i18n/routing.ts';
import { destruktivMuvelet, kotegesMuvelet } from './ajto-terv.ts';
import { createMemoryAuditBackend } from './audit/index.ts';
import { ELO_KULCS, ELO_MONDAT, type LiveProbe } from './elo-tipusok.ts';
import { draftKulcs, kozzetetelElesitesIrasok, kozzetetelIrasok, lapKulcs, type MentesFuggosegek } from './lap-mentes.ts';
import type { Subject } from './types.ts';

// SELFTEST — `live-block-types` 3.2–3.3 (design D2, D3): the publish and go-live gate asks the live build, on every
// path a page can become public: the two draft builders, the go-live plan, the single-page plan phase (before the
// yes) and the batch. The live build is a stubbed `fetch`; nothing here reaches the network.
//
// The tree under test may declare no tenant block type, and `validatePage` stops an undeclared type before any gate.
// So this file declares two on the tenant object BEFORE the first read of the declarations (they are cached on the
// first call). Its own file because each test file is its own process: no other test sees them.
const TYPE_A = 'tenant-live-gate-compare';
const TYPE_B = 'tenant-live-gate-sizes';
const LABEL_A = 'Anyagok összevetése';
const LABEL_B = 'Mérettáblázat';
const TEMPLATE = 'l2-solution';
const tenant = berlo as unknown as { blockTypes?: readonly TenantBlockType[] };
tenant.blockTypes = [
  ...(tenant.blockTypes ?? []),
  { type: TYPE_A, label: LABEL_A, templates: [TEMPLATE] },
  { type: TYPE_B, label: LABEL_B, templates: [TEMPLATE] },
];

// The hosted line unless a test says otherwise: the content-store variables decide the line (`sajatVonalon`).
const LINE_ENV = ['STUDIO_CONTENT_BACKEND', 'STUDIO_CONTENT_GITHUB_TOKEN', 'STUDIO_CONTENT_GITHUB_APP_ID', 'STUDIO_CONTENT_GITHUB_APP_KEY', 'STUDIO_CONTENT_TOKEN_SERVICE_URL', 'STUDIO_CONTENT_TOKEN_SECRET', 'STUDIO_OWN_LINE'];
for (const k of LINE_ENV) delete process.env[k];
/** Runs `work` as a self-host site (the personal-access-token branch), then puts the hosted line back. */
async function onOwnLine<T>(work: () => Promise<T>): Promise<T> {
  process.env.STUDIO_CONTENT_BACKEND = 'git';
  process.env.STUDIO_CONTENT_GITHUB_TOKEN = 'invented-token-for-the-line-check';
  try {
    return await work();
  } finally {
    for (const k of LINE_ENV) delete process.env[k];
  }
}

const LOCALE = defaultLocale as Locale;
/** A second language of the tenant, when it has one. */
const OTHER_LOCALE = (locales as readonly string[]).find((l) => l !== LOCALE) as Locale | undefined;
const P1 = 'megoldasok/proba-egy';
const P2 = 'megoldasok/proba-ketto';
const P3 = 'megoldasok/proba-harom';
const bytes = (v: unknown) => new TextEncoder().encode(typeof v === 'string' ? v : `${JSON.stringify(v, null, 2)}\n`);

/** A page with one core block, plus one block of each given tenant type. Visible unless `hidden`. */
const page = (path: string, types: readonly string[], hidden = false): PageDocument => ({
  path,
  template: TEMPLATE,
  allow: [...allowFor(TEMPLATE), TYPE_A, TYPE_B],
  ...(hidden ? { publishAt: null } : {}),
  seo: { title: 'Próba lap', description: 'Egy próba lap leírása.' } as unknown as PageDocument['seo'],
  blocks: [
    { id: 'b0', type: 'solution-faq', props: { items: [{ q: 'K?', a: 'V.', key: 'k' }] } },
    ...types.map((type, i) => ({ id: `t${i}`, type, props: {} })),
  ],
});

type Seed = { drafts?: readonly PageDocument[]; published?: readonly PageDocument[]; designTypes?: readonly string[] };
/** A file store with the given drafts, published pages and, when given, `design/elo.json`. */
async function seeded(seed: Seed) {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-live-gate-'));
  const store = createFileStore(root);
  const writes: ContentWrite[] = [
    ...(seed.drafts ?? []).map((d) => ({ op: 'put' as const, path: draftKulcs(d.path, LOCALE), bytes: bytes(d) })),
    ...(seed.published ?? []).map((d) => ({ op: 'put' as const, path: lapKulcs(d.path, LOCALE), bytes: bytes(d) })),
    ...(seed.designTypes === undefined ? [] : [{ op: 'put' as const, path: ELO_KULCS, bytes: bytes({ schema: 1, blokkTipusok: seed.designTypes }) }]),
  ];
  await store.commit(writes, { message: 'seed' });
  return { store, clean: () => rmSync(root, { recursive: true, force: true }) };
}

/** A stubbed live build: `answer` gets the asked names; every request is recorded. `probe()` is one plan's fresh seat. */
function liveBuild(answer: (asked: string[]) => Response) {
  const calls: string[][] = [];
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const asked = new URL(String(input)).searchParams.get('types')!.split(',');
    calls.push(asked);
    return answer(asked);
  }) as typeof fetch;
  return { calls, probe: (): LiveProbe => ({ memo: new Map(), fetchImpl }) };
}
const has = (...present: string[]) => (asked: string[]) => Response.json({ schema: 1, present: asked.filter((t) => present.includes(t)) });
const olderBuild = () => new Response('Not Found', { status: 404 });
const noConnection = (): Response => {
  throw new TypeError('fetch failed');
};

const sentence = (key: string, label: string, lang: CopyLang = 'hu') => resolveCopy(`studio.publishGate.${key}`, { label }, lang);

const HUMAN: Subject = {
  origin: 'human',
  editor: { id: 'ember-1', kind: 'human', email: 'a@pelda.hu', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
};
const deps = (store: ContentStore, liveProbe: LiveProbe): MentesFuggosegek => ({ store, subject: HUMAN, audit: { backend: createMemoryAuditBackend() }, liveProbe });
const target = (ut: string) => ({ tipus: 'lap' as const, ut });

// ── the builders ────────────────────────────────────────────────────────────────────────────────

test('GATE-01 the draft publish refuses a type the live build answers without, and names the label and the way out', async () => {
  const { store, clean } = await seeded({ drafts: [page(P1, [TYPE_A])] });
  const live = liveBuild(has());
  try {
    const r = await kozzetetelIrasok(store, P1, undefined, [], undefined, live.probe());
    assert.deepEqual(r, { ok: false, hiba: 'nem_tamogatott', uzenet: sentence('notLiveYetHosted', LABEL_A) });
    assert.deepEqual(live.calls, [[TYPE_A]]);
    // with no design/elo.json the gate ran all the same
    assert.equal(await store.read(ELO_KULCS), null);
  } finally {
    clean();
  }
});

test('GATE-02 once the live build has every type the same publish passes, on both draft builders', async () => {
  const { store, clean } = await seeded({ drafts: [page(P1, [TYPE_A, TYPE_B])] });
  const live = liveBuild(has(TYPE_A, TYPE_B));
  try {
    const publish = await kozzetetelIrasok(store, P1, undefined, [], undefined, live.probe());
    assert.equal(publish.ok, true, JSON.stringify(publish));
    const publishAndGoLive = await kozzetetelElesitesIrasok(store, P1, undefined, live.probe());
    assert.equal(publishAndGoLive.ok, true, JSON.stringify(publishAndGoLive));
    assert.deepEqual(live.calls, [[TYPE_A, TYPE_B].sort(), [TYPE_A, TYPE_B].sort()]);
  } finally {
    clean();
  }
});

test('GATE-03 publish-and-go-live refuses too, in the asked language', async () => {
  const { store, clean } = await seeded({ drafts: [page(P1, [TYPE_B])] });
  const live = liveBuild(has(TYPE_A));
  try {
    const hu = await kozzetetelElesitesIrasok(store, P1, 'hu', live.probe());
    assert.deepEqual(hu, { ok: false, hiba: 'nem_tamogatott', uzenet: sentence('notLiveYetHosted', LABEL_B, 'hu') });
    const en = await kozzetetelElesitesIrasok(store, P1, 'en', live.probe());
    assert.deepEqual(en, { ok: false, hiba: 'nem_tamogatott', uzenet: sentence('notLiveYetHosted', LABEL_B, 'en') });
    assert.match(en.ok ? '' : en.uzenet, /^The code of the Mérettáblázat section is not on the live site yet/);
  } finally {
    clean();
  }
});

test('GATE-04 the go-live of a hidden page refuses, writes nothing, and passes once the type is live', async () => {
  const { store, clean } = await seeded({ published: [page(P1, [TYPE_A], true)] });
  const missing = liveBuild(has());
  const present = liveBuild(has(TYPE_A));
  try {
    const before = await store.head();
    await assert.rejects(
      planPublish(store, P1, undefined, undefined, undefined, missing.probe()),
      (e: unknown) => e instanceof PageOpError && e.message === `[page] ${sentence('notLiveYetHosted', LABEL_A)}`,
    );
    // a scheduled go-live is the same gate
    await assert.rejects(planPublish(store, P1, undefined, new Date(Date.now() + 3_600_000).toISOString(), 'en', missing.probe()), (e: unknown) =>
      e instanceof PageOpError && e.message === `[page] ${sentence('notLiveYetHosted', LABEL_A, 'en')}`,
    );
    assert.deepEqual(await store.head(), before);
    assert.equal(await isLivePage(store, P1, LOCALE), false);

    await confirm(store, await planPublish(store, P1, undefined, undefined, undefined, present.probe()));
    assert.equal(await isLivePage(store, P1, LOCALE), true);
  } finally {
    clean();
  }
});

test('GATE-05 a page with core types only makes no request, on any path', async () => {
  const { store, clean } = await seeded({ drafts: [page(P1, [])], published: [page(P2, [], true)] });
  const live = liveBuild(() => assert.fail('the live build was asked'));
  try {
    assert.equal((await kozzetetelIrasok(store, P1, undefined, [], undefined, live.probe())).ok, true);
    assert.equal((await kozzetetelElesitesIrasok(store, P1, undefined, live.probe())).ok, true);
    await planPublish(store, P2, undefined, undefined, undefined, live.probe());
    const plan = await destruktivMuvelet(deps(store, live.probe()), { fajta: 'kozzetetel', cel: target(P1) }, undefined);
    assert.equal(plan.fazis, 'terv', JSON.stringify(plan));
    assert.deepEqual(live.calls, []);
  } finally {
    clean();
  }
});

// ── a live build that cannot answer ─────────────────────────────────────────────────────────────

test('GATE-06 an older live build (404) refuses with the update sentence; a type on another published page does not vouch for it', async () => {
  // TYPE_A is already on a published, visible page, and there is no design/elo.json
  const { store, clean } = await seeded({ drafts: [page(P1, [TYPE_A])], published: [page(P2, [TYPE_A])] });
  const live = liveBuild(olderBuild);
  try {
    const r = await kozzetetelIrasok(store, P1, undefined, [], undefined, live.probe());
    assert.deepEqual(r, { ok: false, hiba: 'nem_tamogatott', uzenet: sentence('liveTooOldHosted', LABEL_A) });
    assert.equal(live.calls.length, 1, 'a 404 was asked again');
  } finally {
    clean();
  }
});

test('GATE-07 an older live build passes only the types in design/elo.json', async () => {
  const listed = await seeded({ drafts: [page(P1, [TYPE_A])], designTypes: [TYPE_A] });
  const partly = await seeded({ drafts: [page(P1, [TYPE_A, TYPE_B])], designTypes: [TYPE_A] });
  const live = liveBuild(olderBuild);
  try {
    assert.equal((await kozzetetelIrasok(listed.store, P1, undefined, [], undefined, live.probe())).ok, true);
    const r = await kozzetetelIrasok(partly.store, P1, undefined, [], undefined, live.probe());
    assert.deepEqual(r, { ok: false, hiba: 'nem_tamogatott', uzenet: sentence('liveTooOldHosted', LABEL_B) });
  } finally {
    listed.clean();
    partly.clean();
  }
});

test('GATE-08 a live build that does not answer, twice, refuses with the try-later sentence; design/elo.json is the same rule', async () => {
  const bare = await seeded({ drafts: [page(P1, [TYPE_A])], published: [page(P2, [TYPE_A])] });
  const listed = await seeded({ drafts: [page(P1, [TYPE_A])], designTypes: [TYPE_A] });
  const live = liveBuild(noConnection);
  try {
    const r = await kozzetetelIrasok(bare.store, P1, undefined, [], undefined, live.probe());
    assert.deepEqual(r, { ok: false, hiba: 'nem_tamogatott', uzenet: sentence('liveUnreachable', LABEL_A) });
    assert.equal(live.calls.length, 2, 'not exactly one retry');
    assert.equal((await kozzetetelIrasok(listed.store, P1, undefined, [], undefined, live.probe())).ok, true);
    await assert.rejects(
      planPublish((await hiddenCopy(bare.store)).store, P3, undefined, undefined, 'en', live.probe()),
      (e: unknown) => e instanceof PageOpError && e.message === `[page] ${sentence('liveUnreachable', LABEL_A, 'en')}`,
    );
  } finally {
    bare.clean();
    listed.clean();
  }
});
/** Adds a hidden page P3 with TYPE_A to the store, for the go-live path. */
async function hiddenCopy(store: ContentStore) {
  await store.commit([{ op: 'put', path: lapKulcs(P3, LOCALE), bytes: bytes(page(P3, [TYPE_A], true)) }], { message: 'hidden page' });
  return { store };
}

test('GATE-09 a pending design install still refuses when the live build has the type: both must pass', async () => {
  const { store, clean } = await seeded({ drafts: [page(P1, [TYPE_A])], designTypes: [] });
  const live = liveBuild(has(TYPE_A));
  try {
    const r = await kozzetetelIrasok(store, P1, undefined, [], undefined, live.probe());
    assert.deepEqual(r, { ok: false, hiba: 'nem_tamogatott', uzenet: ELO_MONDAT });
    assert.equal(live.calls.length, 1);
  } finally {
    clean();
  }
});

// ── the two lines ───────────────────────────────────────────────────────────────────────────────

test('GATE-10 a self-host site is told to ask Claude, a hosted one to tell its operator; an unreachable site reads the same on both', async () => {
  const { store, clean } = await seeded({ drafts: [page(P1, [TYPE_A])] });
  try {
    const refusal = async (answer: (asked: string[]) => Response, lang: CopyLang) => {
      const r = await kozzetetelIrasok(store, P1, undefined, [], lang, liveBuild(answer).probe());
      return r.ok ? '' : r.uzenet;
    };
    assert.equal(await refusal(has(), 'hu'), sentence('notLiveYetHosted', LABEL_A));
    assert.equal(await refusal(olderBuild, 'hu'), sentence('liveTooOldHosted', LABEL_A));
    await onOwnLine(async () => {
      assert.equal(await refusal(has(), 'hu'), sentence('notLiveYetSelfHost', LABEL_A));
      assert.equal(await refusal(has(), 'en'), sentence('notLiveYetSelfHost', LABEL_A, 'en'));
      assert.equal(await refusal(olderBuild, 'hu'), sentence('liveTooOldSelfHost', LABEL_A));
      assert.equal(await refusal(noConnection, 'hu'), sentence('liveUnreachable', LABEL_A));
    });
    assert.notEqual(sentence('notLiveYetSelfHost', LABEL_A), sentence('notLiveYetHosted', LABEL_A));
    assert.notEqual(sentence('liveTooOldSelfHost', LABEL_A), sentence('liveTooOldHosted', LABEL_A));
  } finally {
    clean();
  }
});

// ── the plan phase: the refusal comes before the yes ────────────────────────────────────────────

test('GATE-11 the single-page publish plan itself refuses, before any confirmation, and writes nothing', async () => {
  const { store, clean } = await seeded({ drafts: [page(P1, [TYPE_A])], published: [page(P2, [TYPE_A], true)] });
  const live = liveBuild(has());
  try {
    const before = await store.head();
    for (const fajta of ['kozzetetel', 'kozzetetel-elesites'] as const) {
      const v = await destruktivMuvelet(deps(store, live.probe()), { fajta, cel: target(P1) }, undefined, 'hu');
      assert.deepEqual(v, { fazis: 'hiba', valasz: { ok: false, hiba: 'nem_tamogatott', uzenet: sentence('notLiveYetHosted', LABEL_A) } }, fajta);
    }
    // the go-live plan of a hidden page: refused in the plan as well, in the plan's language
    const goLive = await destruktivMuvelet(deps(store, live.probe()), { fajta: 'lathatova', cel: target(P2) }, undefined, 'en');
    assert.deepEqual(goLive, { fazis: 'hiba', valasz: { ok: false, hiba: 'ervenytelen_ut', uzenet: sentence('notLiveYetHosted', LABEL_A, 'en') } });
    assert.deepEqual(await store.head(), before);
    assert.deepEqual(live.calls, [[TYPE_A], [TYPE_A], [TYPE_A]], 'one request per plan');
  } finally {
    clean();
  }
});

test('GATE-12 the plan phase looks at the documents the publish would write: the draft, not the page it replaces', async () => {
  const draftHasIt = await seeded({ drafts: [page(P1, [TYPE_B])], published: [page(P1, [], true)] });
  const draftDropsIt = await seeded({ drafts: [page(P1, [])], published: [page(P1, [TYPE_A], true)] });
  const live = liveBuild(has());
  try {
    for (const fajta of ['kozzetetel', 'kozzetetel-elesites'] as const) {
      const refused = await destruktivMuvelet(deps(draftHasIt.store, live.probe()), { fajta, cel: target(P1) }, undefined);
      assert.deepEqual(refused, { fazis: 'hiba', valasz: { ok: false, hiba: 'nem_tamogatott', uzenet: sentence('notLiveYetHosted', LABEL_B) } }, fajta);
    }
    const calls = live.calls.length;
    // the draft no longer has the block: nothing with a tenant type would be written, so nothing is asked
    const plan = await destruktivMuvelet(deps(draftDropsIt.store, live.probe()), { fajta: 'kozzetetel', cel: target(P1) }, undefined);
    assert.equal(plan.fazis, 'terv', JSON.stringify(plan));
    assert.equal(live.calls.length, calls);
  } finally {
    draftHasIt.clean();
    draftDropsIt.clean();
  }
});

// Publish-and-go-live also shows the languages that have no draft, from their published document. Only a tenant with
// a second language has such a page.
test('GATE-12b publish-and-go-live checks a language that has no draft by its published document', { skip: OTHER_LOCALE === undefined }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-live-gate-'));
  const store = createFileStore(root);
  const live = liveBuild(has());
  try {
    await store.commit(
      [
        { op: 'put', path: draftKulcs(P1, LOCALE), bytes: bytes(page(P1, [])) },
        { op: 'put', path: lapKulcs(P1, OTHER_LOCALE!), bytes: bytes(page(P1, [TYPE_A], true)) },
      ],
      { message: 'seed' },
    );
    const goLive = await destruktivMuvelet(deps(store, live.probe()), { fajta: 'kozzetetel-elesites', cel: target(P1) }, undefined);
    assert.deepEqual(goLive, { fazis: 'hiba', valasz: { ok: false, hiba: 'nem_tamogatott', uzenet: sentence('notLiveYetHosted', LABEL_A) } });
    // the plain publish writes the drafted language only, so it asks nothing
    const calls = live.calls.length;
    const publish = await destruktivMuvelet(deps(store, live.probe()), { fajta: 'kozzetetel', cel: target(P1) }, undefined);
    assert.equal(publish.fazis, 'terv', JSON.stringify(publish));
    assert.equal(live.calls.length, calls);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('GATE-13 a plan made while the type was live is refused at the confirm when the live build no longer has it; one call asks once', async () => {
  const { store, clean } = await seeded({ drafts: [page(P1, [TYPE_A])] });
  const present = liveBuild(has(TYPE_A));
  const gone = liveBuild(has());
  try {
    const plan = await destruktivMuvelet(deps(store, present.probe()), { fajta: 'kozzetetel', cel: target(P1) }, undefined);
    assert.equal(plan.fazis, 'terv', JSON.stringify(plan));
    if (plan.fazis !== 'terv') return;
    const before = await store.head();
    const refused = await destruktivMuvelet(deps(store, gone.probe()), { fajta: 'kozzetetel', cel: target(P1) }, plan.terv.tervAzonosito);
    assert.deepEqual(refused, { fazis: 'hiba', valasz: { ok: false, hiba: 'nem_tamogatott', uzenet: sentence('notLiveYetHosted', LABEL_A) } });
    assert.deepEqual(await store.head(), before);

    // the confirm with the type live: applied, and the plan phase and the executor of that one call share the answer
    const calls = present.calls.length;
    const applied = await destruktivMuvelet(deps(store, present.probe()), { fajta: 'kozzetetel', cel: target(P1) }, plan.terv.tervAzonosito);
    assert.equal(applied.fazis, 'alkalmazva', JSON.stringify(applied));
    assert.equal(present.calls.length - calls, 1, 'the confirm call asked more than once');
    assert.equal(await store.read(draftKulcs(P1, LOCALE)), null, 'the draft was not published');
  } finally {
    clean();
  }
});

// ── the batch ───────────────────────────────────────────────────────────────────────────────────

test('GATE-14 a batch of three pages with one missing type makes one request and refuses naming that page', async () => {
  const { store, clean } = await seeded({ drafts: [page(P1, []), page(P2, []), page(P3, [TYPE_A])] });
  const live = liveBuild(has());
  try {
    const before = await store.head();
    const v = await kotegesMuvelet(deps(store, live.probe()), { fajta: 'kozzetetel', utak: [P1, P2, P3] }, undefined);
    assert.deepEqual(v, { fazis: 'hiba', valasz: { ok: false, hiba: 'nem_tamogatott', uzenet: `/${P3}: ${sentence('notLiveYetHosted', LABEL_A)}` } });
    assert.deepEqual(live.calls, [[TYPE_A]]);
    assert.deepEqual(await store.head(), before);
  } finally {
    clean();
  }
});

test('GATE-15 a batch asks once per distinct type set, and the confirm call does not ask twice', async () => {
  const { store, clean } = await seeded({ drafts: [page(P1, [TYPE_A]), page(P2, [TYPE_A]), page(P3, [TYPE_B, TYPE_A])] });
  const live = liveBuild(has(TYPE_A, TYPE_B));
  try {
    const plan = await kotegesMuvelet(deps(store, live.probe()), { fajta: 'kozzetetel', utak: [P1, P2, P3] }, undefined);
    assert.equal(plan.fazis, 'terv', JSON.stringify(plan));
    if (plan.fazis !== 'terv') return;
    assert.deepEqual(live.calls, [[TYPE_A], [TYPE_A, TYPE_B].sort()], 'not one request per distinct type set');

    const applied = await kotegesMuvelet(deps(store, live.probe()), { fajta: 'kozzetetel', utak: [P1, P2, P3] }, plan.terv.tervAzonosito);
    assert.equal(applied.fazis, 'alkalmazva', JSON.stringify(applied));
    assert.equal(live.calls.length, 4, 'the confirm call asked again inside itself');
    for (const p of [P1, P2, P3]) assert.equal(await store.read(draftKulcs(p, LOCALE)), null, `${p} was not published`);
  } finally {
    clean();
  }
});

test('GATE-16 the batch go-live refuses on an older live build and names the page', async () => {
  const { store, clean } = await seeded({ published: [page(P1, [], true), page(P2, [TYPE_B], true)] });
  const live = liveBuild(olderBuild);
  try {
    const v = await kotegesMuvelet(deps(store, live.probe()), { fajta: 'lathatova', utak: [P1, P2] }, undefined, 'en');
    assert.deepEqual(v, { fazis: 'hiba', valasz: { ok: false, hiba: 'ervenytelen_ut', uzenet: `/${P2}: ${sentence('liveTooOldHosted', LABEL_B, 'en')}` } });
    assert.equal(live.calls.length, 1);
  } finally {
    clean();
  }
});
