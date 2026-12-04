import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { allowFor } from '../blocks/templates.ts';
import { INTEGRATIONS_KEY, serializeIntegrations } from '../integrations/document.ts';
import { createMemoryAuditBackend } from '../studio/audit/index.ts';
import type { EditorRole, Subject } from '../studio/types.ts';
import { draftKulcs, lapKulcs } from '../studio/lap-mentes.ts';
import type { NewsletterProvider } from './adapter.ts';
import { addressHash, newsletterStatus, removePlanId, removePlanValid, removeSubscriber, setNewsletterSignup } from './tools.ts';
import { newsletterStatusAnswer, removeSubscriberAnswer } from './tools-mcp.ts';

// SELFTEST — `studio-newsletter` 6.1 (D8), spec `newsletter`: „The person's Claude sets up, reads and maintains the
// newsletter through Studio tools". Invented addresses, keys and secrets only; the provider is a fake.

const PAGE = 'kapcsolat-proba';
const FULL = { provider: 'brevo', listId: '7', doiTemplateId: '12', confirmPath: '/hirlevel-megerositve' };
const ENV = { STUDIO_NEWSLETTER_API_KEY: 'xkeysib-invented', STUDIO_SESSION_SECRET: 'invented-session-secret' };
const EMAIL = 'anna.proba@example.test';
const SIGNUP = { heading: 'Hírlevél', privacy: { href: '/adatkezeles', label: 'Adatkezelési tájékoztató' } };

const page = (props: Record<string, unknown> = {}, path = PAGE): PageDocument => ({
  path,
  template: 'l5-explainer',
  allow: [...allowFor('l5-explainer')],
  seo: { title: 'Kapcsolat', description: 'Írj nekünk.' } as unknown as PageDocument['seo'],
  header: { title: 'Kapcsolat' },
  blocks: [{ id: 'contact', type: 'contact-section', props: { heading: 'Kapcsolat', ...props } }],
});
const bytes = (v: unknown) => new TextEncoder().encode(`${JSON.stringify(v, null, 2)}\n`);

const subject = (role: EditorRole = 'admin'): Subject => ({
  origin: 'machine',
  editor: { id: 'agent-1', kind: 'human', email: 'szerkeszto@example.test', displayName: 'Próba', role, status: 'active', tokenVersion: 1, secrets: [] },
});

function fakeProvider(opts: { removeFails?: boolean } = {}) {
  const calls: string[] = [];
  const p: NewsletterProvider = {
    subscribe: async () => ({ ok: true, state: 'pending_confirmation' }),
    remove: async (email) => {
      calls.push(`remove:${email}`);
      return opts.removeFails ? { ok: false, reason: 'http', status: 500 } : { ok: true, found: true };
    },
    status: async () => {
      calls.push('status');
      return { ok: true, listName: 'Ügyfelek', subscriberCount: 42, missingAttributes: ['OPEN_TRACKING_CONSENT'] };
    },
  };
  return { p, calls };
}

async function setup(opts: { module: boolean; docs?: Record<string, PageDocument> }) {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-newsletter-tools-'));
  for (const l of ['hu', 'en']) writeFileSync(join(root, `nav.${l}.json`), `${JSON.stringify({ entries: [{ href: `/${PAGE}`, label: 'K', order: 1 }] }, null, 2)}\n`);
  const store = createFileStore(root);
  const writes = [
    ...Object.entries(opts.docs ?? {}).map(([path, d]) => ({ op: 'put' as const, path, bytes: bytes(d) })),
    ...(opts.module ? [{ op: 'put' as const, path: INTEGRATIONS_KEY, bytes: serializeIntegrations({ v: 1, items: { newsletter: { on: true, settings: FULL } } }) }] : []),
  ];
  if (writes.length > 0) await store.commit(writes, { message: 'seed' });
  return { store, done: () => rmSync(root, { recursive: true, force: true }) };
}

test('NT-01 status on a fresh site: off, set_integration next, the provider texts in both languages, no provider call', async () => {
  const t = await setup({ module: false });
  const fp = fakeProvider();
  try {
    const s = await newsletterStatus({ store: t.store, env: {}, provider: () => fp.p, privacyNoticePublished: async () => true });
    assert.equal(s.state, 'off');
    assert.deepEqual(s.key, { name: 'STUDIO_NEWSLETTER_API_KEY', present: false });
    assert.equal(s.next.code, 'newsletter.turnOn');
    assert.match(String(newsletterStatusAnswer(s).nextStep), /set_integration/);
    assert.match(s.providerTexts.hu.doiSubject, /megerősítése/);
    assert.match(s.providerTexts.en.unsubscribeText, /unsubscribed/);
    assert.deepEqual(fp.calls, []);
    const noNotice = await newsletterStatus({ store: t.store, env: {}, provider: () => fp.p, privacyNoticePublished: async () => false });
    assert.equal(noNotice.next.code, 'newsletter.privacyFirst');
  } finally {
    t.done();
  }
});

