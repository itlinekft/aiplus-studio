/**
 * Tests of the guide's answer — `studio-ai-guide` D2. Each test passes its language itself, so it holds in a tenant tree
 * whatever its `aiSurfaceLanguage`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveCopy } from '../../copy-resolver.ts';
import { UI_LABEL_KEYS } from '../tool-katalogus.ts';
import { GUIDE_FUNCTIONS, GUIDE_TOPICS } from './functions.ts';
import { guideAnswer } from './guide.ts';

test('GU-01 without a topic: every function with its title and ask line, in both languages', () => {
  for (const lang of ['hu', 'en'] as const) {
    const a = guideAnswer(undefined, lang);
    assert.equal(a.ok, true);
    assert.ok('functions' in a);
    assert.deepEqual(a.functions.map((x) => x.id), GUIDE_FUNCTIONS.map((x) => x.id));
    for (const x of a.functions) {
      assert.ok(x.title.length > 0 && !x.title.startsWith('['), `${lang} ${x.id} title`);
      assert.ok(x.ask.length > 0 && !x.ask.startsWith('['), `${lang} ${x.id} ask`);
    }
    assert.ok(a.nextStep.length > 0);
  }
  assert.deepEqual(guideAnswer('  ', 'hu'), guideAnswer(undefined, 'hu'));
});

test('GU-02 a topic: its steps name the buttons as the pane does, with no placeholder left', () => {
  for (const lang of ['hu', 'en'] as const) {
    const a = guideAnswer('publish', lang);
    assert.ok(a.ok && 'steps' in a);
    assert.equal(a.liveMode, 'person-step');
    assert.ok(a.steps.includes(resolveCopy(UI_LABEL_KEYS.publishButton, null, lang)), `${lang}: publish button`);
    assert.ok(a.steps.includes(resolveCopy(UI_LABEL_KEYS.goLiveButton, null, lang)), `${lang}: go-live button`);
    // `studio-ai-guide` 7.1: where the SEO fields are set, by the tab's own label and the pane's link to it.
    assert.ok(a.steps.includes(`„${resolveCopy(UI_LABEL_KEYS.seoTab, null, lang)}”`) || a.steps.includes(`“${resolveCopy(UI_LABEL_KEYS.seoTab, null, lang)}”`), `${lang}: SEO tab`);
    assert.ok(a.steps.includes(resolveCopy(UI_LABEL_KEYS.studioInBrowserLink, null, lang)), `${lang}: full-Studio link`);
    assert.ok(a.skills.includes('studio-ajto'));
  }
  for (const fn of GUIDE_FUNCTIONS) {
    for (const lang of ['hu', 'en'] as const) {
      const a = guideAnswer(fn.id, lang);
      assert.ok(a.ok && 'steps' in a);
      for (const t of [a.title, a.ask, a.steps, a.live]) assert.doesNotMatch(t, /\{[A-Za-z]+\}|^\[mcp\./, `${lang} ${fn.id}`);
      assert.deepEqual(a.tools, fn.tools);
    }
  }
});

test('GU-02b publish: what the go-live checks comes before the buttons, the two pane links are told apart (8.1, 8.4, 8.6)', () => {
  for (const lang of ['hu', 'en'] as const) {
    const a = guideAnswer('publish', lang);
    assert.ok(a.ok && 'steps' in a);
    const label = (k: keyof typeof UI_LABEL_KEYS) => resolveCopy(UI_LABEL_KEYS[k], null, lang);
    const lines = a.steps.split('\n');
    const lineOf = (needle: string) => lines.findIndex((l) => l.includes(needle));
    // `assertElhelyezve` runs before `planPublish`'s SEO check, and both refuse „Élesítés”: neither may come after
    // the step that presses a button.
    const firstButtonStep = lines.findIndex((l) => /^\d+\. /.test(l) && l.slice(l.indexOf(' ') + 1).startsWith(lang === 'hu' ? `A „${label('publishButton')}”` : `“${label('publishButton')}”`));
    assert.ok(firstButtonStep > 0, `${lang}: a step that starts with the publish button`);
    assert.ok(lineOf(label('menuTab')) >= 0 && lineOf(label('menuTab')) < firstButtonStep, `${lang}: menu before the buttons`);
    assert.ok(lineOf(label('seoTab')) >= 0 && lineOf(label('seoTab')) < firstButtonStep, `${lang}: SEO before the buttons`);
    // „Teljes nézet ↗” opens the public page, „Studio a böngészőben ↗” the full Studio: the guide names both.
    assert.ok(a.steps.includes(label('fullViewLink')), `${lang}: the visible full-view link is named`);
    // 8.6: no announced count that the list then contradicts.
    assert.doesNotMatch(a.steps, /két külön lépés|two separate steps/i);
  }
});

test('GU-03 an unknown topic: unknown_part with the valid topics, the request not echoed', () => {
  const a = guideAnswer('<script>nincs-ilyen</script>', 'hu');
  assert.equal(a.ok, false);
  assert.ok(!a.ok);
  assert.equal(a.error, 'unknown_part');
  assert.deepEqual(a.validTopics, GUIDE_FUNCTIONS.map((x) => x.id));
  assert.doesNotMatch(JSON.stringify(a), /nincs-ilyen|script/);
  assert.notEqual(guideAnswer('nope', 'en').ok, true);
});

test('GU-04 the index is closed: unique ids, topics from the eight', () => {
  const ids = GUIDE_FUNCTIONS.map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const fn of GUIDE_FUNCTIONS) assert.ok((GUIDE_TOPICS as readonly string[]).includes(fn.topic), fn.id);
  assert.ok(Object.isFrozen(GUIDE_FUNCTIONS) && Object.isFrozen(GUIDE_FUNCTIONS[0]!.tools));
});

test('GU-02c publish in the pane: the SEO route stays in the agent view, the live address is plain text (9.1, 9.3)', () => {
  for (const lang of ['hu', 'en'] as const) {
    const a = guideAnswer('publish', lang);
    assert.ok(a.ok && 'steps' in a);
    const label = (k: keyof typeof UI_LABEL_KEYS) => resolveCopy(UI_LABEL_KEYS[k], null, lang);
    const seoStep = a.steps.split('\n').find((l) => l.includes(label('studioInBrowserLink')));
    assert.ok(seoStep, `${lang}: the SEO step`);
    // 9.1 (N6): the pane's own switch and Claude's agent-view link lead; the full-Studio link comes after them.
    assert.ok(seoStep.includes(label('previewTab')), `${lang}: the pane switch back to the preview`);
    assert.ok(seoStep.includes('tab=seo&mod=agent'), `${lang}: Claude's agent-view link`);
    assert.ok(seoStep.indexOf('tab=seo&mod=agent') < seoStep.indexOf(label('studioInBrowserLink')), `${lang}: the pane route first`);
    // 9.3 (N8): the go-live step hands the address over as plain text.
    const goLiveStep = a.steps.split('\n').find((l) => /^\d+\. /.test(l) && l.includes('sitemap'));
    assert.match(goLiveStep ?? '', lang === 'hu' ? /sima szövegként/ : /plain text/, `${lang}: the address as plain text`);
  }
});

test('GU-02d publish: the menu step and the live line say a saved menu is live at once, as the menu topic does (9.6)', () => {
  const liveAtOnce = { hu: /mentett menü azonnal élő/, en: /saved menu is live at once/ } as const;
  for (const lang of ['hu', 'en'] as const) {
    const a = guideAnswer('publish', lang);
    assert.ok(a.ok && 'steps' in a);
    const label = (k: keyof typeof UI_LABEL_KEYS) => resolveCopy(UI_LABEL_KEYS[k], null, lang);
    // N12: the step that saves the menu must not leave the person thinking nothing is live before the go-live button.
    const menuStep = a.steps.split('\n').find((l) => /^\d+\. /.test(l) && l.includes(label('saveMenuButton')));
    assert.ok(menuStep, `${lang}: the step that saves the menu`);
    assert.match(menuStep, liveAtOnce[lang], `${lang}: the menu step says the saved menu is live`);
    // …except a link to a page that is still hidden: the nav model renders it only once that page is live.
    assert.match(menuStep, lang === 'hu' ? /rejtett lapra mutató link/ : /link to a page that is still hidden/, `${lang}: the hidden-page link waits for go-live`);
    assert.match(a.live, liveAtOnce[lang], `${lang}: publish.live names the menu exception`);
    // The menu topic says the same, so the two answers cannot disagree.
    const menu = guideAnswer('menu', lang);
    assert.ok(menu.ok && 'live' in menu);
    assert.match(menu.live, liveAtOnce[lang], `${lang}: the menu topic`);
  }
});

test('GU-02e publish: the menu step leads with the pane route and the publish step names the bottom bar (cold read 5, N13, N15)', () => {
  for (const lang of ['hu', 'en'] as const) {
    const a = guideAnswer('publish', lang);
    assert.ok(a.ok && 'steps' in a);
    const label = (k: keyof typeof UI_LABEL_KEYS) => resolveCopy(UI_LABEL_KEYS[k], null, lang);
    const steps = a.steps.split('\n').filter((l) => /^\d+\. /.test(l));
    // N13: in Cowork the menu is saved from the plan's link in the pane; the browser Studio's menu tab is not in the pane.
    const menuStep = steps.find((l) => l.includes(label('saveMenuButton'))) ?? '';
    const sayFirst = lang === 'hu' ? 'Ezt mondd el elsőként.' : 'Say this first.';
    assert.ok(menuStep.includes(sayFirst), `${lang}: the pane route is said first`);
    const tab = lang === 'hu' ? `„${label('menuTab')}”` : `“${label('menuTab')}”`;
    assert.ok(menuStep.indexOf(sayFirst) < menuStep.indexOf(tab), `${lang}: before the browser Studio's tab`);
    assert.match(menuStep, lang === 'hu' ? /agent-nézetében nincs fülsor/ : /agent view has no row of tabs/, `${lang}: the pane has no menu tab`);
    // N15: the publish button sits in the pane's bottom bar (MuveletSav), beside save; go-live joins it on a page not live yet.
    const publishStep = steps.find((l) => l.includes(label('publishButton')) && !l.includes(label('saveMenuButton')) && !l.includes('sitemap')) ?? '';
    assert.match(publishStep, lang === 'hu' ? /panel alsó sávjában/ : /pane's bottom bar/, `${lang}: the bottom bar`);
    assert.match(publishStep, lang === 'hu' ? /nem a lap felső sávjában/ : /not in the page's top bar/, `${lang}: not the top bar`);
    assert.ok(publishStep.includes(label('saveButton')) && publishStep.includes(label('goLiveButton')), `${lang}: named beside save and go-live`);
  }
});

test('W2-1 & W2-5: own-line design guide gives 3-step studio-design handoff; single-locale guide avoids create_language_variant', () => {
  for (const lang of ['hu', 'en'] as const) {
    const d = guideAnswer('design', lang, { ownLine: true });
    assert.ok(d.ok && 'steps' in d);
    assert.deepEqual(d.skills, []);
    assert.deepEqual(d.tools, []);
    assert.match(d.steps, lang === 'hu' ? /saját „Share”[^\n]*„Export”[^\n]*„HTML”/ : /own “Share”[^\n]*“Export”[^\n]*“HTML”/);
    assert.doesNotMatch(d.steps, /Export as standalone HTML/);
    assert.match(d.steps, /Építsd be az új dizájnt/);
    assert.doesNotMatch(d.steps, /design-valtoztatas|tervezesi-brief|üzemeltető|operator/i);

    const l = guideAnswer('language-version', lang, { ownLine: true, locales: ['hu'] });
    assert.ok(l.ok && 'steps' in l);
    assert.deepEqual(l.tools, []);
    assert.match(l.steps, /studio_prepare_site_language/);
    assert.doesNotMatch(l.steps, /nyelvek\.ts|berlo\.json/);
    assert.doesNotMatch(l.steps, /üzemeltető|operator/i);
    // `site-second-language` D1: the steps are the one-language refusal of the line, whole, with the site's own base
    // language; since site-second-language-guided D8 it names the content step first and no file.
    assert.equal(l.steps, resolveCopy('sajatVonal.singleLocaleOwn', { base: 'hu' }, lang));
    assert.match(l.steps, lang === 'hu' ? /ne írd át kézzel/ : /Do not edit .* by hand/);
    assert.match(l.steps, /Claude Code/);

    const o = guideAnswer('language-version', lang, { ownLine: false, locales: ['en'] });
    assert.ok(o.ok && 'steps' in o);
    assert.deepEqual(o.tools, []);
    assert.deepEqual(o.skills, []);
    assert.equal(o.steps, resolveCopy('mcp.next.languageVersion.singleLocaleOperator', { base: 'en' }, lang));
    assert.doesNotMatch(o.steps, /nyelvek\.ts|berlo\.json/, 'the operator line names no file');
    assert.match(o.steps, lang === 'hu' ? /az oldal üzemeltetőjének/ : /the site's operator/);

    for (const steps of [l.steps, o.steps]) {
      assert.doesNotMatch(steps, /^\[|[{}]/, 'the sentence resolved');
      assert.doesNotMatch(steps, /create_language_variant/);
      assert.doesNotMatch(steps, /add hozzá|telepítsd újra|\badd it to\b|redeploy/i, 'no road to the code switch');
      assert.match(steps, /studio_prepare_site_language/, 'the content step, by its tool');
      const codeStep = steps.search(/Claude Code|üzemeltetőjének|site's operator/);
      assert.ok(codeStep > steps.indexOf('studio_prepare_site_language'), 'the content step comes before the code step');
    }
  }
});
