/**
 * `site-second-language-guided` 3.1–3.3: the copy of preparing a second site language, in hu and en.
 *
 * The catalogue is written before the code that uses it, so this file pins what that code relies on: the key sets (one
 * refusal sentence and one way out per code of design D9, one sentence per gate of the publish gate set), which
 * variables a sentence may take (counts, never a key, a label or an id), and the three yes-questions.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import en from '../../../messages/mag/en.json' with { type: 'json' };
import hu from '../../../messages/mag/hu.json' with { type: 'json' };
import { resolveCopy } from '../copy-resolver.ts';

const CATALOGUE = { hu, en } as const;
const LANGS = ['hu', 'en'] as const;
const TOOL = 'studio_prepare_site_language';

/** The sixteen refusal codes of design D9. */
const CODES = [
  'already-prepared', 'untranslated-fields', 'unknown-fields', 'missing-labels', 'unknown-labels', 'unsupported-language',
  'base-language', 'no-permission', 'stale-plan', 'conflict', 'publish-gate', 'privacy-page-not-expected',
  'privacy-page-own-wording', 'privacy-page-over-limit', 'privacy-page-fallback', 'language-already-on',
] as const;
/** The publish gate set, in the publish door's order: nine gates that return and the validator, which throws. */
const GATES = ['stored-document', 'live-block-types', 'array-keys', 'required-header', 'privacy', 'newsletter', 'placeholder', 'field-limits', 'text-rules', 'seo'] as const;
/** What a refusal sentence may take: a count, the product's own language list, the site's own base language. */
const REFUSAL_VARS = new Set(['count', 'allowed', 'base']);

const args = (s: string) => [...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]!);
const next = (lang: (typeof LANGS)[number]) => CATALOGUE[lang].mcp.next.siteLanguage as unknown as Record<string, Record<string, string> & string>;

test('SLG-COPY one refusal sentence and one way out per code, counts only', () => {
  for (const lang of LANGS) {
    const n = next(lang);
    // `publish-gate` has no sentence of its own: its sentences are the ten of `publishGate`.
    assert.deepEqual(Object.keys(n.refusal!).sort(), CODES.filter((c) => c !== 'publish-gate').sort(), `${lang} refusal`);
    assert.deepEqual(Object.keys(n.wayOut!).sort(), [...CODES].sort(), `${lang} wayOut`);
    for (const [code, sentence] of Object.entries(n.refusal!)) {
      for (const a of args(sentence)) assert.ok(REFUSAL_VARS.has(a), `${lang} refusal.${code} takes {${a}}`);
    }
    for (const [code, sentence] of Object.entries(n.wayOut!)) assert.deepEqual(args(sentence), [], `${lang} wayOut.${code} takes no variable`);
    assert.deepEqual(args(n.publishGateBasePage!), [], lang);
  }
});

