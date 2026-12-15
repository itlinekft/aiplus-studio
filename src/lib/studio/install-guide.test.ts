import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  desktopUpdateSteps,
  hostedInstallGuideSteps,
  installGuideSteps,
  readmeInstallBlock,
  README_INSTALL_END,
  README_INSTALL_START,
} from './install-guide.ts';
import { megosztottFrissitesUtja, pluginVerzioValasz } from './plugin-verzio.ts';

const LANGS = ['hu', 'en'] as const;

// The core's own README must carry the block. A tree built from an older release (a tenant's site, the design job's run
// tree) has a README without the markers: there the block is the release's business (the extract step inserts it and
// stops the release without it), so the check is skipped with its reason instead of failing every such tree.
const README_TEXT = readFileSync(new URL('../../../README.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const README_IS_CORE = README_TEXT.startsWith('# studio-core');
const README_HAS_BLOCK = README_TEXT.includes(README_INSTALL_START);

test('the README carries the install section exactly as the catalogue generates it (one source, no drifting copy)', {
  skip: README_IS_CORE || README_HAS_BLOCK ? false : 'this README is not the core repo\'s and has no install block (an older release in this tree)',
}, () => {
  const readme = README_TEXT;
  const start = readme.indexOf(README_INSTALL_START);
  const end = readme.indexOf(README_INSTALL_END);
  assert.ok(start >= 0 && end > start, 'README.md lacks the install-guide markers');
  const actual = readme.slice(start, end + README_INSTALL_END.length);
  assert.equal(
    actual,
    readmeInstallBlock(),
    'README.md install section drifted from studio.installGuide.desktop: replace the block between the markers with readmeInstallBlock()',
  );
});

test('the steps follow the screen of today: both routes to Plugins, Add marketplace and Sync, the aiplus-studio line', () => {
  for (const lang of LANGS) {
    const s = installGuideSteps(lang, 'kiado/aiplus-plugins');
    assert.match(s, /Customize › Plugins/, `${lang}: the Windows Store build's route`);
    assert.match(s, /Yours/, `${lang}: the page opens on Discover, the installed ones are on Yours`);
    assert.match(s, /Settings › Plugins/, `${lang}: the other builds' route`);
    assert.match(s, /Microsoft Store/, `${lang}: the build is named in plain words`);
    assert.match(s, /Add marketplace/, lang);
    assert.match(s, /Add from a repository/, `${lang}: the older builds' name stays beside it`);
    assert.match(s, /Select a repository/, lang);
    assert.match(s, /Sync/, lang);
    assert.match(s, /kiado\/aiplus-plugins/, lang);
    assert.match(s, /^ {3}\*\*aiplus-studio\*\*$/m, `${lang}: aiplus-studio stands on its own line, in bold`);
    assert.match(s, /aiplus-office, aiplus-kereso, aiplus-desktape/, `${lang}: the list says what else is in the marketplace`);
  }
});

test('the restart step is a full quit, emphasised, on both systems', () => {
  for (const lang of LANGS) {
    const s = installGuideSteps(lang, 'x/aiplus-plugins');
    assert.match(s, /≡/, `${lang}: Windows shows no menu bar, File is under the ≡ button`);
    assert.match(s, /File › Exit/, lang);
    assert.match(s, /Claude › Quit/, lang);
    assert.match(s, /\*\*[^*]+\*\*[^\n]*⚠/, `${lang}: the quit step is bold and carries the warning`);
  }
});

test('the connector step matches the two screens of today: URL then Continue, the site\'s own name, CIMD, no Client ID', () => {
  for (const lang of LANGS) {
    const s = installGuideSteps(lang, 'x/aiplus-plugins');
    assert.match(s, /Add custom connector/, lang);
    assert.match(s, /Continue/, `${lang}: the first screen ends in Continue`);
    assert.match(s, /Your organization already has a connector with this URL/, `${lang}: the message is named and explained`);
    assert.match(s, /Name/, `${lang}: the second screen asks for the site's own name`);
    assert.match(s, /Claude's OAuth client \(CIMD\)/, `${lang}: the apostrophe survives the catalogue escaping`);
    assert.doesNotMatch(s, /Your own OAuth client/, lang);
    assert.match(s, /Connect and open desktop app/, lang);
    assert.match(s, /\/studio\/belepes\//, `${lang}: the fallback when no browser opens`);
    assert.match(s, /Engedélyezem/, `${lang}: the Studio's own consent page sits between the sign-in and Desktop`);
    assert.ok(s.indexOf('Engedélyezem') < s.indexOf('Connect and open desktop app'), `${lang}: the consent comes first`);
  }
});

test('the first-use step names the permission cards and what is safe to always allow', () => {
  for (const lang of LANGS) {
    const s = installGuideSteps(lang, 'x/aiplus-plugins');
    assert.match(s, /Claude wants to use/, lang);
    assert.match(s, /Always allow/, lang);
    assert.match(s, /Tool permissions/, `${lang}: the panel on the connector's page`);
    assert.match(s, /Read-only tools/, `${lang}: the group to set`);
    assert.doesNotMatch(s, /studio_allapot|get_site_structure/, `${lang}: the panel lists titles, so no tool names`);
  }
});

test('the steps end on the sentence that starts the guide, in a new Cowork task (guided-next-step)', () => {
  for (const lang of LANGS) {
    const s = installGuideSteps(lang, 'x/aiplus-plugins');
    const last = s.slice(s.lastIndexOf('\n') + 1);
    assert.match(last, /^10\. /, `${lang}: the hand-over is the last step`);
    assert.match(last, /„mi jön most\?”/, `${lang}: the sentence the guide skill answers, as the person writes it`);
    assert.match(last, /Cowork/, lang);
    assert.match(last, /új feladatot|new task/, `${lang}: a new task, not the conversation of the install`);
    assert.ok(s.indexOf('Always allow') < s.indexOf('„mi jön most?”'), `${lang}: the hand-over comes after the first-use step`);
  }
});

test('the old wording is gone from the steps: no sidebar order that Windows lacks, no Settings-has-no-Add claim', () => {
  for (const lang of LANGS) {
    const s = installGuideSteps(lang, 'x/aiplus-plugins');
    assert.doesNotMatch(s, /Projects, Artifacts, Scheduled/, lang);
    assert.doesNotMatch(s, /there is no Add button|nincs Add gomb/, lang);
    assert.doesNotMatch(s, /Add plugin › Add marketplace/, lang);
  }
});

test('plugin_verzio\'s move walk carries the same steps, not a copy of them', () => {
  for (const lang of LANGS) {
    const walk = megosztottFrissitesUtja(lang).desktop;
    assert.ok(walk.includes(hostedInstallGuideSteps(lang)), `${lang}: the move walk embeds the one source`);
    assert.doesNotMatch(walk, /\{steps\}/, lang);
  }
});

test('the README block names no fixed publisher: the reader derives it from their clone', () => {
  const block = readmeInstallBlock();
  assert.match(block, /<kiadó>\/aiplus-plugins/);
  assert.match(block, /^## A Studio Claude Desktopban$/m);
});

test('the update walk: both routes, the grey Update button, the full quit, then the Contents tab, plugin_verzio in a new conversation', () => {
  for (const lang of LANGS) {
    const s = desktopUpdateSteps(lang);
    assert.match(s, /Customize › Plugins › Yours/, `${lang}: the Windows Store build's route`);
    assert.match(s, /Settings › Plugins › Your plugins/, `${lang}: the other builds' route`);
    assert.match(s, /Microsoft Store/, lang);
    assert.match(s, /If Update is grey|Ha az Update szürke/, `${lang}: the grey button has its way out`);
    assert.match(s, /…/, lang);
    assert.match(s, /about ten seconds|tíz másodperc/, lang);
    assert.match(s, /AI\+ Studio/, lang);
    assert.match(s, /Update/, lang);
    assert.match(s, /Check for updates/, lang);
    assert.match(s, /No changes since the last release\./, lang);
    assert.match(s, /\.claude-plugin\/plugin\.json/, `${lang}: the installed version is in plugin.json`);
    assert.match(s, /Contents/, `${lang}: the tab is Contents on Windows`);
    assert.match(s, /Files/, `${lang}: the other builds call it Files`);
    assert.match(s, /File › Exit/, lang);
    assert.ok(s.indexOf('File › Exit') < s.indexOf('plugin.json'), `${lang}: plugin.json shows the new version only after the full quit`);
    assert.match(s, /\*\*[^*]+\*\*[^\n]*⚠/, `${lang}: the quit step is bold and carries the warning`);
    assert.match(s, /plugin_verzio/, `${lang}: the real check is plugin_verzio`);
    assert.match(s, /Update available/, `${lang}: the sidebar's app update is told apart`);
    assert.doesNotMatch(s, /''/, `${lang}: the catalogue escaping is resolved`);
  }
});

test('plugin_verzio\'s shared answer carries the update walk from the same key', () => {
  for (const lang of LANGS) {
    const val = pluginVerzioValasz({ verzio: '1.0.0', frissitve: null, path: 'shared', released: null }, lang) as { updateSteps?: string };
    assert.equal(val.updateSteps, desktopUpdateSteps(lang), lang);
  }
});

test('the README block ends with the update walk', () => {
  const block = readmeInstallBlock();
  assert.ok(block.includes(desktopUpdateSteps('hu')));
  assert.match(block, /^### A plugin frissítése$/m);
});
