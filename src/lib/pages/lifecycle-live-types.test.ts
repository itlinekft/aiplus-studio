import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import type { PageDocument } from '../blocks/block-model.ts';
import { allowFor } from '../blocks/templates.ts';
import { createFileStore } from '../content-store/store-file.ts';
import { ELO_KULCS, ELO_MONDAT, type LiveProbe } from '../studio/elo-tipusok.ts';
import type { TenantBlockType } from '../tenant-szerzodes.ts';
import { berlo } from '../../tenant/index.ts';
import { defaultLocale } from '../../tenant/nyelvek.ts';
import type { Locale } from '../../i18n/routing.ts';
import { PageOpError, confirm, documentPath, isLivePage, planPublish, planWithdraw } from './lifecycle.ts';

// SELFTEST — `selfhost-design-recipe` 3.3 (D6): „Élesítés" and „Ütemezés" refuse a block type the live code does not
// know, as the draft publish already does (`elo-tipusok.test.ts`).
//
// The tree under test may declare no tenant block type at all (the reference tenant does not), and a page with an
// undeclared type never reaches the guard: `validatePage` stops it first. So this file declares one probe type on the
// tenant object BEFORE the first read of the declarations (they are cached on the first call). It has its own file
// because each test file is its own process: no other test sees the probe. A tenant's own types stay as they are.
const PROBE = 'tenant-live-type-probe';
const TEMPLATE = 'l2-solution';
const tenant = berlo as unknown as { blockTypes?: readonly TenantBlockType[] };
tenant.blockTypes = [...(tenant.blockTypes ?? []), { type: PROBE, label: 'Live type probe', templates: [TEMPLATE] }];

const LOCALE = defaultLocale as Locale;
const PAGE = 'megoldasok/proba';
const bytes = (s: string) => new TextEncoder().encode(s);
const inAnHour = () => new Date(Date.now() + 3_600_000).toISOString();

/** A hidden page (`publishAt: null`) with a core block, plus the probe block when `withProbe`. */
const hiddenPage = (withProbe: boolean): PageDocument => ({
  path: PAGE,
  template: TEMPLATE,
  allow: [...allowFor(TEMPLATE), PROBE],
  publishAt: null,
  seo: { title: 'Próba lap', description: 'Egy próba lap leírása.' } as unknown as PageDocument['seo'],
  blocks: [
    { id: 'b0', type: 'solution-faq', props: { items: [{ q: 'K?', a: 'V.', key: 'k' }] } },
    ...(withProbe ? [{ id: 'b1', type: PROBE, props: {} }] : []),
  ],
});

/** A file store holding the page, and the live-type list when `liveTypes` is given (a string is written as it is). */
async function seeded(page: PageDocument, liveTypes?: readonly string[] | string) {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-live-types-'));
  const store = createFileStore(root);
  await store.commit(
    [
      { op: 'put', path: documentPath(PAGE, LOCALE), bytes: bytes(`${JSON.stringify(page, null, 2)}\n`) },
      ...(liveTypes === undefined
        ? []
        : [
            {
              op: 'put' as const,
              path: ELO_KULCS,
              bytes: bytes(typeof liveTypes === 'string' ? liveTypes : `${JSON.stringify({ schema: 1, blokkTipusok: liveTypes })}\n`),
            },
          ]),
    ],
    { message: 'seed' },
  );
  return { store, clean: () => rmSync(root, { recursive: true, force: true }) };
}

const refusedWithTheFixedSentence = (e: unknown) => e instanceof PageOpError && e.message === `[page] ${ELO_MONDAT}`;

// `live-block-types` D3: the go-live also asks the live build. Here it always answers that it has every asked type, so
// these tests keep measuring the `design/elo.json` half alone; `live-type-gate.test.ts` measures the live build's half.
// No test of this file reaches the network: a core-only page and a withdrawal get a stub that fails when called.
const liveHasAll = (): LiveProbe => ({
  memo: new Map(),
  fetchImpl: (async (input: RequestInfo | URL) =>
    Response.json({ schema: 1, present: new URL(String(input)).searchParams.get('types')!.split(',') })) as typeof fetch,
});
const neverAsked = (): LiveProbe => ({
  memo: new Map(),
  fetchImpl: (async () => assert.fail('the live build was asked')) as unknown as typeof fetch,
});
/** `planPublish` with the stubbed live build. */
const plan = (store: Parameters<typeof planPublish>[0], locales?: readonly Locale[], at?: string, liveProbe: LiveProbe = liveHasAll()) =>
  planPublish(store, PAGE, locales, at, undefined, liveProbe);

test('LT-01 „Élesítés" refuses a page whose block type the live code does not know, and writes nothing', async () => {
  const { store, clean } = await seeded(hiddenPage(true), []);
  try {
    const before = await store.head();
    await assert.rejects(plan(store), refusedWithTheFixedSentence);
    assert.deepEqual(await store.head(), before);
    assert.equal(await isLivePage(store, PAGE, LOCALE), false);
  } finally {
    clean();
  }
});

test('LT-02 „Ütemezés" refuses the same page: a time does not get it past the guard', async () => {
  const { store, clean } = await seeded(hiddenPage(true), []);
  try {
    await assert.rejects(plan(store, undefined, inAnHour()), refusedWithTheFixedSentence);
    await assert.rejects(plan(store, [LOCALE], inAnHour()), refusedWithTheFixedSentence);
  } finally {
    clean();
  }
});

test('LT-03 an unreadable list fails closed: the tenant type is refused, a core-only page still goes live', async () => {
  const withProbe = await seeded(hiddenPage(true), 'not json');
  const coreOnly = await seeded(hiddenPage(false), 'not json');
  try {
    await assert.rejects(plan(withProbe.store), refusedWithTheFixedSentence);
    await confirm(coreOnly.store, await plan(coreOnly.store, undefined, undefined, neverAsked()));
    assert.equal(await isLivePage(coreOnly.store, PAGE, LOCALE), true);
  } finally {
    withProbe.clean();
    coreOnly.clean();
  }
});

test('LT-04 CONTROL once the live code knows the type, the page goes live and can be scheduled', async () => {
  const live = await seeded(hiddenPage(true), [PROBE]);
  const scheduled = await seeded(hiddenPage(true), [PROBE]);
  try {
    await confirm(live.store, await plan(live.store));
    assert.equal(await isLivePage(live.store, PAGE, LOCALE), true);
    const at = inAnHour();
    const scheduledPlan = await plan(scheduled.store, undefined, at);
    const first = scheduledPlan.writes[0];
    assert.equal(first.op, 'put');
    assert.equal(JSON.parse(new TextDecoder().decode(first.op === 'put' ? first.bytes : new Uint8Array())).publishAt, at);
  } finally {
    live.clean();
    scheduled.clean();
  }
});

test('LT-05 CONTROL without the list the live build alone decides (the normal state, and every hosted site with no design pending)', async () => {
  const { store, clean } = await seeded(hiddenPage(true));
  try {
    await confirm(store, await plan(store));
    assert.equal(await isLivePage(store, PAGE, LOCALE), true);
  } finally {
    clean();
  }
});

test('LT-06 a withdrawal is never gated: a live page with an unknown type can always be taken down', async () => {
  const { publishAt: _hidden, ...livePage } = hiddenPage(true);
  const { store, clean } = await seeded(livePage as PageDocument, []);
  try {
    assert.equal(await isLivePage(store, PAGE, LOCALE), true);
    await confirm(store, await planWithdraw(store, PAGE));
    assert.equal(await isLivePage(store, PAGE, LOCALE), false);
  } finally {
    clean();
  }
});