test('NT-02 status when ready: the list, the count, the missing attributes first; the key by name, never its value', async () => {
  const t = await setup({ module: true, docs: { [lapKulcs(PAGE, 'hu')]: page({ newsletter: SIGNUP }), [draftKulcs(PAGE, 'en')]: page({ newsletter: { ...SIGNUP, privacy: { href: '/', label: 'x' } } }) } });
  const fp = fakeProvider();
  try {
    const s = await newsletterStatus({ store: t.store, env: ENV, provider: () => fp.p, privacyNoticePublished: async () => true });
    assert.equal(s.state, 'ready');
    assert.deepEqual(s.provider, { listName: 'Ügyfelek', subscriberCount: 42, missingAttributes: ['OPEN_TRACKING_CONSENT'] });
    assert.equal(s.next.code, 'newsletter.attributes');
    assert.deepEqual(
      s.signups.map((r) => [r.path, r.locale, r.copy, r.privacyLink]),
      [
        [PAGE, 'en', 'draft', false],
        [PAGE, 'hu', 'published', true],
      ],
    );
    assert.ok(!JSON.stringify(newsletterStatusAnswer(s)).includes('xkeysib-invented'), 'the key value never leaves');
    const incomplete = await newsletterStatus({ store: t.store, env: {}, provider: () => fp.p, privacyNoticePublished: async () => true });
    assert.deepEqual([incomplete.state, incomplete.missing, incomplete.next.code], ['incomplete', ['STUDIO_NEWSLETTER_API_KEY'], 'newsletter.complete']);
  } finally {
    t.done();
  }
});

test('NT-03 the signup into the draft: refused while off; saved through the page save; null takes it off', async () => {
  const notice = { [lapKulcs('adatkezeles', 'hu')]: page({}, 'adatkezeles') };
  const off = await setup({ module: false, docs: { ...notice, [draftKulcs(PAGE, 'hu')]: page() } });
  const on = await setup({ module: true, docs: { ...notice, [draftKulcs(PAGE, 'hu')]: page() } });
  const f = (store: typeof on.store, env: Record<string, string>) => ({ store, subject: subject(), audit: { backend: createMemoryAuditBackend() }, env });
  try {
    const r0 = await setNewsletterSignup(f(off.store, ENV), { page: PAGE, block: 'contact', signup: SIGNUP });
    assert.equal(r0.ok, false);
    assert.equal(!r0.ok && r0.error, 'not_configured');

    const r1 = await setNewsletterSignup(f(on.store, {}), { page: PAGE, block: 'contact', signup: SIGNUP });
    assert.equal(r1.ok, true, JSON.stringify(r1));
    assert.equal(r1.ok && r1.moduleReady, false, 'incomplete: saved, and the answer says publishing waits');
    const draft = JSON.parse(new TextDecoder().decode((await on.store.read(draftKulcs(PAGE, 'hu')))!.bytes)) as PageDocument;
    assert.deepEqual((draft.blocks[0]!.props as { newsletter?: unknown }).newsletter, SIGNUP);
    assert.equal(await on.store.read(lapKulcs(PAGE, 'hu')), null, 'nothing published');

    const bad = await setNewsletterSignup(f(on.store, ENV), { page: PAGE, block: 'contact', signup: { ...SIGNUP, extra: 1 } as never });
    assert.equal(!bad.ok && bad.error, 'bad_request');
    const noBlock = await setNewsletterSignup(f(on.store, ENV), { page: PAGE, block: 'hero', signup: SIGNUP });
    assert.equal(!noBlock.ok && noBlock.error, 'ismeretlen_blokk');

    const r2 = await setNewsletterSignup(f(on.store, ENV), { page: PAGE, block: 'contact', signup: null });
    assert.equal(r2.ok && r2.removed, true);
    const after = JSON.parse(new TextDecoder().decode((await on.store.read(draftKulcs(PAGE, 'hu')))!.bytes)) as PageDocument;
    assert.equal('newsletter' in (after.blocks[0]!.props as object), false);
  } finally {
    off.done();
    on.done();
  }
});

