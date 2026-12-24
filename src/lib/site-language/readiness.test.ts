import { test } from 'node:test';
import assert from 'node:assert/strict';

import { BerloLeiro } from '../../../scripts/berlo/leiro.mjs';
import { SUPPORTED_SITE_LOCALES, localeReadiness, localesToProve, siteLanguageNotice, siteLanguageNotices, type ContentRead } from './readiness.ts';

type Docs = Record<string, unknown>;

/** A landing document with the given block ids; `extra` overrides any field. */
const landing = (ids: readonly string[] = ['hero', 'faq', 'contact'], extra: Docs = {}) => ({
  path: 'landing',
  template: 'l1-landing',
  allow: [],
  blocks: ids.map((id) => ({ id, type: 'landing-hero', props: {} })),
  ...extra,
});

/** A menu with one page, one child and one planned entry; `locale` only changes the labels. */
const menu = (locale: string) => ({
  entries: [
    { href: '/szolgaltatasok', label: `${locale} services`, order: 1 },
    { href: '/szolgaltatasok/minta', label: `${locale} sample`, parent: '/szolgaltatasok', order: 1 },
    { label: `${locale} soon`, order: 2, planned: true },
  ],
});

const ready = (): Docs => ({
  'pages/landing.hu.json': landing(),
  'pages/landing.en.json': landing(),
  'nav.hu.json': menu('hu'),
  'nav.en.json': menu('en'),
});

/** A reader over a fixed set of documents: a string is stored as it is, anything else as JSON bytes. */
const reader =
  (docs: Docs): ContentRead =>
  async (key) => {
    const doc = docs[key];
    if (doc === undefined) return null;
    return typeof doc === 'string' ? doc : new TextEncoder().encode(JSON.stringify(doc));
  };

/** The readiness of `en` on a ready site after the given keys are replaced (`undefined` = the document is gone). */
const readinessOf = (change: Docs = {}) => localeReadiness(reader({ ...ready(), ...change }), 'en', 'hu');

test('a prepared language reads as published, in step, with an inherited frame', async () => {
  assert.deepEqual(await readinessOf(), { landing: 'published', landingStructure: 'same', nav: 'ok', frame: 'inherited' });
});

test('the landing states', async () => {
  const state = async (doc: unknown) => (await readinessOf({ 'pages/landing.en.json': doc })).landing;
  assert.equal(await state(undefined), 'missing');
  assert.equal(await state(landing(undefined, { publishAt: null })), 'unpublished');
  assert.equal(await state(landing(undefined, { publishAt: '2999-01-01T00:00:00Z' })), 'unpublished');
  assert.equal(await state(landing(undefined, { publishAt: '2001-01-01T00:00:00Z' })), 'published');
  assert.equal(await state(landing(undefined, { template: 'l2-solution' })), 'wrong-template');
  assert.equal(await state('{ broken'), 'unreadable');
  assert.equal(await state('null'), 'unreadable');
  assert.equal(await state({ template: 'l1-landing' }), 'unreadable');
});

test('a publishAt that cannot be parsed is unreadable, not a throw', async () => {
  const result = await readinessOf({ 'pages/landing.en.json': landing(undefined, { publishAt: 'garbage' }) });
  assert.equal(result.landing, 'unreadable');
  assert.equal(result.landingStructure, 'unknown');
});

test('the menu states', async () => {
  const state = async (doc: unknown) => (await readinessOf({ 'nav.en.json': doc })).nav;
  assert.equal(await state(undefined), 'missing');
  assert.equal(await state('{ broken'), 'invalid');
  assert.equal(await state({ entries: [{ href: '/x', order: 1 }] }), 'invalid');
  assert.equal(await state({ entries: [null] }), 'invalid');
  // Other labels and another document order are still in step: the identity is the entry key.
  assert.equal(await state({ entries: menu('other').entries.reverse() }), 'ok');
});

test('a base menu edited after the prepare leaves the locale out of step', async () => {
  const entries = menu('hu').entries;
  const state = async (base: readonly unknown[]) => (await readinessOf({ 'nav.hu.json': { entries: base } })).nav;
  assert.equal(await state([...entries, { href: '/uj', label: 'Új', order: 3 }]), 'out-of-step');
  assert.equal(await state(entries.slice(0, 2)), 'out-of-step');
  assert.equal(await state([entries[0], { ...entries[1], href: '/szolgaltatasok/atnevezett' }, entries[2]]), 'out-of-step');
  assert.equal(await state([entries[0], entries[1], { ...entries[2], order: 5 }]), 'out-of-step');
});

test('a base menu that cannot be read never leaves the locale menu ok', async () => {
  assert.equal((await readinessOf({ 'nav.hu.json': undefined })).nav, 'out-of-step');
  assert.equal((await readinessOf({ 'nav.hu.json': '{ broken' })).nav, 'out-of-step');
});

