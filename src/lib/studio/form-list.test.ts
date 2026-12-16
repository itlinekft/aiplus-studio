import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createFileStore } from '../content-store/store-file.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { erdeklodesLevel } from '../urlap/kuldes.ts';
import { formMail, listSiteForms, MAX_FORMS } from './form-list.ts';
import { listFormsAnswer } from './form-list-mcp.ts';
import { adatkezelesHiba, NEWSLETTER_PRIVACY_KEY } from './urlap-kapu.ts';

// `form-enquiries` 2.2 / 2.3 — the walk over the page documents for contact forms, on a throwaway store with invented
// page documents.

const SITE = 'Próba Kert';
const privacy = { href: '/adatkezeles', cimke: 'Adatkezelési tájékoztató' };
const contact = (id: string, urlap: unknown, type = 'contact-section') => ({ id, type, props: { urlap } });

function env(files: Record<string, unknown>) {
  const root = mkdtempSync(join(tmpdir(), 'itstudio-forms-'));
  mkdirSync(join(root, 'pages'));
  mkdirSync(join(root, 'pages-draft'));
  for (const [key, doc] of Object.entries(files)) writeFileSync(join(root, key), typeof doc === 'string' ? doc : JSON.stringify(doc));
  return { store: createFileStore(root), done: () => rmSync(root, { recursive: true, force: true }) };
}

test('2.2 lists the contact forms of published and draft pages, every language, with fields and the privacy link', async () => {
  const e = env({
    'pages/kapcsolat.hu.json': { blocks: [contact('b1', { mezok: [{ fajta: 'nev', kotelezo: true }, { fajta: 'uzenet', cimke: 'Miben segíthetünk?' }], adatkezeles: privacy })] },
    'pages/kapcsolat.en.json': { blocks: [contact('b1', {})] },
    'pages-draft/landing.hu.json': { blocks: [{ id: 'h', type: 'hero', props: { urlap: {} } }, contact('k', { adatkezeles: privacy }, 'landing-contact')] },
    'pages/rossz.hu.json': '{ not json',
  });
  try {
    const r = await listSiteForms(e.store, { siteName: SITE });
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    assert.equal(r.skipped, 1);
    assert.equal(r.forms.length, 3, 'a non-contact block with urlap is not a form');
    const hu = r.forms.find((f) => f.path === 'kapcsolat' && f.locale === 'hu')!;
    assert.deepEqual([hu.in, hu.valid, hu.privacyLink], ['published', true, true]);
    assert.deepEqual(hu.fields, [{ kind: 'nev', label: 'Név', ownLabel: false, required: true }, { kind: 'uzenet', label: 'Miben segíthetünk?', ownLabel: true, required: false }]);
    const en = r.forms.find((f) => f.locale === 'en')!;
    assert.equal(en.privacyLink, false);
    assert.deepEqual(en.fields.map((f) => f.kind), ['nev', 'email', 'uzenet'], 'no declared fields: the default three');
    const draft = r.forms.find((f) => f.in === 'draft')!;
    assert.deepEqual([draft.path, draft.blockType], ['landing', 'landing-contact']);
    assert.equal(r.mail.storedOnSite, false);
    assert.doesNotMatch(JSON.stringify(r), /Miben segíthetünk\?.*ertek|"ertek"/, 'no enquiry content');
  } finally {
    e.done();
  }
});

test('2.2 a malformed form is listed as not valid; filters narrow; an unknown language is refused', async () => {
  const e = env({
    'pages/kapcsolat.hu.json': { blocks: [contact('b1', { mezok: 'nem lista' })] },
    'pages/rolunk.hu.json': { blocks: [contact('b2', {})] },
  });
  try {
    const r = await listSiteForms(e.store, { siteName: SITE, path: '/kapcsolat/', locale: 'hu' });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.forms.length, 1);
    assert.equal(r.forms[0]!.valid, false);
    assert.equal(typeof r.forms[0]!.problem, 'string');
    assert.deepEqual(r.forms[0]!.fields, []);
    const bad = await listSiteForms(e.store, { siteName: SITE, locale: 'xx' });
    assert.equal(!bad.ok && bad.error, 'ismeretlen_nyelv');
    assert.match(String(listFormsAnswer(bad).nextStep), /message/);
  } finally {
    e.done();
  }
});

