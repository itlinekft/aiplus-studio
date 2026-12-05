import assert from 'node:assert/strict';
import { test } from 'node:test';

import en from '../../../messages/mag/en.json' with { type: 'json' };
import hu from '../../../messages/mag/hu.json' with { type: 'json' };
import { gitAuthKind } from '../content-store/backend-resolve.ts';
import { ELEMZES_UZENETEK } from './design-elemzes.ts';
import { DESIGN_UZENETEK } from './design-feltoltes.ts';
import { pluginVerzioValasz } from './plugin-verzio.ts';
import { contentTokenCardKey, sajatVonalon, vonalSzoveg } from './sajat-vonal.ts';

// SELFTEST — studio-self-host-mode D8: the own line is recognised by the resolved auth kind `pat`, never throws, and
// every operator-pointing answer it changes reads from the catalogue on the own line and is unchanged on the operator line.

const GIT = { STUDIO_CONTENT_BACKEND: 'git', STUDIO_CONTENT_REPO: 'minta-ceg/minta-tartalom', STUDIO_CONTENT_BRANCH: 'main' };
const PAT = { ...GIT, STUDIO_CONTENT_GITHUB_TOKEN: 'ghp_teszt' };
const APP = { ...GIT, STUDIO_CONTENT_GITHUB_APP_ID: '1', STUDIO_CONTENT_GITHUB_APP_KEY: 'k', STUDIO_CONTENT_GITHUB_INSTALLATION_ID: '2' };
const SZOLG = { ...GIT, STUDIO_CONTENT_TOKEN_SERVICE_URL: 'https://token.pelda.hu', STUDIO_CONTENT_TOKEN_SECRET: 's' };

test('REQ own line: the auth-kind probe names the branch and never throws', () => {
  assert.equal(gitAuthKind(PAT), 'pat');
  assert.equal(gitAuthKind(APP), 'app');
  assert.equal(gitAuthKind(SZOLG), 'szolgaltatas');
  assert.equal(gitAuthKind({}), null, 'not git');
  assert.equal(gitAuthKind({ STUDIO_CONTENT_BACKEND: 'file' }), null);
  assert.equal(gitAuthKind(GIT), null, 'no branch');
  assert.equal(gitAuthKind({ ...PAT, STUDIO_CONTENT_GITHUB_APP_ID: '1' }), null, 'a half second branch');
  assert.equal(gitAuthKind({ ...PAT, ...SZOLG }), null, 'two branches');
  assert.equal(sajatVonalon(PAT), true);
  assert.equal(sajatVonalon(SZOLG), false);
  assert.equal(sajatVonalon(APP), false);
});

test('REQ own line (selfhost-github-app-setup D7): the App branch is the own line only with STUDIO_OWN_LINE=true', () => {
  assert.equal(sajatVonalon({ ...APP, STUDIO_OWN_LINE: 'true' }), true, 'the person\'s own App, marked');
  assert.equal(sajatVonalon({ ...APP, STUDIO_OWN_LINE: ' true\n' }), true, 'the value is trimmed');
  for (const v of ['', 'false', 'TRUE', '1', 'yes']) assert.equal(sajatVonalon({ ...APP, STUDIO_OWN_LINE: v }), false, `marker ${JSON.stringify(v)}`);
  assert.equal(sajatVonalon(APP), false, 'an unmarked App is the hosted line');
  assert.equal(sajatVonalon({ ...SZOLG, STUDIO_OWN_LINE: 'true' }), false, 'the token service is never the own line');
  assert.equal(sajatVonalon({ ...PAT, STUDIO_OWN_LINE: 'true' }), true, 'the marker changes nothing on the PAT branch');
  assert.equal(sajatVonalon({ ...PAT, ...APP, STUDIO_OWN_LINE: 'true' }), false, 'two branches resolve to none');
  assert.equal(vonalSzoveg('ÜZEMELTETŐI', 'settingOwn', { ...APP, STUDIO_OWN_LINE: 'true' }), hu.sajatVonal.settingOwn);
  assert.equal(vonalSzoveg('ÜZEMELTETŐI', 'settingOwn', APP), 'ÜZEMELTETŐI');
});

test('REQ own line: the catalogue holds every own-line sentence in both languages, no inviter or team', () => {
  assert.deepEqual(Object.keys(hu.sajatVonal).sort(), Object.keys(en.sajatVonal).sort());
  for (const s of [...Object.values(hu.sajatVonal), ...Object.values(en.sajatVonal)]) {
    assert.ok(s.trim().length > 0);
    assert.doesNotMatch(s, /aki meghívott|Studio csapat|who invited/i);
  }
});

test('REQ own line: vonalSzoveg picks by line', () => {
  assert.equal(vonalSzoveg('ÜZEMELTETŐI', 'settingOwn', SZOLG), 'ÜZEMELTETŐI');
  assert.equal(vonalSzoveg('ÜZEMELTETŐI', 'settingOwn', PAT), hu.sajatVonal.settingOwn);
  // `studio-i18n-en` D2: the own-line sentence follows the Studio's UI language; the default stays Hungarian.
  assert.equal(vonalSzoveg('ÜZEMELTETŐI', 'settingOwn', PAT, 'en'), en.sajatVonal.settingOwn);
  assert.equal(vonalSzoveg('ÜZEMELTETŐI', 'settingOwn', SZOLG, 'en'), 'ÜZEMELTETŐI');
});

test('REQ own line: the table answers read the line at call time', () => {
  const regi = { ...process.env };
  try {
    for (const k of Object.keys(process.env)) if (k.startsWith('STUDIO_CONTENT_')) delete process.env[k];
    assert.match(DESIGN_UZENETEK.not_configured.nextStep, /aki meghívott/);
    assert.match(ELEMZES_UZENETEK.not_configured.nextStep, /aki meghívott/);
    assert.match(pluginVerzioValasz(null).nextStep ?? '', /üzemeltető/);
    Object.assign(process.env, PAT);
    assert.equal(DESIGN_UZENETEK.not_configured.nextStep, hu.sajatVonal.settingOwn);
    assert.equal(ELEMZES_UZENETEK.not_configured.nextStep, hu.sajatVonal.designServiceOwn);
    assert.equal(pluginVerzioValasz(null).nextStep, hu.sajatVonal.pluginOwn);
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in regi)) delete process.env[k];
    Object.assign(process.env, regi);
  }
});

test('the Studio card for a refused content credential: replace the App only on an own-line App site', () => {
  assert.equal(contentTokenCardKey({ ...APP, STUDIO_OWN_LINE: 'true' }), 'tartalomToken.appRejected');
  assert.equal(contentTokenCardKey(APP), 'tartalomToken.lejart', 'an unmarked App is the hosted line');
  assert.equal(contentTokenCardKey(PAT), 'tartalomToken.lejart');
  assert.equal(contentTokenCardKey({ ...SZOLG, STUDIO_OWN_LINE: 'true' }), 'tartalomToken.lejart');
  for (const k of ['appRejected', 'lejart']) assert.ok(hu.tartalomToken[k as keyof typeof hu.tartalomToken] && en.tartalomToken[k as keyof typeof en.tartalomToken], k);
});
