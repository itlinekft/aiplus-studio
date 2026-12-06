import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveCopy } from '../copy-resolver.ts';
import { BELEPES_HIBAK, belepesHibaKod } from './belepes-hiba.ts';

/**
 * A BELÉPŐ LAP ZÁRT HIBAKÓD-HALMAZA — `studio-password-login` 3.4 + `studio-i18n-en` 2.2.
 *
 * A kód az URL-ben él (`?hiba=`), tehát minden, ami nem a halmaz SAJÁT kulcsa, elutasítás —
 * az `Object.hasOwn` zár a prototípus kulcsai előtt is. A saját kód katalógus-kulccsá tér át
 * (`studio.signIn.error.*`), és minden kulcs mindkét nyelven létezik és kimondható.
 */
test('a zárt halmaz SAJÁT kulcsai a studio.signIn.error.* kulcsra térnek át', () => {
  assert.equal(belepesHibaKod('hianyzo-token'), 'studio.signIn.error.hianyzo-token');
  assert.equal(belepesHibaKod('ervenytelen-link'), 'studio.signIn.error.ervenytelen-link');
  assert.equal(belepesHibaKod('nincs-belepes'), 'studio.signIn.error.nincs-belepes');
  assert.equal(belepesHibaKod('hianyzo-mezo'), 'studio.signIn.error.hianyzo-mezo');
  for (const k of Object.keys(BELEPES_HIBAK)) assert.match(String(belepesHibaKod(k)), /^studio\.signIn\.error\./);
});

test('idegen kulcs a URL-ből: undefined — Object.hasOwn zár (nem `in`)', () => {
  // A kulcs-halmazon KÍVÜLI katalógus-út: nem lesz belőle szöveg, a lap az általános felületet mutatja.
  assert.equal(belepesHibaKod('mcp.instructions'), undefined);
  // A prototípus kulcsai: az `in`-próba ezeket elfogadná.
  assert.equal(belepesHibaKod('__proto__'), undefined);
  assert.equal(belepesHibaKod('toString'), undefined);
  assert.equal(belepesHibaKod('constructor'), undefined);
  // Nem string: a URL-paraméter típusa kliensoldalon bármi lehet.
  assert.equal(belepesHibaKod(undefined), undefined);
  assert.equal(belepesHibaKod(null), undefined);
  assert.equal(belepesHibaKod(42), undefined);
});

test('minden hibakulcs mindkét nyelven létezik, és a hu mondat a régi, byte azonos', () => {
  const REGI: Record<string, string> = {
    'hianyzo-token': 'A link nem tartalmaz belépési tokent. Kérj újat lent.',
    'ervenytelen-link': 'Ez a belépési link nem érvényes — lejárt, vagy már felhasználtad. Kérj újat lent.',
    'nincs-belepes': 'A megadott adatokkal nem tudunk beléptetni.',
    'hianyzo-mezo': 'Add meg a címet és a jelszót is.',
  };
  for (const [kod, kulcs] of Object.entries(BELEPES_HIBAK)) {
    // The codes added later (`studio-sign-in-code` D5) have no older sentence; they only have to exist in both languages.
    // `nincs-belepes` keeps its old sentence and now names the way out after it (an error with its way out).
    if (kod === 'nincs-belepes') {
      assert.ok(resolveCopy(kulcs, {}, 'hu').startsWith(`${REGI[kod]} `));
      assert.match(resolveCopy(kulcs, {}, 'hu'), /belépési linket/);
    } else if (kod in REGI) assert.equal(resolveCopy(kulcs, {}, 'hu'), REGI[kod]);
    else assert.notEqual(resolveCopy(kulcs, {}, 'hu'), `[${kulcs}]`);
    assert.notEqual(resolveCopy(kulcs, {}, 'en'), `[${kulcs}]`);
  }
});

test('SC-E the two sign-in-code codes are own keys of the closed set', () => {
  assert.equal(belepesHibaKod('session-not-kept'), 'studio.signIn.error.session-not-kept');
  assert.equal(belepesHibaKod('invalid-code'), 'studio.signIn.error.invalid-code');
  for (const k of ['session-not-kept', 'invalid-code']) {
    assert.ok(!/\[studio\./.test(resolveCopy(`studio.signIn.error.${k}`, {}, 'hu') + resolveCopy(`studio.signIn.error.${k}`, {}, 'en')));
  }
});
