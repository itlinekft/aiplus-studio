import { test } from 'node:test';
import assert from 'node:assert/strict';

import { offeredOptions, shownKeys } from './conditions.ts';
import { ellenorizBekuldest } from './ellenoriz.ts';
import { urlapFogad, type FogadDeps } from './fogad.ts';
import { erdeklodesKereses, erdeklodesLevel, type Erdeklodes } from './kuldes.ts';
import { urlapHibak, type Urlap, type UrlapMezo } from './mezok.ts';
import { nativeBody, nativePage } from './native.ts';

const MEZOK: UrlapMezo[] = [
  { key: 'goals', fajta: 'multiselect', cimke: 'Célok', opciok: ['ERP', 'CRM', 'Képzés'], kotelezo: true, step: 1 },
  { key: 'next', fajta: 'radio', cimke: 'Folytatás', opciok: ['Hívás', 'E-mail'], kotelezo: true, step: 2 },
  { key: 'phone', fajta: 'telefon', cimke: 'Telefon', kotelezo: true, showWhen: { field: 'next', anyOf: ['Hívás'] } },
  { key: 'mail', fajta: 'email', cimke: 'E-mail', kotelezo: true, step: 3 },
];
const URLAP: Urlap = {
  mezok: MEZOK,
  thanks: [
    { showWhen: { field: 'next', anyOf: ['Hívás'] }, text: 'Hívunk.' },
    { showWhen: { field: 'goals', anyOf: ['CRM'] }, text: 'CRM.' },
  ],
  subject: 'Webinár jelentkezés',
};
// the submission keys come from the kinds
const SENT = { multiselect: ['CRM', 'ERP', 'CRM'], radio: 'Hívás', telefon: '+36 1 234 5678', email: 'a@example.hu' };

test('FLOW-01 the shape accepts the flow and refuses a broken one', () => {
  assert.deepEqual(urlapHibak(URLAP), []);
  const bad = (m: UrlapMezo[]) => urlapHibak({ mezok: m }).length > 0;
  assert.ok(bad([MEZOK[2]!, MEZOK[1]!]), 'condition on a later field');
  assert.ok(bad([MEZOK[1]!, { ...MEZOK[2]!, showWhen: { field: 'next', anyOf: ['Posta'] } }]), 'not an option');
  assert.ok(bad([MEZOK[1]!, MEZOK[0]!]), 'step goes back');
  assert.ok(urlapHibak({ ...URLAP, thanks: [{ showWhen: { field: 'nincs', anyOf: ['x'] }, text: 'a' }] }).length > 0);
  assert.ok(urlapHibak({ ...URLAP, subject: 'a\r\nb' }).length > 0);
});

test('FLOW-02 a multiselect takes the block options only, once, in the block order', () => {
  const r = ellenorizBekuldest(MEZOK, SENT);
  assert.ok(r.ok && r.mezok[0]!.ertek === 'ERP, CRM');
  assert.equal(ellenorizBekuldest(MEZOK, { ...SENT, multiselect: ['Autó'] }).ok, false);
  assert.equal(ellenorizBekuldest(MEZOK, { ...SENT, multiselect: [] }).ok, false);
});

test('FLOW-03 a hidden field is not required and its value is not mailed', () => {
  const r = ellenorizBekuldest(MEZOK, { ...SENT, radio: 'E-mail' });
  assert.ok(r.ok && !r.mezok.some((m) => m.kulcs === 'telefon'));
  assert.equal(ellenorizBekuldest(MEZOK, { ...SENT, telefon: '' }).ok, false);
});

test('FLOW-04 a field behind a hidden field stays hidden', () => {
  const fields = [{ key: 'a' }, { key: 'b', showWhen: { field: 'a', anyOf: ['x'] } }, { key: 'c', showWhen: { field: 'b', anyOf: ['y'] } }];
  assert.deepEqual([...shownKeys(fields, { a: 'z', b: 'y' })], ['a']);
});

