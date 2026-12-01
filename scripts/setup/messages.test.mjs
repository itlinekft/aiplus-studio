// studio-self-host-setup 12.1: the `setup` catalogue namespace (design D6). Its keys are read by the plain `{var}`
// reader of `scripts/studio-admin/messages.mjs`, so ICU syntax is refused here; hu/en hold the same keys and the same
// placeholders; every `setup.*` key the setup scripts name has its text in both languages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { msg } from '../studio-admin/messages.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..');
const read = (lang) => JSON.parse(readFileSync(join(ROOT, 'messages', 'mag', `${lang}.json`), 'utf8')).setup;
const HU = read('hu');
const EN = read('en');
const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

/** Every `'setup.<key>'` literal of the setup scripts and `studio:admin` (tests excluded). */
function referencedKeys() {
  const files = [
    ...readdirSync(join(ROOT, 'scripts', 'setup')).filter((f) => f.endsWith('.mjs') && !f.endsWith('.test.mjs')).map((f) => join(ROOT, 'scripts', 'setup', f)),
    ...readdirSync(join(ROOT, 'scripts', 'studio-admin')).filter((f) => f.endsWith('.mjs') && !f.endsWith('.test.mjs')).map((f) => join(ROOT, 'scripts', 'studio-admin', f)),
  ];
  const keys = new Set();
  for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/'setup\.([A-Za-z]+)'/g)) keys.add(m[1]);
  return keys;
}

test('the setup namespace exists in both languages with the same keys', () => {
  assert.ok(HU && EN, 'messages/mag/{hu,en}.json carry a setup namespace');
  assert.deepEqual(Object.keys(HU).sort(), Object.keys(EN).sort());
  for (const k of Object.keys(HU)) {
    assert.equal(typeof HU[k], 'string', k);
    assert.ok(HU[k].trim() !== '' && EN[k].trim() !== '', `${k} is not empty`);
  }
});

test('hu and en use the same placeholders in every setup key', () => {
  for (const k of Object.keys(HU)) assert.equal(vars(HU[k]), vars(EN[k]), `placeholders of setup.${k}`);
});

test('a setup key holds plain {var} placeholders only, never ICU syntax', () => {
  for (const [lang, ns] of [['hu', HU], ['en', EN]]) {
    for (const [k, s] of Object.entries(ns)) {
      assert.doesNotMatch(s, /\{\s*\w+\s*,/, `${lang} setup.${k} holds an ICU argument ({x, select|plural …})`);
      assert.doesNotMatch(s, /\{\s*\}|\{[^}]*\{/, `${lang} setup.${k} holds a nested or empty brace`);
      for (const m of s.matchAll(/\{([^}]*)\}/g)) assert.match(m[1], /^\w+$/, `${lang} setup.${k}: {${m[1]}} is not a plain placeholder`);
    }
  }
});

test('the ICU refusal itself refuses a select and a plural', () => {
  for (const bad of ['{n, plural, one {x} other {y}}', '{line, select, own {a} other {b}}']) assert.match(bad, /\{\s*\w+\s*,/);
});

test('every setup key the scripts name has its text in both languages', () => {
  const missing = [...referencedKeys()].filter((k) => !(k in HU) || !(k in EN));
  assert.deepEqual(missing, []);
});

test('the fixed safety sentences of design D6 are keys of the namespace', () => {
  for (const k of ['secretRule', 'clipboardClear', 'paidClaudePlan', 'vercelPlanTerms', 'protectionNotice', 'vercelSignOut', 'tokenPastedInChat']) {
    assert.ok(k in HU && k in EN, k);
  }
  assert.match(EN.vercelPlanTerms, /https:\/\/vercel\.com\/legal\/terms/);
});

test('the reader takes a namespace and fills plain placeholders', () => {
  assert.equal(msg('flagMissing', { flag: '--region' }, 'en', 'setup'), EN.flagMissing.replace('{flag}', '--region'));
  assert.equal(msg('flagMissing', { flag: '--region' }, 'hu', 'setup'), HU.flagMissing.replace('{flag}', '--region'));
  // the default namespace stays `studioAdmin`
  assert.equal(typeof msg('storeFailed'), 'string');
  assert.throws(() => msg('noSuchKey', {}, 'en', 'setup'), /missing catalogue entry setup\.noSuchKey/);
});
