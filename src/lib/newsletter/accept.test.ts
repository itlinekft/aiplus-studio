import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { PageDocument } from '../blocks/block-model.ts';
import { createThrottle } from '../studio/login-throttle.ts';
import type { NewsletterProvider, SubscribeContact, SubscribeResult } from './adapter.ts';
import { NEWSLETTER_ADDRESS_LIMIT, NEWSLETTER_BODY_MAX, NEWSLETTER_LIMIT, acceptSubscription, addressLimitKey, parseNewsletterBody, type AcceptDeps } from './accept.ts';
import type { NewsletterState } from './state.ts';

// Invented data only.
const SIGNUP = { heading: 'Hírlevél', nameField: true, privacy: { href: '/adatkezeles', label: 'Adatkezelés' } };
const PUBLISHED = {
  path: 'kapcsolat',
  template: 'l5-explainer',
  allow: ['contact-section'],
  blocks: [
    { id: 'hirlevel', type: 'contact-section', props: { heading: 'Kapcsolat', newsletter: SIGNUP } },
    { id: 'csak-kartya', type: 'contact-section', props: { heading: 'Kapcsolat' } },
  ],
} as unknown as PageDocument;
const GOOD = { page: '/kapcsolat', locale: 'hu', block: 'hirlevel', email: 'minta.anna@example.test', name: 'Minta Anna', consent: true, trackingConsent: true };

const READY: NewsletterState = {
  state: 'ready',
  key: 'xkeysib-invented',
  settings: { provider: 'brevo', listId: 7, doubleOptIn: true, doiTemplateId: 12, confirmPath: '/hirlevel-megerositve', trackingConsent: 'ask' },
};

function deps(over: Partial<AcceptDeps> = {}, answer: SubscribeResult = { ok: true, state: 'pending_confirmation' }) {
  const log: string[] = [];
  const sent: SubscribeContact[] = [];
  const provider: NewsletterProvider = {
    subscribe: async (c) => (sent.push(c), answer),
    remove: async () => ({ ok: true, found: true }),
    status: async () => ({ ok: false, reason: 'unreachable' }),
  };
  const d: AcceptDeps = {
    document: async (path, locale) => (path === 'kapcsolat' && locale !== 'de' ? PUBLISHED : null),
    locales: ['hu', 'en'],
    limit: createThrottle(NEWSLETTER_LIMIT),
    addressLimit: createThrottle(NEWSLETTER_ADDRESS_LIMIT),
    state: async () => READY,
    provider: () => provider,
    confirmUrl: (locale, path) => `https://example.test${locale === 'hu' ? '' : `/${locale}`}${path}/`,
    host: 'example.test',
    log: (l) => log.push(l),
    ...over,
  };
  return { d, log, sent };
}

const noPersonalData = (log: string[]) => {
  const all = log.join('\n');
  assert.doesNotMatch(all, /minta\.anna|Minta Anna|xkeysib/);
};

test('NA-01 a subscription with double opt-in reaches the adapter once and answers pending_confirmation', async () => {
  const { d, log, sent } = deps();
  assert.deepEqual(await acceptSubscription(GOOD, '1.2.3.4', d), { status: 200, body: { ok: true, state: 'pending_confirmation' } });
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0], {
    email: 'minta.anna@example.test',
    name: 'Minta Anna',
    locale: 'hu',
    trackingConsent: true,
    source: '/kapcsolat',
    confirmUrl: 'https://example.test/hirlevel-megerositve/',
  });
  assert.deepEqual(log, ['[newsletter] accepted host=example.test state=pending_confirmation']);
  noPersonalData(log);
});

test('NA-02 direct subscription answers subscribed; an English page carries its locale and prefix', async () => {
  const direct: NewsletterState = { ...READY, settings: { ...READY.settings, doubleOptIn: false, doiTemplateId: null, confirmPath: null } } as NewsletterState;
  const { d, sent } = deps({ state: async () => direct }, { ok: true, state: 'subscribed' });
  assert.deepEqual(await acceptSubscription({ ...GOOD, locale: 'en' }, '1.2.3.4', d), { status: 200, body: { ok: true, state: 'subscribed' } });
  assert.equal(sent[0]!.locale, 'en');
  assert.equal(sent[0]!.confirmUrl, '');
  const two = deps();
  await acceptSubscription({ ...GOOD, locale: 'en' }, '1.2.3.4', two.d);
  assert.equal(two.sent[0]!.confirmUrl, 'https://example.test/en/hirlevel-megerositve/');
});