test('SLG-COPY one fixed sentence per gate of the publish gate set, {count} only', () => {
  for (const lang of LANGS) {
    const gates = next(lang).publishGate!;
    assert.deepEqual(Object.keys(gates).sort(), [...GATES].sort(), lang);
    for (const gate of GATES) {
      assert.ok(args(gates[gate]!).every((a) => a === 'count'), `${lang} ${gate}`);
      const text = resolveCopy(`mcp.next.siteLanguage.publishGate.${gate}`, { count: 3 }, lang);
      assert.doesNotMatch(text, /^\[|[{}]/, `${lang} ${gate}: ${text}`);
    }
  }
});

test('SLG-COPY the three yes-questions name the operation, the page and the language', () => {
  const q = (key: string, vars: Record<string, string>, lang: (typeof LANGS)[number]) => resolveCopy(`mcp.next.siteLanguage.${key}`, vars, lang);
  // The pinned Hungarian forms (spec „The prepared privacy notice has its own publish mode”).
  assert.equal(q('confirmPrepare', { language: 'en', path: 'landing' }, 'hu'), 'Előkészítsem az oldal angol (en) változatát a /landing lappal? Írd: igen');
  assert.equal(
    q('confirmPrepareWithPrivacy', { language: 'en', path: 'landing', privacyPath: 'jogi' }, 'hu'),
    'Előkészítsem az oldal angol (en) változatát a /landing lappal, és rejtve a /jogi adatkezelési tájékoztatóval? Írd: igen',
  );
  assert.equal(q('confirmPublishPrivacy', { language: 'en', path: 'jogi' }, 'hu'), 'Publikáljam a /jogi adatkezelési tájékoztatóját (en)? Írd: igen');
  const OPERATION = { prepare: { hu: /^Előkészítsem/, en: /^Shall I prepare/ }, publish: { hu: /^Publikáljam/, en: /^Shall I publish/ } } as const;
  const YES = { hu: /\? Írd: igen$/, en: /\? Type: yes$/ } as const;
  for (const lang of LANGS) {
    const cases = [
      ['prepare', q('confirmPrepare', { language: 'en', path: 'landing' }, lang), ['/landing', '(en)']],
      ['prepare', q('confirmPrepareWithPrivacy', { language: 'en', path: 'landing', privacyPath: 'jogi' }, lang), ['/landing', '/jogi', '(en)']],
      ['publish', q('confirmPublishPrivacy', { language: 'en', path: 'jogi' }, lang), ['/jogi', '(en)']],
    ] as const;
    for (const [operation, sentence, parts] of cases) {
      assert.match(sentence, OPERATION[operation][lang], `${lang}: ${sentence}`);
      assert.match(sentence, YES[lang], `${lang}: ${sentence}`);
      for (const part of parts) assert.ok(sentence.includes(part), `${lang}: „${sentence}” names ${part}`);
      assert.doesNotMatch(sentence, /^\[|[{}]/, sentence);
    }
    // The publish mode's plan step: the server cannot verify what was shown, and the person confirms the reading.
    const plan = q('privacyPublishPlanNext', { question: 'Q' }, lang);
    assert.match(plan, lang === 'hu' ? /A szerver nem tudja ellenőrizni/ : /The server cannot verify/, lang);
    assert.match(plan, lang === 'hu' ? /elolvasta a tájékoztatót az új nyelven/ : /they have read the notice in the new language/, lang);
    assert.ok(plan.includes('Q'), lang);
  }
});

test('SLG-COPY the tool text: the key set of create_language_variant, the order of the steps, and a description that fits', () => {
  let both = 0;
  for (const lang of LANGS) {
    const tool = CATALOGUE[lang].mcp.tools[TOOL];
    assert.deepEqual(Object.keys(tool).sort(), Object.keys(CATALOGUE[lang].mcp.tools.create_language_variant).sort(), lang);
    assert.deepEqual(Object.keys(CATALOGUE[lang].mcp.params[TOOL]).sort(), ['landingFields', 'locale', 'menuLabels', 'mode', 'planId', 'privacyPages'], lang);
    for (const read of ['get_page_layout', 'get_site_structure']) assert.ok(tool.when.includes(read), `${lang}: read first with ${read}`);
    assert.match(tool.returns, lang === 'hu' ? /Élőbe semmi nem kerül/ : /Nothing goes live/, lang);
    assert.ok(tool.next.includes('`planId`'), lang);
    both += tool.returns.length + tool.when.length + tool.cannot.length + tool.next.length;
    // The plan step that offers the generated privacy page says whose text it is and how it goes public.
    const offer = resolveCopy('mcp.next.siteLanguage.planNextPrivacy', {}, lang);
    for (const part of ['`privacyPages`', '`publish-privacy-page`']) assert.ok(offer.includes(part), `${lang}: ${part}`);
    assert.match(offer, lang === 'hu' ? /nem a te fordításod/ : /not your translation/, lang);
  }
  // `both` shows the Hungarian and the English parts with the Hungarian title; a new tool's share of the total is 2,000.
  assert.ok(both + 7 + CATALOGUE.hu.mcp.tools[TOOL].title.length <= 2000, `the both description holds ${both} characters`);
});

test('SLG-COPY after the apply: what to type and where, a sentence to forward, the pages without a variant, the reload', () => {
  for (const lang of LANGS) {
    const own = (pageCount: number, pages: string) => resolveCopy('mcp.next.siteLanguage.appliedNextOwn', { pageCount, pages }, lang);
    assert.ok(own(0, '').includes('Kapcsold be az előkészített nyelvet'), `${lang}: the sentence to type`);
    assert.match(own(0, ''), /Code/, `${lang}: where`);
    assert.match(own(0, ''), lang === 'hu' ? /töltse újra a Studio paneljét/ : /reload the Studio pane/, lang);
    assert.equal(own(0, '').includes('  '), false, `${lang}: no gap where the page list would stand`);
    assert.ok(own(2, '/rolunk, /arak').includes('/rolunk, /arak'), `${lang}: the pages`);
    const operator = resolveCopy('mcp.next.siteLanguage.appliedNextOperator', { language: 'en', site: 'Alfa Kft.', pageCount: 1, pages: '/rolunk' }, lang);
    for (const part of ['Alfa Kft.', '(en)', '/rolunk', lang === 'hu' ? 'az angol' : 'English']) assert.ok(operator.includes(part), `${lang}: ${part}`);
    assert.doesNotMatch(own(2, 'x') + operator, /^\[|[{}]/, lang);
    // The pane's lines: the language by its name, no raw key, path or id.
    for (const key of ['prepared', 'incomplete']) {
      const line = resolveCopy(`studio.siteLanguage.${key}`, { language: 'en' }, lang);
      assert.match(line, lang === 'hu' ? /^Az angol nyelv/ : /^English is/, `${lang} ${key}`);
    }
    for (const key of ['nextOwn', 'nextOperator', 'unreadable', 'newPageHint']) {
      assert.doesNotMatch(resolveCopy(`studio.siteLanguage.${key}`, {}, lang), /^\[|[{}]|nyelvek\.ts|berlo\.json/, `${lang} ${key}`);
    }
  }
});

test('SLG-COPY the script\'s sentences name no file of the language list, and the language by a catalogue name', () => {
  for (const lang of LANGS) {
    const setup = CATALOGUE[lang].setup as Record<string, string>;
    const keys = Object.keys(setup).filter((k) => k.startsWith('siteLanguage'));
    assert.ok(keys.length >= 20, lang);
    for (const k of keys) assert.doesNotMatch(setup[k]!, /nyelvek\.ts|src\/tenant/, `${lang} setup.${k}`);
    assert.ok(setup.siteLanguageNameEn && setup.siteLanguageNameHu, lang);
  }
});
