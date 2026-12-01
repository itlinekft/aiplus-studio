import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULT_UI_LANG, STUDIO_UI_LANG_COOKIE, parseUiLang, resolveUiLang, restoredUiLangCookie, uiLangCookieLine } from './ui-lang.ts';

// `studio-i18n-en` 1.1, design D1.

test('the cookie goes through a closed whitelist; anything else is Hungarian', () => {
  assert.equal(DEFAULT_UI_LANG, 'hu');
  for (const v of [undefined, null, '', ' ', 'EN', 'de', 'en-US', '__proto__', 'hu;en']) assert.equal(resolveUiLang(v), 'hu', String(v));
  assert.equal(resolveUiLang('en'), 'en');
  assert.equal(resolveUiLang(' hu '), 'hu');
});

test('the cookie line: Path=/, Lax, one year', () => {
  const line = uiLangCookieLine('en');
  assert.ok(line.startsWith(`${STUDIO_UI_LANG_COOKIE}=en;`));
  assert.match(line, /; Path=\/;/);
  assert.match(line, /SameSite=Lax/);
  assert.match(line, /Max-Age=31536000$/);
});

test('parseUiLang is strict: an unknown value is null, not hu', () => {
  assert.equal(parseUiLang('en'), 'en');
  for (const v of ['de', '', 'EN', null, undefined, 3]) assert.equal(parseUiLang(v), null, String(v));
});

test('sign-in restores a stored language and leaves the cookie alone otherwise', () => {
  const c = restoredUiLangCookie('en');
  assert.equal(c?.line, uiLangCookieLine('en'));
  assert.equal(c?.value, 'en');
  assert.equal(c?.options.maxAge, 31536000);
  assert.equal(restoredUiLangCookie(undefined), null);
});