test('the landing structure follows the ordered block ids of the base', async () => {
  const structure = async (ids: readonly string[]) => (await readinessOf({ 'pages/landing.hu.json': landing(ids) })).landingStructure;
  assert.equal(await structure(['hero', 'faq', 'contact']), 'same');
  assert.equal(await structure(['hero', 'faq', 'about', 'contact']), 'differs');
  assert.equal(await structure(['hero', 'contact']), 'differs');
  assert.equal(await structure(['hero', 'contact', 'faq']), 'differs');
});

test('the landing structure is unknown when either landing cannot be read', async () => {
  const structure = async (change: Docs) => (await readinessOf(change)).landingStructure;
  assert.equal(await structure({ 'pages/landing.en.json': undefined }), 'unknown');
  assert.equal(await structure({ 'pages/landing.en.json': '{ broken' }), 'unknown');
  assert.equal(await structure({ 'pages/landing.hu.json': undefined }), 'unknown');
  assert.equal(await structure({ 'pages/landing.hu.json': '{ broken' }), 'unknown');
  assert.equal(await structure({ 'pages/landing.hu.json': landing(undefined, { publishAt: null }) }), 'unknown');
});

test('the frame is the locale\'s own once its published document exists', async () => {
  assert.equal((await readinessOf({ 'oldal-keret.en.json': { v: 1 } })).frame, 'own');
  assert.equal((await readinessOf({ 'oldal-keret-draft.en.json': { v: 1 } })).frame, 'inherited');
  assert.equal((await readinessOf({ 'oldal-keret.hu.json': { v: 1 } })).frame, 'inherited');
});

test('a failed read passes through instead of becoming a state', async () => {
  const failing: ContentRead = async () => {
    throw new Error('store unreachable');
  };
  await assert.rejects(localeReadiness(failing, 'en', 'hu'), /store unreachable/);
});

test('the locales to prove are the non-base ones, and two different lists are reported', () => {
  assert.deepEqual(localesToProve(['hu', 'en'], ['hu', 'en']), { kind: 'prove', locales: ['en'] });
  assert.deepEqual(localesToProve(['hu'], ['hu']), { kind: 'prove', locales: [] });
  assert.deepEqual(localesToProve(['hu'], ['hu', 'en']), { kind: 'lists-differ', descriptor: ['hu'], generated: ['hu', 'en'] });
  assert.deepEqual(localesToProve(['hu', 'en'], ['hu']), { kind: 'lists-differ', descriptor: ['hu', 'en'], generated: ['hu'] });
});

test('the supported languages are the descriptor\'s enum', () => {
  assert.deepEqual([...SUPPORTED_SITE_LOCALES], BerloLeiro.shape.locales.element.options);
});

test('the notice of a language that is off: prepared, incomplete, unreadable, or nothing', async () => {
  const off = ['hu'];
  const notice = async (change: Docs = {}) => siteLanguageNotice(await readinessOf(change), off);
  assert.equal(await notice(), 'prepared');
  assert.equal(await notice({ 'nav.en.json': undefined }), 'incomplete', 'only the landing');
  assert.equal(await notice({ 'pages/landing.en.json': undefined }), 'incomplete', 'only the menu');
  assert.equal(await notice({ 'nav.en.json': { entries: menu('en').entries.slice(0, 2) } }), 'incomplete', 'menu out of step');
  assert.equal(await notice({ 'pages/landing.en.json': landing(['hero']) }), 'incomplete', 'blocks no longer the base\'s');
  assert.equal(await notice({ 'pages/landing.en.json': '{ broken' }), 'incomplete');
  assert.equal(await notice({ 'pages/landing.en.json': undefined, 'nav.en.json': undefined }), null, 'nothing there');
  assert.equal(siteLanguageNotice('unreadable', off), 'unreadable');
  // switched on: nothing to say, whatever the store holds
  assert.equal(siteLanguageNotice(await readinessOf(), ['hu', 'en']), null);
  assert.equal(siteLanguageNotice('unreadable', ['hu', 'en']), null);
});

test('the notices read only for a language that is off, and a failed read is said and logged with a code', async (t) => {
  assert.deepEqual(await siteLanguageNotices(reader(ready()), ['hu'], 'hu'), [{ locale: 'en', notice: 'prepared' }]);
  let reads = 0;
  const counting: ContentRead = async (key) => (reads++, reader(ready())(key));
  assert.deepEqual(await siteLanguageNotices(counting, ['hu', 'en'], 'hu'), []);
  assert.equal(reads, 0, 'a two-language site reads nothing');

  const warn = t.mock.method(console, 'warn', () => {});
  const failing: ContentRead = async () => {
    throw new TypeError('secret detail');
  };
  assert.deepEqual(await siteLanguageNotices(failing, ['hu'], 'hu'), [{ locale: 'en', notice: 'unreadable' }]);
  assert.equal(warn.mock.callCount(), 1);
  const line = String(warn.mock.calls[0]!.arguments[0]);
  assert.match(line, /readiness-read-failed locale=en error=TypeError/);
  assert.doesNotMatch(line, /secret/);
});
