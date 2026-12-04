import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { NewsletterState } from '../../lib/newsletter/state.ts';
import { URLAP_VEGPONT } from '../urlap/bekuldes.ts';
import { NEWSLETTER_ENDPOINT } from './answer.ts';
import { SIGNUP_TEXT_KEYS, signupData } from './signup-data.ts';

// `studio-newsletter` D7, spec „The visitor sees the form only where it can work". Invented data only.
const SIGNUP = { heading: ' Hírlevél ', nameField: true, privacy: { href: '/adatkezeles', label: 'Adatkezelés' } };
const INPUT = { newsletter: SIGNUP, locale: 'hu', page: '/kapcsolat', block: 'b1' };
const READY: NewsletterState = {
  state: 'ready',
  key: 'xkeysib-invented',
  settings: { provider: 'brevo', listId: 7, doubleOptIn: true, doiTemplateId: 12, confirmPath: '/hirlevel-megerositve', trackingConsent: 'ask' },
};
const t = (k: string) => `T:${k}`;

test('SD-01 ready module and a valid signup: the form data, trimmed, with the catalogue sentences', () => {
  const d = signupData(INPUT, READY, t);
  assert.ok(d);
  assert.equal(d.heading, 'Hírlevél');
  assert.equal(d.askTracking, true);
  assert.equal(d.texts.button, 'T:button', 'no own button text: the catalogue default');
  assert.deepEqual(Object.keys(d.texts).sort(), [...SIGNUP_TEXT_KEYS].sort());
  assert.equal(signupData({ ...INPUT, newsletter: { ...SIGNUP, button: 'Feliratkozom' } }, READY, t)!.texts.button, 'Feliratkozom');
});

test('SD-02 module switched off or incomplete after publishing: no form, so the rest of the block renders alone', () => {
  assert.equal(signupData(INPUT, { state: 'off', unreadable: false }, t), null);
  assert.equal(signupData(INPUT, { state: 'off', unreadable: true }, t), null);
  assert.equal(signupData(INPUT, { state: 'incomplete', missing: ['STUDIO_NEWSLETTER_API_KEY'] }, t), null);
});

test('SD-03 no signup, an invalid one, or a block without an id: no form even while ready', () => {
  assert.equal(signupData({ ...INPUT, newsletter: undefined }, READY, t), null);
  assert.equal(signupData({ ...INPUT, newsletter: { heading: 'x' } as never }, READY, t), null, 'no privacy link');
  assert.equal(signupData({ ...INPUT, block: undefined }, READY, t), null);
});

test('SD-04 tracking setting off: no separate tracking box', () => {
  const off: NewsletterState = { ...READY, settings: { ...READY.settings, trackingConsent: 'off' } };
  assert.equal(signupData(INPUT, off, t)!.askTracking, false);
});

test('SD-05 a signup beside the contact form posts to its own endpoint, never the form\'s', () => {
  assert.notEqual(NEWSLETTER_ENDPOINT, URLAP_VEGPONT);
  assert.equal(NEWSLETTER_ENDPOINT, '/api/newsletter/');
});