test('NT-04 remove without a plan id: a plan naming the list; the adapter`s remove is not called', async () => {
  const t = await setup({ module: true });
  const fp = fakeProvider();
  const backend = createMemoryAuditBackend();
  try {
    const r = await removeSubscriber({ store: t.store, env: ENV, provider: () => fp.p, privacyNoticePublished: async () => true, subject: subject(), audit: { backend } }, { email: EMAIL });
    assert.equal(r.ok && r.phase, 'plan');
    assert.equal(r.ok && r.phase === 'plan' && r.listName, 'Ügyfelek');
    assert.deepEqual(fp.calls, ['status']);
    assert.equal(backend.entries.length, 0);
    const next = String(removeSubscriberAnswer(r).nextStep);
    assert.match(next, /#7 /, 'the sentence names the list by its id');
    assert.doesNotMatch(next, /Ügyfelek/, 'the provider\'s list name stays in its own field, out of the instruction');
    assert.ok(!JSON.stringify(removeSubscriberAnswer(r)).includes(EMAIL), 'the answer does not echo the address');
  } finally {
    t.done();
  }
});

test('NT-05 remove with the plan id: one remove call, the audit records newsletter.remove with a hash, not the address', async () => {
  const t = await setup({ module: true });
  const fp = fakeProvider();
  const backend = createMemoryAuditBackend();
  const now = new Date('2026-12-04T10:00:00Z');
  const d = { store: t.store, env: ENV, provider: () => fp.p, privacyNoticePublished: async () => true, subject: subject(), audit: { backend }, now: () => now };
  try {
    const plan = await removeSubscriber(d, { email: EMAIL });
    assert.ok(plan.ok && plan.phase === 'plan');
    const r = await removeSubscriber(d, { email: EMAIL, planId: plan.planId });
    assert.deepEqual(r, { ok: true, phase: 'done', found: true, listId: 7 });
    assert.deepEqual(fp.calls, ['status', `remove:${EMAIL}`]);
    // the pending entry and its outcome
    assert.deepEqual(
      backend.entries.map((e) => [e.action, e.resource, e.outcome]),
      [
        ['newsletter.remove', `newsletter#${addressHash(EMAIL)}`, 'pending'],
        ['newsletter.remove', `newsletter#${addressHash(EMAIL)}`, 'ok'],
      ],
    );
    assert.ok(!JSON.stringify(backend.entries).includes(EMAIL), 'the address never reaches the audit');
  } finally {
    t.done();
  }
});

test('NT-06 the plan id: bound to the address and the list, valid for 15 minutes, a forged one refused', () => {
  const s = ENV.STUDIO_SESSION_SECRET;
  const at = new Date('2026-12-04T10:00:00Z');
  const id = removePlanId(s, EMAIL, 7, at);
  assert.equal(removePlanValid(id, s, EMAIL, 7, new Date(at.getTime() + 14 * 60_000)), true);
  assert.equal(removePlanValid(id, s, EMAIL.toUpperCase(), 7, at), true, 'case does not make another address');
  assert.equal(removePlanValid(id, s, EMAIL, 7, new Date(at.getTime() + 15 * 60_000)), false, 'expired');
  assert.equal(removePlanValid(id, s, 'mas@example.test', 7, at), false, 'another address');
  assert.equal(removePlanValid(id, s, EMAIL, 8, at), false, 'another list');
  assert.equal(removePlanValid(id, 'other-secret', EMAIL, 7, at), false, 'another secret');
  assert.equal(removePlanValid(`${id.split('.')[0]}.${'0'.repeat(32)}`, s, EMAIL, 7, at), false, 'forged signature');
  assert.equal(removePlanValid('garbage', s, EMAIL, 7, at), false);
});

test('NT-07 remove refusals: no publish right, a bad address, no secret, module off; a provider failure audits as failed', async () => {
  const t = await setup({ module: true });
  const off = await setup({ module: false });
  try {
    const base = (over: Record<string, unknown> = {}) => ({
      store: t.store,
      env: ENV,
      provider: () => fakeProvider().p,
      privacyNoticePublished: async () => true,
      subject: subject(),
      audit: { backend: createMemoryAuditBackend() },
      ...over,
    });
    const codes = [
      await removeSubscriber(base({ subject: subject('szerkeszto' as EditorRole) }), { email: EMAIL }),
      await removeSubscriber(base(), { email: 'not-an-address' }),
      await removeSubscriber(base({ env: { STUDIO_NEWSLETTER_API_KEY: 'xkeysib-invented' } }), { email: EMAIL }),
      await removeSubscriber(base({ store: off.store }), { email: EMAIL }),
    ].map((r) => (r.ok ? 'ok' : r.error));
    assert.deepEqual(codes, ['missing_capability', 'bad_request', 'not_configured', 'not_configured']);

    const backend = createMemoryAuditBackend();
    const failing = fakeProvider({ removeFails: true });
    const now = new Date('2026-12-04T10:00:00Z');
    const d = base({ provider: () => failing.p, audit: { backend }, now: () => now });
    const plan = await removeSubscriber(d, { email: EMAIL });
    assert.ok(plan.ok && plan.phase === 'plan');
    const r = await removeSubscriber(d, { email: EMAIL, planId: plan.planId });
    assert.equal(!r.ok && r.error, 'service_unavailable');
    assert.equal(backend.entries.at(-1)?.outcome, 'failed');
  } finally {
    t.done();
    off.done();
  }
});
