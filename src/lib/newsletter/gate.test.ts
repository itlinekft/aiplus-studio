import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import type { ContentStore } from '../content-store/contract.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { allowFor } from '../blocks/templates.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { INTEGRATIONS_KEY, serializeIntegrations } from '../integrations/document.ts';
import { PageOpError, planPublish } from '../pages/lifecycle.ts';
import { createMemoryAuditBackend } from '../studio/audit/index.ts';
import type { Subject } from '../studio/types.ts';
import { draftKulcs, kozzetetelElesitesIrasok, kozzetetelIrasok, lapIrasai, lapKulcs, mentLapot } from '../studio/lap-mentes.ts';
import { NOT_READY_KEY, OFF_KEY, newsletterReadinessRefusal } from './gate.ts';

// SELFTEST — `studio-newsletter` 4.1 (D6), spec `newsletter`: „A page with a signup goes public only with its privacy
// link and a ready newsletter module". Invented addresses and keys only.

const PAGE = 'hirlevel-proba';
const KEY_ENV = 'STUDIO_NEWSLETTER_API_KEY';
const FULL = { provider: 'brevo', listId: '7', doiTemplateId: '12', confirmPath: '/hirlevel-megerositve' };
const PRIVACY = { href: '/adatkezeles', label: 'Adatkezelési tájékoztató' };
const SIGNUP = { heading: 'Hírlevél', privacy: PRIVACY };

const doc = (props: Record<string, unknown>, extra: Partial<PageDocument> = {}): PageDocument => ({
  path: PAGE,
  template: 'l5-explainer',
  allow: [...allowFor('l5-explainer')],
  seo: { title: 'Hírlevél', description: 'Iratkozz fel.' } as unknown as PageDocument['seo'],
  header: { title: 'Hírlevél' },
  blocks: [{ id: 'contact', type: 'contact-section', props: { heading: 'Kapcsolat', ...props } }],
  ...extra,
});
const withSignup = (signup: Record<string, unknown> = SIGNUP, extra: Partial<PageDocument> = {}) => doc({ newsletter: signup }, extra);
const bytes = (v: unknown) => new TextEncoder().encode(`${JSON.stringify(v, null, 2)}\n`);

type Module = 'off' | 'incomplete' | 'ready';