test('FLOW-05 the send answers with the matching paragraphs, and the mail carries source and suffix', async () => {
  const sent: Erdeklodes[] = [];
  const deps: FogadDeps = {
    dokumentum: async () => ({ blocks: [{ id: 'c', type: 'contact-section', props: { urlap: URLAP } }] }) as never,
    nyelvek: ['hu'],
    fek: { tryConsume: () => true } as never,
    beallitas: () => ({ ok: true, b: { kulcs: 'k', cimzett: 'a@example.hu', felado: 'b@example.hu' } }),
    kuld: async (_b, e) => (sent.push(e), { ok: true }) as never,
    oldalNev: 'Minta',
    host: 'example.hu',
    log: () => {},
  };
  const body = { oldal: '/x', nyelv: 'hu', blokk: 'c', mezok: SENT };
  const r = await urlapFogad({ ...body, source: 'level-a' }, '1', deps);
  assert.deepEqual(r.body, { ok: true, thanks: 'Hívunk.\n\nCRM.' });
  const l = erdeklodesLevel(sent[0]!);
  assert.equal(l.targy, 'Új érdeklődés: Minta – Webinár jelentkezés');
  assert.ok(l.targy.includes(erdeklodesKereses('Minta').slice('subject:"'.length, -1)));
  assert.match(l.szoveg, /Forrás: level-a/);
  await urlapFogad({ ...body, source: 'a b<script>' }, '1', deps);
  assert.equal(sent[1]!.source, undefined);
});

test('FLOW-06 a native post is read into the same body; the answer page escapes and keeps only a site path', () => {
  const b = nativeBody('_page=%2Fx&_locale=hu&_block=c&multiselect=ERP&multiselect=CRM&radio=E-mail&_csapda=', 'https://example.hu/x/?f=video');
  assert.deepEqual(b, { oldal: '/x', nyelv: 'hu', blokk: 'c', mezok: { multiselect: ['ERP', 'CRM'], radio: 'E-mail' }, _csapda: '', source: 'video' });
  const html = nativePage({ locale: 'hu', title: 't', message: '<script>', back: '//evil.example', backLabel: 'b' });
  assert.ok(!html.includes('<script>') && html.includes('href="/"'));
});

test('FLOW-07 an option rule narrows the offered options, on the page and on the server', () => {
  const options = ['CRM', 'ERP'];
  const rules = [
    { showWhen: { field: 'goals', anyOf: ['ERP'] }, opciok: ['ERP'] },
    { showWhen: { field: 'goals', anyOf: ['CRM'] }, opciok: ['CRM'] },
  ];
  assert.deepEqual(offeredOptions(options, rules, { goals: ['CRM'] }), ['CRM']);
  assert.deepEqual(offeredOptions(options, rules, { goals: ['ERP', 'CRM'] }), ['CRM', 'ERP']);
  assert.deepEqual(offeredOptions(options, rules, { goals: ['?'] }), options);
  const fields: UrlapMezo[] = [
    { key: 'goals', fajta: 'multiselect', opciok: ['ERP', 'CRM', '?'] },
    { key: 'webinar', fajta: 'radio', opciok: options, optionsWhen: rules.map((r) => ({ showWhen: { ...r.showWhen, field: 'goals' }, opciok: r.opciok })) },
  ];
  assert.deepEqual(urlapHibak({ mezok: fields }), []);
  assert.equal(ellenorizBekuldest(fields, { multiselect: ['CRM'], radio: 'ERP' }).ok, false);
  assert.equal(ellenorizBekuldest(fields, { multiselect: ['CRM'], radio: 'CRM' }).ok, true);
  assert.equal(urlapHibak({ mezok: [fields[0], { ...fields[1], optionsWhen: [{ showWhen: { field: 'goals', anyOf: ['ERP'] }, opciok: ['nincs'] }] }] }).length, 1);
});
