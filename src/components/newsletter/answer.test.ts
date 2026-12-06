import { test } from 'node:test';
import assert from 'node:assert/strict';

import { NEWSLETTER_ENDPOINT, newsletterAnswer, submitNewsletter, type NewsletterSignupData, type NewsletterTexts } from './answer.ts';

// SELFTEST — `studio-newsletter` 5.2 (D7): the route's closed codes become fixed sentences; success only on 200 ok.
// Invented addresses only.

const T: NewsletterTexts = {
  email: 'E-mail-cím',
  name: 'Név',
  optional: 'nem kötelező',
  consent: 'Feliratkozom.',
  trackingConsent: 'Mérhetik.',
  button: 'Feliratkozom',
  sending: 'Küldés…',
  successPending: 'PENDING',
  successSubscribed: 'SUBSCRIBED',
  badEmail: 'BAD_EMAIL',
  badName: 'BAD_NAME',
  consentMissing: 'CONSENT',
  tooMany: 'TOO_MANY',
  unknownSignup: 'UNKNOWN',
  unavailable: 'UNAVAILABLE',
};

const DATA: NewsletterSignupData = {
  page: '/kapcsolat',
  locale: 'hu',
  block: 'contact',
  heading: null,
  text: null,
  nameField: false,
  askTracking: true,
  privacy: { href: '/adatkezeles', label: 'Adatkezelési tájékoztató' },
  texts: T,
};

test('NS-01 every closed code has its sentence; success only on 200 with ok, by the reported state', () => {
  const cases: [number, unknown, string, 'success' | 'error'][] = [
    [200, { ok: true, state: 'pending_confirmation' }, 'PENDING', 'success'],
    [200, { ok: true, state: 'subscribed' }, 'SUBSCRIBED', 'success'],
    [200, { ok: true }, 'PENDING', 'success'],
    [429, { code: 'too_many' }, 'TOO_MANY', 'error'],
    [400, { code: 'bad_field', field: 'email' }, 'BAD_EMAIL', 'error'],
    [400, { code: 'bad_field', field: 'name' }, 'BAD_NAME', 'error'],
    [400, { code: 'bad_field' }, 'BAD_EMAIL', 'error'],
    [400, { code: 'consent_missing' }, 'CONSENT', 'error'],
    [400, { code: 'unknown_signup' }, 'UNKNOWN', 'error'],
    [503, { code: 'unavailable' }, 'UNAVAILABLE', 'error'],
    [200, { ok: 'yes' }, 'UNAVAILABLE', 'error'],
    [500, null, 'UNAVAILABLE', 'error'],
    [502, 'gateway', 'UNAVAILABLE', 'error'],
  ];
  for (const [status, body, text, kind] of cases) assert.deepEqual(newsletterAnswer(status, body, T), { kind, text }, JSON.stringify([status, body]));
});

test('NS-02 the submit sends the closed body; no name unless the block asks; tracking only where it is asked', async () => {
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  const fake = (async (url: string, init: { body: string }) => {
    sent.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ ok: true, state: 'pending_confirmation' }), { status: 200 });
  }) as unknown as typeof fetch;
  const v = { email: 'anna@example.test', name: 'Anna', consent: true, trackingConsent: true, trap: '' };
  assert.deepEqual(await submitNewsletter(DATA, v, fake, '/kapcsolat/'), { kind: 'success', text: 'PENDING' });
  assert.equal(sent[0]!.url, NEWSLETTER_ENDPOINT);
  assert.deepEqual(sent[0]!.body, { page: '/kapcsolat', locale: 'hu', block: 'contact', email: 'anna@example.test', consent: true, trackingConsent: true, _trap: '' });

  await submitNewsletter({ ...DATA, nameField: true, askTracking: false }, v, fake, '/kapcsolat/');
  assert.equal(sent[1]!.body.name, 'Anna');
  assert.equal(sent[1]!.body.trackingConsent, false, 'the module records no tracking consent: the box is not shown, nothing is sent as true');
});

test('NS-03 a request that never arrives is unavailable, never a success', async () => {
  const down = (async () => {
    throw new TypeError('network');
  }) as unknown as typeof fetch;
  assert.deepEqual(await submitNewsletter(DATA, { email: 'a@example.test', consent: true, trackingConsent: false, trap: '' }, down, '/'), {
    kind: 'error',
    text: 'UNAVAILABLE',
  });
});

test('NS-04 a landing subpage rendered with the front page path sends the browser path (the contact form fix)', async () => {
  let body: Record<string, unknown> = {};
  const fake = (async (_u: string, init: { body: string }) => {
    body = JSON.parse(init.body);
    return new Response('{}', { status: 400 });
  }) as unknown as typeof fetch;
  await submitNewsletter({ ...DATA, page: '/', locale: 'en' }, { email: 'a@example.test', consent: true, trackingConsent: false, trap: '' }, fake, '/en/szolgaltatas/');
  assert.equal(body.page, '/szolgaltatas');
});

test('NL-LEAD one sign_up on success only; a throwing sender changes nothing', async () => {
  const seen: unknown[] = [];
  const count = (e: unknown) => void seen.push(e);
  const v = { email: 'a@example.test', consent: true, trackingConsent: false, trap: '' };
  const answers = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
  await submitNewsletter(DATA, v, answers(200, { ok: true, state: 'pending' }), '/kapcsolat/', count);
  assert.deepEqual(seen.map((e) => (e as { name: string; formId: string }).name), ['sign_up']);
  assert.equal((seen[0] as { formId: string }).formId, DATA.block);
  await submitNewsletter(DATA, v, answers(503, { code: 'unavailable' }), '/', count);
  assert.equal(seen.length, 1);
  const r = await submitNewsletter(DATA, v, answers(200, { ok: true }), '/', () => {
    throw new Error('x');
  });
  assert.equal(r.kind, 'success');
});
