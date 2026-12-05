import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileStore } from '../content-store/store-file.ts';
import type { PageDocument } from '../blocks/block-model.ts';
import { allowFor } from '../blocks/templates.ts';
import { resolveCopy } from '../copy-resolver.ts';
import { draftKulcs, kozzetetelElesitesIrasok, kozzetetelIrasok } from './lap-mentes.ts';
import { ADATKEZELES_MONDAT, adatkezelesHiba, NEWSLETTER_PRIVACY_KEY } from './urlap-kapu.ts';

// SELFTEST — `first-tenant-fixes` 3.1 (D4): a contact form without a privacy link is not published.

const doc = (kapcsolat: Record<string, unknown>): PageDocument => ({
  path: 'kapcsolat',
  template: 'l5-explainer',
  allow: [...allowFor('l5-explainer')],
  seo: { title: 'Kapcsolat', description: 'Írj nekünk.' } as unknown as PageDocument['seo'],
  header: { title: 'Kapcsolat' },
  blocks: [{ id: 'contact', type: 'contact-section', props: { heading: 'Kapcsolat', ...kapcsolat } }],
});
const bajt = (s: string) => new TextEncoder().encode(s);

/** A store with `d` as the draft; `publikalt`: a form-less published version beside it (the publish+show path needs one). */
async function tarDrafttal(d: PageDocument, publikalt = false) {
  const gyoker = mkdtempSync(join(tmpdir(), 'itstudio-urlap-'));
  const store = createFileStore(gyoker);
  await store.commit(
    [
      { op: 'put', path: draftKulcs('kapcsolat', 'hu'), bytes: bajt(`${JSON.stringify(d, null, 2)}\n`) },
      ...(publikalt ? [{ op: 'put' as const, path: 'pages/kapcsolat.hu.json', bytes: bajt(`${JSON.stringify({ ...doc({}), publishAt: null }, null, 2)}\n`) }] : []),
    ],
    { message: 'seed' },
  );
  return { store, takarit: () => rmSync(gyoker, { recursive: true, force: true }) };
}

test('UK-01 a form without a privacy link is refused with the sentence that names the link; the page stays', async () => {
  const urlapos = doc({ urlap: { mezok: [{ fajta: 'nev', kotelezo: true, key: 'nev' }] } });
  const a = await tarDrafttal(urlapos);
  const b = await tarDrafttal(urlapos, true);
  try {
    for (const r of [await kozzetetelIrasok(a.store, 'kapcsolat', ['hu']), await kozzetetelElesitesIrasok(b.store, 'kapcsolat')]) {
      assert.equal(r.ok, false, JSON.stringify(r));
      assert.match(JSON.stringify(r), /adatkezelési tájékoztató linkje/);
    }
    assert.equal(await a.store.read('pages/kapcsolat.hu.json'), null, 'nothing was published');
  } finally {
    a.takarit();
    b.takarit();
  }
});

test('UK-02 with the privacy link the page publishes; a contact block without a form needs none', async () => {
  for (const kapcsolat of [{ urlap: { adatkezeles: { href: '/adatkezeles', cimke: 'Adatkezelési tájékoztató' } } }, {}]) {
    const { store, takarit } = await tarDrafttal(doc(kapcsolat));
    try {
      const r = await kozzetetelIrasok(store, 'kapcsolat', ['hu']);
      assert.equal(r.ok, true, JSON.stringify(r));
    } finally {
      takarit();
    }
  }
});

test('UK-03 the check alone: named blocks only, an empty link label is missing too', () => {
  assert.equal(adatkezelesHiba(doc({ urlap: {} }), 'kapcsolat', 'hu'), ADATKEZELES_MONDAT);
  assert.equal(adatkezelesHiba(doc({ urlap: { adatkezeles: { href: '/a', cimke: ' ' } } }), 'kapcsolat', 'hu'), ADATKEZELES_MONDAT);
  assert.equal(adatkezelesHiba(doc({}), 'kapcsolat', 'hu'), null);
});

test('UK-04 the refusal speaks the editor’s UI language; the Hungarian constant stays the hu sentence', () => {
  const en = adatkezelesHiba(doc({ urlap: {} }), 'kapcsolat', 'hu', 'en')!;
  assert.match(en, /^This page has a contact form, but no link to the privacy notice/);
  assert.notEqual(en, ADATKEZELES_MONDAT);
  assert.match(ADATKEZELES_MONDAT, /^Ezen a lapon kapcsolati űrlap van/);
});

test('UK-05 a signup without its privacy link gets its own sentence naming newsletter.privacy; a page missing both gets both', () => {
  const privacy = { href: '/adatkezeles', label: 'Adatkezelési tájékoztató' };
  const signupOnly = adatkezelesHiba(doc({ newsletter: { heading: 'Hírlevél' } }), 'kapcsolat', 'hu')!;
  assert.equal(signupOnly, resolveCopy(NEWSLETTER_PRIVACY_KEY, {}, 'hu'));
  assert.match(signupOnly, /^Ezen a lapon hírlevél-feliratkozás van/);
  assert.ok(signupOnly.includes('„newsletter.privacy”'), signupOnly);
  assert.ok(!signupOnly.includes('urlap.adatkezeles'), 'the way out names the signup field, not the form field');
  assert.ok(!signupOnly.includes(ADATKEZELES_MONDAT));
  const en = adatkezelesHiba(doc({ newsletter: { heading: 'Newsletter' } }), 'kapcsolat', 'en', 'en')!;
  assert.match(en, /^This page has a newsletter sign-up/);
  assert.ok(en.includes('newsletter.privacy'), en);
  const both = adatkezelesHiba(doc({ urlap: {}, newsletter: { heading: 'Hírlevél' } }), 'kapcsolat', 'hu')!;
  assert.equal(both, `${ADATKEZELES_MONDAT} ${signupOnly}`);
  assert.equal(adatkezelesHiba(doc({ newsletter: { heading: 'Hírlevél', privacy } }), 'kapcsolat', 'hu'), null);
});