test('NA-03 the honeypot answers accepted, sends nothing, logs trap', async () => {
  const { d, log, sent } = deps();
  assert.deepEqual(await acceptSubscription({ ...GOOD, _trap: 'x' }, '1.2.3.4', d), { status: 200, body: { ok: true } });
  assert.equal(sent.length, 0);
  assert.deepEqual(log, ['[newsletter] trap host=example.test']);
});

test('NA-04 a draft-only block, a block without a signup, an unknown page or locale: unknown_signup', async () => {
  const { d, sent } = deps();
  const bodies = [{ ...GOOD, block: 'csak-a-draftban' }, { ...GOOD, block: 'csak-kartya' }, { ...GOOD, page: '/mas' }, { ...GOOD, locale: 'de' }, { ...GOOD, page: 'kapcsolat' }, null, []];
  for (const [i, body] of bodies.entries()) {
    assert.deepEqual(await acceptSubscription(body, `10.0.0.${i}`, d), { status: 400, body: { code: 'unknown_signup' } });
  }
  assert.equal(sent.length, 0);
});

test('NA-05 no consent: consent_missing; a bad address or name: bad_field naming the field', async () => {
  const { d, sent } = deps();
  assert.deepEqual(await acceptSubscription({ ...GOOD, consent: false }, '1.2.3.4', d), { status: 400, body: { code: 'consent_missing' } });
  assert.deepEqual(await acceptSubscription({ ...GOOD, consent: 'true' }, '1.2.3.4', d), { status: 400, body: { code: 'consent_missing' } });
  assert.deepEqual(await acceptSubscription({ ...GOOD, email: 'nem-cim' }, '1.2.3.4', d), { status: 400, body: { code: 'bad_field', field: 'email' } });
  const more = deps();
  assert.deepEqual(await acceptSubscription({ ...GOOD, name: 'x'.repeat(121) }, '1.2.3.5', more.d), { status: 400, body: { code: 'bad_field', field: 'name' } });
  assert.equal(sent.length + more.sent.length, 0);
});

test('NA-06 the tracking setting off forces OPEN_TRACKING_CONSENT false; unticked stays false', async () => {
  const off: NewsletterState = { ...READY, settings: { ...READY.settings, trackingConsent: 'off' } } as NewsletterState;
  const a = deps({ state: async () => off });
  await acceptSubscription(GOOD, '1.2.3.4', a.d);
  assert.equal(a.sent[0]!.trackingConsent, false);
  const b = deps();
  await acceptSubscription({ ...GOOD, trackingConsent: false }, '1.2.3.4', b.d);
  assert.equal(b.sent[0]!.trackingConsent, false);
});

test('NA-07 a name is sent only where the block asks for it', async () => {
  const noName = { ...PUBLISHED, blocks: [{ id: 'hirlevel', type: 'contact-section', props: { heading: 'K', newsletter: { ...SIGNUP, nameField: false } } }] } as unknown as PageDocument;
  const { d, sent } = deps({ document: async () => noName });
  await acceptSubscription(GOOD, '1.2.3.4', d);
  assert.equal('name' in sent[0]!, false);
});

test('NA-08 no key: unavailable, the log names the variable and nothing personal', async () => {
  const { d, log, sent } = deps({ state: async () => ({ state: 'incomplete', missing: ['STUDIO_NEWSLETTER_API_KEY'] }) });
  assert.deepEqual(await acceptSubscription(GOOD, '1.2.3.4', d), { status: 503, body: { code: 'unavailable' } });
  assert.equal(sent.length, 0);
  assert.deepEqual(log, ['[newsletter] unavailable host=example.test missing=STUDIO_NEWSLETTER_API_KEY']);
  noPersonalData(log);
});

test('NA-09 module off: unavailable (modules-off run)', async () => {
  const { d, log } = deps({ state: async () => ({ state: 'off', unreadable: false }) });
  assert.deepEqual(await acceptSubscription(GOOD, '1.2.3.4', d), { status: 503, body: { code: 'unavailable' } });
  assert.deepEqual(log, ['[newsletter] unavailable host=example.test cause=off']);
});

test('NA-10 the provider fails: unavailable with provider=http-500, never success', async () => {
  const { d, log } = deps({}, { ok: false, reason: 'http', status: 500 });
  assert.deepEqual(await acceptSubscription(GOOD, '1.2.3.4', d), { status: 503, body: { code: 'unavailable' } });
  assert.deepEqual(log, ['[newsletter] unavailable host=example.test provider=http-500']);
  const u = deps({}, { ok: false, reason: 'unreachable' });
  await acceptSubscription(GOOD, '1.2.3.4', u.d);
  assert.deepEqual(u.log, ['[newsletter] unavailable host=example.test provider=unreachable']);
});

