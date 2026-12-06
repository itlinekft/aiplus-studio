// Prior consent for the measurement cookies (Eht. 155. § (4), the `consent-analytics` spec). GA may load
// ONLY after an explicit „Elfogadom”; these pin the decision, the stored choice, the withdrawal and the
// Consent Mode signals the bar relies on. Ported from the reference site, made tenant-neutral.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  gaTorloSorok,
  gtagIndito,
  HOZZAJARULAS_MAX_AGE,
  meresBetoltheto,
  meresKore,
  olvasValasz,
  sendLeadEvent,
  sutiSavKell,
  sutiSzovegKulcs,
  valaszSor,
} from './suti-hozzajarulas.ts';

const HIRDETES = ['ad_storage', 'ad_user_data', 'ad_personalization'] as const;

test('SH1 GA loads only after an explicit accept, and only with a measurement id', () => {
  assert.equal(meresBetoltheto(null, 'G-TEST'), false, 'no choice yet: GA must not load');
  assert.equal(meresBetoltheto('elutasit', 'G-TEST'), false, 'declined: GA must not load');
  assert.equal(meresBetoltheto('elfogad', 'G-TEST'), true, 'accepted: GA loads');
  assert.equal(meresBetoltheto('elfogad', null), false, 'no id (preview, localhost): never');
});

test('SH2 the stored choice: only the two known values count; anything else is no choice', () => {
  assert.equal(olvasValasz(''), null);
  assert.equal(olvasValasz('a=1; suti_hozzajarulas=elfogad; b=2'), 'elfogad');
  assert.equal(olvasValasz('suti_hozzajarulas=elutasit'), 'elutasit');
  assert.equal(olvasValasz('suti_hozzajarulas=yes'), null);
  assert.equal(olvasValasz('xsuti_hozzajarulas=elfogad'), null);
});

test('SH3 the choice cookie: first-party, whole site, 180 days, Secure on https', () => {
  assert.equal(HOZZAJARULAS_MAX_AGE, 15552000);
  assert.equal(valaszSor('elfogad', true), 'suti_hozzajarulas=elfogad; Path=/; Max-Age=15552000; SameSite=Lax; Secure');
  assert.equal(valaszSor('elutasit', false), 'suti_hozzajarulas=elutasit; Path=/; Max-Age=15552000; SameSite=Lax');
});

test('SH4 withdrawal deletes every GA cookie on the host and its parent domains, nothing else', () => {
  const lines = gaTorloSorok('_ga=GA1.1.1; _ga_ABC=GS1; suti_hozzajarulas=elfogad; _gat=1', 'www.pelda.hu');
  assert.deepEqual(lines, [
    '_ga=; Path=/; Max-Age=0',
    '_ga=; Path=/; Max-Age=0; Domain=.www.pelda.hu',
    '_ga=; Path=/; Max-Age=0; Domain=.pelda.hu',
    '_ga_ABC=; Path=/; Max-Age=0',
    '_ga_ABC=; Path=/; Max-Age=0; Domain=.www.pelda.hu',
    '_ga_ABC=; Path=/; Max-Age=0; Domain=.pelda.hu',
  ]);
});

test('SH5 Consent Mode v2, statistics and ads: all four signals granted, set before config', () => {
  const js = gtagIndito('G-TEST', 'statisztika-hirdetes');
  const consent = js.indexOf("gtag('consent', 'default'");
  const config = js.indexOf("gtag('config', 'G-TEST')");
  assert.ok(consent >= 0, 'no consent default: Google Ads cannot use EEA conversions');
  assert.ok(config > consent, 'consent default must come before config');
  for (const signal of ['analytics_storage', ...HIRDETES]) {
    assert.match(js, new RegExp(`${signal}: 'granted'`), `${signal} must be granted`);
  }
});

test('SH6 withdrawal also deletes the Google Ads conversion linker cookie', () => {
  const lines = gaTorloSorok('_gcl_au=1.1.1; other=1', 'pelda.hu');
  assert.deepEqual(lines, ['_gcl_au=; Path=/; Max-Age=0', '_gcl_au=; Path=/; Max-Age=0; Domain=.pelda.hu']);
});