/** `module`: no integrations document (off), on with the settings (the key decides incomplete/ready). */
async function storeWith(opts: { draft?: PageDocument; published?: PageDocument; module: Module }) {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-newsletter-gate-'));
  for (const l of ['hu', 'en']) {
    writeFileSync(join(root, `nav.${l}.json`), `${JSON.stringify({ entries: [{ href: `/${PAGE}`, label: 'Hírlevél', order: 1 }] }, null, 2)}\n`);
  }
  const store = createFileStore(root);
  const seed = [
      ...(opts.draft ? [{ op: 'put' as const, path: draftKulcs(PAGE, 'hu'), bytes: bytes(opts.draft) }] : []),
      ...(opts.published ? [{ op: 'put' as const, path: lapKulcs(PAGE, 'hu'), bytes: bytes(opts.published) }] : []),
      ...(opts.module === 'off'
        ? []
        : [{ op: 'put' as const, path: INTEGRATIONS_KEY, bytes: serializeIntegrations({ v: 1, items: { newsletter: { on: true, settings: FULL } } }) }]),
  ];
  if (seed.length > 0) await store.commit(seed, { message: 'seed' });
  const before = process.env[KEY_ENV];
  if (opts.module === 'ready') process.env[KEY_ENV] = 'xkeysib-invented';
  else delete process.env[KEY_ENV];
  return {
    root,
    store,
    done: () => {
      if (before === undefined) delete process.env[KEY_ENV];
      else process.env[KEY_ENV] = before;
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const OFF_HU = resolveCopy(OFF_KEY, {}, 'hu');
const NOT_READY_HU = resolveCopy(NOT_READY_KEY, { missing: KEY_ENV }, 'hu');
const PRIVACY_HU = resolveCopy('studio.publishGate.newsletterPrivacyMissing', {}, 'hu');
const published = async (store: ContentStore) => (await store.read(lapKulcs(PAGE, 'hu'))) !== null;

test('NG-01 the gate alone: no signup reads nothing; off, incomplete (naming the key) and ready', async () => {
  const throwing = { read: () => Promise.reject(new Error('must not read')) } as unknown as ContentStore;
  assert.equal(await newsletterReadinessRefusal(throwing, doc({}), PAGE, 'hu', {}), null, 'a page without a signup costs no read');

  const off = await storeWith({ module: 'off' });
  const on = await storeWith({ module: 'incomplete' });
  try {
    assert.equal(await newsletterReadinessRefusal(off.store, withSignup(), PAGE, 'hu', { [KEY_ENV]: 'xkeysib-invented' }), OFF_HU);
    assert.equal(await newsletterReadinessRefusal(on.store, withSignup(), PAGE, 'hu', {}), NOT_READY_HU);
    assert.match(NOT_READY_HU, /hiányzik: STUDIO_NEWSLETTER_API_KEY/);
    assert.equal(await newsletterReadinessRefusal(on.store, withSignup(), PAGE, 'hu', { [KEY_ENV]: 'xkeysib-invented' }), null);
    const en = await newsletterReadinessRefusal(off.store, withSignup(), PAGE, 'hu', {}, 'en');
    assert.equal(en, resolveCopy(OFF_KEY, {}, 'en'));
    assert.notEqual(en, OFF_HU);
  } finally {
    off.done();
    on.done();
  }
});

test('NG-02 Publish of a visible signup is refused while the module is off or incomplete; nothing is written', async () => {
  for (const [module, sentence] of [['off', OFF_HU], ['incomplete', NOT_READY_HU]] as const) {
    const t = await storeWith({ draft: withSignup(), module });
    try {
      const r = await kozzetetelIrasok(t.store, PAGE, ['hu']);
      assert.equal(r.ok, false, JSON.stringify(r));
      assert.ok(JSON.stringify(r).includes(JSON.stringify(sentence).slice(1, -1)), JSON.stringify(r));
      assert.equal(await published(t.store), false);
      // no override reaches it: a visitor's address would meet `unavailable`
      const forced = await kozzetetelIrasok(t.store, PAGE, ['hu'], ['privacy', 'placeholder']);
      assert.equal(forced.ok, false, JSON.stringify(forced));
    } finally {
      t.done();
    }
  }
});

test('NG-03 with a ready module the signup publishes; a page without a signup ignores the module', async () => {
  for (const [draft, module] of [[withSignup(), 'ready'], [doc({}), 'off']] as const) {
    const t = await storeWith({ draft, module });
    try {
      const r = await kozzetetelIrasok(t.store, PAGE, ['hu']);
      assert.equal(r.ok, true, JSON.stringify(r));
    } finally {
      t.done();
    }
  }
});

test('NG-04 a signup without a usable privacy link: refused under its own sentence; the privacy override only on Publish', async () => {
  const placeholder = withSignup({ ...SIGNUP, privacy: { href: '/', label: 'Adatkezelés' } });
  const t = await storeWith({ draft: placeholder, module: 'ready' });
  const live = await storeWith({ draft: placeholder, published: doc({}), module: 'ready' });
  try {
    const r = await kozzetetelIrasok(t.store, PAGE, ['hu']);
    assert.equal(r.ok, false, JSON.stringify(r));
    assert.match(JSON.stringify(r), /adatkezelési tájékoztató linkje/);
    assert.equal((await kozzetetelIrasok(t.store, PAGE, ['hu'], ['privacy'])).ok, true, 'Publish keeps its privacy override');

    const g = await kozzetetelElesitesIrasok(live.store, PAGE);
    assert.equal(g.ok, false, JSON.stringify(g));
    assert.match(JSON.stringify(g), /adatkezelési tájékoztató linkje/);
  } finally {
    t.done();
    live.done();
  }
});

test('NG-05 Publish and go live refuses an off module, with or without a published version', async () => {
  const t = await storeWith({ draft: withSignup(), published: doc({}), module: 'off' });
  try {
    const r = await kozzetetelElesitesIrasok(t.store, PAGE);
    assert.equal(r.ok, false, JSON.stringify(r));
    assert.ok(JSON.stringify(r).includes(JSON.stringify(OFF_HU).slice(1, -1)), JSON.stringify(r));
    const batch = await lapIrasai(t.store, 'kozzetetel-elesites', PAGE);
    assert.equal(batch.ok, false, 'the batch apply runs the same builder');
  } finally {
    t.done();
  }
});

test('NG-06 a hidden result publishes while off; its go-live (planPublish, the batch `lathatova`) is refused until ready', async () => {
  const hidden = withSignup(SIGNUP, { publishAt: null });
  const t = await storeWith({ draft: hidden, module: 'off' });
  try {
    const r = await kozzetetelIrasok(t.store, PAGE, ['hu']);
    assert.equal(r.ok, true, `a hidden page is not public yet: ${JSON.stringify(r)}`);
    // as a real publish does: the draft goes with it (a waiting draft would refuse the go-live, `golive-waits-for-draft`)
    await t.store.commit(
      [
        { op: 'put', path: lapKulcs(PAGE, 'hu'), bytes: bytes(hidden) },
        { op: 'delete', path: draftKulcs(PAGE, 'hu') },
      ],
      { message: 'hidden page' },
    );

    await assert.rejects(planPublish(t.store, PAGE, ['hu']), (e: unknown) => e instanceof PageOpError && e.message.includes(OFF_HU));
    const batch = await lapIrasai(t.store, 'lathatova', PAGE);
    assert.equal(batch.ok, false, JSON.stringify(batch));
    assert.ok(JSON.stringify(batch).includes(JSON.stringify(OFF_HU).slice(1, -1)), JSON.stringify(batch));

    process.env[KEY_ENV] = 'xkeysib-invented';
    await t.store.commit(
      [{ op: 'put', path: INTEGRATIONS_KEY, bytes: serializeIntegrations({ v: 1, items: { newsletter: { on: true, settings: FULL } } }) }],
      { message: 'module on' },
    );
    const plan = await planPublish(t.store, PAGE, ['hu']);
    assert.ok(plan.writes.length > 0);
  } finally {
    t.done();
  }
});

test('NG-07 go-live of a hidden signup without its privacy link is refused, with no override', async () => {
  const hidden = withSignup({ ...SIGNUP, privacy: { href: '/', label: 'Adatkezelés' } }, { publishAt: null });
  const t = await storeWith({ published: hidden, module: 'ready' });
  try {
    await assert.rejects(planPublish(t.store, PAGE, ['hu']), (e: unknown) => e instanceof PageOpError && e.message.includes(PRIVACY_HU));
  } finally {
    t.done();
  }
});

test('NG-08 a draft save is never refused for the newsletter: the gate runs only where a page goes public', async () => {
  const t = await storeWith({ module: 'off' });
  const subject: Subject = {
    origin: 'human',
    editor: { id: 'ember-1', kind: 'human', email: 'a@pelda.test', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
  };
  try {
    // the save checks an internal link against the site's pages, so the privacy notice exists
    await t.store.commit([{ op: 'put', path: lapKulcs('adatkezeles', 'hu'), bytes: bytes({ ...doc({}), path: 'adatkezeles' }) }], { message: 'notice' });
    const f = { store: t.store, subject, audit: { backend: createMemoryAuditBackend() } };
    const v = await mentLapot(f, { lap: withSignup(), locale: 'hu', expectedVersion: await t.store.head() });
    assert.equal(v.ok, true, JSON.stringify(v));
  } finally {
    t.done();
  }
});

test('NG-09 a page save carrying newsletter.listId is refused through mentLapot, naming the key; nothing is written', async () => {
  // spec `newsletter`, „An unknown key" (`newsletter-cold-read-fold` 2.1): the save path, not only the block's shape check
  const t = await storeWith({ module: 'ready' });
  const subject: Subject = {
    origin: 'human',
    editor: { id: 'ember-1', kind: 'human', email: 'a@pelda.test', displayName: 'Próba', role: 'admin', status: 'active', tokenVersion: 1, secrets: [] },
  };
  try {
    await t.store.commit([{ op: 'put', path: lapKulcs('adatkezeles', 'hu'), bytes: bytes({ ...doc({}), path: 'adatkezeles' }) }], { message: 'notice' });
    const head = await t.store.head();
    const f = { store: t.store, subject, audit: { backend: createMemoryAuditBackend() } };
    const v = await mentLapot(f, { lap: withSignup({ ...SIGNUP, listId: '7123-invented-value' }), locale: 'hu', expectedVersion: head });
    assert.equal(v.ok, false, JSON.stringify(v));
    const answer = JSON.stringify(v);
    assert.match(answer, /listId/, 'the refusal names the key');
    assert.ok(!answer.includes('7123-invented-value'), 'the value is never echoed');
    assert.deepEqual(await t.store.head(), head, 'nothing was committed');
    assert.equal(await t.store.read(draftKulcs(PAGE, 'hu')), null, 'no draft was written');
  } finally {
    t.done();
  }
});