test('NA-11 the per-IP limit: the sixth request in the window is too_many and reads no page', async () => {
  let reads = 0;
  const { d } = deps({ document: async () => (reads++, PUBLISHED) });
  // a different e-mail address each time, so only the per-IP limit can trip
  const at = (i: number) => ({ ...GOOD, email: `minta${i}@example.test` });
  for (let i = 0; i < 5; i++) assert.equal((await acceptSubscription(at(i), '9.9.9.9', d)).status, 200);
  assert.deepEqual(await acceptSubscription(at(5), '9.9.9.9', d), { status: 429, body: { code: 'too_many' } });
  assert.equal(reads, 5);
  assert.equal((await acceptSubscription(at(6), '9.9.9.8', d)).status, 200, 'another IP is not limited');
});

test('NA-12 the provider gets the resolved page path as the signup source, never the raw field', async () => {
  const { d, sent } = deps();
  const a = await acceptSubscription({ ...GOOD, page: '//kapcsolat//' }, '198.51.100.12', d);
  assert.equal(a.status, 200);
  assert.equal(sent[0]!.source, '/kapcsolat');
  // a query suffix does not resolve to a published page, so nothing reaches the provider
  const q = deps();
  assert.deepEqual((await acceptSubscription({ ...GOOD, page: '/kapcsolat?x=1' }, '198.51.100.13', q.d)).body, { code: 'unknown_signup' });
  assert.equal(q.sent.length, 0);
});

test('NA-13 the route body: empty, oversized, non-JSON or not an object answers the closed unknown_signup, nothing echoed', async () => {
  for (const raw of ['', 'x'.repeat(NEWSLETTER_BODY_MAX + 1), '{ not json', '[1,2]', '"text"', 'null']) {
    const { d, sent } = deps();
    const a = await acceptSubscription(parseNewsletterBody(raw), '198.51.100.20', d);
    assert.equal(a.status, 400, raw.slice(0, 20));
    assert.deepEqual(a.body, { code: 'unknown_signup' });
    assert.equal(sent.length, 0);
  }
  const ok = deps();
  const a = await acceptSubscription(parseNewsletterBody(JSON.stringify(GOOD)), '198.51.100.21', ok.d);
  assert.deepEqual([a.status, a.body], [200, { ok: true, state: 'pending_confirmation' }]);
  // a provider failure is a 503 with the closed code only
  const bad = deps({}, { ok: false, reason: 'http', status: 500 });
  const f = await acceptSubscription(parseNewsletterBody(JSON.stringify(GOOD)), '198.51.100.22', bad.d);
  assert.deepEqual([f.status, f.body], [503, { code: 'unavailable' }]);
});

test('NA-14 the per-address limit: the fourth request for one address in a day is too_many from any IP, keyed on a hash', async () => {
  const { d, sent, log } = deps();
  for (let i = 0; i < 3; i++) assert.equal((await acceptSubscription(GOOD, `198.51.100.${30 + i}`, d)).status, 200);
  const fourth = await acceptSubscription({ ...GOOD, email: ' MINTA.Anna@example.test ' }, '198.51.100.40', d);
  assert.deepEqual([fourth.status, fourth.body], [429, { code: 'too_many' }], 'case and spaces do not make a new address');
  assert.equal(sent.length, 3);
  assert.equal((await acceptSubscription({ ...GOOD, email: 'masik.bela@example.test' }, '198.51.100.41', d)).status, 200, 'another address is not limited');
  assert.match(addressLimitKey(GOOD.email), /^newsletter-addr:[0-9a-f]{32}$/);
  assert.ok(!addressLimitKey(GOOD.email).includes('minta'));
  noPersonalData(log);
});

test('NA-15 a site that cannot take a signup spends none of the address tries; the provider call does', async () => {
  const off = deps({ state: async () => ({ state: 'off', unreadable: false }) });
  for (let i = 0; i < 5; i++) assert.equal((await acceptSubscription(GOOD, `198.51.100.${50 + i}`, off.d)).status, 503);
  assert.equal(off.d.addressLimit.tryConsume(addressLimitKey(GOOD.email)), true, 'module off: the address still has its tries');
});