test('SH7 Consent Mode v2, statistics only: analytics granted, the three ad signals denied, before config', () => {
  // The bar names only statistics, so an accept must not grant ad measurement.
  const js = gtagIndito('G-TEST', 'statisztika');
  assert.equal(js, gtagIndito('G-TEST'), 'statistics only is the default scope');
  const consent = js.indexOf("gtag('consent', 'default'");
  assert.ok(consent >= 0 && js.indexOf("gtag('config', 'G-TEST')") > consent, 'consent default before config');
  assert.match(js, /analytics_storage: 'granted'/);
  for (const signal of HIRDETES) assert.match(js, new RegExp(`${signal}: 'denied'`), `${signal} must be denied`);
});

test('SH8 the id is interpolated into an inline script, so only a GA4 id is accepted', () => {
  assert.throws(() => gtagIndito("G-X'); alert(1); ('"), /not a GA4 measurement id/);
  assert.throws(() => gtagIndito('UA-1234-1'), /not a GA4 measurement id/);
});

test('SH9 per tenant: no GA id → no bar; the scope picks the wording and defaults to statistics', () => {
  assert.equal(sutiSavKell({ gaMeasurementId: null }), false, 'a tenant without GA shows no bar');
  assert.equal(sutiSavKell({ gaMeasurementId: 'G-TEST' }), true);
  assert.equal(meresKore({}), 'statisztika', 'an integraciok.ts written before the field reads as statistics only');
  assert.equal(meresKore({ meresKore: 'statisztika-hirdetes' }), 'statisztika-hirdetes');
  assert.equal(sutiSzovegKulcs('statisztika'), 'text');
  assert.equal(sutiSzovegKulcs('statisztika-hirdetes'), 'textAds');
});

const LEAD = { name: 'generate_lead', formId: 'b1', pagePath: '/kapcsolat' } as const;

/** Run `sendLeadEvent` in a fake page; returns the gtag calls. */
function sendIn(page: { flag?: boolean; cookie?: string; gtag?: boolean; throws?: boolean }, e: Parameters<typeof sendLeadEvent>[0] = LEAD): unknown[][] {
  const calls: unknown[][] = [];
  const g = globalThis as Record<string, unknown>;
  const gtag = (...a: unknown[]) => {
    if (page.throws) throw new Error('blocked');
    calls.push(a);
  };
  g.window = { ...(page.flag ? { studioLeadEvents: true } : {}), ...(page.gtag === false ? {} : { gtag }) };
  g.document = { cookie: page.cookie ?? 'suti_hozzajarulas=elfogad' };
  try {
    sendLeadEvent(e);
  } finally {
    delete g.window;
    delete g.document;
  }
  return calls;
}

test('LE1 accepted and switched on: one event with the block id and page path; a signup names its method', () => {
  assert.deepEqual(sendIn({ flag: true }), [['event', 'generate_lead', { form_id: 'b1', page_path: '/kapcsolat' }]]);
  assert.deepEqual(sendIn({ flag: true }, { ...LEAD, name: 'sign_up' }), [['event', 'sign_up', { form_id: 'b1', page_path: '/kapcsolat', method: 'newsletter' }]]);
});

test('LE2 declined, undecided, no GA, switched off, or no browser: nothing; a throwing gtag is swallowed', () => {
  assert.deepEqual(sendIn({ flag: true, cookie: 'suti_hozzajarulas=elutasit' }), []);
  assert.deepEqual(sendIn({ flag: true, cookie: '' }), []);
  assert.deepEqual(sendIn({ flag: true, gtag: false }), []);
  assert.deepEqual(sendIn({ flag: false }), []);
  assert.doesNotThrow(() => sendIn({ flag: true, throws: true }));
  assert.doesNotThrow(() => sendLeadEvent(LEAD));
});

test('LE3 the start script sets the flag only with lead events on', () => {
  assert.match(gtagIndito('G-TEST', 'statisztika', true), /window\.studioLeadEvents = true;/);
  assert.doesNotMatch(gtagIndito('G-TEST'), /studioLeadEvents/);
});
