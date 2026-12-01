/**
 * `studio-i18n-en` 6.4 and 6.7 — the Indulás tab's AI-surface line, and the panels' dates in the Studio UI language.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { resolveCopy, type CopyLang } from '../copy-resolver.ts';
import { aiSurfaceLanguageLine, uiDateLocale, uiDateTime, type StudioTranslate } from './ui-format.ts';

const translator = (lang: CopyLang): StudioTranslate => (key, vars) => resolveCopy(key, vars ?? {}, lang);

test('6.4 the Indulás tab names the AI-surface setting, for hu, en and both, in the UI language', () => {
  const hu = translator('hu');
  const en = translator('en');
  assert.equal(aiSurfaceLanguageLine(hu, 'hu'), 'A Claude-nak szóló szövegek nyelve (AI-felület): magyar');
  assert.equal(aiSurfaceLanguageLine(hu, 'en'), 'A Claude-nak szóló szövegek nyelve (AI-felület): angol');
  assert.equal(aiSurfaceLanguageLine(hu, 'both'), 'A Claude-nak szóló szövegek nyelve (AI-felület): magyar és angol');
  assert.equal(aiSurfaceLanguageLine(en, 'hu'), 'Language of the text Claude reads (AI surface): Hungarian');
  assert.equal(aiSurfaceLanguageLine(en, 'en'), 'Language of the text Claude reads (AI surface): English');
  assert.equal(aiSurfaceLanguageLine(en, 'both'), 'Language of the text Claude reads (AI surface): Hungarian and English');
});

test('6.4 the panel shows the line through the helper, with the setting as its data attribute', () => {
  const s = readFileSync(new URL('../../components/studio/indulas-panel.tsx', import.meta.url), 'utf8');
  assert.ok(s.includes('data-ai-nyelv={adat.aiSurfaceLanguage}'), 'the data attribute is gone');
  assert.ok(s.includes('aiSurfaceLanguageLine(t as unknown as StudioTranslate, adat.aiSurfaceLanguage)'), 'the panel does not show the helper line');
});

test('6.7 a date follows the Studio UI language: Hungarian order in hu, English month names in en', () => {
  assert.equal(uiDateLocale('hu'), 'hu-HU');
  assert.equal(uiDateLocale('en'), 'en-GB');
  const iso = '2026-11-20T12:03:00Z';
  const opts = { timeZone: 'Europe/Budapest', dateStyle: 'medium', timeStyle: 'short' } as const;
  assert.equal(uiDateTime(iso, 'hu', opts), new Date(iso).toLocaleString('hu-HU', opts));
  assert.equal(uiDateTime(iso, 'en', opts), new Date(iso).toLocaleString('en-GB', opts));
  assert.match(uiDateTime(iso, 'en', opts), /Nov/);
  assert.match(uiDateTime(iso, 'en', opts), /13:03/);
  assert.doesNotMatch(uiDateTime(iso, 'en', opts), /[áéíóöőúüű]/);
});

test('6.7 the Indulás, social-post and editor panels format dates with the UI language, never a fixed hu-HU', () => {
  for (const f of ['indulas-panel.tsx', 'social-poszt-panel.tsx', 'lap-szerkeszto.tsx']) {
    const s = readFileSync(new URL(`../../components/studio/${f}`, import.meta.url), 'utf8');
    assert.ok(!s.includes("'hu-HU'"), `${f}: a date is pinned to hu-HU`);
    assert.ok(s.includes('uiDateTime('), `${f}: no uiDateTime`);
    assert.ok(s.includes('useLocale()'), `${f}: the UI language is not read`);
  }
});

test('7.3 the social-post panel and the page editor pass the UI locale to uiDateTime', () => {
  const read = (f: string) => readFileSync(new URL(`../../components/studio/${f}`, import.meta.url), 'utf8');
  /** The second argument of every `<fn>(` call in `src`, the definitions' own parameters excluded. */
  const secondArgs = (src: string, fn: string) =>
    [...src.matchAll(new RegExp(`(?<![\\w.])${fn}\\(([^,()]+(?:\\([^()]*\\))?[^,()]*),\\s*([^,()]+?)\\s*[,)]`, 'g'))]
      .filter((m) => !/:/.test(m[1]!))
      .map((m) => m[2]);

  const social = read('social-poszt-panel.tsx');
  assert.match(social, /const lang = useLocale\(\);/);
  assert.match(social, /const ido = \(iso: string, lang: string\) =>\s*uiDateTime\(iso, lang, \{/, 'ido() does not hand its lang to uiDateTime');
  const ido = secondArgs(social, 'ido');
  assert.ok(ido.length >= 4, `ido() calls: ${ido.length}`);
  assert.deepEqual([...new Set(ido)], ['lang'], 'an ido() call does not pass the UI locale');

  const editor = read('lap-szerkeszto.tsx');
  assert.match(editor, /const uiLang = useLocale\(\);/);
  const calls = secondArgs(editor, 'uiDateTime');
  assert.ok(calls.length >= 1);
  assert.deepEqual([...new Set(calls)], ['uiLang'], 'a uiDateTime() call does not pass the UI locale');
});