test('2.2 the cap: at most MAX_FORMS forms, then truncated', async () => {
  const blocks = Array.from({ length: MAX_FORMS + 3 }, (_, i) => contact(`b${i}`, {}));
  const e = env({ 'pages/sok.hu.json': { blocks } });
  try {
    const r = await listSiteForms(e.store, { siteName: SITE });
    assert.ok(r.ok && r.forms.length === MAX_FORMS && r.truncated);
  } finally {
    e.done();
  }
});

test('2.3 the reported search finds the subject of the site\'s own enquiry mail; the answer carries a nextStep', async () => {
  const m = formMail(SITE);
  const mail = erdeklodesLevel({ oldalNev: SITE, host: 'proba.hu', oldal: '/kapcsolat', blokk: 'b1', mezok: [] });
  assert.equal(m.subject, mail.targy);
  assert.equal(m.search, `subject:"${mail.targy}"`);
  const none = listFormsAnswer({ ok: true, forms: [], mail: m, pages: 0, skipped: 0, truncated: false, scope: 's' });
  const some = listFormsAnswer({ ok: true, forms: [{ path: 'a', locale: 'hu', in: 'published', block: 'b', blockType: 'contact-section', valid: true, fields: [], privacyLink: true }], mail: m, pages: 1, skipped: 0, truncated: false, scope: 's' });
  assert.notEqual(none.nextStep, some.nextStep);
  assert.doesNotMatch(String(some.nextStep), /\[mcp\./);
});

test('studio-newsletter: a signup without its privacy link leaves the form\'s own link reported present; the publish is refused for the signup', async () => {
  const block = { id: 'b1', type: 'contact-section', props: { urlap: { adatkezeles: privacy }, newsletter: { heading: 'Hírlevél' } } };
  const e = env({ 'pages/kapcsolat.hu.json': { blocks: [block] } });
  try {
    const r = await listSiteForms(e.store, { siteName: SITE });
    assert.ok(r.ok, JSON.stringify(r));
    if (!r.ok) return;
    assert.equal(r.forms.length, 1);
    assert.equal(r.forms[0]!.privacyLink, true, 'the form keeps its own privacy link');
    const doc = { path: 'kapcsolat', blocks: [block] } as unknown as Parameters<typeof adatkezelesHiba>[0];
    assert.equal(adatkezelesHiba(doc, 'kapcsolat', 'hu'), resolveCopy(NEWSLETTER_PRIVACY_KEY, {}, 'hu'), 'the signup\'s missing link refuses the publish under its own sentence');
    const both = { ...block, props: { ...block.props, newsletter: { heading: 'Hírlevél', privacy: { href: '/adatkezeles', label: 'Adatkezelés' } } } };
    assert.equal(adatkezelesHiba({ ...doc, blocks: [both] } as typeof doc, 'kapcsolat', 'hu'), null);
  } finally {
    e.done();
  }
});

test('W2-4: listSiteForms exposes mailConfigured and privacy link, and listFormsAnswer warns when mail is off', async () => {
  const e = env({
    'pages/kapcsolat.hu.json': { blocks: [contact('b1', { mezok: [{ fajta: 'nev', kotelezo: true }], adatkezeles: privacy })] },
  });
  try {
    const r = await listSiteForms(e.store, { siteName: SITE, formMail: async () => false });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.mailConfigured, false);
    assert.deepEqual(r.forms[0]!.privacy, { href: '/adatkezeles', label: 'Adatkezelési tájékoztató' });
    const own = listFormsAnswer(r, { ownLine: true });
    assert.match(String(own.nextStep), /mailConfigured: false/);
    assert.match(String(own.nextStep), /állítsuk be az űrlap levélküldését/);
    const op = listFormsAnswer(r, { ownLine: false });
    assert.match(String(op.nextStep), /üzemeltető/);
  } finally {
    e.done();
  }
});
