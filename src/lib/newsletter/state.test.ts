import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { ReadResult } from '../integrations/document.ts';
import { newsletterConfirmUrl, newsletterState } from './state.ts';

const doc = (items: Record<string, { on: boolean; settings: Record<string, string> }>): ReadResult => ({ state: 'present', doc: { v: 1, items } });
const FULL = { provider: 'brevo', listId: '7', doiTemplateId: '12', confirmPath: '/hirlevel-megerositve' };
const KEY = { STUDIO_NEWSLETTER_API_KEY: 'xkeysib-invented' };

test('no document, no entry, or an entry turned off: off', () => {
  assert.deepEqual(newsletterState({ state: 'absent' }, KEY), { state: 'off', unreadable: false });
  assert.deepEqual(newsletterState(doc({}), KEY), { state: 'off', unreadable: false });
  assert.deepEqual(newsletterState(doc({ newsletter: { on: false, settings: FULL } }), KEY), { state: 'off', unreadable: false });
});

test('an unreadable document is the protected reading: off', () => {
  assert.deepEqual(newsletterState({ state: 'unreadable', reason: 'json' }, KEY), { state: 'off', unreadable: true });
});

test('modules off: GA and the newsletter both off reads off, with or without a key', () => {
  const both = doc({ ga4: { on: false, settings: {} }, newsletter: { on: false, settings: {} } });
  assert.equal(newsletterState(both, KEY).state, 'off');
  assert.equal(newsletterState(both, {}).state, 'off');
});

test('on without the key: incomplete, naming the variable', () => {
  assert.deepEqual(newsletterState(doc({ newsletter: { on: true, settings: FULL } }), {}), { state: 'incomplete', missing: ['STUDIO_NEWSLETTER_API_KEY'] });
  assert.deepEqual(newsletterState(doc({ newsletter: { on: true, settings: FULL } }), { STUDIO_NEWSLETTER_API_KEY: '  ' }), {
    state: 'incomplete',
    missing: ['STUDIO_NEWSLETTER_API_KEY'],
  });
});

test('on with double opt-in but no template or page: incomplete, naming the fields', () => {
  const r = newsletterState(doc({ newsletter: { on: true, settings: { provider: 'brevo', listId: '7' } } }), KEY);
  assert.deepEqual(r, { state: 'incomplete', missing: ['doiTemplateId', 'confirmPath'] });
});

test('ready with double opt-in', () => {
  const r = newsletterState(doc({ newsletter: { on: true, settings: FULL } }), KEY);
  assert.deepEqual(r, {
    state: 'ready',
    key: 'xkeysib-invented',
    settings: { provider: 'brevo', listId: 7, doubleOptIn: true, doiTemplateId: 12, confirmPath: '/hirlevel-megerositve', trackingConsent: 'ask' },
  });
});

test('ready without double opt-in needs no template, and tracking can be off', () => {
  const r = newsletterState(doc({ newsletter: { on: true, settings: { provider: 'brevo', listId: '3', doubleOptIn: 'off', trackingConsent: 'off' } } }), KEY);
  assert.equal(r.state, 'ready');
  if (r.state === 'ready') assert.deepEqual(r.settings, { provider: 'brevo', listId: 3, doubleOptIn: false, doiTemplateId: null, confirmPath: null, trackingConsent: 'off' });
});

test('the confirmation address: the default locale has no prefix, another locale does', () => {
  assert.equal(newsletterConfirmUrl('https://example.test', 'hu', 'hu', '/hirlevel-megerositve'), 'https://example.test/hirlevel-megerositve/');
  assert.equal(newsletterConfirmUrl('https://example.test/', 'en', 'hu', '/hirlevel-megerositve'), 'https://example.test/en/hirlevel-megerositve/');
  assert.equal(newsletterConfirmUrl('https://example.test', 'en', 'hu', '/koszonjuk/'), 'https://example.test/en/koszonjuk/');
});
