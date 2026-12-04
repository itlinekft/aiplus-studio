import { test } from 'node:test';
import assert from 'node:assert/strict';

import { adatkezelesHianyzik } from '../urlap/mezok.ts';
import { hasNewsletter, newsletterErrors, newsletterOf, newsletterPrivacyMissing } from './block.ts';

const OK = { heading: 'Iratkozz fel', privacy: { href: '/adatkezeles', label: 'Adatkezelési tájékoztató' } };

test('a minimal signup is valid; every key is optional except the privacy link', () => {
  assert.deepEqual(newsletterErrors(OK), []);
  assert.deepEqual(newsletterErrors({ ...OK, text: 'Havonta egy levél.', nameField: true, button: 'Feliratkozom' }), []);
  assert.deepEqual(newsletterErrors({ privacy: { href: 'https://example.test/adatvedelem', label: 'Adatvédelem' } }), []);
});

test('an unknown key is refused, naming the key, never the value', () => {
  const e = newsletterErrors({ ...OK, listId: 'very-secret-looking-value' });
  assert.equal(e.length, 1);
  assert.match(e[0]!, /listId/);
  assert.doesNotMatch(e[0]!, /very-secret/);
});

test('limits: heading 80, text 300, button 40, privacy label 80; empty texts refused', () => {
  assert.equal(newsletterErrors({ ...OK, heading: 'x'.repeat(81) }).length, 1);
  assert.equal(newsletterErrors({ ...OK, text: 'x'.repeat(301) }).length, 1);
  assert.equal(newsletterErrors({ ...OK, button: 'x'.repeat(41) }).length, 1);
  assert.equal(newsletterErrors({ ...OK, heading: '  ' }).length, 1);
  assert.equal(newsletterErrors({ ...OK, privacy: { href: '/adatkezeles', label: 'x'.repeat(81) } }).length, 1);
  assert.equal(newsletterErrors({ ...OK, nameField: 'yes' }).length, 1);
});

test('the privacy link: required, a site path or an https address, closed keys', () => {
  assert.equal(newsletterErrors({ heading: 'H' }).length, 1);
  assert.equal(newsletterErrors({ ...OK, privacy: { href: 'javascript:alert(1)', label: 'L' } }).length, 1);
  assert.equal(newsletterErrors({ ...OK, privacy: { href: '/adatkezeles', label: 'L', target: '_blank' } }).length, 1);
  assert.equal(newsletterErrors('not an object').length, 1);
});

test('newsletterOf: only a contact type with a valid signup', () => {
  assert.deepEqual(newsletterOf('contact-section', { heading: 'K', newsletter: OK }), OK);
  assert.equal(newsletterOf('landing-contact', { newsletter: { heading: 'H' } }), null);
  assert.equal(newsletterOf('content-section', { newsletter: OK }), null);
  assert.equal(newsletterOf('contact-section', { heading: 'K' }), null);
});

test('newsletterPrivacyMissing: missing, invalid or a home-page placeholder; the form check is not affected', () => {
  assert.equal(newsletterPrivacyMissing('contact-section', { newsletter: OK }), false);
  assert.equal(newsletterPrivacyMissing('contact-section', { newsletter: { heading: 'H' } }), true);
  assert.equal(newsletterPrivacyMissing('contact-section', { newsletter: { privacy: { href: '/', label: 'L' } } }), true);
  assert.equal(newsletterPrivacyMissing('contact-section', { newsletter: { privacy: { href: '/#', label: 'L' } } }), true);
  assert.equal(newsletterPrivacyMissing('contact-section', { heading: 'K' }), false, 'no signup, nothing missing');
  // a block with a good form link and a signup without one: the form's own check still says the form is fine
  const both = { urlap: { adatkezeles: { href: '/adatkezeles', cimke: 'Adatkezelés' } }, newsletter: { heading: 'H' } };
  assert.equal(adatkezelesHianyzik('contact-section', both), false);
  assert.equal(newsletterPrivacyMissing('contact-section', both), true);
  assert.equal(hasNewsletter('contact-section', both), true);
});
